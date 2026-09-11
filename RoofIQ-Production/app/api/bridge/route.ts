import { NextRequest } from "next/server";
import { PRODUCTION_FUNCTIONS, RELEASE, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/roofiq-config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function proxy(request: NextRequest) {
  const target = request.nextUrl.searchParams.get("target") ?? "";
  if (!PRODUCTION_FUNCTIONS.has(target)) return Response.json({ error: "Unknown RoofIQ production module" }, { status: 404 });
  const authorization = request.headers.get("authorization") ?? "";
  if (!authorization.toLowerCase().startsWith("bearer ")) return Response.json({ error: "Owner session required" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  const query = new URLSearchParams(request.nextUrl.searchParams); query.delete("target");
  const destination = `${SUPABASE_URL}/functions/v1/${target}${query.size ? `?${query}` : ""}`;
  const headers = new Headers({ Authorization: authorization, apikey: SUPABASE_PUBLISHABLE_KEY, Accept: request.headers.get("accept") ?? "application/json", "x-roofiq-client": RELEASE });
  const contentType = request.headers.get("content-type"); if (contentType) headers.set("Content-Type", contentType);
  const body = request.method === "GET" || request.method === "HEAD" ? undefined : await request.arrayBuffer();
  const upstream = await fetch(destination, { method: request.method, headers, body, cache: "no-store", redirect: "manual" });
  const responseHeaders = new Headers({ "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "X-RoofIQ-Module": target, "X-RoofIQ-Release": RELEASE });
  for (const name of ["content-type", "content-disposition", "x-roofiq-request-id"]) { const value = upstream.headers.get(name); if (value) responseHeaders.set(name, value); }
  return new Response(await upstream.arrayBuffer(), { status: upstream.status, headers: responseHeaders });
}

export const GET = proxy;
export const POST = proxy;
export const PUT = proxy;
export const PATCH = proxy;
export const DELETE = proxy;

