import type {
  ActionResult,
  BattleEndReason,
  ClockModel,
  ClockSample,
  GameView,
  InMemoryGameClient,
} from "@morse/application";
import { createAccompanimentPlan, createGameClient } from "@morse/application";
import {
  buildClockModel,
  createAudioOutput,
  createWebSocketTransport,
} from "@morse/browser-runtime";
import type { DebugBattleController } from "./debug-battle.js";

async function issueTicket(
  origin: string,
  kind: "create_room" | "join"
): Promise<{ roomCode?: string; ticket: string }> {
  const response = await fetch(`${origin}/tickets`, {
    body: JSON.stringify({ kind }),
    headers: { "content-type": "application/json" },
    method: "POST",
  });
  if (!response.ok) {
    throw new Error("TICKET_FAILED");
  }
  return (await response.json()) as { roomCode?: string; ticket: string };
}

function wsUrl(origin: string): string {
  const url = new URL(origin);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  url.pathname = "/ws";
  return url.toString();
}

export interface RealClientDiagnostics {
  readonly clockOffsetMs: number | null;
  readonly rttMs: number | null;
  readonly submitDeadlineServerMonoMs: number | null;
  readonly syncQuality: "good" | "insufficient" | "unknown";
}

export interface RealClientBundle {
  readonly controller: DebugBattleController;
  readonly diagnostics: () => RealClientDiagnostics;
  readonly endReason: () => BattleEndReason | null;
  readonly inputStartClientMs: () => number | null;
  readonly joinAs: (
    displayName: string,
    avatarShape?: "square" | "triangle" | "circle"
  ) => Promise<ActionResult>;
  readonly joinRoomCode: string | null;
  readonly subscribeEffects: (
    listener: (event: import("@morse/application").PresentationEvent) => void
  ) => () => void;
  readonly view: () => GameView;
}

/** 実WebSocketのGameClientを仮UIのコントローラー形へ包む。 */
export function createRealClient(
  role: "host" | "participant",
  ticket: string,
  origin: string,
  roomCode: string | null
): RealClientBundle {
  const transport = createWebSocketTransport({
    ticket,
    url: wsUrl(origin),
  });
  const client: InMemoryGameClient = createGameClient({ role, transport });
  const audio = createAudioOutput();
  let clockModel: ClockModel | null = null;
  const probe = async () => {
    const samples: ClockSample[] = [];
    for (let index = 0; index < 3; index += 1) {
      let lastError = false;
      for (let attempt = 0; attempt < 10; attempt += 1) {
        try {
          // biome-ignore lint/performance/noAwaitInLoops: 標本の間隔を空ける
          await new Promise((resolve) => setTimeout(resolve, 250));
          samples.push(await transport.clockProbe());
          lastError = false;
          break;
        } catch {
          lastError = true;
        }
      }
      if (lastError) {
        return;
      }
    }
    clockModel = buildClockModel(samples, { nowMs: performance.now() });
  };
  void probe();
  const listeners = new Set<() => void>();
  let inputStartClientMs: number | null = null;
  let endReason: BattleEndReason | null = null;
  let lastPhase: string | null = null;
  let audioEnabled = false;
  let ready = false;

  client.subscribe((next) => {
    if (next.phase === "perform" && lastPhase !== "perform") {
      inputStartClientMs = performance.now();
    }
    lastPhase = next.phase;
    for (const listener of [...listeners]) {
      listener();
    }
  });

  const readyParticipantAction = async () => {
    const result = await client.actions.ready();
    if (result.ok) {
      ready = true;
      for (const listener of [...listeners]) {
        listener();
      }
    }
    return result;
  };

  const controller: DebugBattleController = {
    addParticipant: () => false,
    createRoom: () => client.actions.createRoom(),
    dispose: () => client.dispose(),
    enableAudio: async () => {
      await audio.prepare();
      const result = await client.actions.enableHostAudio();
      if (result.ok) {
        audioEnabled = true;
        for (const listener of [...listeners]) {
          listener();
        }
      }
      return result;
    },
    inputStartClientMs: () => inputStartClientMs,
    joinAll: async () => {
      if (roomCode) {
        await client.actions.joinRoom(roomCode);
      }
    },
    joinParticipant: () =>
      roomCode
        ? client.actions.joinRoom(roomCode)
        : Promise.resolve({
            error: "INVALID_PHASE",
            ok: false,
          } as ActionResult),
    participants: [
      { client, name: role === "host" ? "ホスト" : "参加者", ready: false },
    ],
    readyAll: async () => {
      await readyParticipantAction();
    },
    readyParticipant: () => readyParticipantAction(),
    runPerfectBattle: () =>
      Promise.resolve({
        error: "CONFIG_INCOMPLETE",
        ok: false,
      } as ActionResult),
    start: () => client.actions.startBattle(),
    status: () => {
      const view = client.getSnapshot();
      const [self] = view.players;
      return {
        audioEnabled,
        audioFault: null,
        host: view,
        inputStartClientMs,
        participants:
          role === "host"
            ? view.players.map((player) => ({
                joined: true,
                name: player.playerId,
                pendingNextRound: player.pendingNextRound,
                ready: true,
                score: player.score,
                view,
              }))
            : [
                {
                  joined: view.selfPlayerId !== null,
                  name: self?.playerId ?? "参加者",
                  pendingNextRound: self?.pendingNextRound ?? false,
                  ready,
                  score: self?.score ?? null,
                  view,
                },
              ],
        started: view.battleId !== null,
      };
    },
    submitAllPerfect: async () => {
      // 本番経路では偽提出を送らない（/adminの模擬専用）。
    },
    submitEmpty: () =>
      Promise.resolve({
        error: "CONFIG_INCOMPLETE",
        ok: false,
      } as ActionResult),
    submitPerfect: () =>
      Promise.resolve({
        error: "CONFIG_INCOMPLETE",
        ok: false,
      } as ActionResult),
    submitReal: (_index, played) => client.actions.submitAttempt(played),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };

  client.subscribeEffects((event) => {
    const { type } = event as { readonly type?: string };
    if (type === "battle_ended") {
      endReason =
        (event as { readonly reason?: BattleEndReason }).reason ?? null;
      for (const listener of [...listeners]) {
        listener();
      }
      return;
    }
    if (type !== "round_scheduled" && type !== "schedule_committed") {
      return;
    }
    if (role !== "host") {
      return;
    }
    const { round } = client.getSnapshot();
    if (!round?.example) {
      return;
    }
    const { example } = round;
    const lastEnd = example.notes.reduce(
      (end, note) => Math.max(end, note.startUnits + note.durationUnits),
      example.frameUnits
    );
    const startsAtServer = (event as { readonly startsAtServerMonoMs?: number })
      .startsAtServerMonoMs;
    const clientEpochNow = performance.timeOrigin + performance.now();
    const leadSeconds =
      clockModel && typeof startsAtServer === "number"
        ? (startsAtServer - (clientEpochNow + clockModel.offsetMs)) / 1000
        : 0.2;
    const startsAtAudioSeconds = audio.audioTimeSeconds() + leadSeconds;
    const plan = createAccompanimentPlan({
      bars: Math.max(1, Math.ceil(lastEnd / 16)),
      countInBeats: 4,
    });
    audio.schedule(plan, {
      bpm: round.bpm,
      startsAtAudioSeconds,
    });
    const secondsPerBeat = 60 / round.bpm;
    audio.scheduleExample(example.notes, {
      bpm: round.bpm,
      startsAtAudioSeconds: startsAtAudioSeconds + 4 * secondsPerBeat,
    });
  });

  const joinAs = async (
    displayName: string,
    avatarShape: "square" | "triangle" | "circle" = "square"
  ): Promise<ActionResult> => {
    if (!roomCode) {
      return { error: "INVALID_PHASE", ok: false };
    }
    const joined = await client.actions.joinRoom(
      roomCode,
      displayName,
      avatarShape
    );
    if (!joined.ok) {
      return joined;
    }
    const result = await readyParticipantAction();
    return result.ok ? joined : result;
  };

  return {
    controller,
    endReason: () => endReason,
    inputStartClientMs: () => {
      const view = client.getSnapshot();
      if (!(clockModel && view.round)) {
        return inputStartClientMs;
      }
      return view.round.inputWindow.startsAtServerMonoMs - clockModel.offsetMs;
    },
    joinAs,
    diagnostics: () => ({
      clockOffsetMs: clockModel?.offsetMs ?? null,
      rttMs: clockModel ? clockModel.uncertaintyMs * 2 : null,
      submitDeadlineServerMonoMs:
        client.getSnapshot().timing.phaseEndsAtServerMonoMs,
      syncQuality: clockModel?.quality ?? "unknown",
    }),
    joinRoomCode: roomCode,
    subscribeEffects: (listener) => client.subscribeEffects(listener),
    view: () => client.getSnapshot(),
  };
}

/** チケットを発行して実クライアントを組み立てる。 */
export async function connectRealClient(options: {
  readonly origin: string;
  readonly role: "host" | "participant";
  readonly roomCode?: string;
}): Promise<RealClientBundle> {
  const ticket = await issueTicket(
    options.origin,
    options.role === "host" ? "create_room" : "join"
  );
  const bundle = createRealClient(
    options.role,
    ticket.ticket,
    options.origin,
    options.roomCode ?? ticket.roomCode ?? null
  );
  if (options.role === "host") {
    await bundle.controller.createRoom();
  }
  return bundle;
}
