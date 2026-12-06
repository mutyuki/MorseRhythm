import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { serve } from "@hono/node-server";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { WebSocket, WebSocketServer } from "ws";

import { createApp } from "../http/app.ts";
import { createTicketRoutes } from "../http/routes/tickets.ts";
import { createConnectionAuth } from "./connection-auth.ts";
import { createRoomRegistry } from "./room-registry.ts";
import { createRoomService } from "./room-route.ts";

const PORT_PATTERN = /:(?<port>\d+)/u;

interface AnyMessage {
  readonly type?: string;
  readonly [key: string]: unknown;
}

interface Client {
  messages: AnyMessage[];
  readonly socket: WebSocket;
  readonly waiters: ((message: AnyMessage) => void)[];
}

let server: ReturnType<typeof serve>;
let port = 0;
const registry = createRoomRegistry();

beforeAll(async () => {
  const auth = createConnectionAuth(registry);
  const service = createRoomService(registry);
  const app = createApp({
    api: createTicketRoutes(registry),
    ports: auth,
    websocket: { handlers: service.handlers },
    webDistPath: "/nonexistent-dir",
  });
  const wss = new WebSocketServer({ maxPayload: 64 * 1024, noServer: true });
  const websocket = {
    server: wss,
  } as unknown as NonNullable<Parameters<typeof serve>[0]["websocket"]>;
  server = serve({
    fetch: app.fetch,
    hostname: "127.0.0.1",
    port: 0,
    websocket,
  });
  await once(server, "listening");
  const address = server.address();
  if (typeof address !== "object" || address === null) {
    throw new Error("port がありません");
  }
  ({ port } = address);
  tick = setInterval(() => {
    for (const room of registry.listRooms()) {
      room.engine.advance(Date.now());
    }
  }, 50);
});

let tick: ReturnType<typeof setInterval>;

afterAll(() => {
  clearInterval(tick);
  server.close();
});

async function issueTicket(
  kind: "create_room" | "join"
): Promise<Record<string, unknown>> {
  const response = await fetch(`http://127.0.0.1:${port}/tickets`, {
    body: JSON.stringify({ kind }),
    headers: { "content-type": "application/json" },
    method: "POST",
  });
  return (await response.json()) as Record<string, unknown>;
}

async function connect(ticket: string): Promise<Client> {
  const socket = new WebSocket(`ws://127.0.0.1:${port}/ws`, {
    headers: { "x-morse-ticket": ticket },
  });
  const client: Client = { messages: [], socket, waiters: [] };
  socket.on("message", (data: Buffer) => {
    const message = JSON.parse(data.toString()) as AnyMessage;
    client.messages.push(message);
    for (const waiter of [...client.waiters]) {
      waiter(message);
    }
  });
  await once(socket, "open");
  return client;
}

function waitFor(
  client: Client,
  predicate: (message: AnyMessage) => boolean,
  timeoutMs = 12_000
): Promise<AnyMessage> {
  const existing = client.messages.find(predicate);
  if (existing) {
    return Promise.resolve(existing);
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error("メッセージ待ちタイムアウト")),
      timeoutMs
    );
    const waiter = (message: AnyMessage) => {
      if (predicate(message)) {
        clearTimeout(timer);
        client.waiters.splice(client.waiters.indexOf(waiter), 1);
        resolve(message);
      }
    };
    client.waiters.push(waiter);
  });
}

let messageCounter = 0;
function sendWithId(
  client: Client,
  body: Record<string, unknown>,
  requestId: number
): void {
  client.socket.send(
    JSON.stringify({
      connectionSessionId: "session-test",
      messageId: `msg-explicit-${requestId}`,
      protocolVersion: "1",
      requestId,
      ...(body.type === "join_room" ? { displayName: "テスト参加者" } : {}),
      ...body,
    })
  );
}

function send(client: Client, body: Record<string, unknown>): void {
  messageCounter += 1;
  client.socket.send(
    JSON.stringify({
      connectionSessionId: "session-test",
      messageId: `msg-${messageCounter}`,
      protocolVersion: "1",
      requestId: messageCounter,
      ...(body.type === "join_room" ? { displayName: "テスト参加者" } : {}),
      ...body,
    })
  );
}

async function joinAsParticipant(
  ticket: string,
  code: string
): Promise<Client> {
  const client = await connect(ticket);
  send(client, { avatarShape: "square", roomCode: code, type: "join_room" });
  await waitFor(client, (message) => selfPlayerIdOf(message) !== null);
  return client;
}

function snapshotOf(message: AnyMessage): Record<string, unknown> {
  return message.snapshot as Record<string, unknown>;
}

function selfPlayerIdOf(message: AnyMessage): string | null {
  const snapshot = message.snapshot as
    | { readonly selfPlayerId?: string | null }
    | undefined;
  return typeof snapshot?.selfPlayerId === "string"
    ? snapshot.selfPlayerId
    : null;
}

function roundOf(message: AnyMessage): Record<string, unknown> | null {
  if (message.type !== "room_snapshot") {
    return null;
  }
  const value = snapshotOf(message).round;
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : null;
}

function exactInputs(round: Record<string, unknown>) {
  const { bpm } = round as { bpm: number };
  const unit = 60_000 / bpm / 4;
  const { example } = round as {
    example: { notes: { durationUnits: number; startUnits: number }[] };
  };
  const { notes } = example;
  let sequence = 0;
  return notes.flatMap((note) => {
    sequence += 1;
    const press = {
      kind: "press",
      occurredAtClientMonoMs: note.startUnits * unit,
      sequence,
    };
    sequence += 1;
    const release = {
      kind: "release",
      occurredAtClientMonoMs: (note.startUnits + note.durationUnits) * unit,
      sequence,
    };
    return [press, release];
  });
}

async function startBattleWithPlayers(
  host: Client,
  participants: Client[]
): Promise<void> {
  await Promise.all(
    participants.map(async (participant) => {
      send(participant, { type: "ready" });
      await waitFor(participant, (message) => message.type === "room_snapshot");
    })
  );
  send(host, { audioReady: true, type: "audio_ready" });
  await waitFor(host, (message) => message.type === "room_snapshot");
  send(host, { type: "start_battle" });
  await waitFor(host, (message) => roundOf(message) !== null);
  // 提出はperformでのみ受け付けるため、演奏枠の開始を待つ。
  await Promise.all(
    participants.map((participant) =>
      waitFor(
        participant,
        (message) =>
          message.type === "room_snapshot" &&
          snapshotOf(message).phase === "perform",
        12_000
      )
    )
  );
}

describe("実socketの部屋サーバー", () => {
  it("参加者チケットのroomIdがnullでも切断をホストへ通知する", async () => {
    const roomTicket = await issueTicket("create_room");
    const host = await connect(roomTicket.ticket as string);
    await waitFor(host, (message) => message.type === "room_snapshot");
    const player = await connect((await issueTicket("join")).ticket as string);
    send(player, {
      type: "join_room",
      roomCode: roomTicket.roomCode,
      avatarShape: "circle",
      avatarCoreShape: "square",
    });
    await waitFor(player, (message) => selfPlayerIdOf(message) !== null);
    const joined = await waitFor(
      host,
      (message) =>
        message.type === "room_snapshot" &&
        (snapshotOf(message).players as Record<string, unknown>[]).length === 1
    );
    expect(
      (snapshotOf(joined).players as Record<string, unknown>[])[0]
        ?.avatarCoreShape
    ).toBe("square");
    player.socket.close();
    await once(player.socket, "close");
    const offline = await waitFor(
      host,
      (message) =>
        message.type === "room_snapshot" &&
        (snapshotOf(message).players as Record<string, unknown>[])[0]
          ?.connection === "offline"
    );
    expect(
      (snapshotOf(offline).players as Record<string, unknown>[])[0]?.connection
    ).toBe("offline");
    host.socket.close();
  });

  it("host作成→2人参加→準備→開始→満点提出で採点100・シンクロ込みHP115減・3端末に同じ結果が届く", async () => {
    const roomTicket = await issueTicket("create_room");
    const host = await connect(roomTicket.ticket as string);
    await waitFor(host, (message) => message.type === "room_snapshot");

    const code = roomTicket.roomCode as string;
    const a = await joinAsParticipant(
      (await issueTicket("join")).ticket as string,
      code
    );
    const b = await joinAsParticipant(
      (await issueTicket("join")).ticket as string,
      code
    );
    await startBattleWithPlayers(host, [a, b]);

    const roundA = snapshotOf(await waitFor(a, (m) => roundOf(m) !== null));
    const round = roundA.round as Record<string, unknown>;
    const scope = {
      battleId: roundA.battleId,
      epoch: roundA.epoch,
      roundId: roundA.roundId,
    };

    send(a, {
      attemptId: randomUUID(),
      inputs: exactInputs(round),
      type: "submit_attempt",
      ...scope,
    });
    send(b, {
      attemptId: randomUUID(),
      inputs: exactInputs(round),
      type: "submit_attempt",
      ...scope,
    });

    const [resolvedA, resolvedB, resolvedHost] = await Promise.all([
      waitFor(a, (message) => message.type === "round_resolved"),
      waitFor(b, (message) => message.type === "round_resolved"),
      waitFor(host, (message) => message.type === "round_resolved"),
    ]);

    const result = resolvedA.result as Record<string, unknown>;
    expect(result.damage).toBe(115);
    expect(result.hpAfter).toBe(885);
    expect(result.comboStreak).toBe(1);
    expect(result.damageMultiplier).toBe(1.15);
    expect(result.syncBonus).toBe(true);
    expect(result.scores).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ score: 100 }),
        expect.objectContaining({ score: 100 }),
      ])
    );
    expect(resolvedB.result).toEqual(result);
    expect(resolvedHost.result).toEqual(result);
  }, 30_000);

  it("開始後に準備した3人目は当問に加えず、次問の対象者へ加える", async () => {
    const roomTicket = await issueTicket("create_room");
    const host = await connect(roomTicket.ticket as string);
    await waitFor(host, (message) => message.type === "room_snapshot");
    const code = roomTicket.roomCode as string;
    const a = await joinAsParticipant(
      (await issueTicket("join")).ticket as string,
      code
    );
    const b = await joinAsParticipant(
      (await issueTicket("join")).ticket as string,
      code
    );
    await startBattleWithPlayers(host, [a, b]);

    const c = await joinAsParticipant(
      (await issueTicket("join")).ticket as string,
      code
    );
    send(c, { type: "ready" });
    await waitFor(c, (message) => message.type === "room_snapshot");

    const roundA = snapshotOf(await waitFor(a, (m) => roundOf(m) !== null));
    const round = roundA.round as Record<string, unknown>;
    const scope = {
      battleId: roundA.battleId,
      epoch: roundA.epoch,
      roundId: roundA.roundId,
    };
    send(a, {
      attemptId: randomUUID(),
      inputs: exactInputs(round),
      type: "submit_attempt",
      ...scope,
    });
    send(b, {
      attemptId: randomUUID(),
      inputs: exactInputs(round),
      type: "submit_attempt",
      ...scope,
    });

    await waitFor(host, (message) => message.type === "round_resolved");
    const latest = snapshotOf(
      await waitFor(host, (message) => {
        if (message.type !== "room_snapshot") {
          return false;
        }
        const players = snapshotOf(message).players as {
          includedInRound: boolean;
        }[];
        return players.filter((player) => player.includedInRound).length === 3;
      })
    );
    const players = latest.players as {
      includedInRound: boolean;
      playerId: string;
    }[];
    expect(players.filter((player) => player.includedInRound)).toHaveLength(3);
  }, 30_000);

  it("開始条件の3コードをサーバーで返し、参加者の開始とrole偽装を拒否する", async () => {
    const roomTicket = await issueTicket("create_room");
    const host = await connect(roomTicket.ticket as string);
    await waitFor(host, (message) => message.type === "room_snapshot");

    send(host, { type: "start_battle" });
    expect((await waitFor(host, (m) => m.type === "error")).code).toBe(
      "NOT_ENOUGH_PLAYERS"
    );
    host.messages.length = 0;

    const participant = await joinAsParticipant(
      (await issueTicket("join")).ticket as string,
      roomTicket.roomCode as string
    );
    send(host, { type: "start_battle" });
    expect((await waitFor(host, (m) => m.type === "error")).code).toBe(
      "NOT_READY"
    );
    host.messages.length = 0;

    send(participant, { type: "ready" });
    await waitFor(participant, (message) => message.type === "room_snapshot");
    send(host, { type: "start_battle" });
    expect((await waitFor(host, (m) => m.type === "error")).code).toBe(
      "AUDIO_UNAVAILABLE"
    );
    host.messages.length = 0;

    send(participant, { type: "start_battle" });
    expect((await waitFor(participant, (m) => m.type === "error")).code).toBe(
      "NOT_HOST"
    );
    participant.messages.length = 0;

    send(participant, { role: "host", type: "start_battle" });
    expect(
      (
        await waitFor(
          participant,
          (m) => m.type === "error" && m.code === "NOT_HOST"
        )
      ).code
    ).toBe("NOT_HOST");

    send(host, { audioReady: true, type: "audio_ready" });
    await waitFor(host, (message) => message.type === "room_snapshot");
    send(host, { type: "start_battle" });
    await waitFor(host, (message) => roundOf(message) !== null);
  }, 15_000);

  it("クライアントの得点申告を無視し、型不正でも接続を維持して採点しない", async () => {
    const roomTicket = await issueTicket("create_room");
    const host = await connect(roomTicket.ticket as string);
    await waitFor(host, (message) => message.type === "room_snapshot");
    const a = await joinAsParticipant(
      (await issueTicket("join")).ticket as string,
      roomTicket.roomCode as string
    );
    const b = await joinAsParticipant(
      (await issueTicket("join")).ticket as string,
      roomTicket.roomCode as string
    );
    await startBattleWithPlayers(host, [a, b]);

    a.socket.send("not json");
    await waitFor(
      a,
      (message) =>
        message.type === "error" && message.code === "INVALID_MESSAGE"
    );
    send(a, { inputs: [], score: 100, type: "submit_attempt" });
    await waitFor(
      a,
      (message) => message.type === "room_snapshot" || message.type === "error"
    );

    const roundA = snapshotOf(await waitFor(a, (m) => roundOf(m) !== null));
    const round = roundA.round as Record<string, unknown>;
    const scope = {
      battleId: roundA.battleId,
      epoch: roundA.epoch,
      roundId: roundA.roundId,
    };
    send(a, {
      attemptId: randomUUID(),
      inputs: [],
      score: 100,
      type: "submit_attempt",
      ...scope,
    });
    send(b, {
      attemptId: randomUUID(),
      inputs: exactInputs(round),
      type: "submit_attempt",
      ...scope,
    });

    const resolved = await waitFor(
      host,
      (message) => message.type === "round_resolved"
    );
    const result = resolved.result as Record<string, unknown>;
    expect(result.damage).toBe(57.5);
    expect(result.scores).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ score: 0 }),
        expect.objectContaining({ score: 100 }),
      ])
    );
    expect(a.socket.readyState).toBe(WebSocket.OPEN);
  }, 30_000);

  it("9人目はROOM_FULLで拒否し、接続は維持する", async () => {
    const roomTicket = await issueTicket("create_room");
    const host = await connect(roomTicket.ticket as string);
    await waitFor(host, (message) => message.type === "room_snapshot");
    const code = roomTicket.roomCode as string;
    const joined: Client[] = [];
    joined.push(
      ...(await Promise.all(
        Array.from({ length: 8 }, async () =>
          joinAsParticipant((await issueTicket("join")).ticket as string, code)
        )
      ))
    );

    const overflow = await connect(
      (await issueTicket("join")).ticket as string
    );
    send(overflow, {
      avatarShape: "square",
      roomCode: code,
      type: "join_room",
    });
    const error = await waitFor(
      overflow,
      (message) => message.type === "error"
    );
    expect(error.code).toBe("ROOM_FULL");
    expect(overflow.socket.readyState).toBe(WebSocket.OPEN);

    const latest = snapshotOf(
      await waitFor(
        host,
        (message) =>
          message.type === "room_snapshot" &&
          (snapshotOf(message).players as unknown[]).length === 8
      )
    );
    expect((latest.players as unknown[]).length).toBe(8);
    for (const client of joined) {
      client.socket.close();
    }
    overflow.socket.close();
  }, 20_000);

  it("別部屋の提出をFORBIDDENで拒否する", async () => {
    const roomA = await issueTicket("create_room");
    const hostA = await connect(roomA.ticket as string);
    await waitFor(hostA, (message) => message.type === "room_snapshot");
    const a = await joinAsParticipant(
      (await issueTicket("join")).ticket as string,
      roomA.roomCode as string
    );
    await startBattleWithPlayers(hostA, [a]);
    const snapshotA = snapshotOf(await waitFor(a, (m) => roundOf(m) !== null));

    const roomB = await issueTicket("create_room");
    const hostB = await connect(roomB.ticket as string);
    await waitFor(hostB, (message) => message.type === "room_snapshot");
    const b = await joinAsParticipant(
      (await issueTicket("join")).ticket as string,
      roomB.roomCode as string
    );
    await startBattleWithPlayers(hostB, [b]);
    const snapshotB = snapshotOf(await waitFor(b, (m) => roundOf(m) !== null));

    send(b, {
      attemptId: randomUUID(),
      battleId: snapshotA.battleId,
      epoch: snapshotB.epoch,
      inputs: exactInputs(snapshotB.round as Record<string, unknown>),
      roundId: snapshotB.roundId,
      type: "submit_attempt",
    });
    expect((await waitFor(b, (message) => message.type === "error")).code).toBe(
      "FORBIDDEN"
    );
  }, 30_000);

  it("ホスト切断で終了要求を1件だけ積み、HPは変えない", async () => {
    const roomTicket = await issueTicket("create_room");
    const host = await connect(roomTicket.ticket as string);
    await waitFor(host, (message) => message.type === "room_snapshot");
    const a = await joinAsParticipant(
      (await issueTicket("join")).ticket as string,
      roomTicket.roomCode as string
    );
    await startBattleWithPlayers(host, [a]);

    host.socket.close();
    await once(host.socket, "close");
    await new Promise((resolve) => setTimeout(resolve, 100));

    const requests = registry.takeFinishRequests();
    expect(
      requests.filter((request) => request.roomId === roomTicket.roomId)
    ).toEqual([{ reason: "host_disconnected", roomId: roomTicket.roomId }]);
    expect(
      a.messages.some((message) => message.type === "round_resolved")
    ).toBe(false);
    a.socket.close();
  }, 30_000);

  it("存在しない部屋コードへの参加はROOM_NOT_FOUNDを返す", async () => {
    const client = await connect((await issueTicket("join")).ticket as string);
    send(client, {
      avatarShape: "square",
      roomCode: "ZZZZZZ",
      type: "join_room",
    });
    expect(
      (await waitFor(client, (message) => message.type === "error")).code
    ).toBe("ROOM_NOT_FOUND");
    client.socket.close();
  });

  it("round_prepared / round_scheduled / schedule_committed を実配信する", async () => {
    const roomTicket = await issueTicket("create_room");
    const host = await connect(roomTicket.ticket as string);
    const lobby = snapshotOf(
      await waitFor(host, (message) => message.type === "room_snapshot")
    );
    expect(lobby.battleId).toBeNull();
    const participant = await joinAsParticipant(
      (await issueTicket("join")).ticket as string,
      roomTicket.roomCode as string
    );
    send(participant, { type: "ready" });
    await waitFor(participant, (message) => message.type === "room_snapshot");
    send(host, { audioReady: true, type: "audio_ready" });
    await waitFor(host, (message) => message.type === "room_snapshot");
    send(host, { type: "start_battle" });

    const prepared = await waitFor(
      host,
      (message) => message.type === "round_prepared"
    );
    const scheduled = await waitFor(
      host,
      (message) => message.type === "round_scheduled"
    );
    const committed = await waitFor(
      host,
      (message) => message.type === "schedule_committed"
    );
    expect(prepared.roundId).toBeTruthy();
    expect(scheduled.startsAtServerMonoMs).toBe(committed.startsAtServerMonoMs);
    expect(typeof scheduled.startsAtServerMonoMs).toBe("number");

    host.socket.close();
    participant.socket.close();
  }, 15_000);

  it("requestId付きの成功応答と部屋コードを返し、roomIdと区別する", async () => {
    const roomTicket = await issueTicket("create_room");
    const host = await connect(roomTicket.ticket as string);
    const initial = snapshotOf(
      await waitFor(host, (message) => message.type === "room_snapshot")
    );
    expect(typeof initial.roomCode).toBe("string");
    expect(initial.roomId).not.toBe(initial.roomCode);

    sendWithId(host, { type: "create_room" }, 500);
    const created = await waitFor(
      host,
      (message) => message.type === "action_result" && message.requestId === 500
    );
    expect(created.result).toMatchObject({ ok: true });
    expect((created.result as { roomCode?: string }).roomCode).toBe(
      roomTicket.roomCode
    );

    const participant = await connect(
      (await issueTicket("join")).ticket as string
    );
    sendWithId(
      participant,
      {
        avatarShape: "square",
        roomCode: roomTicket.roomCode,
        type: "join_room",
      },
      501
    );
    expect(
      (
        await waitFor(
          participant,
          (message) =>
            message.type === "action_result" && message.requestId === 501
        )
      ).result
    ).toMatchObject({ ok: true });

    sendWithId(participant, { type: "ready" }, 502);
    sendWithId(host, { audioReady: true, type: "audio_ready" }, 505);
    await waitFor(
      host,
      (message) => message.type === "action_result" && message.requestId === 505
    );
    sendWithId(host, { type: "start_battle" }, 503);
    const readyResult = await waitFor(
      participant,
      (message) => message.type === "action_result" && message.requestId === 502
    );
    const startResult = await waitFor(
      host,
      (message) => message.type === "action_result" && message.requestId === 503
    );
    expect(readyResult.result).toMatchObject({ ok: true });
    expect(startResult.result).toMatchObject({ ok: true });

    sendWithId(participant, { type: "start_battle" }, 504);
    const denied = await waitFor(
      participant,
      (message) => message.type === "error" && message.requestId === 504
    );
    expect(denied.code).toBe("NOT_HOST");

    const joined = snapshotOf(
      await waitFor(
        host,
        (message) =>
          message.type === "room_snapshot" &&
          (snapshotOf(message).players as unknown[]).length === 1
      )
    );
    expect(joined.roomCode).toBe(roomTicket.roomCode);
    host.socket.close();
    participant.socket.close();
  });

  it("T33 の起動形でサーバーを上げ、実socketで1戦が通る", async () => {
    const webDist = mkdtempSync(join(tmpdir(), "morse-t19-"));
    const child = spawn(process.execPath, ["apps/server/src/main.ts"], {
      cwd: process.cwd(),
      env: { ...process.env, PORT: "0" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const childPort = await new Promise<number>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("起動待ちタイムアウト")),
        10_000
      );
      child.stdout.on("data", (chunk: Buffer) => {
        const match = PORT_PATTERN.exec(chunk.toString());
        const value = match?.groups?.port;
        if (value) {
          clearTimeout(timer);
          resolve(Number(value));
        }
      });
      child.once("exit", (code) => {
        clearTimeout(timer);
        reject(new Error(`早期終了: ${code ?? "?"}`));
      });
    });

    try {
      const post = async (kind: string) => {
        const response = await fetch(`http://127.0.0.1:${childPort}/tickets`, {
          body: JSON.stringify({ kind }),
          headers: { "content-type": "application/json" },
          method: "POST",
        });
        return (await response.json()) as Record<string, unknown>;
      };
      const open = async (ticket: string) => {
        const socket = new WebSocket(`ws://127.0.0.1:${childPort}/ws`, {
          headers: { "x-morse-ticket": ticket },
        });
        const client: Client = { messages: [], socket, waiters: [] };
        socket.on("message", (data: Buffer) => {
          const message = JSON.parse(data.toString()) as AnyMessage;
          client.messages.push(message);
          for (const waiter of [...client.waiters]) {
            waiter(message);
          }
        });
        await once(socket, "open");
        return client;
      };

      const roomTicket = await post("create_room");
      const host = await open(roomTicket.ticket as string);
      await waitFor(host, (message) => message.type === "room_snapshot");
      const participant = await open((await post("join")).ticket as string);
      send(participant, {
        avatarShape: "square",
        roomCode: roomTicket.roomCode,
        type: "join_room",
      });
      await waitFor(participant, (message) => selfPlayerIdOf(message) !== null);
      send(participant, { type: "ready" });
      await waitFor(participant, (message) => message.type === "room_snapshot");
      send(host, { audioReady: true, type: "audio_ready" });
      await waitFor(host, (message) => message.type === "room_snapshot");
      send(host, { type: "start_battle" });
      const started = snapshotOf(
        await waitFor(host, (message) => roundOf(message) !== null)
      );
      await waitFor(
        participant,
        (message) =>
          message.type === "room_snapshot" &&
          snapshotOf(message).phase === "perform",
        15_000
      );
      const perform = snapshotOf(
        await waitFor(
          participant,
          (message) =>
            message.type === "room_snapshot" &&
            snapshotOf(message).phase === "perform"
        )
      );
      const round = perform.round as Record<string, unknown>;
      send(participant, {
        attemptId: randomUUID(),
        battleId: started.battleId,
        epoch: started.epoch,
        inputs: exactInputs(round),
        roundId: started.roundId,
        type: "submit_attempt",
      });
      const resolved = await waitFor(
        host,
        (message) => message.type === "round_resolved"
      );
      expect((resolved.result as Record<string, unknown>).hpAfter).toBe(890);

      host.socket.close();
      participant.socket.close();
    } finally {
      child.kill("SIGTERM");
      await once(child, "exit").catch(() => undefined);
      rmSync(webDist, { force: true, recursive: true });
    }
  }, 25_000);
});
