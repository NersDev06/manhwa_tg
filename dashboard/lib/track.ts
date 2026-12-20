"use client";

export type TrackPayload = {
  kind:
    | "site_page_view"
    | "site_title_view"
    | "site_telegram_click"
    | "site_search"
    | "site_shelf_add"
    | "site_shelf_remove"
    | "site_support_click";
  slug?: string;
  title?: string;
  chapter?: string;
  query?: string;
  path?: string;
};

export function trackEvent(payload: TrackPayload) {
  if (typeof window === "undefined") return;
  try {
    const body = JSON.stringify({
      ...payload,
      path: payload.path || window.location.pathname,
      ref: document.referrer ? document.referrer.slice(0, 120) : undefined,
    });
    if (navigator.sendBeacon) {
      const blob = new Blob([body], { type: "application/json" });
      if (navigator.sendBeacon("/api/track", blob)) return;
    }
    void fetch("/api/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: true,
    });
  } catch {
    // Analytics must never interrupt reading.
  }
}
