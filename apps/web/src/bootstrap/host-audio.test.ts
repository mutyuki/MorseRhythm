import type { GameView } from "@morse/application";
import {
  asRoundId,
  createAccompanimentPlan,
  createFixtureClient,
} from "@morse/application";
import type { AudioOutput } from "@morse/browser-runtime";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createHostAudio } from "./host-audio.js";

function view(start = 1500, round = "round-1"): GameView {
  return {
    ...createFixtureClient().getSnapshot(),
    battleId: "battle-1" as GameView["battleId"],
    roundId: asRoundId(round),
    connection: "online",
    phase: "count_in",
    round: {
      accompaniment: createAccompanimentPlan({ bars: 2, countInBeats: 4 }),
      assignment: null,
      bpm: 120,
      completedRounds: 0,
      maxRounds: 20,
      showRhythmDuringInput: true,
      example: {
        frameUnits: 32,
        notes: [{ startUnits: 0, durationUnits: 1 }],
        rests: [],
        reading: "い",
        patternId: "w1",
      },
      inputWindow: {
        startsAtServerMonoMs: (start + 6000) as NonNullable<
          GameView["round"]
        >["inputWindow"]["startsAtServerMonoMs"],
        endsAtServerMonoMs: (start + 10_000) as NonNullable<
          GameView["round"]
        >["inputWindow"]["endsAtServerMonoMs"],
      },
    },
  };
}

function setup() {
  vi.useFakeTimers();
  const audio: AudioOutput = {
    activeNodeCount: () => 0,
    audioTimeSeconds: () => Date.now() / 1000,
    dispose: vi.fn(),
    prepare: async () => "ready",
    readiness: () => "ready",
    schedule: vi.fn(() => ({ ok: true as const })),
    scheduledCount: () => 0,
    scheduleExample: vi.fn(() => ({ ok: true as const })),
    stop: vi.fn(),
  };
  vi.setSystemTime(1000);
  return { audio, host: createHostAudio(audio, () => Date.now()) };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("戦闘を通した拍の予約", () => {
  it("音声準備前の通知を予約済みにせず、準備後に同じ問題を予約する", () => {
    const { audio, host } = setup();
    vi.spyOn(audio, "readiness").mockReturnValueOnce("unavailable");
    host.commit(view(), 1500);
    expect(audio.scheduleExample).not.toHaveBeenCalled();
    host.commit(view(), 1500);
    expect(audio.scheduleExample).toHaveBeenCalledOnce();
    host.stop();
  });
  it("入力・集計・次問でも500ms間隔を保ち、commit再送で二重に鳴らさない", () => {
    const { audio, host } = setup();
    const first = view();
    host.commit(first, 1500);
    host.commit(first, 1500);
    vi.advanceTimersByTime(6500);
    host.update({ ...first, phase: "perform" });
    vi.advanceTimersByTime(4000);
    host.update({ ...first, phase: "collect" });
    vi.advanceTimersByTime(500);
    host.commit(view(13_500, "round-2"), 13_500);
    vi.advanceTimersByTime(8000);
    const { calls } = vi.mocked(audio.schedule).mock;
    const times = calls.map(([, options]) => options.startsAtAudioSeconds);
    expect(times.length).toBeGreaterThan(30);
    expect(new Set(times).size).toBe(times.length);
    for (let index = 1; index < times.length; index += 1) {
      expect((times[index] ?? 0) - (times[index - 1] ?? 0)).toBeCloseTo(0.5);
    }
    expect(calls.slice(0, 9).map(([plan]) => plan.beats[0]?.role)).toEqual([
      "countIn",
      "countIn",
      "countIn",
      "countIn",
      "accent",
      "weak",
      "weak",
      "weak",
      "accent",
    ]);
    const round2CountInRoles = calls
      .filter(
        ([, options]) =>
          options.startsAtAudioSeconds >= 13.49 &&
          options.startsAtAudioSeconds < 15.49
      )
      .map(([plan]) => plan.beats[0]?.role);
    expect(round2CountInRoles).toEqual([
      "countIn",
      "countIn",
      "countIn",
      "countIn",
    ]);
    expect(audio.scheduleExample).toHaveBeenCalledTimes(2);
    expect(
      vi
        .mocked(audio.scheduleExample)
        .mock.calls.map(([, options]) => options.startsAtAudioSeconds)
    ).toEqual([3.5, 15.5]);
    host.stop();
    const count = calls.length;
    vi.advanceTimersByTime(3000);
    expect(audio.schedule).toHaveBeenCalledTimes(count);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("audioOffsetMsクエリでoriginを補正し、範囲外は-300..500msにクランプする", () => {
    vi.stubGlobal("location", { search: "?audioOffsetMs=120" });
    const first = setup();
    first.host.commit(view(), 1500);
    expect(
      vi.mocked(first.audio.scheduleExample).mock.calls[0]?.[1]
        .startsAtAudioSeconds
    ).toBeCloseTo(3.38);
    first.host.stop();

    vi.stubGlobal("location", { search: "?audioOffsetMs=999" });
    const clampedHigh = setup();
    clampedHigh.host.commit(view(), 1500);
    expect(
      vi.mocked(clampedHigh.audio.scheduleExample).mock.calls[0]?.[1]
        .startsAtAudioSeconds
    ).toBeCloseTo(3.0);
    clampedHigh.host.stop();

    vi.stubGlobal("location", { search: "?audioOffsetMs=-999" });
    const clampedLow = setup();
    clampedLow.host.commit(view(), 1500);
    expect(
      vi.mocked(clampedLow.audio.scheduleExample).mock.calls[0]?.[1]
        .startsAtAudioSeconds
    ).toBeCloseTo(3.8);
    clampedLow.host.stop();
  });

  it("0.25秒を超えるドリフトを検知するとaudio.stop()後に再アンカーし、旧先読み拍と二重鳴りしない", () => {
    vi.useFakeTimers();
    let audioDriftSeconds = 0;
    const audio: AudioOutput = {
      activeNodeCount: () => 0,
      audioTimeSeconds: () => Date.now() / 1000 + audioDriftSeconds,
      dispose: vi.fn(),
      prepare: async () => "ready",
      readiness: () => "ready",
      schedule: vi.fn(() => ({ ok: true as const })),
      scheduledCount: () => 0,
      scheduleExample: vi.fn(() => ({ ok: true as const })),
      stop: vi.fn(),
    };
    vi.setSystemTime(1000);
    const host = createHostAudio(audio, () => Date.now());
    host.commit(view(), 1500);
    vi.advanceTimersByTime(1000);
    expect(audio.stop).not.toHaveBeenCalled();

    audioDriftSeconds = 0.4;
    host.commit(view(13_500, "round-2"), 13_500);
    expect(audio.stop).toHaveBeenCalledOnce();
    expect(
      vi.mocked(audio.scheduleExample).mock.calls[1]?.[1].startsAtAudioSeconds
    ).toBeCloseTo(15.9);

    // 再アンカー後のpumpでは新しいorigin上の将来拍だけが500ms間隔で予約される。
    vi.mocked(audio.schedule).mockClear();
    vi.advanceTimersByTime(1500);
    const postReanchorTimes = vi
      .mocked(audio.schedule)
      .mock.calls.map(([, options]) => options.startsAtAudioSeconds);
    expect(postReanchorTimes.length).toBeGreaterThanOrEqual(3);
    expect(postReanchorTimes[0]).toBeGreaterThanOrEqual(2.4);
    for (let index = 1; index < postReanchorTimes.length; index += 1) {
      expect(
        (postReanchorTimes[index] ?? 0) - (postReanchorTimes[index - 1] ?? 0)
      ).toBeCloseTo(0.5);
    }
    host.stop();
  });

  it("pump中の負方向ドリフト再アンカーでもaudio.stop()してから将来拍へ進める", () => {
    vi.useFakeTimers();
    let audioDriftSeconds = 0;
    const audio: AudioOutput = {
      activeNodeCount: () => 0,
      audioTimeSeconds: () => Date.now() / 1000 + audioDriftSeconds,
      dispose: vi.fn(),
      prepare: async () => "ready",
      readiness: () => "ready",
      schedule: vi.fn(() => ({ ok: true as const })),
      scheduledCount: () => 0,
      scheduleExample: vi.fn(() => ({ ok: true as const })),
      stop: vi.fn(),
    };
    vi.setSystemTime(1000);
    const host = createHostAudio(audio, () => Date.now());
    host.commit(view(), 1500);
    vi.advanceTimersByTime(1100);

    // 音声時計が遅れた（負方向ドリフト）状態でpumpが走る。
    vi.mocked(audio.schedule).mockClear();
    audioDriftSeconds = -0.35;
    vi.advanceTimersByTime(25);
    expect(audio.stop).toHaveBeenCalledOnce();

    const rescheduled = vi
      .mocked(audio.schedule)
      .mock.calls.map(([, options]) => options.startsAtAudioSeconds);
    const nowAfterTick = audio.audioTimeSeconds();
    expect(rescheduled.length).toBeGreaterThan(0);
    expect(rescheduled.every((at) => at >= nowAfterTick - 0.001)).toBe(true);
    host.stop();
  });

  it("commit時にaudioがsuspendedならprepare()を起動して自動復帰を促す", () => {
    const { audio, host } = setup();
    const prepareSpy = vi.spyOn(audio, "prepare");
    vi.spyOn(audio, "readiness").mockReturnValueOnce("suspended");

    host.commit(view(), 1500);
    expect(prepareSpy).toHaveBeenCalledOnce();
    expect(audio.scheduleExample).not.toHaveBeenCalled();

    // 復帰後の再commitで同じ問題が予約される。
    host.commit(view(), 1500);
    expect(audio.scheduleExample).toHaveBeenCalledOnce();
    host.stop();
  });

  it("outcome=wonでendedへ遷移したときだけ拍停止後に3音の勝利モチーフを1回鳴らす", () => {
    const { audio, host } = setup();
    host.commit(view(), 1500);
    vi.advanceTimersByTime(1000);

    host.update({ ...view(), outcome: "won", phase: "ended" });
    expect(audio.stop).toHaveBeenCalledOnce();
    expect(audio.scheduleExample).toHaveBeenCalledTimes(2);
    const [, victoryCall] = vi.mocked(audio.scheduleExample).mock.calls;
    expect(victoryCall?.[0]).toHaveLength(3);

    // 同じended状態の再通知では再発音・途中停止しない。
    host.update({ ...view(), outcome: "won", phase: "ended" });
    expect(audio.stop).toHaveBeenCalledOnce();
    expect(audio.scheduleExample).toHaveBeenCalledTimes(2);
    host.stop();
  });

  it("outcome=lostでendedへ遷移しても勝利モチーフは鳴らさない", () => {
    const { audio, host } = setup();
    host.commit(view(), 1500);
    host.update({ ...view(), outcome: "lost", phase: "ended" });
    expect(audio.stop).toHaveBeenCalledOnce();
    expect(audio.scheduleExample).toHaveBeenCalledOnce();
    host.stop();
  });

  it.each(["ended", "lobby", "offline"])(
    "%sで予約を破棄し、再戦は新しい基準から始める",
    (state) => {
      const { audio, host } = setup();
      host.commit(view(), 1500);
      vi.advanceTimersByTime(3000);
      let patch: Partial<GameView>;
      if (state === "ended") {
        patch = { phase: "ended" };
      } else if (state === "lobby") {
        patch = { phase: "lobby" };
      } else {
        patch = { connection: "offline" };
      }
      host.update({
        ...view(),
        ...patch,
      });
      expect(audio.stop).toHaveBeenCalledOnce();
      expect(vi.getTimerCount()).toBe(0);
      host.commit(view(4500), 4500);
      expect(audio.scheduleExample).toHaveBeenCalledTimes(2);
      host.stop();
    }
  );
});
