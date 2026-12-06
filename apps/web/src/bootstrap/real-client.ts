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

const CLOCK_PROBE_ATTEMPTS = 10;
const CLOCK_PROBE_DELAY_MS = 120;
const CLOCK_PROBE_SAMPLE_COUNT = 5;
const CLOCK_REFRESH_INTERVAL_MS = 60_000;
const CLOCK_RETRY_BACKOFF_MS = [2000, 4000, 8000] as const;

export interface TicketRequestError extends Error {
  readonly status: number;
}

function readHostSecretFromLocation(): string | null {
  const search = (
    globalThis as { readonly location?: { readonly search?: string } }
  ).location?.search;
  if (!search) {
    return null;
  }
  const hostKey = new URLSearchParams(search).get("hostKey");
  if (!hostKey) {
    return null;
  }
  const trimmed = hostKey.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function createTicketError(status: number): TicketRequestError {
  const error = new Error(`TICKET_FAILED: ${status}`) as Error & {
    status: number;
  };
  error.status = status;
  return error;
}

function isSafeClockRefreshPhase(phase: GameView["phase"]): boolean {
  return phase === "lobby" || phase === "ended";
}

async function issueTicket(
  origin: string,
  kind: "create_room" | "join"
): Promise<{ roomCode?: string; ticket: string }> {
  const headers: Record<string, string> = {
    "content-type": "application/json",
  };
  if (kind === "create_room") {
    const hostSecret = readHostSecretFromLocation();
    if (hostSecret) {
      headers["x-host-secret"] = hostSecret;
    }
  }
  const response = await fetch(`${origin}/tickets`, {
    body: JSON.stringify({ kind }),
    headers,
    method: "POST",
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    throw createTicketError(response.status);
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

export interface ClockSyncManager {
  readonly dispose: () => void;
  readonly model: () => ClockModel | null;
  readonly onSnapshot: (view: GameView) => void;
  readonly ready: () => Promise<void>;
  readonly startProbe: () => Promise<void>;
}

/**
 * 長時間運用でのクロックドリフト再同期と初期同期失敗時のバックオフ再試行を管理する。
 * 演奏フェーズ中は clockModel を決して書き換えない。
 */
export function createClockSyncManager(options: {
  readonly clockProbe: () => Promise<ClockSample>;
  readonly getSnapshot: () => Pick<GameView, "connection" | "phase">;
  readonly onUpdated?: () => void;
}): ClockSyncManager {
  let clockModel: ClockModel | null = null;
  let clockReady: Promise<void> | null = null;
  let activeProbe: Promise<void> | null = null;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let probeDelayTimer: ReturnType<typeof setTimeout> | null = null;
  let probeDelayResolve: (() => void) | null = null;
  let retryAttempt = 0;
  let clockGeneration = 0;
  let disposed = false;

  const clearRetryTimer = () => {
    if (retryTimer !== null) {
      clearTimeout(retryTimer);
      retryTimer = null;
    }
  };

  const cancelProbeDelay = () => {
    if (probeDelayTimer !== null) {
      clearTimeout(probeDelayTimer);
      probeDelayTimer = null;
    }
    if (probeDelayResolve) {
      const resolve = probeDelayResolve;
      probeDelayResolve = null;
      resolve();
    }
  };

  const waitProbeDelay = (ms: number): Promise<void> =>
    new Promise((resolve) => {
      probeDelayResolve = resolve;
      probeDelayTimer = setTimeout(() => {
        probeDelayTimer = null;
        probeDelayResolve = null;
        resolve();
      }, ms);
    });

  const canContinueBackgroundRefresh = (): boolean => {
    const snapshot = options.getSnapshot();
    return (
      snapshot.connection === "online" &&
      isSafeClockRefreshPhase(snapshot.phase)
    );
  };

  const canCommitClockModel = (): boolean => {
    const snapshot = options.getSnapshot();
    if (snapshot.phase === "perform") {
      return false;
    }
    if (clockModel !== null) {
      return (
        snapshot.connection === "online" &&
        isSafeClockRefreshPhase(snapshot.phase)
      );
    }
    return true;
  };

  const probeOnce = async (
    isBackgroundRefresh: boolean
  ): Promise<ClockSample | null> => {
    for (let attempt = 0; attempt < CLOCK_PROBE_ATTEMPTS; attempt += 1) {
      if (
        disposed ||
        (isBackgroundRefresh && !canContinueBackgroundRefresh())
      ) {
        return null;
      }
      try {
        // biome-ignore lint/performance/noAwaitInLoops: 標本の間隔を空ける
        await waitProbeDelay(CLOCK_PROBE_DELAY_MS);
        if (
          disposed ||
          (isBackgroundRefresh && !canContinueBackgroundRefresh())
        ) {
          return null;
        }
        return await options.clockProbe();
      } catch {
        if (isBackgroundRefresh) {
          return null;
        }
        // 接続確立前は再試行する
      }
    }
    return null;
  };

  const scheduleRetry = () => {
    if (
      disposed ||
      clockModel !== null ||
      retryTimer !== null ||
      activeProbe !== null
    ) {
      return;
    }
    if (options.getSnapshot().connection !== "online") {
      return;
    }
    const delayMs =
      CLOCK_RETRY_BACKOFF_MS[
        Math.min(retryAttempt, CLOCK_RETRY_BACKOFF_MS.length - 1)
      ] ?? 8000;
    retryAttempt += 1;
    retryTimer = setTimeout(() => {
      retryTimer = null;
      if (disposed || clockModel !== null) {
        return;
      }
      const snapshot = options.getSnapshot();
      if (snapshot.connection !== "online") {
        return;
      }
      if (snapshot.phase === "perform") {
        scheduleRetry();
        return;
      }
      void startProbe();
    }, delayMs);
  };

  const runProbe = (isBackgroundRefresh: boolean): Promise<void> => {
    if (disposed) {
      return Promise.resolve();
    }
    if (activeProbe) {
      return activeProbe;
    }
    const task = (async () => {
      const samples: ClockSample[] = [];
      for (let index = 0; index < CLOCK_PROBE_SAMPLE_COUNT; index += 1) {
        // biome-ignore lint/performance/noAwaitInLoops: 標本を順番に取得する
        const sample = await probeOnce(isBackgroundRefresh);
        if (!sample || disposed) {
          return;
        }
        samples.push(sample);
      }
      if (!disposed && canCommitClockModel()) {
        clockGeneration += 1;
        clockModel = buildClockModel(samples, {
          clockModelId: `clock-${clockGeneration}`,
          nowMs: performance.now(),
        });
        retryAttempt = 0;
        clearRetryTimer();
        options.onUpdated?.();
      }
    })().finally(() => {
      activeProbe = null;
      if (!clockModel) {
        clockReady = null;
        scheduleRetry();
      }
    });
    activeProbe = task;
    return task;
  };

  const startProbe = (): Promise<void> => {
    if (disposed) {
      return Promise.resolve();
    }
    if (!clockReady) {
      clearRetryTimer();
      clockReady = runProbe(false);
    }
    return clockReady;
  };

  const refreshTimer = setInterval(() => {
    if (disposed || activeProbe !== null) {
      return;
    }
    const snapshot = options.getSnapshot();
    if (snapshot.connection !== "online") {
      return;
    }
    if (clockModel === null) {
      scheduleRetry();
      return;
    }
    if (isSafeClockRefreshPhase(snapshot.phase)) {
      void runProbe(true);
    }
  }, CLOCK_REFRESH_INTERVAL_MS);

  return {
    dispose: () => {
      disposed = true;
      clearInterval(refreshTimer);
      clearRetryTimer();
      cancelProbeDelay();
    },
    model: () => clockModel,
    onSnapshot: (view) => {
      if (
        !disposed &&
        view.connection === "online" &&
        clockModel === null &&
        activeProbe === null &&
        retryTimer === null
      ) {
        scheduleRetry();
      }
    },
    ready: () => clockReady ?? Promise.resolve(),
    startProbe,
  };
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
  const listeners = new Set<() => void>();
  const notifyListeners = () => {
    for (const listener of [...listeners]) {
      listener();
    }
  };
  let audioFault: string | null = null;
  const audio = createAudioOutput({
    onFault: (fault) => {
      audioFault = fault.code;
      notifyListeners();
    },
  });
  const clockSync = createClockSyncManager({
    clockProbe: () => transport.clockProbe(),
    getSnapshot: () => client.getSnapshot(),
    onUpdated: notifyListeners,
  });
  const hostAudio = createHostAudio(
    audio,
    () =>
      performance.timeOrigin +
      performance.now() +
      (clockSync.model()?.offsetMs ?? 0)
  );
  if (role === "host") {
    void clockSync.startProbe();
  }
  let inputStartClientMs: number | null = null;
  let endReason: BattleEndReason | null = null;
  let lastPhase: string | null = null;
  let audioEnabled = false;
  let ready = false;

  client.subscribe((next) => {
    clockSync.onSnapshot(next);
    if (role === "host") {
      hostAudio.update(next);
    }
    if (next.phase === "perform" && lastPhase !== "perform") {
      inputStartClientMs = performance.timeOrigin + performance.now();
    }
    lastPhase = next.phase;
    notifyListeners();
  });

  const readyParticipantAction = async () => {
    const result = await client.actions.ready();
    if (result.ok) {
      ready = true;
      notifyListeners();
    }
    return result;
  };

  const controller: DebugBattleController = {
    addParticipant: () => false,
    createRoom: () => client.actions.createRoom(),
    dispose: () => {
      clockSync.dispose();
      hostAudio.stop();
      audio.dispose();
      client.dispose();
    },
    enableAudio: async () => {
      if (typeof (globalThis as { window?: unknown }).window !== "undefined") {
        const readiness = await audio.prepare();
        if (readiness !== "ready") {
          return { error: "AUDIO_UNAVAILABLE", ok: false };
        }
        audioFault = null;
      }
      await clockSync.startProbe();
      if (!clockSync.model()) {
        return { error: "AUDIO_UNAVAILABLE", ok: false };
      }
      const result = await client.actions.enableHostAudio();
      if (result.ok) {
        audioEnabled = true;
        notifyListeners();
      }
      return result;
    },
    inputStartClientMs: () => inputStartClientMs,
    joinAll: async () => {
      if (roomCode) {
        const result = await client.actions.joinRoom(roomCode);
        if (result.ok) {
          void clockSync.startProbe();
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
        void clockSync.startProbe();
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
        audioFault: audio.readiness() === "ready" ? null : audioFault,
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
      notifyListeners();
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
      void clockSync.startProbe();
      return joined;
    }
    return result;
  };

  return {
    clockReady: () => clockSync.ready(),
    controller,
    endReason: () => endReason,
    inputStartClientMs: () => {
      const view = client.getSnapshot();
      const currentClock = clockSync.model();
      if (!(currentClock && view.round)) {
        return inputStartClientMs;
      }
      return (
        view.round.inputWindow.startsAtServerMonoMs - currentClock.offsetMs
      );
    },
    joinAs,
    diagnostics: () => {
      const currentClock = clockSync.model();
      return {
        clockOffsetMs: currentClock?.offsetMs ?? null,
        rttMs: currentClock ? currentClock.uncertaintyMs * 2 : null,
        submitDeadlineServerMonoMs:
          client.getSnapshot().timing.phaseEndsAtServerMonoMs,
        syncQuality: currentClock?.quality ?? "unknown",
      };
    },
    joinRoomCode: roomCode,
    prepareAudio: async () => {
      const readiness = await audio.prepare();
      if (readiness === "ready") {
        audioFault = null;
        return true;
      }
      return false;
    },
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
