import type { AttemptAck } from "./ack.ts";

export type AttemptError =
  | "ATTEMPT_CONFLICT"
  | "INVALID_EPOCH"
  | "LATE_ATTEMPT"
  | "STALE_ATTEMPT";

export interface AttemptInput {
  readonly attemptId: string;
  readonly battleId: string;
  readonly epoch: number;
  readonly fingerprint: string;
  readonly receivedAtMs: number;
  readonly revision: number;
  readonly roundId: string;
}

export type AttemptResult =
  | { readonly ack: AttemptAck; readonly ok: true; readonly score?: number }
  | { readonly error: AttemptError; readonly ok: false };

export interface AttemptStoreOptions {
  readonly battleId: string;
  readonly deadlineMs: number;
  readonly epoch: number;
  readonly roundId: string;
}

export interface AttemptStore {
  readonly acceptedCount: () => number;
  readonly acknowledge: (input: AttemptInput) => AttemptResult;
  readonly resolve: () => void;
  readonly scoreOf: (attemptId: string) => number | undefined;
  readonly setScore: (attemptId: string, score: number) => void;
}

interface StoredAttempt {
  readonly ack: AttemptAck;
  readonly fingerprint: string;
  score?: number;
}

/**
 * 提出の重複排除。同じattemptId・同じ内容は同じACKを返し、
 * 内容変更・確定後・旧世代・期限超過は採用しない。
 */
export function createAttemptStore(options: AttemptStoreOptions): AttemptStore {
  const attempts = new Map<string, StoredAttempt>();
  let resolved = false;
  let accepted = 0;

  return {
    acceptedCount: () => accepted,
    acknowledge: (input) => {
      if (input.epoch !== options.epoch) {
        return { error: "INVALID_EPOCH", ok: false };
      }
      if (
        input.battleId !== options.battleId ||
        input.roundId !== options.roundId
      ) {
        return { error: "STALE_ATTEMPT", ok: false };
      }
      if (resolved) {
        return { error: "STALE_ATTEMPT", ok: false };
      }
      const existing = attempts.get(input.attemptId);
      if (existing) {
        if (existing.fingerprint !== input.fingerprint) {
          return { error: "ATTEMPT_CONFLICT", ok: false };
        }
        return {
          ack: { ...existing.ack, status: "duplicate" },
          ok: true,
          ...(existing.score === undefined ? {} : { score: existing.score }),
        };
      }
      if (input.receivedAtMs > options.deadlineMs) {
        return { error: "LATE_ATTEMPT", ok: false };
      }
      const ack: AttemptAck = {
        attemptId: input.attemptId,
        receivedRevision: input.revision,
        status: "accepted",
      };
      attempts.set(input.attemptId, { ack, fingerprint: input.fingerprint });
      accepted += 1;
      return { ack, ok: true };
    },
    resolve: () => {
      resolved = true;
    },
    scoreOf: (attemptId) => attempts.get(attemptId)?.score,
    setScore: (attemptId, score) => {
      const existing = attempts.get(attemptId);
      if (existing) {
        existing.score = score;
      }
    },
  };
}
