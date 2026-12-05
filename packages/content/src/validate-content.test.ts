import { describe, expect, it } from "vitest";
import { validateWordsContent } from "./validate-content.js";
import { WORDS_V1_FILE } from "./words.js";

interface MutableWordsFile {
  contentVersion: string;
  words: Array<{
    difficulty: string;
    frameUnits: number;
    id: string;
    morse: string;
    notes: number;
    reading: string;
    text: string;
    units: number;
  }>;
}

function cloneFile(): MutableWordsFile {
  return JSON.parse(JSON.stringify(WORDS_V1_FILE)) as MutableWordsFile;
}

describe("words.v1 の内容検証", () => {
  it("units を1語だけ変えると CONTENT_MISMATCH でIDを返す", () => {
    const file = cloneFile();
    const word = file.words.at(0);
    if (word) {
      word.units += 1;
    }

    const result = validateWordsContent(file);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors).toContainEqual({
        code: "CONTENT_MISMATCH",
        id: "w001",
        path: "units",
      });
    }
  });

  it("空読み・ID重複・読み重複をID付きで拒否する", () => {
    const empty = cloneFile();
    const emptyTarget = empty.words.at(9);
    if (emptyTarget) {
      emptyTarget.reading = "";
    }

    const duplicateId = cloneFile();
    const idTarget = duplicateId.words.at(1);
    if (idTarget) {
      idTarget.id = "w001";
    }

    const duplicateReading = cloneFile();
    const readingTarget = duplicateReading.words.at(1);
    const readingSource = duplicateReading.words.at(0);
    if (readingTarget && readingSource) {
      readingTarget.reading = readingSource.reading;
    }

    const emptyResult = validateWordsContent(empty);
    const idResult = validateWordsContent(duplicateId);
    const readingResult = validateWordsContent(duplicateReading);

    expect(emptyResult.ok).toBe(false);
    if (!emptyResult.ok) {
      expect(emptyResult.errors).toContainEqual({
        code: "CONTENT_MISMATCH",
        id: "w010",
        path: "reading",
      });
    }

    expect(idResult.ok).toBe(false);
    if (!idResult.ok) {
      expect(
        idResult.errors.some(
          (error) => error.code === "CONTENT_MISMATCH" && error.path === "id"
        )
      ).toBe(true);
    }

    expect(readingResult.ok).toBe(false);
    if (!readingResult.ok) {
      expect(
        readingResult.errors.some(
          (error) =>
            error.code === "CONTENT_MISMATCH" && error.path === "reading"
        )
      ).toBe(true);
    }
  });

  it("枠と難易度の不一致をID付きで拒否する", () => {
    const file = cloneFile();
    const word = file.words.at(0);
    if (word) {
      word.frameUnits = 48;
    }

    const result = validateWordsContent(file);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(
        result.errors.some(
          (error) => error.code === "CONTENT_MISMATCH" && error.id === "w001"
        )
      ).toBe(true);
    }
  });

  it("語数と contentVersion の不一致を拒否する", () => {
    const shortFile = cloneFile();
    shortFile.words = shortFile.words.slice(0, 199);

    const wrongVersion = cloneFile();
    wrongVersion.contentVersion = "words.v2";

    const shortResult = validateWordsContent(shortFile);
    const versionResult = validateWordsContent(wrongVersion);

    expect(shortResult.ok).toBe(false);
    expect(versionResult.ok).toBe(false);
    if (!shortResult.ok) {
      expect(shortResult.errors).toContainEqual({
        code: "CONTENT_MISMATCH",
        path: "words",
      });
    }
    if (!versionResult.ok) {
      expect(versionResult.errors).toContainEqual({
        code: "CONTENT_MISMATCH",
        path: "contentVersion",
      });
    }
  });
});
