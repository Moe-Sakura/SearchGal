import { handleSearchRequestStream } from "./core";
import type { Platform } from "./types";
import { resolveSearchEnv } from "./utils/env";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

interface SearchRequestOptions {
  bindings?: Record<string, unknown>;
  waitUntil?: (task: Promise<void>) => void;
}

export function searchPreflight(): Response {
  return new Response(null, { headers: corsHeaders });
}

function searchError(error: string, status: number): Response {
  return Response.json({ error }, { status, headers: corsHeaders });
}

export function isPlatformListRequest(request: Request): boolean {
  return request.method === "GET" && new URL(request.url).searchParams.get("platforms") === "1";
}

function platformList(platforms: Platform[]): Response {
  return Response.json({ platforms: platforms.map(platform => platform.name) }, { headers: corsHeaders });
}

async function readSearch(request: Request) {
  const contentType = request.headers.get("Content-Type")?.split(";", 1)[0].trim().toLowerCase();
  if (contentType === "application/json") {
    const body: { action?: unknown; game?: unknown; platforms?: unknown } | null = await request.json();
    return { action: body?.action, game: body?.game, platforms: body?.platforms };
  }
  const form = await request.formData();
  return {
    action: form.get("action"),
    game: form.get("game"),
    platforms: form.has("platforms") ? form.getAll("platforms") : undefined,
  };
}

export async function handleSearchRequest(
  request: Request,
  platforms: Platform[],
  options: SearchRequestOptions = {},
): Promise<Response> {
  if (request.method === "OPTIONS") return searchPreflight();
  if (isPlatformListRequest(request)) return platformList(platforms);
  if (request.method !== "POST") return searchError("Method Not Allowed", 405);

  const input = await readSearch(request).catch(() => undefined);
  if (input?.action === "platforms") return platformList(platforms);
  const game = input?.game;
  if (typeof game !== "string" || !game.trim()) return searchError("Game name is required", 400);

  let selected = platforms;
  if (input?.platforms !== undefined) {
    if (!Array.isArray(input.platforms) || !input.platforms.length) return searchError("Invalid platforms", 400);
    const names = new Set(input.platforms);
    selected = platforms.filter(platform => names.has(platform.name));
    if (selected.length !== names.size) return searchError("Invalid platforms", 400);
  }

  const { readable, writable } = new TransformStream<Uint8Array, Uint8Array>();
  const writer = writable.getWriter();
  const env = resolveSearchEnv(options.bindings);
  const completion = handleSearchRequestStream(game.trim(), selected, writer, env)
    .then(() => writer.close(), error => writer.abort(error))
    .catch(error => {
      if (!request.signal.aborted) console.error("Streaming error:", error);
    });
  options.waitUntil?.(completion);

  return new Response(readable, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache",
      ...corsHeaders,
    },
  });
}
