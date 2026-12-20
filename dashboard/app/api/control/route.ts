import { NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { authorized, sameOrigin } from "@/lib/auth";
import { db } from "@/lib/db";

export async function POST(request: Request) {
  if (!(await authorized()))
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!sameOrigin(request))
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Неверный запрос" }, { status: 400 });
  }

  try {
    const d = await db();
    const at = new Date();

    if (body.action === "poll_now") {
      await d
        .collection("runtime")
        .updateOne(
          { _id: "force_poll" as never },
          { $set: { requested: at } },
          { upsert: true },
        );
      await d.collection("events").insertOne({
        at,
        kind: "poll_requested",
        subscription: null,
        actor: "dashboard",
      });
      return NextResponse.json({ ok: true, action: "poll_now" });
    }

    if (body.action === "resolve_job") {
      const jobId = typeof body.jobId === "string" ? body.jobId : "";
      const resolution = typeof body.resolution === "string" ? body.resolution : "";
      if (!ObjectId.isValid(jobId) || !["retry", "skip", "sent"].includes(resolution)) {
        return NextResponse.json({ error: "Неверные параметры задачи" }, { status: 400 });
      }
      const oid = new ObjectId(jobId);
      const job = await d.collection("jobs").findOne({ _id: oid });
      if (!job) {
        return NextResponse.json({ error: "Глава не найдена" }, { status: 404 });
      }
      const update =
        resolution === "retry"
          ? { $set: { status: "pending", attempts: 0, retry_at: at, error: null }, $unset: { error_type: "" } }
          : resolution === "skip"
            ? { $set: { status: "skipped", error: "Пропущено из веб-панели" } }
            : { $set: { status: "sent", sent_at: at, error: null } };
      await d.collection("jobs").updateOne({ _id: oid }, update);
      await d.collection("events").insertOne({
        at,
        kind: `job_${resolution}`,
        subscription: job.subscription || null,
        job: jobId,
        number: job.number ? String(job.number) : undefined,
        actor: "dashboard",
      });
      return NextResponse.json({ ok: true, jobId, resolution });
    }

    if (body.action === "bot_settings") {
      const s = (body.settings || {}) as Record<string, unknown>;
      const patch: Record<string, boolean | Date> = { updated: at };
      for (const key of ["comments", "subscribers", "feedback", "digest"] as const) {
        if (typeof s[key] === "boolean") patch[key] = s[key] as boolean;
      }
      await d
        .collection("runtime")
        .updateOne({ _id: "bot_settings" as never }, { $set: patch }, { upsert: true });
      return NextResponse.json({ ok: true, settings: patch });
    }

    if (body.action === "feedback_status") {
      const feedbackId = typeof body.feedbackId === "string" ? body.feedbackId : "";
      const status = body.status === "done" ? "done" : body.status === "new" ? "new" : "";
      if (!ObjectId.isValid(feedbackId) || !status) {
        return NextResponse.json({ error: "Неверные параметры заявки" }, { status: 400 });
      }
      await d
        .collection("feedback")
        .updateOne({ _id: new ObjectId(feedbackId) }, { $set: { status, updated: at } });
      return NextResponse.json({ ok: true, feedbackId, status });
    }

    if (
      typeof body?.paused !== "boolean" ||
      (body.subscription !== undefined &&
        (typeof body.subscription !== "string" ||
          !/^[a-f0-9]{20}$/.test(body.subscription)))
    ) {
      return NextResponse.json({ error: "Неверные параметры" }, { status: 400 });
    }

    if (body.subscription) {
      const result = await d
        .collection("subscriptions")
        .updateOne(
          { _id: body.subscription as never },
          { $set: { enabled: !body.paused } },
        );
      if (!result.matchedCount)
        return NextResponse.json({ error: "Канал не найден" }, { status: 404 });
    } else {
      await d
        .collection("runtime")
        .updateOne(
          { _id: "publisher_control" as never },
          { $set: { paused: body.paused, updated: at } },
          { upsert: true },
        );
    }
    await d.collection("events").insertOne({
      at,
      kind: body.paused ? "paused" : "resumed",
      subscription: body.subscription || null,
      actor: "dashboard",
    });
    return NextResponse.json({ ok: true, paused: body.paused });
  } catch {
    return NextResponse.json(
      { error: "Не удалось сохранить настройку" },
      { status: 503 },
    );
  }
}
