import { load } from "cheerio/slim";
import type { Platform, PlatformSearchResult, SearchResultItem } from "../../types";
import { fetchClient } from "../../utils/httpClient";
import { assertSearchPage, uniqueItems } from "../../utils/search";

const BASE_URL = "https://gal.saop.cc";
const CACHE_TTL = 10 * 60 * 1000;
let cachedItems: SearchResultItem[] | null = null;
let cacheTime = 0;

async function loadItems(): Promise<SearchResultItem[]> {
  if (cachedItems && Date.now() - cacheTime < CACHE_TTL) return cachedItems;

  const response = await fetchClient(`${BASE_URL}/`, {}, 2 * 1024 * 1024);
  if (!response.ok) throw new Error(`资源平台 SearchAPI 响应异常状态码 ${response.status}`);
  const html = await response.text();
  assertSearchPage(html);
  // 首页同时包含推荐池和完整索引，只有 full-pool 覆盖所有作品。
  const $ = load(html);
  const json = $("script[data-home-full-pool]").text();
  if (!json) throw new Error("VNS 首页缺少作品索引");
  const data: unknown = JSON.parse(json);
  if (!Array.isArray(data)) throw new Error("VNS 作品索引格式错误");

  const items: SearchResultItem[] = [];
  for (const item of data) {
    if (typeof item?.t !== "string" || typeof item.u !== "string" || !/^\/p\/\d+\/?$/.test(item.u)) continue;
    items.push({ name: item.t.trim(), url: `${BASE_URL}${item.u}` });
  }
  const results = uniqueItems(items);
  if (!results.length) throw new Error("VNS 作品索引为空");
  cachedItems = results;
  cacheTime = Date.now();
  return results;
}

// 允许省略标题中的分隔符，例如「千恋万花」匹配「千恋＊万花」。
function normalizeTitle(title: string): string {
  return title.normalize("NFKC").toLowerCase().replace(/[\s\p{P}\p{S}]/gu, "");
}

async function searchVNS(game: string): Promise<PlatformSearchResult> {
  const query = normalizeTitle(game);
  if (!query) return { count: 0, items: [] };

  try {
    const allItems = await loadItems();
    const items = allItems.filter(item => normalizeTitle(item.name).includes(query));
    return { count: items.length, items };
  } catch (error) {
    return { count: -1, items: [], error: error instanceof Error ? error.message : String(error) };
  }
}

const VNS: Platform = {
  name: "VNS",
  color: "lime",
  tags: ["NoReq", "Fast"],
  magic: false,
  search: searchVNS,
};

export default VNS;
