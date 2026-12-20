"use client";
import { useState } from "react";
import { MessageSquarePlus, X, Check } from "lucide-react";

export default function FeedbackWidget({
  defaultTitle = "",
  label = "Предложить манхву / Сообщить об ошибке",
}: {
  defaultTitle?: string;
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<"request" | "bug">(defaultTitle ? "bug" : "request");
  const [title, setTitle] = useState(defaultTitle);
  const [chapter, setChapter] = useState("");
  const [message, setMessage] = useState("");
  const [contact, setContact] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type, title, chapter, message, contact }),
      });
      const v = await r.json();
      if (!r.ok) throw Error(v.error || "Ошибка отправки");
      setDone(true);
      setMessage("");
      setChapter("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось отправить");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="lib-feedback-trigger"
        onClick={() => {
          setDone(false);
          setOpen(true);
        }}
      >
        <MessageSquarePlus size={16} /> {label}
      </button>

      {open && (
        <div className="lib-modal-backdrop" role="dialog" aria-modal="true" aria-label={label}>
          <div className="lib-modal">
            <div className="lib-modal-head">
              <strong>{type === "bug" ? "Сообщить о проблеме" : "Предложить манхву"}</strong>
              <button type="button" aria-label="Закрыть" onClick={() => setOpen(false)}>
                <X size={18} />
              </button>
            </div>
            {done ? (
              <div className="lib-modal-done">
                <Check size={24} />
                <p>Спасибо! Сообщение доставлено в панель FRAME.</p>
                <button type="button" className="lib-button" onClick={() => setOpen(false)}>
                  Закрыть
                </button>
              </div>
            ) : (
              <form onSubmit={submit} className="lib-modal-form">
                <div className="lib-modal-tabs">
                  <button
                    type="button"
                    className={type === "request" ? "active" : ""}
                    onClick={() => setType("request")}
                  >
                    Предложить манхву
                  </button>
                  <button
                    type="button"
                    className={type === "bug" ? "active" : ""}
                    onClick={() => setType("bug")}
                  >
                    Ошибка / битая глава
                  </button>
                </div>
                <label>
                  Название тайтла
                  <input
                    type="text"
                    required
                    placeholder="Например: Поднятие уровня в одиночку"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </label>
                {type === "bug" && (
                  <label>
                    Номер главы (если есть)
                    <input
                      type="text"
                      placeholder="Например: 112"
                      value={chapter}
                      onChange={(e) => setChapter(e.target.value)}
                    />
                  </label>
                )}
                <label>
                  Комментарий
                  <textarea
                    rows={3}
                    required={type === "bug"}
                    placeholder={
                      type === "bug"
                        ? "Опишите, что не так (не открывается PDF, пропущена страница…)"
                        : "Почему стоит добавить или ссылка на тайтл (необязательно)"
                    }
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                  />
                </label>
                <label>
                  Ваш Telegram @username (необязательно)
                  <input
                    type="text"
                    placeholder="@username"
                    value={contact}
                    onChange={(e) => setContact(e.target.value)}
                  />
                </label>
                {error && <p className="lib-modal-error">{error}</p>}
                <button type="submit" className="lib-button" disabled={busy}>
                  {busy ? "Отправка…" : "Отправить"}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
