export interface SeatPlayer {
  readonly avatarCoreShape?: "square" | "triangle" | "circle";
  readonly avatarShape: "square" | "triangle" | "circle";
  readonly connection: "offline" | "connecting" | "online" | "reconnecting";
  readonly displayName: string | null;
  readonly includedInRound: boolean;
  readonly pendingNextRound: boolean;
  readonly playerId: string;
  readonly score?: number | null;
  readonly submission?: string;
}

export type SeatStatus = "disconnected" | "pending" | "excluded" | "normal";

/** 切断 > 次問から > 今回対象外 > 通常 の優先順。 */
export function seatStatus(player: SeatPlayer): SeatStatus {
  if (player.connection !== "online") {
    return "disconnected";
  }
  if (player.pendingNextRound) {
    return "pending";
  }
  if (!player.includedInRound) {
    return "excluded";
  }
  return "normal";
}

export function seatLabel(player: SeatPlayer): string {
  const status = seatStatus(player);
  if (status === "disconnected") {
    return "切断";
  }
  if (status === "pending") {
    return "次問から";
  }
  if (status === "excluded") {
    return "今回対象外";
  }
  return "";
}

/** 12文字を超える名前は省略する。同じ名前が並ぶときは末尾4文字を添える。 */
export function displayNameOf(
  player: SeatPlayer,
  all: readonly SeatPlayer[]
): string {
  const raw = player.displayName ?? player.playerId;
  const characters = [...raw];
  const shortened =
    characters.length > 12 ? `${characters.slice(0, 12).join("")}…` : raw;
  const duplicates = all.filter(
    (candidate) => candidate.displayName === player.displayName
  );
  return duplicates.length > 1
    ? `${shortened}（${player.playerId.slice(-4)}）`
    : shortened;
}
