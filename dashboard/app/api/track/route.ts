import { NextResponse } from "next/server";
import { db } from "@/lib/db";

const ALLOWED_KINDS = new Set([
  "site_page_view",
  "site_title_view",
  "site_telegram_click",
  "site_search",
  "site_shelf_add",
  "site_shelf_remove",
  "site_support_click",
]);

const BOT_RE = /bot|crawler|spider|headless|slurp|yandex|bingpreview|facebookexternalhit|lighthouse/i;

function bishkekDay(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bishkek",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function cleanStr(v: unknown, max = 120): string | undefined {
  if (typeof v !== "string") return undefined;
  const s = v.trim().slice(0, max);
  return s || undefined;
}

export async function POST(request: Request) {
  try {
    const ua = request.headers.get("user-agent") || "";
    if (BOT_RE.test(ua)) {
      return NextResponse.json({ ok: true });
    }
    const body = await request.json().catch(() => null);
    const kind = typeof body?.kind === "string" ? body.kind : "";
    if (!ALLOWED_KINDS.has(kind)) {
      return NextResponse.json({ error: "Invalid event" }, { status: 400 });
    }
    const slug = cleanStr(body?.slug, 80);
    const title = cleanStr(body?.title, 140);
    const chapter = cleanStr(body?.chapter, 30);
    const query = cleanStr(body?.query, 80)?.toLowerCase();
    const path = cleanStr(body?.path, 160);
    const ref = cleanStr(body?.ref, 120);

    const d = await db();
    const at = new Date();
    const day = bishkekDay(at);

    const inc: Record<string, number> = {};
    if (kind === "site_page_view" || kind === "site_title_view") inc.site_views = 1;
    else if (kind === "site_telegram_click") inc.telegram_clicks = 1;
    else if (kind === "site_search") inc.searches = 1;
    else if (kind === "site_shelf_add") inc.shelf_adds = 1;
    else if (kind === "site_support_click") inc.support_clicks = 1;

    await Promise.all([
      d.collection("activity").insertOne({
        at,
        kind,
        subscription: null,
        ...(slug ? { slug } : {}),
        ...(title ? { title } : {}),
        ...(chapter ? { chapter } : {}),
        ...(query ? { query } : {}),
        ...(path ? { path } : {}),
        ...(ref ? { ref } : {}),
      }),
      Object.keys(inc).length
        ? d.collection("analytics_daily").updateOne(
            { _id: `${day}:site` as never },
            {
              $setOnInsert: { day, subscription: null },
              $inc: inc,
              $set: { updated: at },
            },
            { upsert: true },
          )
        : Promise.resolve(),
    ]);

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false }, { status: 200 });
  }
}
