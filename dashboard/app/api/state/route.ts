import { NextResponse } from "next/server";
import { authorized } from "@/lib/auth";
import { db } from "@/lib/db";
import titles from "@/data/titles.json";
import recommendations from "@/data/recommendations.json";

const originalTitles = new Map(titles.map((book) => [book.subscription, book]));
const expandedTitles = new Map(recommendations.map((book) => [book.slug, book]));
export const dynamic = "force-dynamic";

function bishkekDay(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bishkek",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export async function GET() {
  if (!(await authorized()))
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const d = await db();
    const nowDate = new Date();
    const todayDay = bishkekDay(nowDate);
    const weekAgo = new Date(Date.now() - 7 * 86400000);
    const monthAgo = new Date(Date.now() - 30 * 86400000);
    const twoWeeksAgoDay = bishkekDay(new Date(Date.now() - 13 * 86400000));
    const weekAgoDay = bishkekDay(weekAgo);

    const [
      subscriptions,
      counts,
      worker,
      lease,
      recent,
      issues,
      hours,
      events,
      control,
      audience,
      weekly,
      activity,
      dailyRollups,
      topSearches,
      topTitles,
      feedback,
      botSettings,
      audienceHistory,
    ] = await Promise.all([
      d
        .collection("subscriptions")
        .find(
          {},
          {
            projection: {
              metadata: 1,
              title: 1,
              main_title_override: 1,
              catalog_slug: 1,
              channel: 1,
              enabled: 1,
              checked: 1,
              error: 1,
              active_source: 1,
              source_health: 1,
              available_sources: 1,
              fallback_missing: 1,
              telegram_stats: 1,
              public_url: 1,
            },
          },
        )
        .toArray(),
      d
        .collection("jobs")
        .aggregate([
          {
            $group: {
              _id: { subscription: "$subscription", status: "$status" },
              count: { $sum: 1 },
              latest: { $max: "$sent_at" },
            },
          },
        ])
        .toArray(),
      d.collection("runtime").findOne({ _id: "worker_state" as never }),
      d
        .collection("locks")
        .findOne({ _id: "worker" as never }, { projection: { expires: 1 } }),
      d
        .collection("jobs")
        .find(
          { status: "sent" },
          {
            projection: {
              subscription: 1,
              name: 1,
              number: 1,
              sent_at: 1,
              sent_parts: 1,
              pdf_stats: 1,
              reactions_total: 1,
            },
          },
        )
        .sort({ sent_at: -1 })
        .limit(20)
        .toArray(),
      d
        .collection("jobs")
        .find(
          {
            status: { $in: ["failed", "uncertain", "processing", "sending"] },
          },
          {
            projection: {
              subscription: 1,
              name: 1,
              number: 1,
              status: 1,
              error: 1,
              attempts: 1,
              preview_receipt: 1,
              delivery_phase: 1,
              started: 1,
            },
          },
        )
        .sort({ started: -1 })
        .limit(100)
        .toArray(),
      d
        .collection("jobs")
        .aggregate([
          {
            $match: {
              status: "sent",
              sent_at: { $gte: new Date(Date.now() - 24 * 3600000) },
            },
          },
          {
            $group: {
              _id: {
                $dateToString: {
                  date: "$sent_at",
                  format: "%Y-%m-%dT%H:00:00Z",
                },
              },
              count: { $sum: 1 },
            },
          },
          { $sort: { _id: 1 } },
        ])
        .toArray(),
      d
        .collection("events")
        .find(
          {},
          {
            projection: {
              at: 1,
              kind: 1,
              subscription: 1,
              number: 1,
              source: 1,
              error_type: 1,
              actor: 1,
            },
          },
        )
        .sort({ at: -1 })
        .limit(60)
        .toArray(),
      d.collection("runtime").findOne({ _id: "publisher_control" as never }),
      d
        .collection("channel_audience")
        .find(
          { day: weekAgoDay },
          { projection: { _id: 0, subscription: 1, subscribers: 1 } },
        )
        .toArray(),
      d
        .collection("jobs")
        .aggregate([
          { $match: { status: "sent", sent_at: { $gte: weekAgo } } },
          {
            $group: {
              _id: "$subscription",
              chapters: { $sum: 1 },
              pdfBytes: { $sum: "$pdf_stats.bytes" },
              measured: { $sum: { $cond: [{ $isNumber: "$pdf_stats.bytes" }, 1, 0] } },
            },
          },
        ])
        .toArray(),
      d
        .collection("activity")
        .find({})
        .sort({ at: -1 })
        .limit(100)
        .toArray(),
      d
        .collection("analytics_daily")
        .aggregate([
          { $match: { day: { $gte: twoWeeksAgoDay } } },
          {
            $group: {
              _id: "$day",
              subscribers_joined: { $sum: { $ifNull: ["$subscribers_joined", 0] } },
              subscribers_left: { $sum: { $ifNull: ["$subscribers_left", 0] } },
              comments: { $sum: { $ifNull: ["$comments", 0] } },
              reactions: { $sum: { $ifNull: ["$reactions", 0] } },
              chapters_published: { $sum: { $ifNull: ["$chapters_published", 0] } },
              site_views: { $sum: { $ifNull: ["$site_views", 0] } },
              telegram_clicks: { $sum: { $ifNull: ["$telegram_clicks", 0] } },
              searches: { $sum: { $ifNull: ["$searches", 0] } },
              shelf_adds: { $sum: { $ifNull: ["$shelf_adds", 0] } },
              feedback: { $sum: { $ifNull: ["$feedback", 0] } },
            },
          },
          { $sort: { _id: 1 } },
        ])
        .toArray(),
      d
        .collection("activity")
        .aggregate([
          { $match: { kind: "site_search", at: { $gte: monthAgo }, query: { $exists: true, $ne: "" } } },
          { $group: { _id: "$query", count: { $sum: 1 }, last: { $max: "$at" } } },
          { $sort: { count: -1 } },
          { $limit: 15 },
        ])
        .toArray(),
      d
        .collection("activity")
        .aggregate([
          {
            $match: {
              kind: { $in: ["site_title_view", "site_telegram_click"] },
              at: { $gte: monthAgo },
              slug: { $exists: true, $ne: "" },
            },
          },
          {
            $group: {
              _id: "$slug",
              title: { $last: "$title" },
              views: { $sum: { $cond: [{ $eq: ["$kind", "site_title_view"] }, 1, 0] } },
              clicks: { $sum: { $cond: [{ $eq: ["$kind", "site_telegram_click"] }, 1, 0] } },
            },
          },
          { $sort: { clicks: -1, views: -1 } },
          { $limit: 15 },
        ])
        .toArray(),
      d.collection("feedback").find({}).sort({ created: -1 }).limit(40).toArray(),
      d.collection("runtime").findOne({ _id: "bot_settings" as never }),
      d
        .collection("channel_audience")
        .aggregate([
          { $match: { day: { $gte: twoWeeksAgoDay } } },
          { $group: { _id: "$day", subscribers: { $sum: "$subscribers" } } },
          { $sort: { _id: 1 } },
        ])
        .toArray(),
    ]);

    const previous = new Map(audience.map((a) => [String(a.subscription), a.subscribers]));
    const weekByChannel = new Map(weekly.map((w) => [String(w._id), w]));
    const dailyByDay = new Map(dailyRollups.map((r) => [String(r._id), r]));
    const audienceByDay = new Map(audienceHistory.map((r) => [String(r._id), Number(r.subscribers || 0)]));

    const dailySeries = Array.from({ length: 14 }, (_, i) => {
      const day = bishkekDay(new Date(Date.now() - (13 - i) * 86400000));
      const row = dailyByDay.get(day);
      return {
        day,
        subscribers: audienceByDay.get(day) ?? null,
        subscribers_joined: row?.subscribers_joined || 0,
        subscribers_left: row?.subscribers_left || 0,
        comments: row?.comments || 0,
        reactions: row?.reactions || 0,
        chapters_published: row?.chapters_published || 0,
        site_views: row?.site_views || 0,
        telegram_clicks: row?.telegram_clicks || 0,
        searches: row?.searches || 0,
        shelf_adds: row?.shelf_adds || 0,
        feedback: row?.feedback || 0,
      };
    });

    const todayStats = dailySeries.find((r) => r.day === todayDay) || dailySeries[dailySeries.length - 1];

    const channels = subscriptions.map((s) => {
      const before = previous.get(String(s._id));
      const current = s.telegram_stats?.subscribers;
      const w = weekByChannel.get(String(s._id));
      const book = originalTitles.get(String(s._id)) || expandedTitles.get(s.catalog_slug);
      return {
        id: String(s._id),
        title:
          s.main_title_override ||
          s.metadata?.main_title_ru ||
          s.title?.split(" / ")[0] ||
          "Канал Telegram",
        cover: book?.cover ?? null,
        publicUrl: book && "channel" in book ? book.channel : book?.announcementChannel ?? null,
        enabled: s.enabled,
        checked: s.checked,
        error: s.error,
        source: s.active_source || "MangaShi",
        fallback_missing: s.fallback_missing || [],
        source_health: s.source_health || {},
        available_sources: s.available_sources || [],
        stats: s.telegram_stats || null,
        week: {
          delta:
            typeof before === "number" && typeof current === "number"
              ? current - before
              : null,
          chapters: w?.chapters || 0,
          pdfBytes: w?.pdfBytes || 0,
          measured: w?.measured || 0,
        },
        counts: Object.fromEntries(
          counts
            .filter((c) => c._id.subscription === s._id)
            .map((c) => [c._id.status, c.count]),
        ),
        latest: counts.find(
          (c) => c._id.subscription === s._id && c._id.status === "sent",
        )?.latest,
      };
    });

    const activePending = channels
      .filter((c) => c.enabled)
      .reduce((sum, c) => sum + (c.counts.pending || 0), 0);
    const pausedPending = channels
      .filter((c) => !c.enabled)
      .reduce((sum, c) => sum + (c.counts.pending || 0), 0);

    return NextResponse.json(
      {
        at: nowDate,
        paused: control?.paused === true,
        activePending,
        pausedPending,
        events: events.map((e) => ({ ...e, _id: String(e._id) })),
        online: !!lease?.expires && lease.expires > new Date(),
        worker: worker
          ? {
              stage: worker.stage,
              host: worker.host,
              chapter_delay: worker.chapter_delay,
              poll_seconds: worker.poll_seconds,
              title: worker.title,
              chapter: worker.chapter,
              job: worker.job,
              page: worker.page,
              pages: worker.pages,
              part: worker.part,
              parts: worker.parts,
              upload_bytes: worker.upload_bytes,
              upload_sent: worker.upload_sent,
              upload_total: worker.upload_total,
              peak_memory_mb: worker.peak_memory_mb,
              database_bytes: worker.database_bytes,
              heartbeat: worker.heartbeat,
              updated: worker.updated,
              error: worker.error,
            }
          : null,
        channels,
        recent: recent.map((j) => ({
          id: String(j._id),
          subscription: j.subscription,
          name: j.name,
          number: String(j.number),
          sent_at: j.sent_at,
          parts: j.sent_parts?.length,
          bytes: j.pdf_stats?.bytes,
          reactions: j.reactions_total || 0,
        })),
        issues: issues.map((j) => ({
          id: String(j._id),
          subscription: j.subscription,
          name: j.name,
          number: String(j.number),
          status: j.status,
          error: j.error,
          attempts: j.attempts,
          preview: !!j.preview_receipt,
          phase: j.delivery_phase,
        })),
        hours,
        analytics: {
          today: todayStats,
          daily: dailySeries,
          activity: activity.map((a) => ({
            ...a,
            _id: String(a._id),
          })),
          topSearches: topSearches.map((s) => ({
            query: String(s._id),
            count: Number(s.count || 0),
            last: s.last,
          })),
          topTitles: topTitles.map((t) => ({
            slug: String(t._id),
            title: t.title || String(t._id),
            views: Number(t.views || 0),
            clicks: Number(t.clicks || 0),
          })),
          feedback: feedback.map((f) => ({
            id: String(f._id),
            type: f.type || "request",
            title: f.title || "",
            chapter: f.chapter || "",
            message: f.message || "",
            contact: f.contact || "",
            status: f.status || "new",
            created: f.created,
          })),
          botSettings: {
            comments: botSettings?.comments ?? true,
            subscribers: botSettings?.subscribers ?? false,
            feedback: botSettings?.feedback ?? true,
            digest: botSettings?.digest ?? true,
          },
        },
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch {
    return NextResponse.json(
      { error: "Не удалось связаться с базой данных" },
      { status: 503 },
    );
  }
}
