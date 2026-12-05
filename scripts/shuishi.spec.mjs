import { afterEach, expect, test, vi } from "vitest";
import platform from "../src/platforms/gal/ShuiShiGame.ts";

afterEach(() => vi.unstubAllGlobals());

test("searches the public metadata API and returns ranked unique detail links only", async () => {
  const mock = vi.fn(async () => Response.json({
    games: [
      { id: 255, title: " 凤凰 ", url: "https://unrelated.invalid/download", storageKey: "private-object" },
      { id: 241, title: "星光咖啡馆与死神之蝶", description: "not part of the result", password: "not-public" },
      { id: 255, title: "duplicate" },
    ],
    total: 200, page: 1, pages: 17, categories: ["galgame"],
  }));
  vi.stubGlobal("fetch", mock);

  expect(await platform.search(" 凤凰 & café/#日本語 ")).toEqual({
    count: 2,
    items: [
      { name: "凤凰", url: "https://game.shuangkan.top/game/255" },
      { name: "星光咖啡馆与死神之蝶", url: "https://game.shuangkan.top/game/241" },
    ],
  });
  expect(mock).toHaveBeenCalledOnce();
  const [url, options] = mock.mock.calls[0];
  expect(url.origin + url.pathname).toBe("https://game.shuangkan.top/api/games");
  expect(url.searchParams.get("q")).toBe("凤凰 & café/#日本語");
  expect(url.searchParams.get("limit")).toBe("12");
  expect(url.searchParams.get("page")).toBe("1");
  expect(options.redirect).toBe("manual");
  expect(options.headers.get("Accept")).toBe("application/json");
  expect(options.headers.get("User-Agent")).toContain("searchgal.top");
  expect(options.headers.has("Authorization")).toBe(false);
  expect(options.headers.has("Cookie")).toBe(false);
  expect(platform.tags).toEqual(["NoReq", "SuDrive"]);
});

test.each(["", " \t\n ", "a\0b", "a\nb", "a\u007fb", "字".repeat(101)])(
  "does not fetch the whole catalogue for an invalid keyword: %j", async (keyword) => {
    const mock = vi.fn();
    vi.stubGlobal("fetch", mock);
    expect(await platform.search(keyword)).toEqual({ count: 0, items: [] });
    expect(mock).not.toHaveBeenCalled();
  },
);

test("accepts a valid Unicode keyword at the character limit", async () => {
  const mock = vi.fn(async () => Response.json({ games: [] }));
  vi.stubGlobal("fetch", mock);
  expect(await platform.search("😀".repeat(100))).toEqual({ count: 0, items: [] });
  expect(mock).toHaveBeenCalledOnce();
});

test.each([301, 403, 429, 500])("reports HTTP %i without retrying or returning error-page content", async (status) => {
  const mock = vi.fn(async () => new Response("private upstream details", { status }));
  vi.stubGlobal("fetch", mock);
  const result = await platform.search("凤凰");
  expect(result).toMatchObject({ count: -1, items: [], error: expect.stringContaining(String(status)) });
  expect(result.error).not.toContain("private upstream details");
  expect(mock).toHaveBeenCalledOnce();
});

test.each([
  null,
  { items: [] },
  { games: null },
  { games: [{ id: "255", title: "invalid id" }] },
  { games: [{ id: 0, title: "invalid id" }] },
  { games: [{ id: -1, title: "invalid id" }] },
  { games: [{ id: 1.5, title: "invalid id" }] },
  { games: [{ id: Number.MAX_SAFE_INTEGER + 1, title: "invalid id" }] },
  { games: [{ id: 255, title: "  " }] },
  { games: [{ id: 255, title: null }] },
  { games: Array.from({ length: 13 }, (_, i) => ({ id: i + 1, title: "overflow" })) },
])("rejects malformed API results: %j", async (data) => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json(data)));
  expect(await platform.search("凤凰")).toMatchObject({ count: -1, items: [], error: expect.any(String) });
});

test("rejects HTML challenges and sanitizes network errors", async () => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>Just a moment</html>")));
  expect(await platform.search("凤凰")).toMatchObject({ count: -1, items: [], error: expect.stringContaining("JSON") });
  vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("sensitive transport details"); }));
  const result = await platform.search("凤凰");
  expect(result).toMatchObject({ count: -1, items: [] });
  expect(result.error).not.toContain("sensitive transport details");
});

test("bounds streamed JSON responses even without a Content-Length header", async () => {
  const cancelled = vi.fn();
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(128 * 1024));
      controller.enqueue(new Uint8Array(129 * 1024));
    },
    cancel: cancelled,
  });
  vi.stubGlobal("fetch", vi.fn(async () => new Response(body)));
  expect(await platform.search("凤凰")).toMatchObject({ count: -1, items: [], error: expect.stringContaining("大小限制") });
  expect(cancelled).toHaveBeenCalledOnce();
});
