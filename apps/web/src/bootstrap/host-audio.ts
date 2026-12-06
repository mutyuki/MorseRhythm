import type { GameView } from "@morse/application";
import type { AudioOutput } from "@morse/browser-runtime";

/** 戦闘全体で一つの拍時計を使う。描画やラウンド更新で拍を再起動しない。 */
export function createHostAudio(audio: AudioOutput, serverNow: () => number) {
  let timer: ReturnType<typeof setInterval> | null = null;
  let origin: { audioSeconds: number; serverMs: number } | null = null;
  const scheduledRounds = new Set<string>();

  const stop = () => {
    if (timer !== null) {
      clearInterval(timer);
    }
    timer = null;
    origin = null;
    scheduledRounds.clear();
    audio.stop();
  };

  return {
    stop,
    update: (view: GameView) => {
      if (view.phase === "ended" || view.connection !== "online") {
        stop();
      }
    },
    commit: (view: GameView, startsAtServerMs: number) => {
      const { round } = view;
      if (
        !(round?.example && view.roundId) ||
        view.phase === "ended" ||
        audio.readiness() !== "ready"
      ) {
        return;
      }
      const key = `${view.battleId}:${view.epoch}:${view.roundId}`;
      if (scheduledRounds.has(key)) {
        return;
      }
      scheduledRounds.add(key);

      if (!origin) {
        origin = {
          audioSeconds:
            audio.audioTimeSeconds() + (startsAtServerMs - serverNow()) / 1000,
          serverMs: startsAtServerMs,
        };
        const anchor = origin.audioSeconds;
        const beatSeconds = 60 / round.bpm;
        let beat = 0;
        const pump = () => {
          const now = audio.audioTimeSeconds();
          // 遅延時に過去の拍をまとめて鳴らさず、元の拍位置から再開する。
          beat = Math.max(beat, Math.ceil((now - anchor) / beatSeconds));
          while (anchor + beat * beatSeconds < now + 0.2) {
            audio.schedule(
              {
                ...round.accompaniment,
                bars: 1,
                beats: [
                  { atUnits: 0, role: beat % 4 === 0 ? "accent" : "weak" },
                ],
              },
              {
                bpm: round.bpm,
                startsAtAudioSeconds: anchor + beat * beatSeconds,
              }
            );
            beat += 1;
          }
        };
        pump();
        timer = setInterval(pump, 25);
      }

      // 伴奏とお手本を同じ音声時計へ予約し、通知到着時刻でずらさない。
      const exampleStartsAtServerMs =
        round.inputWindow.startsAtServerMonoMs -
        (round.example.frameUnits * 60_000) / round.bpm / 4;
      audio.scheduleExample(round.example.notes, {
        bpm: round.bpm,
        startsAtAudioSeconds:
          origin.audioSeconds +
          (exampleStartsAtServerMs - origin.serverMs) / 1000,
      });
    },
  };
}
