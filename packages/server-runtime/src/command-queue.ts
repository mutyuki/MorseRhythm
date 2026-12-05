export interface CommandQueue<T> {
  readonly drain: (handler: (command: T) => void) => void;
  readonly enqueue: (command: T) => void;
  readonly pending: () => number;
}

/**
 * 部屋ごとの単一処理列。enqueue した順に同期実行し、
 * 処理中に追加されたコマンドも同じ drain で順番に扱う。
 */
export function createCommandQueue<T>(): CommandQueue<T> {
  const queue: T[] = [];
  let draining = false;

  return {
    drain: (handler) => {
      if (draining) {
        return;
      }
      draining = true;
      try {
        while (queue.length > 0) {
          const command = queue.shift() as T;
          handler(command);
        }
      } finally {
        draining = false;
      }
    },
    enqueue: (command) => {
      queue.push(command);
    },
    pending: () => queue.length,
  };
}
