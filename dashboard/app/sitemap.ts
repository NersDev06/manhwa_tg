import type { MetadataRoute } from "next";
import { CATALOG, getBooks } from "@/lib/library";

export const revalidate = 3600;

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const books = await getBooks();
  const latestUpdate =
    books
      .map((b) => b.chapters.at(-1)?.at || "")
      .sort()
      .at(-1) || undefined;

  return [
    {
      url: CATALOG,
      lastModified: latestUpdate,
      changeFrequency: "daily",
      priority: 1.0,
    },
    {
      url: CATALOG + "/guide",
      changeFrequency: "monthly",
      priority: 0.5,
    },
    {
      url: CATALOG + "/support",
      changeFrequency: "monthly",
      priority: 0.4,
    },
    ...books.map((b) => ({
      url: CATALOG + "/" + b.slug,
      lastModified: b.chapters.at(-1)?.at || undefined,
      changeFrequency: (b.channel ? "daily" : "weekly") as "daily" | "weekly",
      priority: b.channel ? 0.85 : 0.7,
    })),
  ];
}
