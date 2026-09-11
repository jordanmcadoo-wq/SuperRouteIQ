import { RELEASE, SUPABASE_URL } from "@/lib/roofiq-config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function asset(method: "GET" | "HEAD") {
  try {
    const upstream = await fetch(`${SUPABASE_URL}/functions/v1/roofiq-os-asset`, { method, cache: "no-store" });
    const headers = new Headers({ "Content-Type": "application/javascript; charset=utf-8", "Cache-Control": "public, max-age=30, stale-while-revalidate=120", "X-Content-Type-Options": "nosniff", "X-RoofIQ-Release": RELEASE });
    for (const name of ["x-roofiq-os-version", "x-roofiq-payload-sha256"]) { const value = upstream.headers.get(name); if (value) headers.set(name, value); }
    if (!upstream.ok) return new Response("console.error('RoofIQ OS asset is unavailable');", { status: 503, headers });
    return new Response(method === "HEAD" ? null : await upstream.arrayBuffer(), { status: 200, headers });
  } catch (error) {
    console.error("RoofIQ OS proxy failed", error);
    return new Response("console.error('RoofIQ OS asset is unavailable');", { status: 503, headers: { "Content-Type": "application/javascript; charset=utf-8", "Cache-Control": "no-store", "X-RoofIQ-Release": RELEASE } });
  }
}

export function GET() { return asset("GET"); }
export function HEAD() { return asset("HEAD"); }

