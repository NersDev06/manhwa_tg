"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Search, ArrowUpRight, ArrowRight, Bookmark, X } from "lucide-react";
import { chaptersLabel } from "@/lib/wording";
import type { BookSummary, FreshChapter } from "@/lib/library-types";
import { saveReadingPosition } from "@/lib/reading-position";
import { trackEvent } from "@/lib/track";
const normalize = (s: string) =>
  s
    .toLocaleLowerCase("ru")
    .replaceAll("ё", "е")
    .replace(/[^\p{L}\p{N}]+/gu, " ");
const shelfKey = "frame-shelf-v1";

export default function LibraryExplorer({ books, recent }: { books: BookSummary[]; recent: FreshChapter[] }) {
  const [query, setQuery] = useState(""),
    [genre, setGenre] = useState("Все"),
    [order, setOrder] = useState("editorial"),
    [spotlight, setSpotlight] = useState(false),
    [shelfOnly, setShelfOnly] = useState(false),
    [favorites, setFavorites] = useState<string[]>([]);
  useEffect(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(shelfKey) || "[]");
      if (Array.isArray(saved)) setFavorites(books.filter((book) => saved.includes(book.slug)).map((book) => book.slug));
    } catch {}
  }, [books]);
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) return;
    const timer = setTimeout(() => {
      trackEvent({ kind: "site_search", query: trimmed });
    }, 900);
    return () => clearTimeout(timer);
  }, [query]);
  function toggleFavorite(slug: string) {
    const exists = favorites.includes(slug);
    const next = exists ? favorites.filter((saved) => saved !== slug) : [...favorites, slug];
    setFavorites(next);
    try { localStorage.setItem(shelfKey, JSON.stringify(next)); } catch {}
    const book = books.find((b) => b.slug === slug);
    trackEvent({ kind: exists ? "site_shelf_remove" : "site_shelf_add", slug, title: book?.title });
  }
  const updates = (shelfOnly ? recent.filter((chapter) => favorites.includes(chapter.slug)) : recent).slice(0, 6);
  const genres = [
    "Все",
    "Фэнтези",
    "Экшен",
    "Регрессия",
    "Романтика",
    "Драма",
    "Комедия",
  ];
  const found = useMemo(
    () =>
      books
        .filter(
          (b) =>
            (genre === "Все" || b.genres.includes(genre)) &&
            (!shelfOnly || favorites.includes(b.slug)) &&
            (!spotlight || Boolean(b.spotlight)) &&
            normalize([b.title, b.english, ...b.aliases].join(" ")).includes(
              normalize(query),
            ),
        )
        .sort((a, b) =>
          order === "alphabet"
            ? a.title.localeCompare(b.title, "ru")
            : order === "chapters"
              ? b.count - a.count
              : order === "latest"
                ? (b.latestAt || "").localeCompare(a.latestAt || "")
                : Number(Boolean(b.spotlight)) - Number(Boolean(a.spotlight)),
        ),
    [books, favorites, genre, order, query, shelfOnly, spotlight],
  );
  return (
    <>
    <section id="fresh-chapters" className="lib-titles lib-fresh-section" aria-labelledby="fresh-heading">
      <div className="lib-section-heading">
        <div>
          <span className="lib-kicker">PDF В TELEGRAM</span>
          <h2 id="fresh-heading">Свежие главы</h2>
        </div>
        <div className="lib-genres">
          <button aria-pressed={shelfOnly} className={shelfOnly ? "selected" : ""} onClick={() => setShelfOnly((value) => !value)}>
            Моя полка{favorites.length > 0 ? ` · ${favorites.length}` : ""}
          </button>
        </div>
      </div>
      {updates.length ? (
        <div className="lib-fresh-grid">
          {updates.map((chapter) => (
            <a className="lib-fresh-link" href={chapter.url} key={chapter.url} target="_blank" rel="noopener noreferrer"
              onClick={() => {
                saveReadingPosition(chapter.slug, chapter.number, chapter.url);
                trackEvent({ kind: "site_telegram_click", slug: chapter.slug, title: chapter.title, chapter: chapter.number });
              }}>
              <span>
                <strong>{chapter.title} · глава {chapter.number}</strong>
                <small>{chapter.label} · PDF в Telegram</small>
              </span>
              <ArrowUpRight size={17} />
            </a>
          ))}
        </div>
      ) : (
        <p className="lib-directory-note">{shelfOnly && !favorites.length
          ? "Добавь любимую манхву кнопкой закладки на карточке."
          : "На этой полке пока нет опубликованных глав."}</p>
      )}
    </section>
    <section id="titles" className="lib-titles">
      <div className="lib-section-heading">
        <div>
          <span className="lib-kicker">ВСЕ ТАЙТЛЫ</span>
          <h2>
            {shelfOnly ? "Моя полка" : "Манхвы"} <span>{shelfOnly ? favorites.length : books.length}</span>
          </h2>
        </div>
        <label className="lib-search">
          <Search size={19} />
          <input
            type="search"
            aria-label="Поиск манхвы по названию"
            placeholder="Название на русском или английском…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {query && (
            <button onClick={() => setQuery("")} aria-label="Очистить поиск">
              <X size={17} />
            </button>
          )}
        </label>
      </div>
      <div className="lib-filters">
        <div className="lib-genres" aria-label="Фильтры каталога">
          <button aria-pressed={shelfOnly} className={shelfOnly ? "selected" : ""} onClick={() => setShelfOnly((value) => !value)}>
            {shelfOnly ? "Только моя полка" : "Моя полка"}
          </button>
          <button
            aria-pressed={spotlight}
            className={spotlight ? "lib-spotlight-toggle selected" : "lib-spotlight-toggle"}
            onClick={() => setSpotlight((value) => !value)}
          >
            В фокусе
          </button>
          {genres.map((g) => (
            <button
              key={g}
              aria-pressed={genre === g}
              className={genre === g ? "selected" : ""}
              onClick={() => setGenre(g)}
            >
              {g}
            </button>
          ))}
        </div>
        <label className="lib-order">
          Порядок{" "}
          <select
            aria-label="Порядок произведений"
            value={order}
            onChange={(e) => setOrder(e.target.value)}
          >
            <option value="editorial">Рекомендации FRAME</option>
            <option value="latest">Недавно обновились</option>
            <option value="chapters">Больше глав</option>
            <option value="alphabet">По алфавиту</option>
          </select>
        </label>
      </div>
      <p className="lib-results" role="status">
        Найдено произведений: {found.length}
      </p>
      <div className="lib-book-grid">
        {found.map((b, i) => (
          <article
            className="lib-book-card"
            key={b.slug}
            style={{ "--book-tone": b.tone } as React.CSSProperties}
          >
            <Link
              href={"/catalog/" + b.slug}
              className="lib-cover-scene"
              aria-label={"Открыть " + b.title}
            >
              <span className="lib-cover-number">
                {String(books.findIndex((x) => x.slug === b.slug) + 1).padStart(
                  2,
                  "0",
                )}
              </span>
              <div className="lib-cover-book">
                <img
                  src={b.cover}
                  alt={"Обложка манхвы «" + b.title + "»"}
                  width={b.coverWidth}
                  height={b.coverHeight}
                  loading={i < 4 ? "eager" : "lazy"}
                />
              </div>
              <span className="lib-cover-open">
                <ArrowUpRight size={20} />
              </span>
            </Link>
            <div className="lib-card-copy">
              <span className="lib-card-genre">
                {b.genres.slice(0, 2).join(" / ")}
                {b.spotlight && <strong className="lib-spotlight-badge">{b.spotlight}</strong>}
              </span>
              <h3>
                <Link href={"/catalog/" + b.slug}>{b.title}</Link>
              </h3>
              <button type="button" className="lib-save-book" aria-pressed={favorites.includes(b.slug)}
                aria-label={(favorites.includes(b.slug) ? "Убрать с моей полки: " : "Добавить на мою полку: ") + b.title}
                onClick={() => toggleFavorite(b.slug)}>
                <Bookmark size={17} fill={favorites.includes(b.slug) ? "currentColor" : "none"} />
              </button>
              <p>{b.description}</p>
              <div className="lib-card-bottom">
                <span>
                  {b.channel ? chaptersLabel(b.count) : "Официальное чтение"}{" "}
                  {b.latest && <small>Последняя: {b.latest}</small>}
                </span>
                <Link
                  href={"/catalog/" + b.slug}
                  aria-label={(b.channel ? "Оглавление: " : "Подробнее: ") + b.title}
                >
                  <ArrowRight size={22} />
                </Link>
              </div>
            </div>
          </article>
        ))}
      </div>
      {!found.length && (
        <div className="lib-empty">
          <Search size={30} />
          <h3>Ничего не найдено</h3>
          <p>Измени запрос или сбрось фильтры.</p>
          <button
            onClick={() => {
              setQuery("");
              setGenre("Все");
              setSpotlight(false);
              setShelfOnly(false);
            }}
          >
            Сбросить фильтры
          </button>
        </div>
      )}
    </section>
    </>
  );
}
