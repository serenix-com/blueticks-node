import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Blueticks, APIError } from "../src";
import { mockFetch, jsonResponse } from "./helpers/mock-fetch";

const CHAT = "15550100001@c.us";
const MESSAGE = { id: "msg_1", to: CHAT, type: "text", status: "pending", createdAt: "2026-04-22T10:00:00Z" };
const CAMPAIGN = {
  cmpId: "cmp_1",
  name: "n",
  audienceId: "aud_1",
  status: "pending",
  totalCount: 1,
  sentCount: 0,
  deliveredCount: 0,
  readCount: 0,
  failedCount: 0,
  createdAt: "2026-04-22T10:00:00Z",
};

/** A server that acts once per key (every time without one) and loses the first `lost` answers. */
function fakeServer(lost = 0) {
  const keys: (string | null)[] = [];
  const seen = new Set<string>();
  const state = { created: 0, keys };
  const client = new Blueticks({
    apiKey: "bt_test_x",
    baseUrl: "https://example.test",
    maxRetries: 2,
    fetch: mockFetch((req) => {
      const key = req.headers.get("idempotency-key");
      keys.push(key);
      if (key === null || !seen.has(key)) state.created++;
      if (key !== null) seen.add(key);
      if (keys.length <= lost) throw new TypeError("fetch failed");
      const data = new URL(req.url).pathname === "/v1/campaigns" ? CAMPAIGN : MESSAGE;
      return jsonResponse(200, { success: true, data });
    }),
  });
  return { client, state };
}

const media = { type: "media", mediaUrl: "https://example.test/a.png" } as const;
const poll = { type: "poll", pollQuestion: "q", pollOptions: ["a", "b"] } as const;
const sendAt = "2030-01-01T00:00:00Z";
const CREATES: [string, (c: Blueticks) => Promise<unknown>][] = [
  ["text send", (c) => c.messages.send(CHAT, { type: "text", text: "hi" })],
  ["media send", (c) => c.messages.send(CHAT, media)],
  ["poll send", (c) => c.messages.send(CHAT, poll)],
  ["scheduled text", (c) => c.scheduledMessages.create(CHAT, { type: "text", text: "hi", sendAt })],
  ["scheduled media", (c) => c.scheduledMessages.create(CHAT, { ...media, sendAt })],
  ["scheduled poll", (c) => c.scheduledMessages.create(CHAT, { ...poll, sendAt })],
  ["campaign", (c) => c.campaigns.create({ name: "n", audienceId: "aud_1", text: "hi" })],
];

async function settle<T>(p: Promise<T>): Promise<T> {
  p.catch(() => undefined);
  await vi.runAllTimersAsync();
  return p;
}

describe("one key per create call", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  for (const [name, create] of CREATES) {
    for (const lost of [1, 2]) {
      it(`${name}: answer lost ${lost}x creates one`, async () => {
        const { client, state } = fakeServer(lost);
        await settle(create(client));
        expect(state.keys).toHaveLength(lost + 1);
        expect(new Set(state.keys).size).toBe(1);
        expect(state.keys[0]).toMatch(/^bt-auto-.{1,56}$/);
        expect(state.created).toBe(1);
      });
    }

    it(`${name}: two separate calls create two`, async () => {
      const { client, state } = fakeServer();
      await settle(create(client));
      await settle(create(client));
      expect(state.created).toBe(2);
    });
  }

  it("the caller's key wins, on every attempt", async () => {
    const { client, state } = fakeServer(2);
    const opts = { idempotencyKey: "order-1" };
    await settle(client.messages.send(CHAT, { type: "text", text: "hi" }, opts));
    await settle(client.scheduledMessages.create(CHAT, { type: "text", text: "hi" }, opts));
    expect(state.keys).toEqual(["order-1", "order-1", "order-1", "order-1"]);
  });

  it("an automatic key does not turn on 5xx retries", async () => {
    let n = 0;
    const client = new Blueticks({
      apiKey: "bt_test_x",
      baseUrl: "https://example.test",
      fetch: mockFetch(() => {
        n++;
        return jsonResponse(503, { error: { code: "internal_error", message: "x" } });
      }),
    });
    await expect(settle(client.messages.send(CHAT, { type: "text", text: "hi" }))).rejects.toBeInstanceOf(APIError);
    expect(n).toBe(1);
  });

  it("reads carry no key", async () => {
    const { client, state } = fakeServer();
    await settle(client.scheduledMessages.retrieve("msg_1"));
    expect(state.keys).toEqual([null]);
  });
});
