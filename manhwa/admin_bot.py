"""Owner-only controls in the project's bot, independent of channel delivery."""
from html import escape
import json
import logging
from pathlib import Path

from .store import now
from .telegram import DeliveryRejected


log = logging.getLogger(__name__)
DASHBOARD = "https://manhwa-frame.vercel.app/"
HELP = (
    "/status — состояние издателя\n"
    "/queue — очередь и ошибки\n"
    "/channels — подписчики и главы\n"
    "/pause — пауза после текущей главы\n"
    "/resume — возобновить публикации\n"
    "/dashboard — открыть панель"
)


def verified_owner(telegram, channels):
    """Grant access only when all of the configured project channels agree."""
    verified = set()
    for channel in channels:
        rows = telegram.call("getChatAdministrators", {"chat_id": channel})
        creators = [m["user"]["id"] for m in rows
                    if m.get("status") == "creator" and not m["user"].get("is_bot")]
        if len(creators) != 1 or not isinstance(creators[0], int) or creators[0] <= 0:
            return None
        verified.add(creators[0])
        if len(verified) > 1:
            return None
    return next(iter(verified), None)


def owner_command(update, owner, bot, timestamp):
    msg = update.get("message") or {}
    chat, sender = msg.get("chat", {}), msg.get("from", {})
    if chat.get("type") != "private" or chat.get("id") != owner or sender.get("id") != owner:
        return None
    if sender.get("is_bot") or msg.get("forward_origin") or msg.get("via_bot"):
        return None
    sent = msg.get("date")
    if not isinstance(sent, int) or not -10 <= timestamp - sent <= 120:
        return None
    text = msg.get("text")
    if not isinstance(text, str) or not text.strip():
        return None
    command, _, target = text.strip().split(maxsplit=1)[0].lower().partition("@")
    if target and target != bot.lower():
        return None
    return command if command in {"/start", "/help", "/status", "/queue", "/channels", "/pause", "/resume", "/dashboard"} else None


def reply(store, command):
    if command in ("/start", "/help"):
        return "<b>Пульт FRAME</b>\n\n" + HELP
    if command == "/dashboard":
        return f'<a href="{DASHBOARD}">Открыть закрытую панель FRAME</a>'
    if command in ("/pause", "/resume"):
        paused = command == "/pause"
        store.db.runtime.update_one({"_id": "publisher_control"},
            {"$set": {"paused": paused, "updated": now()}}, upsert=True)
        store.event("paused" if paused else "resumed", actor="telegram_owner")
        return ("⏸ Очередь на паузе. Текущая глава может завершиться."
                if paused else "▶️ Публикация включена.")
    if command == "/channels":
        statuses = {x["_id"]: x["total"] for x in store.jobs.aggregate([
            {"$match": {"status": "sent"}},
            {"$group": {"_id": "$subscription", "total": {"$sum": 1}}},
        ])}
        lines = ["<b>Каналы FRAME</b>", "Подписчики · опубликованные главы"]
        for sub in store.subs.find({}, {"metadata.main_title_ru": 1, "main_title_override": 1,
                                      "telegram_stats.subscribers": 1, "enabled": 1}):
            title = sub.get("main_title_override") or sub.get("metadata", {}).get("main_title_ru") or "Канал"
            count = sub.get("telegram_stats", {}).get("subscribers")
            lines.append(f'{"•" if sub.get("enabled") else "⏸"} {escape(title)}: '
                         f'{count if count is not None else "—"} · {statuses.get(sub["_id"], 0)}')
        return "\n".join(lines)
    counts = {x["_id"]: x["total"] for x in store.jobs.aggregate([
        {"$group": {"_id": "$status", "total": {"$sum": 1}}},
    ])}
    lines = [
        f'В очереди: {counts.get("pending", 0)}',
        f'В работе: {counts.get("processing", 0) + counts.get("sending", 0)}',
        f'Ошибок: {counts.get("failed", 0)} · На проверке: {counts.get("uncertain", 0)}',
    ]
    if command == "/queue":
        return "<b>Очередь глав</b>\n\n" + "\n".join(lines)
    control = store.db.runtime.find_one({"_id": "publisher_control"}) or {}
    state = store.db.runtime.find_one({"_id": "worker_state"}) or {}
    lease = store.db.locks.find_one({"_id": "worker"}) or {}
    online = lease.get("expires", now()) > now()
    return ("<b>Издатель FRAME</b>\n\n"
            f'Воркер: {"на связи" if online else "не на связи"}\n'
            f'Публикация: {"на паузе" if control.get("paused") else "включена"}\n'
            f'Опубликовано: {counts.get("sent", 0)}\n' + "\n".join(lines)
            + (f'\nПроверка источников: каждые {state["poll_seconds"] // 60} мин.'
               if isinstance(state.get("poll_seconds"), int) else ""))


def run(store, telegram, stop, lease_ok):
    try:
        if telegram.call("getWebhookInfo", {}).get("url"):
            log.warning("Owner commands unavailable: the project bot has a webhook")
            return
        config = Path(__file__).resolve().parents[1] / "config/channels.json"
        channel_ids = [row["channel"] for row in json.loads(config.read_text())]
        owner = verified_owner(telegram, channel_ids)
        if owner is None:
            log.warning("Owner commands unavailable: channel ownership could not be verified")
            return
        bot = telegram.call("getMe", {})["username"]
        stored = store.db.runtime.find_one({"_id": "owner_bot_offset"}) or {}
        offset = int(stored.get("offset", 0))
    except Exception as exc:
        log.warning("Owner commands could not initialize (%s)", type(exc).__name__)
        return
    log.info("Owner-only Telegram controls ready")
    while not stop.is_set() and lease_ok.is_set():
        try:
            updates = telegram.call("getUpdates", {"offset": offset, "timeout": 14,
                "limit": 20, "allowed_updates": ["message"]}, timeout=(5, 20))
            for update in updates:
                if stop.is_set() or not lease_ok.is_set():
                    return
                command = owner_command(update, owner, bot, now().timestamp())
                if command:
                    try:
                        # Renew before a command can modify the publisher.
                        if not store.renew():
                            return
                        telegram.message(owner, reply(store, command))
                    except Exception as exc:
                        log.warning("Owner command could not complete (%s)", type(exc).__name__)
                offset = max(offset, update["update_id"] + 1)
            if updates:
                store.db.runtime.update_one({"_id": "owner_bot_offset"},
                    {"$max": {"offset": offset}}, upsert=True)
        except DeliveryRejected as exc:
            stop.wait(max(30 if exc.code == 409 else 5, exc.retry_after))
        except Exception as exc:
            log.warning("Owner command polling deferred (%s)", type(exc).__name__)
            stop.wait(10)
