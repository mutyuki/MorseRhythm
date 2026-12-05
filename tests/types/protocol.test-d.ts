import { expectTypeOf } from "vitest";

import type {
  BattleEndedMessage,
  PROTOCOL_MESSAGE_TYPES,
  ProtocolAccompanimentPlan,
  ProtocolMessage,
  ProtocolMessageType,
  SubmitAttemptMessage,
} from "../../packages/protocol/src/index.js";

expectTypeOf<ProtocolMessage["type"]>().toEqualTypeOf<ProtocolMessageType>();
expectTypeOf<ProtocolMessageType>().toEqualTypeOf<
  (typeof PROTOCOL_MESSAGE_TYPES)[number]
>();

expectTypeOf<SubmitAttemptMessage>().not.toHaveProperty("score");
// @ts-expect-error 得点はクライアントから送れない
const withScore: SubmitAttemptMessage = { score: 100 };
void withScore;

expectTypeOf<ProtocolAccompanimentPlan>().not.toHaveProperty("waveform");
expectTypeOf<ProtocolAccompanimentPlan>().not.toHaveProperty("soundPath");
expectTypeOf<ProtocolAccompanimentPlan>().not.toHaveProperty("volume");
expectTypeOf<ProtocolAccompanimentPlan>().not.toHaveProperty("soundMap");

expectTypeOf<BattleEndedMessage["reason"]>().toEqualTypeOf<
  "all_players_disconnected" | "host_disconnected"
>();
// @ts-expect-error 未知の終了理由は許さない
const reason: BattleEndedMessage["reason"] = "timeout";
void reason;
