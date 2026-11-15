import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowDown,
  ArrowUpRight,
  BookOpen,
  Clock3,
  ListTree,
} from "lucide-react";
import LibraryExplorer from "@/components/library-explorer";
import {
  CATALOG,
  getBooks,
  summarize,
  jsonLd,
  formatNumber,
  date,
} from "@/lib/library";
export const revalidate = 300;
export const metadata: Metadata = {
  title: { absolute: "Манхва на русском — каталог Telegram-каналов | FRAME" },
  description: "Каталог манхвы на русском: новые серии, рекомендации, оглавления Telegram-каналов и ссылки на официальное чтение.",
  keywords: ["манхва", "манхва на русском", "читать манхву", "telegram манхва", "корейские комиксы", "webtoon"],
  alternates: { canonical: CATALOG },
  openGraph: {
    title: "FRAME — найди свою следующую манхву",
    description:
      "Новые серии, рекомендации и прямые ссылки на чтение.",
    url: CATALOG,
    type: "website",
    locale: "ru_RU",
    siteName: "FRAME",
    images: [{ url: CATALOG + "/og/library", width: 1200, height: 630, alt: "Каталог манхвы FRAME" }],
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
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLd({
            "@context": "https://schema.org",
            "@type": "CollectionPage",
            name: "FRAME — каталог манхвы на русском",
            url: CATALOG,
            mainEntity: {
              "@type": "ItemList",
              itemListElement: books.map((b, i) => ({
                "@type": "ListItem",
                position: i + 1,
                url: CATALOG + "/" + b.slug,
                name: b.title,
              })),
            },
          }),
        }}
      />
      <section className="lib-hero">
        <div className="lib-hero-copy">
          <span className="lib-kicker">РАЗНЫЕ МИРЫ. ОДНА ПОЛКА.</span>
          <h1>
            История найдётся.
            <br />
            <em>Осталось открыть.</em>
          </h1>
          <p>
            Манхва на русском — от уютной фермы в башне до второго шанса на поле
            боя. Выбирай историю, находи нужную главу в Telegram или открывай страницу издателя.
          </p>
          <div className="lib-hero-actions">
            <a href="#titles" className="lib-button">
              Выбрать манхву <ArrowDown size={17} />
            </a>
            <Link href="/catalog/guide" className="lib-text-link">
              Как здесь всё устроено <ArrowUpRight size={16} />
            </Link>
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
              <span>FRAME / {String(i + 1).padStart(2, "0")}</span>
            </div>
          ))}
          <span className="lib-art-label">ОТКРОЙ СВОЮ СЛЕДУЮЩУЮ</span>
        </div>
      </section>
      <section className="lib-promise" aria-label="О каталоге">
        <span>
          <BookOpen size={20} />
          <strong>Главы по порядку</strong>
          <small>С прямыми ссылками на посты</small>
        </span>
        <span>
          <ListTree size={20} />
          <strong>Нужное название найдётся</strong>
          <small>На русском и английском</small>
        </span>
        <span>
          <Clock3 size={20} />
          <strong>Следим за продолжением</strong>
          <small>Проверяем источники раз в час</small>
        </span>
      </section>
      <LibraryExplorer books={books.map(summarize)} recent={recent} />
      <section className="lib-how">
        <div>
          <span className="lib-kicker">С ЧЕГО НАЧАТЬ</span>
          <h2>
            Выбрать. Открыть.
            <br />
            Устроиться поудобнее.
          </h2>
          <Link href="/catalog/guide" className="lib-text-link">
            Короткая инструкция <ArrowUpRight size={16} />
          </Link>
        </div>
        <ol>
          <li>
            <span>01</span>
            <div>
              <h3>Найди свою манхву</h3>
              <p>По названию, альтернативному переводу или любимому жанру.</p>
            </div>
          </li>
          <li>
            <span>02</span>
            <div>
              <h3>Открой оглавление</h3>
              <p>
                Начни с первой главы или перейди к той, на которой остановился.
              </p>
            </div>
          </li>
          <li>
            <span>03</span>
            <div>
              <h3>Открой историю</h3>
              <p>
                Если у истории есть оглавление, открой нужный пост в Telegram.
                У рекомендаций есть ссылка на официальное издание.
              </p>
            </div>
          </li>
        </ol>
      </section>
      <section className="lib-faq">
        <span className="lib-kicker">ПОПУЛЯРНЫЕ ВОПРОСЫ</span>
        <h2>Перед первой главой</h2>
        <details>
          <summary>Что такое манхва?</summary>
          <p>
            Так называют корейские комиксы. В этой подборке — истории разных
            жанров: фэнтези, экшен, романтика, комедия и драма.
          </p>
        </details>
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
