import { once } from "node:events";

import { serve } from "@hono/node-server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { WebSocketServer } from "ws";

import { connectRealClient } from "../../../web/src/bootstrap/real-client.ts";
import { createApp } from "../http/app.ts";
import { createTicketRoutes } from "../http/routes/tickets.ts";
import { createConnectionAuth } from "./connection-auth.ts";
import { createRoomRegistry } from "./room-registry.ts";
import { createRoomService } from "./room-route.ts";

let server: ReturnType<typeof serve>;
let origin = "";
const registry = createRoomRegistry();

beforeAll(async () => {
  // Nodeには音声デバイスがないため、実通信試験ではWeb Audio境界を置き換える。
  vi.stubGlobal(
    "AudioContext",
    class {
      state = "running";
      currentTime = 0;
      destination = {};
      resume = () => {
        this.state = "running";
        return Promise.resolve();
      };
      close = () => {
        this.state = "closed";
        return Promise.resolve();
      };
      createGain = () => {
        void this;
        return {
          connect: () => undefined,
          disconnect: () => undefined,
          gain: {
            setValueAtTime: () => undefined,
            exponentialRampToValueAtTime: () => undefined,
          },
        };
      };
      createOscillator = () => {
        void this;
        return {
          connect: () => undefined,
          disconnect: () => undefined,
          start: () => undefined,
          stop: () => undefined,
          frequency: {
            setValueAtTime: () => undefined,
            exponentialRampToValueAtTime: () => undefined,
          },
        };
      };
    }
  );
  const auth = createConnectionAuth(registry);
  const service = createRoomService(registry);
  const app = createApp({
    api: createTicketRoutes(registry),
    ports: auth,
    websocket: { handlers: service.handlers },
    webDistPath: "/nonexistent-dir",
  });
  const wss = new WebSocketServer({ maxPayload: 64 * 1024, noServer: true });
  server = serve({
    fetch: app.fetch,
    hostname: "127.0.0.1",
    port: 0,
    websocket: {
      server: wss,
    } as unknown as NonNullable<Parameters<typeof serve>[0]["websocket"]>,
  });
  await once(server, "listening");
  const address = server.address();
  if (typeof address !== "object" || address === null) {
    throw new Error("port");
  }
  origin = `http://127.0.0.1:${address.port}`;
  tick = setInterval(() => {
    for (const room of registry.listRooms()) {
      room.engine.advance(Date.now());
    }
  }, 50);
});

let tick: ReturnType<typeof setInterval>;

afterAll(() => {
  vi.unstubAllGlobals();
  clearInterval(tick);
  server.close();
});

async function waitFor(
  predicate: () => boolean,
  timeoutMs = 12_000
): Promise<void> {
  const started = Date.now();
  while (!predicate()) {
    if (Date.now() - started > timeoutMs) {
      throw new Error("timeout");
    }
    // biome-ignore lint/performance/noAwaitInLoops: 状態の変化を短い間隔で待つ
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

describe("実通信GameClient", () => {
  it("host/participantが同じ部屋へ入り、実入力の提出がサーバー採点へ届く", async () => {
    const host = await connectRealClient({ origin, role: "host" });
    await waitFor(() => host.view().roomCode !== null);
    const roomCode = host.view().roomCode ?? "";
    expect(roomCode.length).toBeGreaterThan(0);

    const participant = await connectRealClient({
      origin,
      role: "participant",
      roomCode,
    });
    await new Promise((resolve) => setTimeout(resolve, 300));
    await participant.controller.joinParticipant(0);
    console.log(
      "participant",
      participant.view().connection,
      participant.view().selfPlayerId,
      participant.view().roomCode
    );
    await waitFor(() => participant.view().selfPlayerId !== null);
    await participant.controller.readyParticipant(0);
    await host.controller.enableAudio();
    await host.controller.start();
    await host.controller.start();
    await waitFor(() => host.view().round !== null);
    expect(host.view().phase).not.toBe("lobby");
    expect(["count_in", "example", "perform", "collect", "resolve"]).toContain(
      host.view().phase
    );

    await waitFor(() => participant.view().phase === "perform", 12_000);
    const { round } = participant.view();
    if (!round) {
      throw new Error("round");
    }
    const { bpm, example } = round;
    if (!example) {
      throw new Error("example");
    }
    const unit = 60_000 / bpm / 4;
    const played = example.notes.map((note) => ({
      durationMs: note.durationUnits * unit,
      startMs: note.startUnits * unit,
    }));
    const judged: string[] = [];
    host.subscribeEffects((event) => {
      if (event.type === "note_judged") {
        judged.push(event.playerId);
      }
    });
    const result = await participant.controller.submitReal(0, played);
    expect(result.ok).toBe(true);
    await waitFor(() => host.view().boss.hp === 890);
    expect(judged.length).toBeGreaterThan(0);

    expect(host.view().roomCode).toBe(participant.view().roomCode);
    host.controller.dispose();
    participant.controller.dispose();
  }, 20_000);
});
