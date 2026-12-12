import { load } from "cheerio/slim";
import type { Platform, PlatformSearchResult, SearchResultItem } from "../../types";
import { fetchClient } from "../../utils/httpClient";
import { assertSearchPage, uniqueItems } from "../../utils/search";

const BASE_URL = "https://gal.games";

async function searchZiLingDeMiaoMiaoWu(game: string): Promise<PlatformSearchResult> {
  const query = game.trim();
  if (!query) return { count: 0, items: [] };

  try {
    const url = new URL("/games", BASE_URL);
    url.searchParams.set("q", query);
    const response = await fetchClient(url, {}, 2 * 1024 * 1024);
    if (!response.ok) throw new Error(`资源平台 SearchAPI 响应异常状态码 ${response.status}`);
    const html = await response.text();
    assertSearchPage(html);
    const $ = load(html);
    const items: SearchResultItem[] = [];
    // 卡片的封面和标题都指向作品；只取标题，保留 <mark> 中的命中文字。
    for (const link of $("article h3 a[href]").toArray()) {
      const path = $(link).attr("href")?.split(/[?#]/, 1)[0];
      if (!path || !/^\/games\/\d+$/.test(path)) continue;
      items.push({ name: $(link).text().trim(), url: `${BASE_URL}${path}` });
    }
    const results = uniqueItems(items);
    if (!results.length && !/没有匹配的作品|共\s*0\s*部/.test($("main").text())) {
      throw new Error("梓澪の妙妙屋未返回有效的搜索结果页");
    }
    return { count: results.length, items: results };
  } catch (error) {
    return { count: -1, items: [], error: error instanceof Error ? error.message : String(error) };
  }
}

const ZiLingDeMiaoMiaoWu: Platform = {
  name: "梓澪の妙妙屋",
  color: "lime",
  tags: ["NoReq", "SuDrive"],
  magic: false,
  search: searchZiLingDeMiaoMiaoWu,
};

export default ZiLingDeMiaoMiaoWu;
