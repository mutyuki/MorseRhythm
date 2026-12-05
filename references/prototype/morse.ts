export type Difficulty = "easy" | "normal" | "hard";
export type Mark = "dot" | "dash";
export interface Note {
  character: number;
  duration: number;
  mark: Mark;
  start: number;
}
export interface Pattern {
  frameUnits: number;
  kana: string;
  notes: Note[];
  units: number;
}
export interface Word {
  difficulty: Difficulty;
  id: string;
  reading: string;
  text: string;
}

export const BPM = 120;
export const UNIT_SECONDS = 60 / BPM / 4;
export const BEAT_UNITS = 4;
export const BAR_UNITS = 16;

// JARL 和文モールス符号表。濁点・半濁点も独立した文字として送る。
export const WABUN: Readonly<Record<string, string>> = {
  ア: "--.--",
  イ: ".-",
  ウ: "..-",
  エ: "-.---",
  オ: ".-...",
  カ: ".-..",
  キ: "-.-..",
  ク: "...-",
  ケ: "-.--",
  コ: "----",
  サ: "-.-.-",
  シ: "--.-.",
  ス: "---.-",
  セ: ".---.",
  ソ: "---.",
  タ: "-.",
  チ: "..-.",
  ツ: ".--.",
  テ: ".-.--",
  ト: "..-..",
  ナ: ".-.",
  ニ: "-.-.",
  ヌ: "....",
  ネ: "--.-",
  ノ: "..--",
  ハ: "-...",
  ヒ: "--..-",
  フ: "--..",
  ヘ: ".",
  ホ: "-..",
  マ: "-..-",
  ミ: "..-.-",
  ム: "-",
  メ: "-...-",
  モ: "-..-.",
  ヤ: ".--",
  ユ: "-..--",
  ヨ: "--",
  ラ: "...",
  リ: "--.",
  ル: "-.--.",
  レ: "---",
  ロ: ".-.-",
  ワ: "-.-",
  ヰ: ".-..-",
  ヱ: ".--..",
  ヲ: ".---",
  ン: ".-.-.",
  "\u3099": "..",
  "\u309a": "..--.",
  ー: ".--.-",
};
const SMALL = "ァィゥェォッャュョヮヵヶ";
const LARGE = "アイウエオツヤユヨワカケ";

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

export function createPattern(reading: string): Pattern {
  const kana = normalizeReading(reading);
  if (!kana) {
    throw new Error("読みが空です。");
  }
  const notes: Note[] = [];
  let cursor = 0;
  Array.from(kana).forEach((character, characterIndex) => {
    const code = WABUN[character];
    if (!code) {
      throw new Error(`対応していない読み: ${character}`);
    }
    if (characterIndex > 0) {
      cursor += 3;
    }
    Array.from(code).forEach((symbol, symbolIndex) => {
      if (symbolIndex > 0) {
        cursor += 1;
      }
      const duration = symbol === "." ? 1 : 3;
      notes.push({
        start: cursor,
        duration,
        mark: symbol === "." ? "dot" : "dash",
        character: characterIndex,
      });
      cursor += duration;
    });
  });
  return {
    kana,
    notes,
    units: cursor,
    frameUnits: Math.max(32, Math.ceil(cursor / BAR_UNITS) * BAR_UNITS),
  };
}

export function pickWords(
  words: readonly Word[],
  difficulty: Difficulty,
  random = Math.random
): Word[] {
  const pool = words.filter((word) => word.difficulty === difficulty);
  if (pool.length < 5) {
    throw new Error("出題できる単語が足りません。");
  }
  for (let index = pool.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [pool[index], pool[other]] = [pool[other], pool[index]];
  }
  return pool.slice(0, 5);
}
