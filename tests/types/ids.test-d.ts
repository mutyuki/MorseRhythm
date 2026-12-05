import { expectTypeOf } from "vitest";
import type {
  BattleId,
  PlayerId,
  RoomId,
} from "../../packages/domain/src/index.js";
import {
  asBattleId,
  asPlayerId,
  asRoomId,
} from "../../packages/domain/src/index.js";

const roomId = asRoomId("room-1");
const battleId = asBattleId("battle-1");
const playerId = asPlayerId("player-1");

expectTypeOf(roomId).toEqualTypeOf<RoomId>();
expectTypeOf(battleId).toEqualTypeOf<BattleId>();
expectTypeOf(playerId).toEqualTypeOf<PlayerId>();

// ブランドのない文字列をそのままIDとして扱わない。
// @ts-expect-error 生の string は RoomId へ代入できない
const rawRoom: RoomId = "room-1";
void rawRoom;

// ID種別を取り違えない。
// @ts-expect-error RoomId を BattleId へ代入できない
const mixedBattle: BattleId = roomId;
void mixedBattle;

expectTypeOf<RoomId>().not.toEqualTypeOf<BattleId>();
