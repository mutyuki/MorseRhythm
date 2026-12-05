const SMALL = "ァィゥェォッャュョヮヵヶ";
const LARGE = "アイウエオツヤユヨワカケ";

/**
 * 読みをJARL和文モールスの文字へ正規化する。
 *
 * NFKC→NFDで濁点・半濁点を独立文字にし、ひらがなはカタカナへ、
 * 小書きは大書きへ統一する。未対応文字はそのまま残し、符号化側で拒否する。
 */
export function normalizeReading(reading: string): string {
  return Array.from(reading.normalize("NFKC").normalize("NFD"), (character) => {
    const code = character.charCodeAt(0);
    const kana =
      code >= 0x30_41 && code <= 0x30_96
        ? String.fromCharCode(code + 0x60)
        : character;
    const smallIndex = SMALL.indexOf(kana);
    return smallIndex < 0 ? kana : LARGE[smallIndex];
  }).join("");
}
