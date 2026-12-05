import { expectTypeOf } from "vitest";
import type {
  ActionErrorCode,
  ActionResult,
  BattleEndReason,
  DiagnosticsView,
  GameActions,
  GameClient,
  GameView,
  PresentationEvent,
  RoundView,
  TimingView,
} from "../../packages/application/src/index.js";
import type {
  AccompanimentPlan,
  AudioSeconds,
  ClientMonoMs,
  OffsetMs,
  ServerMonoMs,
} from "../../packages/domain/src/index.js";
import {
  asAudioSeconds,
  asClientMonoMs,
  asServerMonoMs,
} from "../../packages/domain/src/index.js";

// GameView に any が混ざらない。
expectTypeOf<GameView>().not.toBeAny();
expectTypeOf<GameView["role"]>().toEqualTypeOf<"host" | "participant">();
expectTypeOf<GameView["isTestFixture"]>().toEqualTypeOf<boolean>();
expectTypeOf<GameView["roomCode"]>().toEqualTypeOf<string | null>();
expectTypeOf<GameView["players"][number]["displayName"]>().toEqualTypeOf<
  string | null
>();
expectTypeOf<GameView["round"]>().toEqualTypeOf<RoundView | null>();
expectTypeOf<GameClient["getSnapshot"]>().returns.toEqualTypeOf<
  Readonly<GameView>
>();

// 時刻は単位ごとの別フィールドで、取り違えは型エラーになる。
expectTypeOf<TimingView["nowServerMonoMs"]>().toEqualTypeOf<ServerMonoMs>();
expectTypeOf<
  DiagnosticsView["clockOffsetMs"]
>().toEqualTypeOf<OffsetMs | null>();

const clientMs = asClientMonoMs(0);
const audioSeconds = asAudioSeconds(0);

// @ts-expect-error audioSeconds を clientMonoMs へ代入できない
const mixedClient: ClientMonoMs = audioSeconds;
void mixedClient;

// @ts-expect-error clientMonoMs を audioSeconds へ代入できない
const mixedAudio: AudioSeconds = clientMs;
void mixedAudio;

// 伴奏計画は拍グリッドと基準時刻だけを持ち、音源情報を持たない。
expectTypeOf<AccompanimentPlan>().not.toHaveProperty("waveform");
expectTypeOf<AccompanimentPlan>().not.toHaveProperty("soundPath");
expectTypeOf<AccompanimentPlan>().not.toHaveProperty("volume");
expectTypeOf<AccompanimentPlan>().not.toHaveProperty("timbre");

const basePlan: AccompanimentPlan = {
  bars: 2,
  timeSignature: { beatsPerBar: 4, beatUnit: 4 },
  beats: [],
  startsAtServerMonoMs: asServerMonoMs(0),
};
void basePlan;

// @ts-expect-error 音源情報（波形）は論理層の型へ足せない
const planWithWaveform: AccompanimentPlan = { ...basePlan, waveform: "sine" };
void planWithWaveform;

const planWithSoundPath: AccompanimentPlan = {
  ...basePlan,
  // @ts-expect-error 音源パスは論理層の型へ足せない
  soundPath: "/sounds/click.wav",
};
void planWithSoundPath;

// GameActions は contracts.md 1節の8操作と press/release/cancelInput。
expectTypeOf<keyof GameActions>().toEqualTypeOf<
  | "createRoom"
  | "joinRoom"
  | "ready"
  | "startBattle"
  | "acknowledgeResult"
  | "leaveRoom"
  | "enableHostAudio"
  | "press"
  | "release"
  | "cancelInput"
  | "submitAttempt"
>();

// BattleEnded の理由は2値だけ。
expectTypeOf<BattleEndReason>().toEqualTypeOf<
  "all_players_disconnected" | "host_disconnected"
>();
type BattleEndedEvent = Extract<PresentationEvent, { type: "battle_ended" }>;
expectTypeOf<BattleEndedEvent["reason"]>().toEqualTypeOf<BattleEndReason>();

// @ts-expect-error 未知の終了理由は追加できない
const unknownReason: BattleEndReason = "timeout";
void unknownReason;

// ActionResult はコードだけを返し、表示文言を持たない。
expectTypeOf<"ROOM_FULL">().toExtend<ActionErrorCode>();
const failure: ActionResult = { ok: false, error: "ROOM_FULL" };
void failure;

const failureWithMessage: ActionResult = {
  ok: false,
  error: "ROOM_FULL",
  // @ts-expect-error 表示文言はUI側で組み立てる
  message: "部屋が満員です",
};
void failureWithMessage;
