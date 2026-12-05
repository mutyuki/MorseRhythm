import { describe, expect, it } from "vitest";

import { createDebugBattle } from "../../apps/web/src/bootstrap/debug-battle.js";

describe("仮UIの模擬対戦（実GameClient経由）", () => {
  it("模擬2人で1ラウンドを進め、HPが平均ダメージだけ減る", async () => {
    const battle = createDebugBattle();
    battle.addParticipant();
    battle.addParticipant();
    await battle.createRoom();
    await battle.joinAll();
    await battle.readyAll();
    await battle.enableAudio();
    expect(await battle.start()).toEqual({ ok: true });

    await battle.submitPerfect(0);
    await battle.submitEmpty(1);

    expect(battle.status().host.boss.hp).toBe(950);
    expect(battle.status().host.players.map((player) => player.score)).toEqual([
      100, 0,
    ]);
    battle.dispose();
  });

  it("10人全員満点で10ラウンド進めるとHP0で勝利し、11問目が出ない", async () => {
    const battle = createDebugBattle();
    expect(await battle.runPerfectBattle(10, 10)).toEqual({ ok: true });

    const status = battle.status();
    expect(status.participants).toHaveLength(10);
    expect(status.host.boss.hp).toBe(0);
    expect(status.host.phase).toBe("ended");
    expect(status.host.round?.completedRounds).toBe(10);
    expect(status.host.round?.maxRounds).toBe(20);
    battle.dispose();
  });

  it("開始条件の不足理由が3種類返り、成立後は1回だけ開始する", async () => {
    const battle = createDebugBattle();
    await battle.createRoom();

    expect(await battle.start()).toEqual({
      error: "NOT_ENOUGH_PLAYERS",
      ok: false,
    });

    battle.addParticipant();
    await battle.joinAll();
    expect(await battle.start()).toEqual({ error: "NOT_READY", ok: false });

    await battle.readyAll();
    expect(await battle.start()).toEqual({
      error: "AUDIO_UNAVAILABLE",
      ok: false,
    });
    expect(battle.status().host.phase).toBe("lobby");
    expect(battle.status().host.boss.hp).toBe(1000);

    await battle.enableAudio();
    expect(await battle.start()).toEqual({ ok: true });
    expect(await battle.start()).toEqual({
      error: "INVALID_PHASE",
      ok: false,
    });
    battle.dispose();
  });

  it("開始後に ready した3人目は次問参加待ちになり、次の問題から加わる", async () => {
    const battle = createDebugBattle();
    battle.addParticipant();
    battle.addParticipant();
    await battle.createRoom();
    await battle.joinAll();
    await battle.readyAll();
    await battle.enableAudio();
    await battle.start();

    battle.addParticipant();
    await battle.joinAll();
    await battle.readyParticipant(2);

    let third = battle.status().participants.at(2);
    expect(third?.pendingNextRound).toBe(true);
    expect(third?.view.players[0]?.includedInRound).toBe(false);

    await battle.submitAllPerfect();

    third = battle.status().participants.at(2);
    expect(third?.pendingNextRound).toBe(false);
    expect(third?.view.players[0]?.includedInRound).toBe(true);
    expect(third?.view.round?.assignment).not.toBeNull();
    battle.dispose();
  });
});
