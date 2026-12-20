"use client";
import { useEffect } from "react";
import { trackEvent } from "@/lib/track";

export default function CatalogTracker({
  kind,
  slug,
  title,
}: {
  kind: "site_page_view" | "site_title_view";
  slug?: string;
  title?: string;
}) {
  useEffect(() => {
    trackEvent({ kind, slug, title });
  }, [kind, slug, title]);
  return null;
}
