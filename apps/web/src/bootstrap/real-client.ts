import type {
  ActionResult,
  BattleEndReason,
  ClockModel,
  ClockSample,
  GameView,
  InMemoryGameClient,
} from "@morse/application";
import { createGameClient } from "@morse/application";
import {
  buildClockModel,
  createAudioOutput,
  createWebSocketTransport,
} from "@morse/browser-runtime";
import type { DebugBattleController } from "./debug-battle.js";
import { createHostAudio } from "./host-audio.js";

async function issueTicket(
  origin: string,
  kind: "create_room" | "join"
): Promise<{ roomCode?: string; ticket: string }> {
  const response = await fetch(`${origin}/tickets`, {
    body: JSON.stringify({ kind }),
    headers: { "content-type": "application/json" },
    method: "POST",
    signal: AbortSignal.timeout(8000),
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
  readonly clockReady: () => Promise<void>;
  readonly controller: DebugBattleController;
  readonly diagnostics: () => RealClientDiagnostics;
  readonly endReason: () => BattleEndReason | null;
  readonly inputStartClientMs: () => number | null;
  readonly joinAs: (
    displayName: string,
    avatarShape?: "square" | "triangle" | "circle",
    avatarCoreShape?: "square" | "triangle" | "circle"
  ) => Promise<ActionResult>;
  readonly joinRoomCode: string | null;
  readonly prepareAudio: () => Promise<boolean>;
  readonly subscribeEffects: (
    listener: (event: import("@morse/application").PresentationEvent) => void
  ) => () => void;
  readonly view: () => GameView;
}

function sfxForDamage(damage: number): "big_hit" | "hit" | "miss_hit" {
  if (damage >= 85) {
    return "big_hit";
  }
  if (damage >= 20) {
    return "hit";
  }
  return "miss_hit";
}

function playHostEffectSfx(
  playSfx: (
    kind: "hit" | "big_hit" | "miss_hit" | "victory" | "defeat"
  ) => void,
  type: string | undefined,
  event: unknown
): boolean {
  if (type === "round_resolved") {
    const resolvedDamage = (
      event as { readonly result?: { readonly damage?: number } }
    ).result?.damage;
    if (typeof resolvedDamage === "number") {
      playSfx(sfxForDamage(resolvedDamage));
    }
    return true;
  }
  if (type === "battle_won") {
    playSfx("victory");
    return true;
  }
  if (type === "battle_lost") {
    playSfx("defeat");
    return true;
  }
  return false;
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
  const hostAudio = createHostAudio(
    audio,
    () =>
      performance.timeOrigin + performance.now() + (clockModel?.offsetMs ?? 0)
  );
  let disposed = false;
  let clockReady: Promise<void> | null = null;
  const probeOnce = async (): Promise<ClockSample | null> => {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      if (disposed) {
        return null;
      }
      try {
        // biome-ignore lint/performance/noAwaitInLoops: 標本の間隔を空ける
        await new Promise((resolve) => setTimeout(resolve, 120));
        if (disposed) {
          return null;
        }
        return await transport.clockProbe();
      } catch {
        // 接続確立前は再試行する
      }
    }
    return null;
  };
  const probe = async () => {
    try {
      const samples: ClockSample[] = [];
      for (let index = 0; index < 5; index += 1) {
        // biome-ignore lint/performance/noAwaitInLoops: 標本を順番に取得する
        const sample = await probeOnce();
        if (!sample || disposed) {
          return;
        }
        samples.push(sample);
      }
      if (!disposed) {
        clockModel = buildClockModel(samples, { nowMs: performance.now() });
      }
    } finally {
      if (!clockModel) {
        clockReady = null;
      }
    }
  };
  const startProbe = (): Promise<void> => {
    if (!(clockReady || disposed)) {
      clockReady = probe();
    }
    return clockReady ?? Promise.resolve();
  };
  if (role === "host") {
    void startProbe();
  }
  const listeners = new Set<() => void>();
  let inputStartClientMs: number | null = null;
  let endReason: BattleEndReason | null = null;
  let lastPhase: string | null = null;
  let audioEnabled = false;
  let ready = false;

  client.subscribe((next) => {
    if (role === "host") {
      hostAudio.update(next);
    }
    if (next.phase === "perform" && lastPhase !== "perform") {
      inputStartClientMs = performance.timeOrigin + performance.now();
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
    dispose: () => {
      disposed = true;
      hostAudio.stop();
      audio.dispose();
      client.dispose();
    },
    enableAudio: async () => {
      if (
        typeof (globalThis as { window?: unknown }).window !== "undefined" &&
        (await audio.prepare()) !== "ready"
      ) {
        return { error: "AUDIO_UNAVAILABLE", ok: false };
      }
      await startProbe();
      if (!clockModel) {
        return { error: "AUDIO_UNAVAILABLE", ok: false };
      }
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
        const result = await client.actions.joinRoom(roomCode);
        if (result.ok) {
          void startProbe();
        }
      }
    },
    joinParticipant: async () => {
      if (!roomCode) {
        return {
          error: "INVALID_PHASE",
          ok: false,
        } as ActionResult;
      }
      const result = await client.actions.joinRoom(roomCode);
      if (result.ok) {
        void startProbe();
      }
      return result;
    },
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
      hostAudio.stop();
      endReason =
        (event as { readonly reason?: BattleEndReason }).reason ?? null;
      for (const listener of [...listeners]) {
        listener();
      }
      return;
    }
    if (role === "host" && playHostEffectSfx(audio.playSfx, type, event)) {
      return;
    }
    if (type !== "schedule_committed") {
      return;
    }
    if (role !== "host") {
      return;
    }
    const startsAtServer = (event as { readonly startsAtServerMonoMs?: number })
      .startsAtServerMonoMs;
    if (typeof startsAtServer === "number") {
      hostAudio.commit(client.getSnapshot(), startsAtServer);
    }
  });

  const joinAs = async (
    displayName: string,
    avatarShape: "square" | "triangle" | "circle" = "square",
    avatarCoreShape: "square" | "triangle" | "circle" = "circle"
  ): Promise<ActionResult> => {
    if (!roomCode) {
      return { error: "INVALID_PHASE", ok: false };
    }
    const joined = await client.actions.joinRoom(
      roomCode,
      displayName,
      avatarShape,
      avatarCoreShape
    );
    if (!joined.ok) {
      return joined;
    }
    const result = await readyParticipantAction();
    if (result.ok) {
      void startProbe();
      return joined;
    }
    return result;
  };

  return {
    clockReady: () => clockReady ?? Promise.resolve(),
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
    prepareAudio: async () => (await audio.prepare()) === "ready",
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
