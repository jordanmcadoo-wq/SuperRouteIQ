"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { useCallback, useEffect, useRef, useState } from "react";
import { OWNER_ID, PRODUCTION_FUNCTIONS, RELEASE, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/roofiq-config";

declare global {
  interface Window {
    __ROOFIQ_VERCEL_FETCH_PATCHED__?: boolean;
    __ROOFIQ_VERCEL_NATIVE_FETCH__?: typeof fetch;
    __ROOFIQ_CANONICAL_HOST__?: string;
  }
}

type Phase = "checking" | "entering" | "loading" | "locked" | "error";

function installSameOriginBridge() {
  if (window.__ROOFIQ_VERCEL_FETCH_PATCHED__) return;
  const nativeFetch = window.fetch.bind(window);
  window.__ROOFIQ_VERCEL_NATIVE_FETCH__ = nativeFetch;
  window.__ROOFIQ_VERCEL_FETCH_PATCHED__ = true;
  window.__ROOFIQ_CANONICAL_HOST__ = RELEASE;
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    try {
      const raw = typeof input === "string" || input instanceof URL ? String(input) : input.url;
      const url = new URL(raw, window.location.href);
      if (url.origin === SUPABASE_URL && url.pathname.startsWith("/functions/v1/")) {
        const target = url.pathname.split("/").filter(Boolean).at(-1) ?? "";
        if (PRODUCTION_FUNCTIONS.has(target)) {
          const query = new URLSearchParams(url.search);
          query.set("target", target);
          return nativeFetch(`/api/bridge?${query.toString()}`, init);
        }
      }
    } catch {}
    return nativeFetch(input, init);
  };
}

function directEntryKey() {
  const fragment = window.location.hash.replace(/^#/, "");
  return fragment.startsWith("roofiq-entry-") ? fragment.slice("roofiq-entry-".length) : "";
}

function cleanLegacyLocation() {
  const url = new URL(window.location.href);
  if (url.hash.replace(/^#/, "").startsWith("roofiq-entry-")) url.hash = "";
  url.searchParams.delete("roofiq_recovery");
  url.searchParams.delete("roofiq_app");
  window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
}

async function verifyOwner(client: SupabaseClient) {
  const { data, error } = await client.auth.getUser();
  if (error || data.user?.id !== OWNER_ID) {
    await client.auth.signOut();
    throw new Error("This session is not authorized for the RoofIQ owner workspace.");
  }
  const { data: sessionData } = await client.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  if (!accessToken) throw new Error("The owner session could not be established.");
  const response = await fetch("/api/bridge?target=get-me", { headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store" });
  const profile = await response.json().catch(() => ({}));
  if (!response.ok || profile?.profile?.role !== "owner") {
    await client.auth.signOut();
    throw new Error("The RoofIQ owner role could not be verified.");
  }
}

function loadOperatingSystem() {
  return new Promise<void>((resolve, reject) => {
    const existing = document.getElementById("roofiq-vercel-os");
    if (existing) return resolve();
    const script = document.createElement("script");
    script.id = "roofiq-vercel-os";
    script.src = `/api/os?v=${encodeURIComponent(RELEASE)}`;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("RoofIQ production modules could not be loaded."));
    document.body.appendChild(script);
  });
}

export default function RoofIQHost() {
  const [phase, setPhase] = useState<Phase>("checking");
  const [message, setMessage] = useState("Checking for your protected owner session…");
  const [busy, setBusy] = useState(false);
  const clientRef = useRef<SupabaseClient | null>(null);

  const boot = useCallback(async () => {
    setBusy(true); setPhase("checking"); setMessage("Checking for your protected owner session…");
    try {
      installSameOriginBridge();
      const client = clientRef.current ?? createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, flowType: "pkce" } });
      clientRef.current = client;
      const key = directEntryKey();
      if (key) {
        setPhase("entering"); setMessage("Verifying the private owner link and creating a protected session…");
        const response = await fetch("/api/owner-entry", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key }), cache: "no-store" });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || !result.tokenHash) { cleanLegacyLocation(); throw new Error(result.error || "The private owner link is invalid or has been revoked."); }
        const { error } = await client.auth.verifyOtp({ token_hash: result.tokenHash, type: "email" });
        if (error) throw error;
        cleanLegacyLocation();
      }
      const { data } = await client.auth.getSession();
      if (!data.session) {
        cleanLegacyLocation(); setPhase("locked"); setMessage("Open RoofIQ with the private owner link. No public password or sign-in form is enabled."); return;
      }
      await verifyOwner(client);
      cleanLegacyLocation(); setPhase("loading"); setMessage("Owner verified. Loading the RoofIQ command center…");
      await loadOperatingSystem();
    } catch (error) {
      setPhase("error"); setMessage(error instanceof Error ? error.message : "RoofIQ owner entry failed.");
    } finally { setBusy(false); }
  }, []);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => { void boot(); });
    return () => window.cancelAnimationFrame(frame);
  }, [boot]);

  return (
    <main className="roofiq-host" aria-live="polite">
      <section className="roofiq-card">
        <div className="roofiq-brand"><div className="roofiq-mark" aria-hidden="true">RI</div><div><div className="roofiq-eyebrow">Canonical production</div><div className="roofiq-name">RoofIQ AI</div></div></div>
        {(phase === "checking" || phase === "entering" || phase === "loading") ? <div className="roofiq-spinner" aria-hidden="true" /> : null}
        <h1 className="roofiq-title">{phase === "locked" ? "Owner access only" : phase === "error" ? "RoofIQ could not open" : "Opening RoofIQ"}</h1>
        <p className="roofiq-copy">RoofIQ runs here on Vercel while Supabase continues to protect every owner, property, and scoring request.</p>
        <div className={`roofiq-status ${phase === "error" ? "bad" : ""}`}>{message}</div>
        {(phase === "locked" || phase === "error") ? <button type="button" className="roofiq-action" onClick={() => void boot()} disabled={busy}>{busy ? "CHECKING…" : "CHECK SAVED OWNER SESSION"}</button> : null}
        <div className="roofiq-foot">No public sign-in. No database service key in the browser.</div>
      </section>
    </main>
  );
}
