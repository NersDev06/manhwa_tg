import "server-only";
import { unstable_cache } from "next/cache";
import { db } from "./db";
import definitions from "@/data/titles.json";
import recommendations from "@/data/recommendations.json";
import snapshot from "@/data/library-snapshot.json";
import type { Book, BookSummary, Chapter } from "./library-types";
export const SITE = "https://www.manhwareader.app";
export const CATALOG = SITE + "/catalog";
export const titles = [...definitions, ...recommendations];
const recommendationBooks: Book[] = recommendations.map((book) => ({
  ...book,
  channel: null,
  chapters: [],
  checkedAt: null,
}));
export const jsonLd = (data: unknown) =>
  JSON.stringify(data).replace(/</g, "\\u003c");
export const formatNumber = (n: number) =>
  new Intl.NumberFormat("ru").format(n);
export const date = (value: string | null) =>
  value
    ? new Date(value).toLocaleDateString("ru", {
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "Asia/Bishkek",
      })
    : "уточняется";
export const summarize = (book: Book): BookSummary => {
  const { chapters, ...rest } = book;
  return {
    ...rest,
    count: chapters.length,
    latest: chapters.at(-1)?.number || null,
    latestAt: chapters.at(-1)?.at || null,
  };
};
const getPublishedBooks = unstable_cache(
  async (): Promise<Book[]> => {
    try {
      const d = await db();
      const ids = definitions.map((b) => b.subscription);
      const publicRecommendations = recommendationBooks.filter((book) => book.announcementChannel);
      const subs = await d.collection("subscriptions").find(
        { $or: [{ _id: { $in: ids } as never }, { catalog_slug: { $in: publicRecommendations.map((book) => book.slug) } }] },
        { projection: { checked: 1, catalog_slug: 1 } },
      ).toArray();
      const jobs = await d
          .collection("jobs")
          .find(
            { subscription: { $in: [...ids, ...subs.map((sub) => String(sub._id))] }, status: "sent" },
            {
              projection: {
                _id: 0,
                subscription: 1,
                number: 1,
                volume: 1,
                sent_parts: 1,
                sent_at: 1,
              },
            },
          )
          .sort({ volume: 1, number: 1 })
          .toArray();
      function publishedChapters(subscription: string, channel: string): Chapter[] {
        return jobs
          .filter((j) => j.subscription === subscription)
          .map((j) => ({
            number: String(j.number),
            volume: Number(j.volume),
            at: j.sent_at?.toISOString() || null,
            urls: (j.sent_parts || [])
              .filter(
                (p: { message_id?: number }) =>
                  Number.isSafeInteger(p.message_id) &&
                  Number(p.message_id) > 0,
              )
              .map(
                (p: { message_id: number }) =>
                  channel + "/" + p.message_id,
              ),
          }))
          .filter((c) => c.urls.length > 0);
      }
      const publishedBooks = definitions.map(({ subscription, ...definition }) => ({
          ...definition,
          chapters: publishedChapters(subscription, definition.channel),
          checkedAt: subs.find((sub) => String(sub._id) === subscription)?.checked?.toISOString() || null,
      }));
      return [...publishedBooks, ...recommendationBooks.map((book) => {
        const sub = subs.find((entry) => entry.catalog_slug === book.slug);
        if (!sub || !book.announcementChannel) return book;
        const chapters = publishedChapters(String(sub._id), book.announcementChannel);
        return chapters.length ? {
          ...book, channel: book.announcementChannel, chapters,
          checkedAt: sub.checked?.toISOString() || null,
        } : book;
      })];
    } catch {
      // Only verified public chapter links are in this fallback. Private fields never leave the server.
      return [...definitions.map(({ subscription: _, ...definition }) => ({
        ...definition,
        ...snapshot.find((b) => b.slug === definition.slug)!,
      })), ...recommendationBooks];
    }
  },
  ["public-library-v1"],
  { revalidate: 300 },
);
export const getBooks = getPublishedBooks;
export async function getBook(slug: string) {
  return (await getBooks()).find((b) => b.slug === slug);
}
