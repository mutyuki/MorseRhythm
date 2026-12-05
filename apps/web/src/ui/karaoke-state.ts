/** 読みのカラオケ状態。入力開始で読み、音の開始で各符号をhitへ変え、戻さない。 */
export interface KaraokeState {
  readonly active: boolean;
  readonly activeNotes: number;
}

export function startKaraoke(): KaraokeState {
  return { active: true, activeNotes: 0 };
}

export function advanceKaraoke(
  state: KaraokeState,
  startedNotes: number,
  totalNotes: number
): KaraokeState {
  if (!state.active) {
    return state;
  }
  return {
    active: true,
    activeNotes: Math.max(
      state.activeNotes,
      Math.min(totalNotes, Math.max(0, startedNotes))
    ),
  };
}

export function resetKaraoke(): KaraokeState {
  return { active: false, activeNotes: 0 };
}
