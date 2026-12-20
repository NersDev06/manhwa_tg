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
    "digest": "Сводка аналитики за сегодня",
    "channels": "Подписчики и главы по каналам",
    "queue": "Очередь и ошибки",
    "status": "Состояние издателя",
    "poll": "Проверить источники сейчас",
    "alerts": "Уведомления о комментариях и событиях",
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


def daily_digest(store):
    today = now().astimezone(ZoneInfo("Asia/Bishkek")).date().isoformat()
    rows = list(store.db.analytics_daily.find({"day": today}))
    joined = sum(r.get("subscribers_joined", 0) for r in rows)
    left = sum(r.get("subscribers_left", 0) for r in rows)
    comments = sum(r.get("comments", 0) for r in rows)
    reactions = sum(r.get("reactions", 0) for r in rows)
    chapters = sum(r.get("chapters_published", 0) for r in rows)
    site_views = sum(r.get("site_views", 0) for r in rows)
    tg_clicks = sum(r.get("telegram_clicks", 0) for r in rows)
    searches = sum(r.get("searches", 0) for r in rows)
    open_feedback = store.db.feedback.count_documents({"status": "new"})
    return (f"<b>FRAME · Сводка за {today}</b>\n\n"
            f"<b>Telegram</b>\n"
            f"Новые подписчики: <b>+{joined}</b> · Отписки: <b>-{left}</b> (итого <b>{joined - left:+d}</b>)\n"
            f"Комментарии: <b>{comments}</b> · Реакции: <b>{reactions}</b>\n"
            f"Опубликовано глав: <b>{chapters}</b>\n\n"
            f"<b>Каталог (сайт)</b>\n"
            f"Просмотры: <b>{site_views}</b> · Клики в Telegram: <b>{tg_clicks}</b>\n"
            f"Поисковых запросов: <b>{searches}</b>\n"
            f"Новых заявок/сообщений: <b>{open_feedback}</b>")


def alert_settings(store):
    doc = store.db.runtime.find_one({"_id": "bot_settings"}) or {}
    return {
        "comments": doc.get("comments", True),
        "subscribers": doc.get("subscribers", False),
        "feedback": doc.get("feedback", True),
        "digest": doc.get("digest", True),
    }


def sub_title(sub):
    if not sub:
        return "Канал"
    return (sub.get("main_title_override")
            or sub.get("metadata", {}).get("main_title_ru")
            or (sub.get("title") or "").split(" / ")[0]
            or "Канал")


def actor_label(user):
    if not user:
        return "Читатель", None, None
    name = " ".join(part for part in (user.get("first_name"), user.get("last_name")) if part).strip() or "Читатель"
    return name, user.get("username"), user.get("id")


def channel_index(store):
    by_channel, by_discussion = {}, {}
    for sub in store.subs.find({}, {"channel": 1, "title": 1, "main_title_override": 1,
                                    "metadata.main_title_ru": 1, "telegram_stats.linked_chat_id": 1}):
        if sub.get("channel") is not None:
            by_channel[str(sub["channel"])] = sub
        linked = (sub.get("telegram_stats") or {}).get("linked_chat_id")
        if linked is not None:
            by_discussion[str(linked)] = sub
    return by_channel, by_discussion


def handle_analytics_update(store, update, by_channel, by_discussion, telegram=None, owner=None):
    """Capture real-time Telegram subscriber, comment, and reaction events."""
    member = update.get("chat_member")
    if member:
        chat_id = str((member.get("chat") or {}).get("id", ""))
        sub = by_channel.get(chat_id)
        if sub:
            old_st = (member.get("old_chat_member") or {}).get("status")
            new_st = (member.get("new_chat_member") or {}).get("status")
            user = (member.get("new_chat_member") or {}).get("user") or member.get("from")
            if user and not user.get("is_bot"):
                name, username, uid = actor_label(user)
                joined = old_st in ("left", "kicked", "restricted", None) and new_st in ("member", "administrator", "creator")
                left = old_st in ("member", "administrator") and new_st in ("left", "kicked")
                if joined or left:
                    kind = "subscriber_joined" if joined else "subscriber_left"
                    inc = {"subscribers_joined": 1} if joined else {"subscribers_left": 1}
                    store.record_activity(kind, sub["_id"], daily_inc=inc,
                        actor_id=uid, actor_name=name, actor_username=username,
                        channel_title=sub_title(sub))
                    if telegram and owner and alert_settings(store).get("subscribers"):
                        badge = "➕ Новый подписчик" if joined else "➖ Отписка"
                        handle = f" (@{username})" if username else ""
                        try:
                            telegram.message(owner, f"<b>{badge}</b> · {escape(sub_title(sub))}\n{escape(name)}{escape(handle)}")
                        except Exception:
                            pass
        return

    reaction = update.get("message_reaction_count")
    if reaction:
        chat_id = str((reaction.get("chat") or {}).get("id", ""))
        sub = by_channel.get(chat_id)
        if sub:
            msg_id = reaction.get("message_id")
            items = []
            total = 0
            for r in reaction.get("reactions") or []:
                rtype = r.get("type") or {}
                emoji = rtype.get("emoji") or rtype.get("custom_emoji_id") or "⭐"
                cnt = int(r.get("total_count", 0))
                total += cnt
                items.append({"emoji": emoji, "count": cnt})
            store.record_activity("reaction_updated", sub["_id"], daily_inc={"reactions": 1},
                message_id=msg_id, total=total, reactions=items[:8], channel_title=sub_title(sub))
            if msg_id:
                store.jobs.update_one(
                    {"subscription": sub["_id"], "$or": [{"sent_parts.message_id": msg_id}, {"preview_receipt.message_id": msg_id}]},
                    {"$set": {"reactions_total": total, "reactions": items[:8]}},
                )
        return

    msg = update.get("message")
    if msg:
        chat_id = str((msg.get("chat") or {}).get("id", ""))
        sub = by_discussion.get(chat_id)
        if sub and not msg.get("is_automatic_forward"):
            sender = msg.get("from") or {}
            if sender.get("is_bot") or sender.get("id") == 777000:
                return
            name, username, uid = actor_label(sender)
            text = (msg.get("text") or msg.get("caption") or "").strip()
            if not text:
                if msg.get("sticker"):
                    text = f"[Стикер {msg['sticker'].get('emoji', '')}]".strip()
                elif msg.get("photo"):
                    text = "[Фото]"
                elif msg.get("video") or msg.get("animation"):
                    text = "[Видео/GIF]"
                elif msg.get("voice"):
                    text = "[Голосовое]"
                else:
                    return
            reply_msg = msg.get("reply_to_message") or {}
            reply_caption = reply_msg.get("caption") or reply_msg.get("text") or ""
            chapter_hint = reply_caption.splitlines()[0][:80] if reply_caption else None
            store.record_activity("comment_created", sub["_id"], daily_inc={"comments": 1},
                actor_id=uid, actor_name=name, actor_username=username,
                text=text[:500], message_id=msg.get("message_id"),
                chapter_hint=chapter_hint, channel_title=sub_title(sub))
            if telegram and owner and alert_settings(store).get("comments"):
                handle = f" (@{username})" if username else ""
                ctx = f"\n<i>{escape(chapter_hint)}</i>" if chapter_hint else ""
                try:
                    telegram.message(owner,
                        f"💬 <b>Новый комментарий</b> · {escape(sub_title(sub))}{ctx}\n"
                        f"<b>{escape(name)}{escape(handle)}:</b> {escape(text[:300])}")
                except Exception:
                    pass


def reply(store, command):
    if command == "/help":
        return "<b>Пульт FRAME</b>\n\n" + "\n".join(f"/{name} — {label}" for name, label in COMMANDS.items())
    if command == "/digest":
        return daily_digest(store)
    if command == "/poll":
        store.db.runtime.update_one({"_id": "force_poll"}, {"$set": {"requested": now()}}, upsert=True)
        store.event("poll_requested", actor="telegram_owner")
        return "🔎 Внеплановая проверка источников поставлена в очередь."
    if command == "/alerts":
        s = alert_settings(store)
        on = lambda v: "вкл" if v else "выкл"
        return ("<b>FRAME · Уведомления</b>\n\n"
                f"Комментарии: <b>{on(s['comments'])}</b>\n"
                f"Подписчики/отписки: <b>{on(s['subscribers'])}</b>\n"
                f"Заявки с сайта: <b>{on(s['feedback'])}</b>\n"
                f"Ежедневная сводка: <b>{on(s['digest'])}</b>\n\n"
                "Настраивается также в веб-панели.")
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
    by_channel, by_discussion = channel_index(store)
    index_at = now()
    while not stop.is_set() and lease_ok.is_set():
        try:
            if (now() - index_at).total_seconds() > 300:
                by_channel, by_discussion = channel_index(store)
                index_at = now()
            updates = telegram.call("getUpdates", {"offset": offset, "timeout": 14,
                "limit": 30, "allowed_updates": ["message", "callback_query", "chat_member", "message_reaction_count"]}, timeout=(5, 20))
            for update in updates:
                if stop.is_set() or not lease_ok.is_set():
                    return
                handle_analytics_update(store, update, by_channel, by_discussion, telegram=telegram, owner=owner)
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
            # Send daily digest at 21:00 Asia/Bishkek if enabled.
            local_now = now().astimezone(ZoneInfo("Asia/Bishkek"))
            today = local_now.date().isoformat()
            if local_now.hour >= 21 and alert_settings(store).get("digest"):
                sent_digest = store.db.runtime.find_one({"_id": "daily_digest"}) or {}
                if sent_digest.get("day") != today:
                    store.db.runtime.update_one({"_id": "daily_digest"}, {"$set": {"day": today, "at": now()}}, upsert=True)
                    try:
                        telegram.message(owner, daily_digest(store), panel_buttons("/stats"))
                    except Exception:
                        pass
        except DeliveryRejected as exc:
            stop.wait(max(30 if exc.code == 409 else 5, exc.retry_after))
        except Exception as exc:
            log.warning("Owner command polling deferred (%s)", type(exc).__name__)
            stop.wait(10)
