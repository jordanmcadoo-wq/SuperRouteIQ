import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { OWNER_ID, RELEASE, SUPABASE_URL } from "@/lib/roofiq-config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function noStore(payload: unknown, status = 200) {
  return NextResponse.json(payload, { status, headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-RoofIQ-Release": RELEASE } });
}

function matchesOwnerLink(key: string) {
  const expectedHex = process.env.ROOFIQ_OWNER_LINK_SHA256 ?? "";
  if (!/^[a-f0-9]{64}$/i.test(expectedHex)) return false;
  const supplied = createHash("sha256").update(key).digest();
  const expected = Buffer.from(expectedHex, "hex");
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const key = String(body?.key ?? "");
    if (!/^[A-Za-z0-9_-]{43}$/.test(key) || !matchesOwnerLink(key)) {
      return noStore({ error: "The private owner link is invalid or has been revoked." }, 401);
    }
    const brokerKey = process.env.ROOFIQ_BROKER_KEY ?? "";
    if (!/^[A-Za-z0-9_-]{43}$/.test(brokerKey)) return noStore({ error: "Owner entry is temporarily unavailable." }, 503);
    const response = await fetch(`${SUPABASE_URL}/functions/v1/roofiq-owner-session`, { method: "POST", headers: { "Content-Type": "application/json", "x-roofiq-server-key": brokerKey, "x-roofiq-release": RELEASE }, body: JSON.stringify({ ownerId: OWNER_ID }), cache: "no-store" });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !result.tokenHash) return noStore({ error: "Owner entry is temporarily unavailable." }, 502);
    return noStore({ ok: true, tokenHash: result.tokenHash, type: "email" });
  } catch (error) {
    console.error("RoofIQ owner entry failed", error);
    return noStore({ error: "Owner entry is temporarily unavailable." }, 500);
  }
}
