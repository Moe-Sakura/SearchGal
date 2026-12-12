import { afterEach, expect, test, vi } from "vitest";
import galgamex from "../src/platforms/gal/GalgameX.ts";
import vns from "../src/platforms/gal/VNS.ts";
import ziLing from "../src/platforms/gal/ZiLingDeMiaoMiaoWu.ts";

afterEach(() => vi.unstubAllGlobals());

test("Galgamex queries the public catalog and returns unique game detail links", async () => {
  const mock = vi.fn(async () => Response.json({
    code: "00000",
    data: { items: [
      { id: "2468", title: " 千恋＊万花 " },
      { id: "2468", title: "千恋＊万花" },
      { id: "../other", title: "无效路径" },
      { id: 42, title: "另一作品" },
    ] },
  }));
  vi.stubGlobal("fetch", mock);
  await expect(galgamex.search(" 千恋 & 万花 ")).resolves.toEqual({
    count: 2,
    items: [
      { name: "千恋＊万花", url: "https://www.galgamex.net/game/2468" },
      { name: "另一作品", url: "https://www.galgamex.net/game/42" },
    ],
  });
  const [url] = mock.mock.calls[0];
  expect(url.pathname).toBe("/prod-api/api/v1/catalog/games");
  expect(url.searchParams.get("q")).toBe("千恋 & 万花");
  expect(url.searchParams.get("fields")).toBe("wall");
});

test("Galgamex distinguishes empty results from upstream errors", async () => {
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(Response.json({ code: "00000", data: { items: [] } }))
    .mockResolvedValueOnce(Response.json({ code: "50000", msg: "请求失败" })));
  await expect(galgamex.search("无匹配")).resolves.toEqual({ count: 0, items: [] });
  await expect(galgamex.search("异常")).resolves.toMatchObject({ count: -1, error: "请求失败" });
});

test("VNS only caches a valid full pool and matches aliases without punctuation", async () => {
  const mock = vi.fn()
    .mockResolvedValueOnce(new Response("<html>missing index</html>"))
    .mockResolvedValueOnce(new Response(`
      <script data-home-pool type="application/json">[{"t":"千恋万花推荐","u":"/p/1/"}]</script>
      <script type=application/json data-home-full-pool>[
        {"t":"千恋＊万花／Senren * Banka","u":"/p/10953/"},
        {"t":"千恋万花","u":"//example.com/"}, null
      ]</script>`));
  vi.stubGlobal("fetch", mock);
  await expect(vns.search("千恋万花")).resolves.toMatchObject({ count: -1 });
  const result = { count: 1, items: [{ name: "千恋＊万花／Senren * Banka", url: "https://gal.saop.cc/p/10953/" }] };
  await expect(vns.search("千恋万花")).resolves.toEqual(result);
  await expect(vns.search(" SENREN banka ")).resolves.toEqual(result);
  await expect(vns.search("无匹配")).resolves.toEqual({ count: 0, items: [] });
  expect(mock).toHaveBeenCalledTimes(2);
  expect(mock.mock.calls[0][0]).toBe("https://gal.saop.cc/");
});

test("梓澪 extracts highlighted card titles and drops cover links and query strings", async () => {
  const mock = vi.fn(async () => new Response(`
    <main><article>
      <a href="/games/99">封面</a>
      <h3><a href="/games/11101?q=test"><mark>千恋</mark>＊万花 &amp; 更多</a></h3>
      <h3><a href="https://example.com/games/123">站外</a></h3>
    </article></main>`));
  vi.stubGlobal("fetch", mock);
  await expect(ziLing.search(" 千恋 ")).resolves.toEqual({
    count: 1, items: [{ name: "千恋＊万花 & 更多", url: "https://gal.games/games/11101" }],
  });
  const [url] = mock.mock.calls[0];
  expect(url.origin + url.pathname).toBe("https://gal.games/games");
  expect(url.searchParams.get("q")).toBe("千恋");
});

test("梓澪 distinguishes a real empty page from a navigation page", async () => {
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(new Response("<main><h2>没有匹配的作品</h2></main>"))
    .mockResolvedValueOnce(new Response("<main>导航页</main>")));
  await expect(ziLing.search("无匹配")).resolves.toEqual({ count: 0, items: [] });
  await expect(ziLing.search("异常")).resolves.toMatchObject({ count: -1 });
});
