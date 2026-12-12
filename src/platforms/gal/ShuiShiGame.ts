import type { Platform, PlatformSearchResult, SearchResultItem } from "../../types";
import { fetchClient, ResponseBodyTooLargeError } from "../../utils/httpClient";

const SITE_URL = "https://game.shuangkan.top";
const RESULT_LIMIT = 12;
const RESPONSE_LIMIT = 256 * 1024;

function failure(message: string): PlatformSearchResult {
  return { count: -1, items: [], error: `睡时游戏站 SearchAPI：${message}` };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function searchShuiShiGame(game: string): Promise<PlatformSearchResult> {
  const keyword = game.trim();
  const characters = [...keyword];
  if (!keyword || characters.length > 100 || characters.some(character => character < " " || character === "\u007f")) {
    return { count: 0, items: [] };
  }

  // The public catalogue returns metadata only. Never request download tickets,
  // storage URLs, passwords, admin endpoints, or publisher credentials.
  const url = new URL("/api/games", SITE_URL);
  url.searchParams.set("q", keyword);
  url.searchParams.set("page", "1");
  url.searchParams.set("limit", String(RESULT_LIMIT));

  let response: Response;
  try {
    response = await fetchClient(url, {
      headers: { Accept: "application/json" },
      redirect: "manual",
    }, RESPONSE_LIMIT);
  } catch (error) {
    if (error instanceof ResponseBodyTooLargeError) return failure("响应体超出大小限制");
    return failure("请求失败或超时");
  }

  if (response.status === 429) return failure("请求过于频繁（HTTP 429），请稍后重试");
  if (!response.ok) return failure(`响应异常 HTTP ${response.status}`);

  let data: unknown;
  try {
    data = await response.json();
  } catch {
    return failure("响应不是有效 JSON");
  }
  if (!isRecord(data) || !Array.isArray(data.games) || data.games.length > RESULT_LIMIT) {
    return failure("响应格式错误：缺少 games 数组或结果数量超过限制");
  }

  const items: SearchResultItem[] = [];
  const seen = new Set<number>();
  for (const item of data.games) {
    if (!isRecord(item) || typeof item.id !== "number" || !Number.isSafeInteger(item.id) || item.id <= 0
      || typeof item.title !== "string" || !item.title.trim()) {
      return failure("响应格式错误：资源条目缺少有效编号或标题");
    }
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    // Derive the first-party detail URL from the validated ID, not API links.
    items.push({ name: item.title.trim(), url: `${SITE_URL}/game/${item.id}` });
  }
  return { count: items.length, items };
}

const ShuiShiGame: Platform = {
  name: "睡时游戏站",
  color: "lime",
  tags: ["NoReq", "SuDrive"],
  magic: false,
  search: searchShuiShiGame,
};

export default ShuiShiGame;
