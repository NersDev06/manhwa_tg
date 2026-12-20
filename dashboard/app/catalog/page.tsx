import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowDown,
  ArrowUpRight,
  Search,
} from "lucide-react";
import LibraryExplorer from "@/components/library-explorer";
import CatalogTracker from "@/components/catalog-tracker";
import FeedbackWidget from "@/components/feedback-widget";
import {
  CATALOG,
  SITE,
  getBooks,
  summarize,
  jsonLd,
  formatNumber,
  date,
} from "@/lib/library";
export const revalidate = 300;
export const metadata: Metadata = {
  title: { absolute: "Манхва и манга на русском — каталог Telegram-каналов | FRAME" },
  description: "Каталог манхвы и манги на русском с рекомендациями, оглавлениями Telegram-каналов и ссылками на официальные издания.",
  keywords: ["манхва", "манхва на русском", "читать манхву", "telegram манхва", "корейские комиксы", "webtoon", "манга на русском"],
  alternates: { canonical: CATALOG },
  openGraph: {
    title: "FRAME — каталог манхвы и манги",
    description:
      "Новые серии, рекомендации и прямые ссылки на чтение.",
    url: CATALOG,
    type: "website",
    locale: "ru_RU",
    siteName: "FRAME",
    images: [{ url: CATALOG + "/og/library", width: 1200, height: 630, alt: "Каталог FRAME" }],
  },
  twitter: {
    card: "summary_large_image",
    images: [CATALOG + "/og/library"],
    site: "@manhwa_frame",
  },
};
export default async function CatalogPage() {
  const books = await getBooks(),
    total = books.reduce((n, b) => n + b.chapters.length, 0);
  const recent = books
    .flatMap((book) =>
      book.chapters
        .flatMap((chapter) => chapter.at && chapter.urls[0] ? [{
          slug: book.slug, title: book.title, number: chapter.number,
          url: chapter.urls[0], at: chapter.at, label: date(chapter.at),
        }] : [])
        .sort((a, b) => b.at.localeCompare(a.at))
        .slice(0, 6),
    )
    .sort((a, b) => b.at.localeCompare(a.at));
  return (
    <>
      <CatalogTracker kind="site_page_view" title="Каталог FRAME" />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLd([
            {
              "@context": "https://schema.org",
              "@type": "WebSite",
              name: "FRAME — каталог манхвы и манги",
              url: SITE,
              inLanguage: "ru-RU",
              potentialAction: {
                "@type": "SearchAction",
                target: {
                  "@type": "EntryPoint",
                  urlTemplate: CATALOG + "/?q={search_term_string}",
                },
                "query-input": "required name=search_term_string",
              },
            },
            {
              "@context": "https://schema.org",
              "@type": "CollectionPage",
              name: "FRAME — каталог манхвы и манги на русском",
              url: CATALOG,
              inLanguage: "ru-RU",
              mainEntity: {
                "@type": "ItemList",
                numberOfItems: books.length,
                itemListElement: books.map((b, i) => ({
                  "@type": "ListItem",
                  position: i + 1,
                  url: CATALOG + "/" + b.slug,
                  name: b.title,
                })),
              },
            },
            {
              "@context": "https://schema.org",
              "@type": "FAQPage",
              mainEntity: [
                {
                  "@type": "Question",
                  name: "Где находятся сами главы манхвы?",
                  acceptedAnswer: {
                    "@type": "Answer",
                    text: "У тайтлов с Telegram-каналом есть оглавление и прямые ссылки на опубликованные PDF-главы. У редакционных рекомендаций — ссылка на страницу издателя.",
                  },
                },
                {
                  "@type": "Question",
                  name: "Нужна ли регистрация на сайте FRAME?",
                  acceptedAnswer: {
                    "@type": "Answer",
                    text: "Каталог и оглавления открыты без регистрации. Для перехода к главам и подписки на каналы используется Telegram.",
                  },
                },
              ],
            },
          ]),
        }}
      />
      <section className="lib-hero lib-masthead">
        <div className="lib-hero-copy">
          <span className="lib-masthead-label">FRAME / 01</span>
          <h1>Каталог манхвы и манги</h1>
          <p>Последние главы из Telegram, оглавления и ссылки на официальные издания.</p>
          <div className="lib-hero-actions">
            <a href="#fresh-chapters" className="lib-button">
              Свежие главы <ArrowDown size={17} />
            </a>
            <a href="#titles" className="lib-outline">
              Найти тайтл <Search size={16} />
            </a>
            <FeedbackWidget label="Предложить манхву" />
          </div>
          <div className="lib-hero-numbers">
            <span>
              <strong>{books.length}</strong> произведений
            </span>
            <span>
              <strong>{formatNumber(total)}</strong> опубликованных глав
            </span>
          </div>
        </div>
        <div className="lib-hero-art" aria-hidden="true">
          <div className="lib-orbit" />
          <div className="lib-shelf-line" />
          {[books[5], books[0], books[2]].map((b, i) => (
            <div className={"lib-hero-book hb-" + i} key={b.slug}>
              <img
                src={b.cover}
                alt=""
                width={b.coverWidth}
                height={b.coverHeight}
              />

            </div>
          ))}

        </div>
      </section>
      <LibraryExplorer books={books.map(summarize)} recent={recent} />
      <section className="lib-faq">
        <h2>Как читать</h2>
        <Link href="/catalog/guide" className="lib-text-link">Инструкция <ArrowUpRight size={15} /></Link>
        <details>
          <summary>Где находятся сами главы?</summary>
          <p>
            У тайтлов с Telegram-каналом есть оглавление и ссылки на опубликованные PDF.
            У редакционных рекомендаций — ссылка на страницу издателя с доступными выпусками.
          </p>
        </details>
        <details>
          <summary>Почему количество глав отличается от других сайтов?</summary>
          <p>
            Здесь считаются подтверждённые публикации в наших каналах. Нумерация
            прологов и дополнительных глав, а также скорость выхода переводов
            могут различаться.
          </p>
        </details>
        <details>
          <summary>Нужна ли регистрация на сайте?</summary>
          <p>
            Каталог и оглавления открыты без регистрации. Для перехода к постам
            и подписки на каналы используй Telegram.
          </p>
        </details>
      </section>
    </>
  );
}
