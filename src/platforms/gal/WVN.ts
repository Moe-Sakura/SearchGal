import { load } from "cheerio/slim";
import type { Platform, PlatformSearchResult, SearchResultItem } from "../../types";
import { fetchClient, ResponseBodyTooLargeError } from "../../utils/httpClient";
import { assertSearchPage } from "../../utils/search";

const BASE_URL = "https://wg.saop.cc";

async function searchWVN(game: string): Promise<PlatformSearchResult> {
  const query = game.trim();
  if (!query || query.length > 200 || /\p{Cc}/u.test(query)) return { count: 0, items: [] };

  // /api/search 只返回 ID。公开目录已按搜索顺序渲染访客可见的标题和链接。
  const url = new URL("/", BASE_URL);
  url.searchParams.set("q", query);
  try {
    const response = await fetchClient(url, {
      headers: { Accept: "text/html" },
      redirect: "manual",
    }, 2 * 1024 * 1024);
    if (!response.ok) throw new Error(`WVN 搜索响应异常 HTTP ${response.status}`);
    const html = await response.text();
    assertSearchPage(html);
    const $ = load(html);
    if ($('input[name="q"]').attr("value") !== query) {
      throw new Error("WVN 未返回当前关键词的搜索页");
    }

    const works = new Map<string, SearchResultItem>();
    for (const card of $(".story-grid a.story-card[href]").toArray()) {
      const path = $(card).attr("href");
      // VNDB 使用 /数字/，仅有 Bangumi 编号的作品使用 /b数字/。不直达版本或播放器。
      if (!path || !/^\/b?[1-9]\d*\/$/.test(path) || works.has(path)) continue;
      const name = $(card).find("h3").text().trim();
      if (name) works.set(path, { name, url: BASE_URL + path });
    }
    if (!works.size && $(".story-grid + .empty h2").text().trim() !== "暂时没有匹配的故事") {
      throw new Error("WVN 未返回有效的搜索结果");
    }
    return { count: works.size, items: [...works.values()] };
  } catch (error) {
    const message = error instanceof ResponseBodyTooLargeError ? "WVN 响应体超出大小限制"
      : error instanceof Error ? error.message : "WVN 搜索失败";
    return { count: -1, items: [], error: message };
  }
}

const WVN: Platform = {
  name: "WVN",
  color: "lime",
  tags: ["OnlinePlay"],
  magic: false,
  search: searchWVN,
};

export default WVN;
