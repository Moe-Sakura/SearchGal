import { afterEach, expect, test, vi } from "vitest";
import galgamex from "../src/platforms/gal/GalgameX.ts";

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
