"use client";
import { useState } from "react";
import {
  Activity,
  Bell,
  BookOpen,
  Check,
  Eye,
  Heart,
  Inbox,
  MessageCircle,
  MousePointerClick,
  Search,
  Sparkles,
  UserMinus,
  UserPlus,
} from "lucide-react";

export type ActivityItem = {
  _id: string;
  at: string;
  kind: string;
  subscription?: string | null;
  channel_title?: string;
  title?: string;
  slug?: string;
  chapter?: string;
  chapter_hint?: string;
  actor_name?: string;
  actor_username?: string;
  text?: string;
  query?: string;
  total?: number;
  reactions?: { emoji: string; count: number }[];
  source?: string;
  pages?: number;
  feedback_type?: string;
};

export type DailyMetric = {
  day: string;
  subscribers: number | null;
  subscribers_joined: number;
  subscribers_left: number;
  comments: number;
  reactions: number;
  chapters_published: number;
  site_views: number;
  telegram_clicks: number;
  searches: number;
  shelf_adds: number;
  feedback: number;
};

export type FeedbackItem = {
  id: string;
  type: string;
  title: string;
  chapter: string;
  message: string;
  contact: string;
  status: string;
  created: string;
};

export type BotSettings = {
  comments: boolean;
  subscribers: boolean;
  feedback: boolean;
  digest: boolean;
};

export type AnalyticsPayload = {
  today: DailyMetric;
  daily: DailyMetric[];
  activity: ActivityItem[];
  topSearches: { query: string; count: number; last?: string }[];
  topTitles: { slug: string; title: string; views: number; clicks: number }[];
  feedback: FeedbackItem[];
  botSettings: BotSettings;
};

const fmtNum = (n: number) => new Intl.NumberFormat("ru").format(n);
const fmtTime = (s?: string) =>
  s
    ? new Date(s).toLocaleTimeString("ru", {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Asia/Bishkek",
      })
    : "—";
const fmtDate = (s?: string) =>
  s
    ? new Date(s).toLocaleDateString("ru", {
        day: "2-digit",
        month: "2-digit",
        timeZone: "Asia/Bishkek",
      })
    : "";

const FEED_FILTERS = [
  { id: "all", label: "Все события" },
  { id: "subs", label: "Подписчики" },
  { id: "comments", label: "Комментарии" },
  { id: "reactions", label: "Реакции" },
  { id: "site", label: "Сайт и клики" },
  { id: "search", label: "Поиски" },
  { id: "publish", label: "Публикации" },
  { id: "feedback", label: "Заявки" },
] as const;

type FeedFilter = (typeof FEED_FILTERS)[number]["id"];

function matchesFilter(kind: string, filter: FeedFilter): boolean {
  if (filter === "all") return true;
  if (filter === "subs") return kind === "subscriber_joined" || kind === "subscriber_left";
  if (filter === "comments") return kind === "comment_created";
  if (filter === "reactions") return kind === "reaction_updated";
  if (filter === "site")
    return [
      "site_page_view",
      "site_title_view",
      "site_telegram_click",
      "site_shelf_add",
      "site_shelf_remove",
      "site_support_click",
    ].includes(kind);
  if (filter === "search") return kind === "site_search";
  if (filter === "publish") return kind === "chapter_published";
  if (filter === "feedback") return kind === "feedback_submitted";
  return true;
}

function describeActivity(item: ActivityItem, titleOf: (id: string) => string) {
  const ch = item.channel_title || (item.subscription ? titleOf(item.subscription) : "");
  const actor = item.actor_name
    ? `${item.actor_name}${item.actor_username ? ` (@${item.actor_username})` : ""}`
    : "";

  switch (item.kind) {
    case "subscriber_joined":
      return {
        icon: UserPlus,
        tone: "green",
        heading: `Новый подписчик · ${ch || "Канал"}`,
        detail: actor || "Пользователь подписался на канал",
      };
    case "subscriber_left":
      return {
        icon: UserMinus,
        tone: "amber",
        heading: `Отписка · ${ch || "Канал"}`,
        detail: actor || "Пользователь покинул канал",
      };
    case "comment_created":
      return {
        icon: MessageCircle,
        tone: "blue",
        heading: `Комментарий · ${ch || "Канал"}${item.chapter_hint ? ` · ${item.chapter_hint}` : ""}`,
        detail: `${actor ? actor + ": " : ""}${item.text || ""}`,
      };
    case "reaction_updated":
      return {
        icon: Heart,
        tone: "pink",
        heading: `Реакции · ${ch || "Канал"} (всего ${item.total ?? 0})`,
        detail: (item.reactions || []).map((r) => `${r.emoji} ${r.count}`).join("  "),
      };
    case "chapter_published":
      return {
        icon: BookOpen,
        tone: "green",
        heading: `Опубликована глава ${item.chapter || ""} · ${item.title || ch}`,
        detail: [item.source, item.pages ? `${item.pages} стр.` : ""].filter(Boolean).join(" · "),
      };
    case "site_telegram_click":
      return {
        icon: MousePointerClick,
        tone: "green",
        heading: `Клик «Читать в Telegram» · ${item.title || item.slug || "Каталог"}`,
        detail: item.chapter ? `Глава ${item.chapter}` : "Переход в канал из каталога",
      };
    case "site_title_view":
      return {
        icon: Eye,
        tone: "neutral",
        heading: `Просмотр тайтла · ${item.title || item.slug || ""}`,
        detail: "Открыта страница серии на сайте",
      };
    case "site_page_view":
      return {
        icon: Eye,
        tone: "neutral",
        heading: `Визит в каталог`,
        detail: item.title || "Главная страница каталога",
      };
    case "site_search":
      return {
        icon: Search,
        tone: "blue",
        heading: `Поиск на сайте: «${item.query || ""}»`,
        detail: "Запрос читателя в каталоге",
      };
    case "site_shelf_add":
      return {
        icon: Sparkles,
        tone: "green",
        heading: `Добавлено на полку · ${item.title || item.slug || ""}`,
        detail: "Читатель сохранил манхву в закладки",
      };
    case "site_shelf_remove":
      return {
        icon: Sparkles,
        tone: "neutral",
        heading: `Убрано с полки · ${item.title || item.slug || ""}`,
        detail: "Удалено из закладок читателя",
      };
    case "site_support_click":
      return {
        icon: Heart,
        tone: "pink",
        heading: `Открыта поддержка проекта`,
        detail: item.title || "Клик по поддержке",
      };
    case "feedback_submitted":
      return {
        icon: Inbox,
        tone: "amber",
        heading: `${item.feedback_type === "bug" ? "Жалоба / ошибка" : "Заявка на манхву"} · ${item.title || ""}`,
        detail: `${actor ? actor + ": " : ""}${item.text || ""}`,
      };
    default:
      return {
        icon: Activity,
        tone: "neutral",
        heading: item.kind,
        detail: item.text || ch || "",
      };
  }
}

export function LiveFeedPanel({
  analytics,
  titleOf,
  onToggleSetting,
  onToggleFeedback,
  busy,
}: {
  analytics: AnalyticsPayload;
  titleOf: (id: string) => string;
  onToggleSetting: (key: keyof BotSettings, value: boolean) => Promise<void>;
  onToggleFeedback: (id: string, status: "done" | "new") => Promise<void>;
  busy: boolean;
}) {
  const [filter, setFilter] = useState<FeedFilter>("all");
  const filtered = analytics.activity.filter((a) => matchesFilter(a.kind, filter));
  const openFeedback = analytics.feedback.filter((f) => f.status === "new");

  return (
    <div className="analytics-stack">
      <section className="today-strip">
        <div className="today-card">
          <span>Подписчики сегодня</span>
          <strong>
            +{fmtNum(analytics.today.subscribers_joined)} / -{fmtNum(analytics.today.subscribers_left)}
          </strong>
          <small>по событиям Telegram</small>
        </div>
        <div className="today-card">
          <span>Комментарии</span>
          <strong>{fmtNum(analytics.today.comments)}</strong>
          <small>в группах обсуждения</small>
        </div>
        <div className="today-card">
          <span>Просмотры сайта</span>
          <strong>{fmtNum(analytics.today.site_views)}</strong>
          <small>каталог и карточки серий</small>
        </div>
        <div className="today-card">
          <span>Клики в Telegram</span>
          <strong>{fmtNum(analytics.today.telegram_clicks)}</strong>
          <small>переходы на чтение</small>
        </div>
      </section>

      <div className="analytics-two-col">
        <section className="panel">
          <div className="panel-heading">
            <h2>
              <Activity size={17} /> Живая лента действий
            </h2>
            <span className="count-badge">{filtered.length}</span>
          </div>
          <div className="pill-row">
            {FEED_FILTERS.map((f) => (
              <button
                key={f.id}
                className={"filter-pill " + (filter === f.id ? "active" : "")}
                onClick={() => setFilter(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>
          {filtered.length === 0 ? (
            <p className="empty">
              Пока нет событий в этой категории. Как только появятся новые подписчики, комментарии или клики на сайте — они сразу отобразятся здесь.
            </p>
          ) : (
            <div className="feed-list">
              {filtered.map((item) => {
                const info = describeActivity(item, titleOf);
                const Icon = info.icon;
                return (
                  <div className="recent-row feed-row" key={item._id}>
                    <span className={"sent-icon tone-" + info.tone}>
                      <Icon size={15} />
                    </span>
                    <div className="feed-body">
                      <strong>{info.heading}</strong>
                      {info.detail && <small>{info.detail}</small>}
                    </div>
                    <time>
                      {fmtDate(item.at)} · {fmtTime(item.at)}
                    </time>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <div className="analytics-side">
          <section className="panel">
            <div className="panel-heading">
              <h2>
                <Inbox size={17} /> Заявки и жалобы
              </h2>
              <span className="count-badge">{openFeedback.length} новых</span>
            </div>
            {analytics.feedback.length === 0 ? (
              <p className="muted">Читатели пока не отправляли заявок через форму на сайте.</p>
            ) : (
              <div className="feedback-list">
                {analytics.feedback.slice(0, 12).map((f) => (
                  <div className={"feedback-item " + (f.status === "done" ? "done" : "")} key={f.id}>
                    <div className="feedback-head">
                      <span className={"state-badge " + (f.type === "bug" ? "amber" : "green")}>
                        {f.type === "bug" ? "Ошибка" : f.type === "request" ? "Заявка" : "Сообщение"}
                      </span>
                      <time>{fmtDate(f.created)} · {fmtTime(f.created)}</time>
                    </div>
                    <strong>{f.title || "Без названия"}{f.chapter ? ` · Глава ${f.chapter}` : ""}</strong>
                    {f.message && <p>{f.message}</p>}
                    <div className="feedback-foot">
                      <small className="muted">{f.contact || "Анонимно"}</small>
                      <button
                        className="mini-action"
                        disabled={busy}
                        onClick={() => void onToggleFeedback(f.id, f.status === "done" ? "new" : "done")}
                      >
                        <Check size={13} /> {f.status === "done" ? "Вернуть" : "Готово"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="panel">
            <div className="panel-heading">
              <h2>
                <Bell size={17} /> Уведомления в Telegram
              </h2>
            </div>
            <p className="muted" style={{ marginBottom: 12 }}>
              Что присылать тебе в личные сообщения от бота:
            </p>
            <div className="toggle-list">
              {(
                [
                  ["comments", "Новые комментарии читателей"],
                  ["subscribers", "Новые подписчики и отписки"],
                  ["feedback", "Заявки и жалобы с сайта"],
                  ["digest", "Ежедневная сводка (21:00 Бишкек)"],
                ] as const
              ).map(([key, label]) => (
                <label className="toggle-row" key={key}>
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    checked={analytics.botSettings[key]}
                    disabled={busy}
                    onChange={(e) => void onToggleSetting(key, e.target.checked)}
                  />
                </label>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

const CHART_METRICS = [
  { key: "telegram_clicks", label: "Клики в Telegram" },
  { key: "site_views", label: "Просмотры сайта" },
  { key: "subscribers_joined", label: "Новые подписчики" },
  { key: "comments", label: "Комментарии" },
  { key: "chapters_published", label: "Главы" },
] as const;

type ChartMetric = (typeof CHART_METRICS)[number]["key"];

export function DeepStatsPanel({ analytics }: { analytics: AnalyticsPayload }) {
  const [metric, setMetric] = useState<ChartMetric>("telegram_clicks");
  const totals14 = analytics.daily.reduce(
    (acc, d) => ({
      joined: acc.joined + d.subscribers_joined,
      left: acc.left + d.subscribers_left,
      comments: acc.comments + d.comments,
      reactions: acc.reactions + d.reactions,
      views: acc.views + d.site_views,
      clicks: acc.clicks + d.telegram_clicks,
      searches: acc.searches + d.searches,
    }),
    { joined: 0, left: 0, comments: 0, reactions: 0, views: 0, clicks: 0, searches: 0 },
  );
  const ctr = totals14.views > 0 ? ((totals14.clicks / totals14.views) * 100).toFixed(1) : "0.0";
  const maxVal = Math.max(1, ...analytics.daily.map((d) => Number(d[metric] || 0)));

  return (
    <div className="analytics-stack" style={{ marginBottom: 20 }}>
      <section className="today-strip">
        <div className="today-card">
          <span>Подписчики (14 дн.)</span>
          <strong>+{fmtNum(totals14.joined)} / -{fmtNum(totals14.left)}</strong>
          <small>чистый прирост: {totals14.joined - totals14.left >= 0 ? "+" : ""}{totals14.joined - totals14.left}</small>
        </div>
        <div className="today-card">
          <span>Комментарии и реакции</span>
          <strong>{fmtNum(totals14.comments)} / {fmtNum(totals14.reactions)}</strong>
          <small>вовлечённость за 14 дней</small>
        </div>
        <div className="today-card">
          <span>Сайт → Telegram</span>
          <strong>{fmtNum(totals14.clicks)}</strong>
          <small>из {fmtNum(totals14.views)} просмотров · CTR {ctr}%</small>
        </div>
        <div className="today-card">
          <span>Поиски на сайте</span>
          <strong>{fmtNum(totals14.searches)}</strong>
          <small>уникальных запросов: {analytics.topSearches.length}</small>
        </div>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <h2>Динамика за 14 дней</h2>
          <div className="pill-row" style={{ margin: 0 }}>
            {CHART_METRICS.map((m) => (
              <button
                key={m.key}
                className={"filter-pill " + (metric === m.key ? "active" : "")}
                onClick={() => setMetric(m.key)}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
        <div className="bar-chart trend-14" role="img" aria-label="Динамика выбранного показателя за 14 дней">
          {analytics.daily.map((d) => {
            const val = Number(d[metric] || 0);
            return (
              <div key={d.day} title={`${d.day}: ${val}`}>
                <i style={{ height: `${Math.max(3, (val / maxVal) * 100)}%` }} />
                <span>{d.day.slice(5)}</span>
              </div>
            );
          })}
        </div>
      </section>

      <div className="analytics-two-col equal">
        <section className="panel">
          <div className="panel-heading">
            <h2>Топ тайтлов на сайте (30 дней)</h2>
            <span className="count-badge">{analytics.topTitles.length}</span>
          </div>
          {analytics.topTitles.length === 0 ? (
            <p className="muted">Данные появятся после первых просмотров и кликов в каталоге.</p>
          ) : (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Тайтл</th>
                    <th>Просмотры</th>
                    <th>Клики в TG</th>
                    <th>CTR</th>
                  </tr>
                </thead>
                <tbody>
                  {analytics.topTitles.map((t) => (
                    <tr key={t.slug}>
                      <td><strong>{t.title}</strong></td>
                      <td>{fmtNum(t.views)}</td>
                      <td>{fmtNum(t.clicks)}</td>
                      <td>{t.views > 0 ? `${Math.round((t.clicks / t.views) * 100)}%` : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="panel">
          <div className="panel-heading">
            <h2>Что ищут читатели (30 дней)</h2>
            <span className="count-badge">{analytics.topSearches.length}</span>
          </div>
          {analytics.topSearches.length === 0 ? (
            <p className="muted">Поисковые запросы из каталога появятся здесь автоматически.</p>
          ) : (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Запрос</th>
                    <th>Раз</th>
                  </tr>
                </thead>
                <tbody>
                  {analytics.topSearches.map((s) => (
                    <tr key={s.query}>
                      <td><strong>{s.query}</strong></td>
                      <td>{fmtNum(s.count)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
