"""Owner-only controls in the project's bot, independent of channel delivery."""
from datetime import timedelta
from html import escape
import json
import logging
from pathlib import Path
from zoneinfo import ZoneInfo

from .store import now
from .telegram import DeliveryRejected


log = logging.getLogger(__name__)
DASHBOARD = "https://www.manhwareader.app/?tab=stats"
COMMANDS = {
    "stats": "Статистика за 7 дней",
    "channels": "Подписчики и главы по каналам",
    "queue": "Очередь и ошибки",
    "status": "Состояние издателя",
    "dashboard": "Открыть пульт FRAME",
    "pause": "Пауза после текущей главы",
    "resume": "Возобновить публикации",
    "help": "Показать меню FRAME",
}
PANELS = {
    "/stats": "Статистика", "/channels": "Каналы",
    "/queue": "Очередь", "/status": "Издатель",
}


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
    return command if command == "/start" or (command.startswith("/") and command[1:] in COMMANDS) else None


def install_menu(telegram, owner):
    telegram.call("setMyCommands", {
        "scope": {"type": "chat", "chat_id": owner},
        "commands": [{"command": name, "description": label} for name, label in COMMANDS.items()],
    })


def owner_callback(update, owner, bot_id):
    query = update.get("callback_query") or {}
    message = query.get("message") or {}
    chat = message.get("chat", {})
    sender = query.get("from", {})
    if (chat.get("type") != "private" or chat.get("id") != owner or sender.get("id") != owner
            or sender.get("is_bot") or message.get("from", {}).get("id") != bot_id):
        return None
    data = query.get("data")
    message_id = message.get("message_id")
    if (not isinstance(data, str) or not data.startswith("frame:") or data[6:] not in PANELS
            or not isinstance(message_id, int) or message_id <= 0 or not query.get("id")):
        return None
    return data[6:], message_id, query["id"]


def panel_buttons(command):
    active = "/stats" if command in ("/start", "/dashboard") else command
    buttons = [{"text": title, "callback_data": "frame:" + name,
                **({"style": "primary"} if name == active else {})}
               for name, title in PANELS.items()]
    return [buttons[:2], buttons[2:], [{"text": "Открыть веб-панель FRAME", "url": DASHBOARD, "style": "success"}]]


def weekly_summary(store):
    since = now() - timedelta(days=7)
    day = since.astimezone(ZoneInfo("Asia/Bishkek")).date().isoformat()
    previous = {row["subscription"]: row["subscribers"]
                for row in store.db.channel_audience.find({"day": day})}
    current = {sub["_id"]: sub.get("telegram_stats", {}).get("subscribers")
               for sub in store.subs.find({}, {"telegram_stats.subscribers": 1})}
    matched = [count - previous[key] for key, count in current.items()
               if isinstance(count, int) and isinstance(previous.get(key), int)]
    match = {"status": "sent", "sent_at": {"$gte": since}}
    rows = list(store.jobs.aggregate([
        {"$match": match},
        {"$group": {"_id": None, "chapters": {"$sum": 1}, "bytes": {"$sum": "$pdf_stats.bytes"}}},
    ]))
    week = rows[0] if rows else {"chapters": 0, "bytes": 0}
    measured_channels = sum(isinstance(count, int) for count in current.values())
    audience = sum(count for count in current.values() if isinstance(count, int))
    delta = f"{sum(matched):+d} · замеры по {len(matched)} из {len(current)} каналов" if matched else "недостаточно замеров"
    measured_jobs = store.jobs.count_documents({**match, "pdf_stats.bytes": {"$type": "number"}})
    volume = f'{week["bytes"] / 1e6:.1f} МБ' if measured_jobs or not week["chapters"] else "нет данных"
    if 0 < measured_jobs < week["chapters"]:
        volume += f' · замерено {measured_jobs} из {week["chapters"]} глав'
    return ("<b>FRAME · Статистика</b>\nПоследние 7 дней\n\n"
            "<b>Публикации</b>\n"
            f'Опубликовано глав  <b>{week["chapters"]}</b>\n'
            f"Объём PDF  <b>{volume}</b>\n\n"
            "<b>Аудитория</b>\n"
            f"Подписки сейчас  <b>{audience if measured_channels else 'нет данных'}</b>\n"
            f"Изменение за неделю  <b>{delta}</b>")


def reply(store, command):
    if command == "/help":
        return "<b>Пульт FRAME</b>\n\n" + "\n".join(f"/{name} — {label}" for name, label in COMMANDS.items())
    if command in ("/start", "/stats", "/dashboard"):
        return weekly_summary(store)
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
        lines = ["<b>FRAME · Каналы</b>", "Подписчики · опубликованные главы", ""]
        for sub in store.subs.find({}, {"metadata.main_title_ru": 1, "main_title_override": 1,
                                      "telegram_stats.subscribers": 1, "enabled": 1}):
            title = sub.get("main_title_override") or sub.get("metadata", {}).get("main_title_ru") or "Канал"
            count = sub.get("telegram_stats", {}).get("subscribers")
            lines.append(f'{escape(title)}{" · пауза" if not sub.get("enabled") else ""}\n'
                         f'<b>{count if count is not None else "—"} · {statuses.get(sub["_id"], 0)}</b>')
        return "\n".join(lines)
    counts = {x["_id"]: x["total"] for x in store.jobs.aggregate([
        {"$group": {"_id": "$status", "total": {"$sum": 1}}},
    ])}
    lines = [
        f'В очереди  <b>{counts.get("pending", 0)}</b>',
        f'В работе  <b>{counts.get("processing", 0) + counts.get("sending", 0)}</b>',
        f'Ошибок  <b>{counts.get("failed", 0)}</b>  ·  На проверке  <b>{counts.get("uncertain", 0)}</b>',
    ]
    if command == "/queue":
        return "<b>FRAME · Очередь глав</b>\n\n" + "\n".join(lines)
    control = store.db.runtime.find_one({"_id": "publisher_control"}) or {}
    state = store.db.runtime.find_one({"_id": "worker_state"}) or {}
    lease = store.db.locks.find_one({"_id": "worker"}) or {}
    online = lease.get("expires", now()) > now()
    return ("<b>FRAME · Издатель</b>\n\n"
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
        bot = telegram.call("getMe", {})
        stored = store.db.runtime.find_one({"_id": "owner_bot_offset"}) or {}
        offset = int(stored.get("offset", 0))
    except Exception as exc:
        log.warning("Owner commands could not initialize (%s)", type(exc).__name__)
        return
    try:
        install_menu(telegram, owner)
    except Exception as exc:
        log.warning("Owner command menu could not initialize (%s)", type(exc).__name__)
    log.info("Owner-only Telegram controls ready")
    while not stop.is_set() and lease_ok.is_set():
        try:
            updates = telegram.call("getUpdates", {"offset": offset, "timeout": 14,
                "limit": 20, "allowed_updates": ["message", "callback_query"]}, timeout=(5, 20))
            for update in updates:
                if stop.is_set() or not lease_ok.is_set():
                    return
                command = owner_command(update, owner, bot["username"], now().timestamp())
                callback = owner_callback(update, owner, bot["id"])
                if command or callback:
                    try:
                        # Renew before a command can modify the publisher.
                        if not store.renew():
                            return
                        if callback:
                            panel, message_id, query_id = callback
                            telegram.call("answerCallbackQuery", {"callback_query_id": query_id})
                            telegram.call("editMessageText", {
                                "chat_id": owner, "message_id": message_id,
                                "text": reply(store, panel), "parse_mode": "HTML",
                                "link_preview_options": {"is_disabled": True},
                                "reply_markup": {"inline_keyboard": panel_buttons(panel)},
                            })
                        else:
                            telegram.message(owner, reply(store, command), panel_buttons(command))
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
