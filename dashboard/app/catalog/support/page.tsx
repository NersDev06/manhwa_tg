import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, CreditCard, Wallet } from "lucide-react";
import { CATALOG } from "@/lib/library";
import CopyDetails from "./copy-details";
import styles from "./support.module.css";

export const metadata: Metadata = {
  title: "Поддержать автора",
  description: "Как поддержать каталог FRAME и публикацию глав в Telegram.",
  alternates: { canonical: CATALOG + "/support" },
  robots: { index: false, follow: true },
};

export default function SupportPage() {
  const card = process.env.FRAME_SUPPORT_CARD?.replace(/\s/g, "") ?? "";
  const wallet = process.env.FRAME_SUPPORT_USDT?.trim() ?? "";
  const hasCard = /^\d{16}$/.test(card);
  const hasWallet = /^0x[\da-fA-F]{40}$/.test(wallet);

  return (
    <article className={styles.page}>
      <Link href="/catalog" className={styles.back}>
        <ArrowLeft size={15} /> В каталог
      </Link>

      <section className={styles.hero} aria-labelledby="support-title">
        <div className={styles.heroCopy}>
          <h1 id="support-title">Поддержать автора</h1>
          <p>Поддержка помогает оплачивать сервер FRAME, который публикует главы в Telegram.</p>
        </div>
        <div className={styles.art} aria-hidden="true">
          <img src="/covers/kak-vyzhit-stranstvuyushchemu-rytsaryu-webtoon.webp" alt="" width={480} height={540} />
          <img src="/covers/ballada-o-voine-webtoon.webp" alt="" width={480} height={540} />
          <img src="/covers/zvyozdnyy-master-mecha-webtoon.webp" alt="" width={480} height={540} />
        </div>
      </section>

      <div className={styles.methods}>
        {hasCard && (
          <section className={styles.method} aria-labelledby="support-card-title">
            <div className={styles.methodHeading}>
              <span className={styles.icon}><CreditCard size={21} aria-hidden="true" /></span>
              <h2 id="support-card-title">Банковская карта</h2>
            </div>
            <CopyDetails value={card} display={card.replace(/(.{4})(?=.)/g, "$1 ")} label="Скопировать номер карты" />
          </section>
        )}
        {hasWallet && (
          <section className={`${styles.method} ${styles.crypto}`} aria-labelledby="support-usdt-title">
            <div className={styles.methodHeading}>
              <span className={styles.icon}><Wallet size={21} aria-hidden="true" /></span>
              <h2 id="support-usdt-title">USDT</h2>
              <span className={styles.network}>BNB Smart Chain · BEP-20</span>
            </div>
            <CopyDetails value={wallet} display={wallet} label="Скопировать адрес USDT" />
          </section>
        )}
        {!hasCard && !hasWallet && <p>Реквизиты пока недоступны.</p>}
      </div>
    </article>
  );
}
