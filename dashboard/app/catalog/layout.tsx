import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { SITE } from "@/lib/library";
import "./library.css";
import "./editorial.css";
export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  robots: { index: true, follow: true },
  title: {
    default: "Манхва на русском — каталог каналов | FRAME",
    template: "%s | FRAME",
  },
  description:
    "Каталог манхвы на русском: описания, варианты названий и оглавления с прямыми ссылками на главы в Telegram.",
};
export default function LibraryLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="library">
      <a className="lib-skip" href="#library-main">
        К содержимому
      </a>
      <header className="lib-header">
        <Link
          href="/catalog"
          className="lib-brand"
          aria-label="FRAME — каталог манхвы"
        >
          <img src="/icon.svg" width={34} height={34} alt="" />
          <span>
            FRAME<small>БИБЛИОТЕКА МАНХВЫ</small>
          </span>
        </Link>
        <nav aria-label="Навигация каталога">
          <Link href="/catalog#titles">Каталог</Link>
          <Link href="/catalog#fresh-chapters">Главы</Link>
          <Link href="/catalog/guide">
            Как читать <ArrowUpRight size={14} />
          </Link>
          <Link href="/catalog/support" className="lib-support-link" aria-label="Поддержать автора">
            Поддержать
          </Link>
        </nav>
        <span className="lib-header-note">
          <i /> Telegram / WEBTOON
        </span>
      </header>
      <main id="library-main">{children}</main>
      <footer className="lib-footer">
        <Link href="/catalog" className="lib-brand">
          <img src="/icon.svg" width={28} height={28} alt="" />
          <span>
            FRAME<small>КАТАЛОГ МАНХВЫ</small>
          </span>
        </Link>
        <div>
          <Link href="/catalog">Все произведения</Link>
          <Link href="/catalog/guide">Помощь читателю</Link>
          <Link href="/catalog/support">Поддержать автора</Link>
        </div>
      </footer>
    </div>
  );
}
