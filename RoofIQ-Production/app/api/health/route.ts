import { RELEASE, SUPABASE_URL } from "@/lib/roofiq-config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  let osAsset = false; let osVersion: string | null = null;
  try { const response = await fetch(`${SUPABASE_URL}/functions/v1/roofiq-os-asset`, { method: "HEAD", cache: "no-store" }); osAsset = response.ok; osVersion = response.headers.get("x-roofiq-os-version"); } catch { osAsset = false; }
  return Response.json({ ok: osAsset, host: "vercel", canonical: "https://roofiq-ai.vercel.app", release: RELEASE, ownerEntry: "vercel-server", dataPlane: "supabase-protected", osAsset, osVersion }, { status: osAsset ? 200 : 503, headers: { "Cache-Control": "no-store", "X-RoofIQ-Release": RELEASE } });
}
