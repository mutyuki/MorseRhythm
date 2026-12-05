import { randomUUID } from "node:crypto";

export interface LoadTestOptions {
  readonly clients: number;
  readonly rounds: number;
  readonly url: string;
}

interface Snapshot {
  readonly battleId?: string;
  readonly boss?: { readonly hp?: number };
  readonly epoch?: number;
  readonly phase?: string;
  readonly round?: {
    readonly bpm?: number;
    readonly example?: {
      readonly notes?: readonly {
        readonly durationUnits: number;
        readonly startUnits: number;
      }[];
    };
  } | null;
  readonly roundId?: string | null;
  readonly selfPlayerId?: string | null;
}

export function buildExactInputs(snapshot: Snapshot) {
  const bpm = snapshot.round?.bpm ?? 120;
  const unit = 60_000 / bpm / 4;
  const notes = snapshot.round?.example?.notes ?? [];
  let sequence = 0;
  return notes.flatMap((note) => {
    sequence += 1;
    const press = {
      kind: "press" as const,
      occurredAtClientMonoMs: note.startUnits * unit,
      sequence,
    };
    sequence += 1;
    const release = {
      kind: "release" as const,
      occurredAtClientMonoMs: (note.startUnits + note.durationUnits) * unit,
      sequence,
    };
    return [press, release];
  });
}

export function summarize(values: readonly number[]) {
  if (values.length === 0) {
    return { max: 0, mean: 0, min: 0 };
  }
  const sorted = [...values].sort((a, b) => a - b);
  const total = sorted.reduce((sum, value) => sum + value, 0);
  return {
    max: sorted.at(-1) ?? 0,
    mean: total / sorted.length,
    min: sorted[0] ?? 0,
  };
}

function wsUrl(url: string): string {
  const target = new URL(url);
  target.protocol = target.protocol === "https:" ? "wss:" : "ws:";
  target.pathname = "/ws";
  return target.toString();
}

async function issueTicket(url: string, kind: "create_room" | "join") {
  const response = await fetch(`${url}/tickets`, {
    body: JSON.stringify({ kind }),
    headers: { "content-type": "application/json" },
    method: "POST",
  });
  if (!response.ok) {
    throw new Error(`ticket failed: ${response.status}`);
  }
  return (await response.json()) as {
    roomCode?: string;
    ticket: string;
  };
}

class LoadClient {
  readonly messages: Record<string, unknown>[] = [];
  private readonly waiters: ((message: Record<string, unknown>) => void)[] = [];
  readonly socket: WebSocket;

  private constructor(socket: WebSocket) {
    this.socket = socket;
    socket.addEventListener("message", (event) => {
      const data =
        typeof event.data === "string" ? event.data : String(event.data);
      const message = JSON.parse(data) as Record<string, unknown>;
      this.messages.push(message);
      for (const waiter of [...this.waiters]) {
        waiter(message);
      }
    });
  }

  static async connect(url: string, ticket: string): Promise<LoadClient> {
    const socket = new WebSocket(wsUrl(url), [
      "morse.v1",
      `morse.ticket.${ticket}`,
    ]);
    const client = new LoadClient(socket);
    await new Promise<void>((resolve, reject) => {
      socket.addEventListener("open", () => resolve(), { once: true });
      socket.addEventListener("error", () => reject(new Error("ws error")), {
        once: true,
      });
    });
    return client;
  }

  send(body: Record<string, unknown>): void {
    this.socket.send(
      JSON.stringify({
        connectionSessionId: "load-test",
        messageId: randomUUID(),
        protocolVersion: "1",
        ...body,
      })
    );
  }

  waitFor(
    predicate: (message: Record<string, unknown>) => boolean,
    timeoutMs = 8000
  ): Promise<Record<string, unknown>> {
    const existing = this.messages.find(predicate);
    if (existing) {
      return Promise.resolve(existing);
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("message timeout")),
        timeoutMs
      );
      const waiter = (message: Record<string, unknown>) => {
        if (predicate(message)) {
          clearTimeout(timer);
          this.waiters.splice(this.waiters.indexOf(waiter), 1);
          resolve(message);
        }
      };
      this.waiters.push(waiter);
    });
  }

  close(): void {
    this.socket.close();
  }
}

const snapshotOf = (message: Record<string, unknown>) =>
  message.snapshot as Snapshot;

function selfId(message: Record<string, unknown>): string | null {
  const value = snapshotOf(message).selfPlayerId;
  return typeof value === "string" ? value : null;
}

export async function runLoadTest(options: LoadTestOptions) {
  const hostTicket = await issueTicket(options.url, "create_room");
  const roomCode = hostTicket.roomCode ?? "";
  const host = await LoadClient.connect(options.url, hostTicket.ticket);
  const hostSnapshot = await host.waitFor(
    (message) =>
      message.type === "room_snapshot" && snapshotOf(message).phase === "lobby"
  );
  if (snapshotOf(hostSnapshot).phase !== "lobby") {
    throw new Error("host did not reach lobby");
  }

  const participants: LoadClient[] = await Promise.all(
    Array.from({ length: options.clients }, async (_, index) => {
      const ticket = await issueTicket(options.url, "join");
      const client = await LoadClient.connect(options.url, ticket.ticket);
      client.send({
        displayName: `負荷${index + 1}`,
        requestId: index + 1,
        roomCode,
        type: "join_room",
      });
      await client.waitFor(
        (message) =>
          message.type === "room_snapshot" && selfId(message) !== null
      );
      client.send({ requestId: index + 2, type: "ready" });
      await client.waitFor((message) => message.type === "room_snapshot");
      return client;
    })
  );

  host.send({ audioReady: true, type: "audio_ready" });
  await host.waitFor((message) => message.type === "room_snapshot");
  host.send({ requestId: 1, type: "start_battle" });
  const roundSummaries: {
    readonly broadcastSpreadMs: number;
    readonly hpAfter: number | null;
    readonly roundId: string | null;
    readonly submitToResolveMs: ReturnType<typeof summarize>;
  }[] = [];

  for (let roundIndex = 0; roundIndex < options.rounds; roundIndex += 1) {
    // biome-ignore lint/performance/noAwaitInLoops: ラウンドは順に確定させる
    const started = await host.waitFor(
      (message) =>
        message.type === "room_snapshot" && snapshotOf(message).round !== null
    );
    const snapshot = snapshotOf(started);
    const scope = {
      battleId: snapshot.battleId,
      epoch: snapshot.epoch,
      roundId: snapshot.roundId,
    };
    const sends = participants.map((client) => ({
      at: performance.now(),
      client,
    }));
    for (const { client } of sends) {
      client.send({
        attemptId: randomUUID(),
        inputs: buildExactInputs(snapshot),
        type: "submit_attempt",
        ...scope,
      });
    }

    const resolved = await Promise.all(
      sends.map(async ({ client, at }) => {
        const message = await client.waitFor(
          (candidate) => candidate.type === "round_resolved"
        );
        return { at, message, receivedAt: performance.now() };
      })
    );
    const times = resolved.map((entry) => entry.receivedAt - entry.at);
    const arrivals = resolved.map((entry) => entry.receivedAt);
    roundSummaries.push({
      broadcastSpreadMs: Math.max(...arrivals) - Math.min(...arrivals),
      hpAfter:
        (resolved[0]?.message.result as { hpAfter?: number } | undefined)
          ?.hpAfter ?? null,
      roundId: (resolved[0]?.message.roundId as string | undefined) ?? null,
      submitToResolveMs: summarize(times),
    });
  }

  const extraTicket = await issueTicket(options.url, "join");
  const extra = await LoadClient.connect(options.url, extraTicket.ticket);
  extra.send({
    displayName: "負荷11",
    requestId: 99,
    roomCode,
    type: "join_room",
  });
  const extraError = await extra.waitFor((message) => message.type === "error");

  const result = {
    clients: options.clients,
    eleventhError: extraError.code ?? null,
    rounds: roundSummaries,
    roomCode,
  };
  host.close();
  extra.close();
  for (const participant of participants) {
    participant.close();
  }
  return result;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const value = (name: string, fallback: number) => {
    const index = args.indexOf(name);
    if (index < 0) {
      return fallback;
    }
    return Number(args[index + 1]);
  };
  const urlArgument = args.indexOf("--url");
  const url =
    urlArgument >= 0
      ? (args[urlArgument + 1] ?? "http://127.0.0.1:3000")
      : "http://127.0.0.1:3000";
  const result = await runLoadTest({
    clients: value("--clients", 10),
    rounds: value("--rounds", 1),
    url,
  });
  console.log(JSON.stringify(result, null, 2));
  if (result.eleventhError !== "ROOM_FULL") {
    process.exitCode = 1;
  }
}
