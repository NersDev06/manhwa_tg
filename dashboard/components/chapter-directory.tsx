"use client";
import { useEffect, useMemo, useState } from "react";
import { Search, ArrowUpRight, Bookmark, Check, ChevronLeft, ChevronRight } from "lucide-react";
import { chaptersLabel } from "@/lib/wording";
import type { Chapter } from "@/lib/library-types";
import { readingChanged, readingKey, saveReadingPosition } from "@/lib/reading-position";
import { trackEvent } from "@/lib/track";
import type { ReactNode } from "react";

export function ReadingLink({ slug, title, chapter, className, children }: {
  slug: string; title?: string; chapter: Chapter; className: string; children: ReactNode;
}) {
  const url = chapter.urls[0];
  return <a href={url} target="_blank" rel="noopener noreferrer" className={className}
    onClick={() => {
      saveReadingPosition(slug, chapter.number, url);
      trackEvent({ kind: "site_telegram_click", slug, title, chapter: chapter.number });
    }}>{children}</a>;
}

export default function ChapterDirectory({
  slug,
  title,
  chapters,
}: {
  slug: string;
  title?: string;
  chapters: Chapter[];
}) {
  const [query, setQuery] = useState(""),
    [resume, setResume] = useState<{ number: string; url: string } | null>(
      null,
    );
  useEffect(() => {
    const restore = () => {
      try {
        const x = JSON.parse(localStorage.getItem(readingKey) || "{}")[slug];
        setResume(x && chapters.some((c) => c.number === x.number && c.urls.includes(x.url)) ? x : null);
      } catch {}
    };
    restore();
    window.addEventListener(readingChanged, restore);
    window.addEventListener("storage", restore);
    const hash = window.location.hash.slice(1);
    if (hash.startsWith("chapters-")) {
      const el = document.getElementById(hash);
      if (el instanceof HTMLDetailsElement) el.open = true;
    }
    return () => {
      window.removeEventListener(readingChanged, restore);
      window.removeEventListener("storage", restore);
    };
  }, [slug, chapters]);
  const groups = useMemo(
    () =>
      Array.from({ length: Math.ceil(chapters.length / 50) }, (_, i) => ({
        index: i,
        all: chapters.slice(i * 50, (i + 1) * 50),
        visible: chapters
          .slice(i * 50, (i + 1) * 50)
          .filter(
            (c) => !query || c.number.includes(query.trim().replace(",", ".")),
          ),
      })).filter((g) => g.visible.length),
    [chapters, query],
  );
  function remember(c: Chapter, url: string) {
    const value = { number: c.number, url };
    setResume(value);
    saveReadingPosition(slug, c.number, url);
    trackEvent({ kind: "site_telegram_click", slug, title, chapter: c.number });
  }
  const active = resume ? chapters.findIndex((chapter) => chapter.urls.includes(resume.url)) : -1;
  const previous = active > 0 ? chapters[active - 1] : undefined;
  const next = active >= 0 ? chapters[active + 1] : undefined;
  return (
    <section id="chapters" className="lib-directory">
      <div className="lib-section-heading">
        <div>
          <span className="lib-kicker">ОТ ПЕРВОЙ ДО ПОСЛЕДНЕЙ</span>
          <h2>
            Оглавление <span>{chapters.length}</span>
          </h2>
        </div>
        <label className="lib-search">
          <Search size={19} />
          <input
            type="search"
            inputMode="decimal"
            aria-label="Найти главу по номеру"
            placeholder="Номер главы, например 104.1"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      </div>
      {resume && (
        <>
        <a
          className="lib-resume"
          href={resume.url}
          target="_blank"
          rel="noopener noreferrer"
        >
          <Bookmark size={18} />
          <span>
            Ты открывал главу {resume.number}
            <small>Продолжить чтение в Telegram</small>
          </span>
          <ArrowUpRight size={18} />
        </a>
        {(previous || next) && (
          <nav className="lib-neighbor-chapters" aria-label="Соседние главы">
            {previous && <a href={previous.urls[0]} target="_blank" rel="noopener noreferrer"
              onClick={() => remember(previous, previous.urls[0])}>
              <ChevronLeft size={16} /> Назад · {previous.number}
            </a>}
            {next && <a href={next.urls[0]} target="_blank" rel="noopener noreferrer"
              onClick={() => remember(next, next.urls[0])}>
              Дальше · {next.number} <ChevronRight size={16} />
            </a>}
          </nav>
        )}
        </>
      )}
      <p className="lib-directory-note">
        Нажми на главу, чтобы открыть её пост в Telegram. Отметка последней
        открытой главы сохраняется только в этом браузере.
      </p>
      {groups.map((g) => (
        <details
          key={g.index}
          id={"chapters-" + (g.index + 1)}
          className="lib-chapter-group"
          open={query ? true : undefined}
        >
          <summary>
            <span>
              Главы {g.all[0].number} — {g.all.at(-1)!.number}
            </span>
            <small>{chaptersLabel(g.visible.length)}</small>
          </summary>
          <div className="lib-chapter-grid">
            {g.visible.map((c) => (
              <div
                className={
                  "lib-chapter " +
                  (resume && c.urls.includes(resume.url) ? "was-opened" : "")
                }
                key={c.volume + ":" + c.number}
              >
                <a
                  href={c.urls[0]}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => remember(c, c.urls[0])}
                >
                  <span>Глава {c.number}</span>
                  {resume && c.urls.includes(resume.url) ? (
                    <Check size={14} />
                  ) : (
                    <ArrowUpRight size={13} />
                  )}
                </a>
                {c.urls.length > 1 && (
                  <div className="lib-parts">
                    {c.urls.map((url, i) => (
                      <a
                        key={url}
                        href={url}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => remember(c, url)}
                        aria-label={`Глава ${c.number}, часть ${i + 1}`}
                      >
                        {i + 1}/{c.urls.length}
                      </a>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </details>
      ))}
      {!groups.length && (
        <div className="lib-empty">
          <h3>Такой главы пока нет</h3>
          <p>
            Проверь номер или открой канал, чтобы посмотреть последние
            публикации.
          </p>
          <button onClick={() => setQuery("")}>Показать все главы</button>
        </div>
      )}
    </section>
  );
}
