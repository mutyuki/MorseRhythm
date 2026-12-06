import type { GameView } from "@morse/application";
import type { AudioOutput } from "@morse/browser-runtime";

const DRIFT_REANCHOR_SECONDS = 0.25;
const LOOKAHEAD_SECONDS = 0.45;
const BOUNDARY_EPSILON_SECONDS = 0.001;
const MIN_AUDIO_OFFSET_MS = -300;
const MAX_AUDIO_OFFSET_MS = 500;
const VICTORY_MOTIF_BPM = 180;
const VICTORY_MOTIF_LEAD_SECONDS = 0.04;
const VICTORY_MOTIF_NOTES = [
  { durationUnits: 1, startUnits: 0 },
  { durationUnits: 1, startUnits: 2 },
  { durationUnits: 3, startUnits: 4 },
] as const;

type BeatRole = "accent" | "countIn" | "weak";

interface ActiveRoundTiming {
  readonly countInStart: number;
  readonly exampleStart: number;
  readonly performStart: number;
}

function readAudioOffsetSeconds(): number {
  const scope = globalThis as {
    readonly location?: { readonly search?: string };
  };
  if (typeof scope.location === "undefined" || !scope.location.search) {
    return 0;
  }
  const raw = new URLSearchParams(scope.location.search).get("audioOffsetMs");
  if (raw === null || raw.trim() === "") {
    return 0;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) {
    return 0;
  }
  const clamped = Math.min(
    MAX_AUDIO_OFFSET_MS,
    Math.max(MIN_AUDIO_OFFSET_MS, parsed)
  );
  return clamped / 1000;
}

function isBarDownbeat(beatIndex: number): boolean {
  return ((beatIndex % 4) + 4) % 4 === 0;
}

function resolveBeatRole(
  beat: number,
  beatTime: number,
  beatSeconds: number,
  activeRound: ActiveRoundTiming | null
): BeatRole {
  if (activeRound) {
    if (
      beatTime >= activeRound.countInStart - BOUNDARY_EPSILON_SECONDS &&
      beatTime < activeRound.exampleStart - BOUNDARY_EPSILON_SECONDS
    ) {
      return "countIn";
    }
    if (beatTime >= activeRound.performStart - BOUNDARY_EPSILON_SECONDS) {
      const performBeat = Math.round(
        (beatTime - activeRound.performStart) / beatSeconds
      );
      return isBarDownbeat(performBeat) ? "accent" : "weak";
    }
    if (beatTime >= activeRound.exampleStart - BOUNDARY_EPSILON_SECONDS) {
      const exampleBeat = Math.round(
        (beatTime - activeRound.exampleStart) / beatSeconds
      );
      return isBarDownbeat(exampleBeat) ? "accent" : "weak";
    }
  }
  return isBarDownbeat(beat) ? "accent" : "weak";
}

/** 戦闘全体で一つの拍時計を使う。描画やラウンド更新で拍を再起動しない。 */
export function createHostAudio(audio: AudioOutput, serverNow: () => number) {
  let timer: ReturnType<typeof setInterval> | null = null;
  let origin: { audioSeconds: number; serverMs: number } | null = null;
  let activeRound: ActiveRoundTiming | null = null;
  let lastPhase: GameView["phase"] | null = null;
  let beat = 0;
  let beatSeconds = 0;
  const scheduledRounds = new Set<string>();

  const stop = () => {
    if (timer !== null) {
      clearInterval(timer);
    }
    timer = null;
    origin = null;
    activeRound = null;
    beat = 0;
    beatSeconds = 0;
    scheduledRounds.clear();
    audio.stop();
  };

  const reanchorIfDrifted = () => {
    if (!origin) {
      return;
    }
    const now = audio.audioTimeSeconds();
    const expectedOriginAudio =
      now + (origin.serverMs - serverNow()) / 1000 - readAudioOffsetSeconds();
    const drift = expectedOriginAudio - origin.audioSeconds;
    if (Math.abs(drift) > DRIFT_REANCHOR_SECONDS) {
      audio.stop();
      origin = {
        audioSeconds: expectedOriginAudio,
        serverMs: origin.serverMs,
      };
      if (activeRound) {
        activeRound = {
          countInStart: activeRound.countInStart + drift,
          exampleStart: activeRound.exampleStart + drift,
          performStart: activeRound.performStart + drift,
        };
      }
      if (beatSeconds > 0) {
        beat = Math.max(
          0,
          Math.ceil((now - origin.audioSeconds) / beatSeconds)
        );
      }
    }
  };

  return {
    stop,
    update: (view: GameView) => {
      const wasEnded = lastPhase === "ended";
      lastPhase = view.phase;
      if (view.phase === "lobby" || view.connection !== "online") {
        stop();
        return;
      }
      if (view.phase === "ended") {
        if (!wasEnded || timer !== null || origin !== null) {
          stop();
        }
        if (
          !wasEnded &&
          view.outcome === "won" &&
          audio.readiness() === "ready"
        ) {
          audio.scheduleExample(VICTORY_MOTIF_NOTES, {
            bpm: VICTORY_MOTIF_BPM,
            startsAtAudioSeconds:
              audio.audioTimeSeconds() + VICTORY_MOTIF_LEAD_SECONDS,
          });
        }
      }
    },
    commit: (view: GameView, startsAtServerMs: number) => {
      const { round } = view;
      if (
        !(round?.example && view.roundId) ||
        view.phase === "lobby" ||
        view.phase === "ended"
      ) {
        return;
      }
      if (audio.readiness() !== "ready") {
        void audio.prepare().catch(() => undefined);
        return;
      }
      const key = `${view.battleId}:${view.epoch}:${view.roundId}`;
      if (scheduledRounds.has(key)) {
        return;
      }
      scheduledRounds.add(key);
      lastPhase = view.phase;

      const isNewOrigin = !origin;
      if (origin) {
        reanchorIfDrifted();
      } else {
        origin = {
          audioSeconds:
            audio.audioTimeSeconds() +
            (startsAtServerMs - serverNow()) / 1000 -
            readAudioOffsetSeconds(),
          serverMs: startsAtServerMs,
        };
      }

      const exampleStartsAtServerMs =
        round.inputWindow.startsAtServerMonoMs -
        (round.example.frameUnits * 60_000) / round.bpm / 4;
      const performStartsAtServerMs = round.inputWindow.startsAtServerMonoMs;
      activeRound = {
        countInStart:
          origin.audioSeconds + (startsAtServerMs - origin.serverMs) / 1000,
        exampleStart:
          origin.audioSeconds +
          (exampleStartsAtServerMs - origin.serverMs) / 1000,
        performStart:
          origin.audioSeconds +
          (performStartsAtServerMs - origin.serverMs) / 1000,
      };

      if (isNewOrigin) {
        beatSeconds = 60 / round.bpm;
        beat = 0;
        const pump = () => {
          reanchorIfDrifted();
          if (!origin) {
            return;
          }
          const anchor = origin.audioSeconds;
          const now = audio.audioTimeSeconds();
          // 遅延時に過去の拍をまとめて鳴らさず、元の拍位置から再開する。
          beat = Math.max(beat, Math.ceil((now - anchor) / beatSeconds));
          while (anchor + beat * beatSeconds < now + LOOKAHEAD_SECONDS) {
            const beatTime = anchor + beat * beatSeconds;
            const role = resolveBeatRole(
              beat,
              beatTime,
              beatSeconds,
              activeRound
            );
            const scheduled = audio.schedule(
              {
                ...round.accompaniment,
                bars: 1,
                beats: [{ atUnits: 0, role }],
              },
              {
                bpm: round.bpm,
                startsAtAudioSeconds: beatTime,
              }
            );
            if (!scheduled.ok) {
              break;
            }
            beat += 1;
          }
        };
        pump();
        timer = setInterval(pump, 25);
      }

      // 伴奏とお手本を同じ音声時計へ予約し、通知到着時刻でずらさない。
      audio.scheduleExample(round.example.notes, {
        bpm: round.bpm,
        startsAtAudioSeconds: activeRound.exampleStart,
      });
    },
  };
}
