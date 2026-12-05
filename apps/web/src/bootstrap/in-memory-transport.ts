import type { RoomEngine, TransportPort } from "@morse/application";

/** 開発用インメモリTransport。エンジンへ直接つなぐがメッセージ契約は同じ。 */
export function createInMemoryTransport(
  engine: RoomEngine,
  sessionId: string
): TransportPort {
  return engine.connect(sessionId);
}
