import { afterEach, expect, test, vi } from "vitest";
import { PLATFORMS_GAL, PLATFORMS_PATCH } from "../src/core.ts";
import wvn from "../src/platforms/gal/WVN.ts";
import { handleSearchRequest } from "../src/searchHandler.ts";

afterEach(() => vi.unstubAllGlobals());

function page(cards, query = "CLANNAD", extra = "") {
  return new Response(`<main><input name="q" value="${query}">
    <div class="story-grid">${cards}</div>${extra}</main>`);
}

test("WVN returns ranked public work links only, with a single anonymous search", async () => {
  const mock = vi.fn(async () => page(`
    <a class="story-card story-card-wide" href="/b123/"><h3> 甲 &amp; 乙 </h3><span>版本</span></a>
    <a class="story-card" href="/4/"><h3>CLANNAD</h3></a>
    <a class="story-card" href="/b123/"><h3>重复</h3></a>
    <a class="story-card" href="/4/1/"><h3>版本页</h3></a>
    <a class="story-card" href="//example.org/4/"><h3>站外</h3></a>
    <a class="story-card" href="/5/"><h3>  </h3></a>
    <a href="/6/"><h3>非作品</h3></a>`,
    "甲 &amp; 乙/#日本語", '<a class="story-card" href="/7/"><h3>最近游玩</h3></a>'));
  vi.stubGlobal("fetch", mock);
  expect(await wvn.search(" 甲 & 乙/#日本語 ")).toEqual({
    count: 2,
    items: [
      { name: "甲 & 乙", url: "https://wg.saop.cc/b123/" },
      { name: "CLANNAD", url: "https://wg.saop.cc/4/" },
    ],
  });
  expect(mock).toHaveBeenCalledOnce();
  const [url, options] = mock.mock.calls[0];
  expect(url.origin + url.pathname).toBe("https://wg.saop.cc/");
  expect([...url.searchParams]).toEqual([["q", "甲 & 乙/#日本語"]]);
  expect(options.redirect).toBe("manual");
  expect(options.headers.has("Cookie")).toBe(false);
  expect(options.headers.has("Authorization")).toBe(false);
});

test("WVN distinguishes empty results from an unfiltered catalog, malformed cards and challenges", async () => {
  const mock = vi.fn()
    .mockResolvedValueOnce(page("", "CLANNAD", '<div class="empty"><h2>暂时没有匹配的故事</h2></div>'))
    .mockResolvedValueOnce(page('<a class="story-card" href="/4/"><h3>CLANNAD</h3></a>', ""))
    .mockResolvedValueOnce(page('<a class="story-card" href="/4/">标题缺失</a>'))
    .mockResolvedValueOnce(new Response("<title>Just a moment</title>"));
  vi.stubGlobal("fetch", mock);
  expect(await wvn.search("CLANNAD")).toEqual({ count: 0, items: [] });
  for (let i = 0; i < 3; i++) {
    expect(await wvn.search("CLANNAD")).toMatchObject({ count: -1, items: [], error: expect.any(String) });
  }
});

test.each(["  ", "a\0b", "a\nb", "字".repeat(201)])("WVN skips invalid query %j", async query => {
  const mock = vi.fn();
  vi.stubGlobal("fetch", mock);
  expect(await wvn.search(query)).toEqual({ count: 0, items: [] });
  expect(mock).not.toHaveBeenCalled();
});

test.each([302, 429, 503])("WVN reports HTTP %i without retries", async status => {
  const mock = vi.fn(async () => new Response("upstream", { status }));
  vi.stubGlobal("fetch", mock);
  expect(await wvn.search("CLANNAD")).toMatchObject({ count: -1, items: [], error: expect.stringContaining(String(status)) });
  expect(mock).toHaveBeenCalledOnce();
});

test("WVN participates only in game searches and streams the online play tag", async () => {
  expect(PLATFORMS_GAL.filter(p => p.name === "WVN")).toEqual([wvn]);
  expect(PLATFORMS_PATCH).not.toContain(wvn);
  vi.stubGlobal("fetch", vi.fn(async () => page('<a class="story-card" href="/4/"><h3>CLANNAD</h3></a>')));
  const response = await handleSearchRequest(new Request("https://search.test/gal", {
    method: "POST", body: new URLSearchParams({ game: "CLANNAD" }),
  }), [wvn]);
  const events = (await response.text()).trim().split("\n").map(line => JSON.parse(line));
  expect(events).toMatchObject([
    { total: 1 },
    { progress: { completed: 1, total: 1 }, result: {
      name: "WVN", tags: ["OnlinePlay"], items: [{ name: "CLANNAD", url: "https://wg.saop.cc/4/" }],
    } },
    { done: true },
  ]);
});
