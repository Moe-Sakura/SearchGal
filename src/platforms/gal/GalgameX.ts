import type { Platform, PlatformSearchResult, SearchResultItem } from "../../types";
import { fetchClient } from "../../utils/httpClient";
import { uniqueItems } from "../../utils/search";

const BASE_URL = "https://www.galgamex.net";

interface CatalogResponse {
  code: string;
  msg?: string;
  data?: { items: { id: string | number; title: string }[] };
}

async function searchGalgameX(game: string): Promise<PlatformSearchResult> {
  const query = game.trim();
  if (!query) return { count: 0, items: [] };

  try {
    // 与站点 /games 封面墙使用相同的公开目录，避免解析 Nuxt 序列化状态。
    const url = new URL("/prod-api/api/v1/catalog/games", BASE_URL);
    url.search = new URLSearchParams({
      view: "catalog", q: query, limit: "48", offset: "0", sort: "published", fields: "wall",
    }).toString();
    const response = await fetchClient(url, {}, 512 * 1024);
    if (!response.ok) throw new Error(`资源平台 SearchAPI 响应异常状态码 ${response.status}`);
    const result = await response.json() as CatalogResponse;
    if (result?.code !== "00000") throw new Error(result?.msg || "Galgamex 目录请求失败");
    if (!Array.isArray(result.data?.items)) throw new Error("Galgamex 目录缺少作品列表");

    const items: SearchResultItem[] = [];
    for (const item of result.data.items) {
      if (!/^\d+$/.test(String(item?.id)) || typeof item.title !== "string") continue;
      items.push({ name: item.title.trim(), url: `${BASE_URL}/game/${item.id}` });
    }
    const results = uniqueItems(items);
    return { count: results.length, items: results };
  } catch (error) {
    return { count: -1, items: [], error: error instanceof Error ? error.message : String(error) };
  }
}

const GalgameX: Platform = {
  name: "Galgamex", color: "lime", tags: ["NoReq", "SuDrive"], magic: false, search: searchGalgameX,
};
export default GalgameX;
