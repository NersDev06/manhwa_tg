import { NextResponse } from "next/server";
import { db } from "@/lib/db";

const ALLOWED_TYPES = new Set(["request", "bug", "other"]);

function bishkekDay(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bishkek",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Неверный формат запроса" }, { status: 400 });
  }
  const type = typeof body?.type === "string" && ALLOWED_TYPES.has(body.type) ? body.type : "request";
  const title = typeof body?.title === "string" ? body.title.trim().slice(0, 140) : "";
  const chapter = typeof body?.chapter === "string" ? body.chapter.trim().slice(0, 40) : "";
  const message = typeof body?.message === "string" ? body.message.trim().slice(0, 800) : "";
  const contact = typeof body?.contact === "string" ? body.contact.trim().slice(0, 100) : "";

  if (!message && !title) {
    return NextResponse.json({ error: "Укажите название тайтла или описание" }, { status: 400 });
  }

  try {
    const d = await db();
    const at = new Date();
    const day = bishkekDay(at);
    const doc = {
      type,
      title,
      chapter,
      message,
      contact,
      status: "new",
      created: at,
    };
    const inserted = await d.collection("feedback").insertOne(doc);
    await Promise.all([
      d.collection("activity").insertOne({
        at,
        kind: "feedback_submitted",
        subscription: null,
        feedback_id: String(inserted.insertedId),
        feedback_type: type,
        title: title || (type === "bug" ? "Сообщение о проблеме" : "Заявка читателя"),
        text: message || title,
        actor_name: contact || "Читатель с сайта",
      }),
      d.collection("analytics_daily").updateOne(
        { _id: `${day}:site` as never },
        {
          $setOnInsert: { day, subscription: null },
          $inc: { feedback: 1 },
          $set: { updated: at },
        },
        { upsert: true },
      ),
    ]);
    return NextResponse.json({ ok: true, id: String(inserted.insertedId) });
  } catch {
    return NextResponse.json({ error: "Не удалось отправить сообщение" }, { status: 503 });
  }
}
