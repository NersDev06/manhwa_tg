import { chaptersLabel } from "@/lib/wording";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowUpRight,
  ArrowDown,
  BookOpen,
  ChevronRight,
  Clock3,
} from "lucide-react";
import ChapterDirectory, { ReadingLink } from "@/components/chapter-directory";
import CatalogTracker from "@/components/catalog-tracker";
import FeedbackWidget from "@/components/feedback-widget";
import {
  getBook,
  getBooks,
  titles,
  CATALOG,
  jsonLd,
  date,
} from "@/lib/library";
export const revalidate = 300;
export function generateStaticParams() {
  return titles.map((b) => ({ slug: b.slug }));
}
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const b = await getBook((await params).slug);
  if (!b) return { title: "Произведение не найдено", robots: { index: false } };
  
  const keywords = [
    b.title,
    b.english,
    ...b.aliases.slice(0, 2),
    ...b.genres,
    b.format === "manga" ? "манга" : "манхва",
    "читать онлайн",
    ...(b.channel || b.russianReadingUrl ? ["на русском"] : []),
  ];
  
  return {
    title: b.channel ? `${b.title} — главы на русском` : `${b.title} — описание и где читать`,
    description: b.channel
      ? `${b.description} ${b.chapters.length} глав опубликовано. Оглавление и Telegram-канал.`
      : b.russianReadingUrl
        ? `${b.description} Где читать на русском и английском.`
        : `${b.description} Место официальной публикации и похожие произведения.`,
    keywords,
    alternates: { canonical: CATALOG + "/" + b.slug },
    openGraph: {
      title: b.title + " — FRAME",
      description: b.description,
      url: CATALOG + "/" + b.slug,
      type: "website",
      locale: "ru_RU",
      siteName: "FRAME",
      images: [{ 
        url: CATALOG + "/og/" + b.slug, 
        width: 1200, 
        height: 630,
        alt: `Обложка «${b.title}»`
      }],
    },
    twitter: {
      card: "summary_large_image",
      images: [CATALOG + "/og/" + b.slug],
      site: "@manhwa_frame",
    },
  };
}
export default async function BookPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const b = await getBook((await params).slug);
  if (!b) notFound();
  const first = b.chapters[0],
    last = b.chapters.at(-1);
  const manga = b.format === "manga";
  const publisher = b.officialPublisher ?? "WEBTOON";
  const related = (await getBooks())
    .filter((x) => x.slug !== b.slug)
    .map((x) => ({
      book: x,
      score: x.genres.filter((g) => b.genres.includes(g)).length,
    }))
    .sort((a, z) => z.score - a.score)
    .slice(0, 3)
    .map((x) => x.book);
  return (
    <>
      <CatalogTracker kind="site_title_view" slug={b.slug} title={b.title} />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLd([
            {
              "@context": "https://schema.org",
              "@type": "BreadcrumbList",
              itemListElement: [
                {
                  "@type": "ListItem",
                  position: 1,
                  name: "Каталог FRAME",
                  item: CATALOG,
                },
                {
                  "@type": "ListItem",
                  position: 2,
                  name: b.title,
                  item: CATALOG + "/" + b.slug,
                },
              ],
            },
            {
              "@context": "https://schema.org",
              "@type": "ComicSeries",
              name: b.title,
              alternateName: [b.english, ...b.aliases].filter(Boolean),
              url: CATALOG + "/" + b.slug,
              description: b.description,
              inLanguage: "ru",
              genre: b.genres,
              image: new URL(b.cover, CATALOG).href,
              ...(b.chapters.length ? { numberOfEpisodes: b.chapters.length } : {}),
              sameAs: b.reference,
            },
            ...(b.channel
              ? [
                  {
                    "@context": "https://schema.org",
                    "@type": "FAQPage",
                    mainEntity: [
                      {
                        "@type": "Question",
                        name: `Сколько глав вышло у «${b.title}» на русском?`,
                        acceptedAnswer: {
                          "@type": "Answer",
                          text: `В Telegram-канале FRAME сейчас опубликовано ${chaptersLabel(b.chapters.length)}${last ? ` (последняя — глава ${last.number})` : ""}.`,
                        },
                      },
                      {
                        "@type": "Question",
                        name: `Как читать «${b.title}» в Telegram?`,
                        acceptedAnswer: {
                          "@type": "Answer",
                          text: `Откройте нужную главу из оглавления на этой странице — она откроется прямо в Telegram-канале в формате PDF без регистрации.`,
                        },
                      },
                    ],
                  },
                ]
              : []),
          ]),
        }}
      />
      <nav className="lib-breadcrumb" aria-label="Хлебные крошки">
        <Link href="/catalog">Каталог</Link>
        <ChevronRight size={13} />
        <span>{b.title}</span>
      </nav>
      <section
        className="lib-detail-hero"
        style={{ "--book-tone": b.tone } as React.CSSProperties}
      >
        <div className="lib-detail-art">
          <div className="lib-detail-book">
            <img
              src={b.cover}
              alt={"Обложка «" + b.title + "»"}
              width={b.coverWidth}
              height={b.coverHeight}
              fetchPriority="high"
            />
          </div>
          <span>FRAME / БИБЛИОТЕКА</span>
        </div>
        <div className="lib-detail-copy">
          <div className="lib-tags">
            {b.spotlight && <span>{b.spotlight}</span>}
            {b.genres.map((g) => (
              <span key={g}>{g}</span>
            ))}
          </div>
          <h1>{b.title}</h1>
          <p className="lib-english">{b.english}</p>
          <p className="lib-detail-lead">{b.description}</p>
          <div className="lib-detail-actions">
            {first && (
              <ReadingLink slug={b.slug} title={b.title} chapter={first} className="lib-button">
                Читать с начала <ArrowUpRight size={17} />
              </ReadingLink>
            )}
            {b.channel ? (
              <a href="#chapters" className="lib-outline">
                Оглавление <ArrowDown size={16} />
              </a>
            ) : (
              <>
                {b.russianReadingUrl && (
                  <a href={b.russianReadingUrl} target="_blank" rel="noopener noreferrer" className="lib-button">
                    Читать на русском <ArrowUpRight size={17} />
                  </a>
                )}
                <a href={b.reference} target="_blank" rel="noopener noreferrer" className={b.russianReadingUrl ? "lib-outline" : "lib-button"}>
                  Открыть на {publisher} <ArrowUpRight size={17} />
                </a>
                {b.announcementChannel && (
                  <a href={b.announcementChannel} target="_blank" rel="noopener noreferrer" className="lib-outline">
                    Анонсы в Telegram <ArrowUpRight size={17} />
                  </a>
                )}
              </>
            )}
          </div>
          <div className="lib-detail-facts">
            <span>
              <BookOpen size={17} />
              {b.channel ? `${chaptersLabel(b.chapters.length)} в канале` : b.russianReadingUrl ? "Перевод на русском" : "Официальное издание на английском"}
            </span>
            <span>
              <Clock3 size={17} />
              {b.channel ? "Проверяем раз в час" : b.status}
            </span>
          </div>
          {last && (
            <ReadingLink slug={b.slug} chapter={last} className="lib-latest">
              <span>
                Последняя публикация<strong>Глава {last.number}</strong>
              </span>
              <span>
                {date(last.at)}
                <ArrowUpRight size={18} />
              </span>
            </ReadingLink>
          )}
        </div>
      </section>
      <section className="lib-about">
        <div>
          <span className="lib-kicker">ОПИСАНИЕ</span>
          <h2>{manga ? "О манге" : "О манхве"}</h2>
        </div>
        <div>
          <p>{b.about}</p>
          {b.channel ? (
            <p>
              В оглавлении ниже собраны опубликованные главы на русском. Если
              глава разделена на несколько файлов, рядом указаны все части.
            </p>
          ) : b.russianReadingUrl ? (
            <p>Русский перевод можно читать по первой ссылке. Английское издание доступно на {publisher}.</p>
          ) : (
            <p>Список доступных выпусков находится на {publisher}.</p>
          )}
          <details className="lib-aliases">
            <summary>{manga ? "Другие названия этой манги" : "Другие названия этой манхвы"}</summary>
            <p>{Array.from(new Set([b.english, ...b.aliases])).join(" · ")}</p>
          </details>
          {b.channel && <a
            href={b.reference}
            className="lib-reference"
            target="_blank"
            rel="noopener noreferrer"
          >
            Страница произведения у издателя <ArrowUpRight size={13} />
          </a>}
        </div>
      </section>
      {b.channel && <>
        <ChapterDirectory slug={b.slug} title={b.title} chapters={b.chapters} />
        <section className="lib-channel-callout">
        <div>
          <span className="lib-kicker">ПРОДОЛЖЕНИЕ — В КАНАЛЕ</span>
          <h2>Главы в Telegram</h2>
          <p>
            В канале «{b.title}» появляются новые главы.
          </p>
        </div>
          <a
            href={b.channel}
            className="lib-button"
            target="_blank"
            rel="noopener noreferrer"
          >
            Открыть Telegram-канал <ArrowUpRight size={18} />
          </a>
          <FeedbackWidget defaultTitle={b.title} label="Сообщить о проблеме" />
        </section>
      </>}
      <section className="lib-related">
        <div className="lib-section-heading">
          <div>
            <span className="lib-kicker">ПОХОЖИЕ МАНХВЫ</span>
            <h2>Рекомендации</h2>
          </div>
          <Link href="/catalog" className="lib-text-link">
            Весь каталог <ArrowUpRight size={16} />
          </Link>
        </div>
        <div className="lib-related-grid">
          {related.map((x) => (
            <Link href={"/catalog/" + x.slug} key={x.slug}>
              <img
                src={x.cover}
                alt={"Обложка «" + x.title + "»"}
                width={x.coverWidth}
                height={x.coverHeight}
                loading="lazy"
              />
              <div>
                <small>{x.genres.slice(0, 2).join(" / ")}</small>
                <h3>{x.title}</h3>
                <span>
                  {x.channel ? chaptersLabel(x.chapters.length) : "Где читать"} <ArrowUpRight size={15} />
                </span>
              </div>
            </Link>
          ))}
        </div>
      </section>
    </>
  );
}
