from copy import deepcopy
from unittest.mock import Mock

import mongomock
import pytest

from manhwa.admin_bot import owner_callback, owner_command, panel_buttons, reply, run, verified_owner
from manhwa.store import Store


def update(command="/pause"):
    return {"message": {"date": 1000, "text": command,
                        "chat": {"type": "private", "id": 42},
                        "from": {"id": 42, "is_bot": False}}}


@pytest.mark.parametrize(("field", "value"), [
    ("chat", {"type": "group", "id": 42}),
    ("chat", {"type": "private", "id": 77}),
    ("from", {"id": 77}),
    ("date", 700),
    ("forward_origin", {"type": "user"}),
    ("text", "/pause@otherbot"),
])
def test_owner_control_refuses_unauthorized_or_stale_messages(field, value):
    data = deepcopy(update())
    data["message"][field] = value
    assert owner_command(data, 42, "projectbot", 1010) is None


def test_verified_owner_must_match_across_project_channels():
    telegram = Mock()
    def creator(user_id):
        return [{"status": "creator", "user": {"id": user_id, "is_bot": False}}]
    telegram.call.side_effect = [creator(42), creator(42)]
    assert verified_owner(telegram, ["a", "b"]) == 42
    telegram.call.side_effect = [creator(42), creator(99)]
    assert verified_owner(telegram, ["a", "b"]) is None


def test_owner_controls_reuse_existing_pause_without_touching_jobs():
    store = Store(mongomock.MongoClient(tz_aware=True).project)
    store.jobs.insert_one({"status": "pending"})
    command = owner_command(update("/pause@projectbot"), 42, "ProjectBot", 1010)
    assert command == "/pause"
    reply(store, command)
    assert store.db.runtime.find_one({"_id": "publisher_control"})["paused"] is True
    reply(store, "/resume")
    assert store.db.runtime.find_one({"_id": "publisher_control"})["paused"] is False
    assert store.jobs.count_documents({"status": "pending"}) == 1


def test_panel_navigation_requires_owner_and_a_bot_message():
    query = {"id": "query", "data": "frame:/stats", "from": {"id": 42},
             "message": {"chat": {"type": "private", "id": 42}, "from": {"id": 7}, "message_id": 123}}
    update = {"callback_query": query}
    assert owner_callback(update, 42, 7) == ("/stats", 123, "query")
    assert owner_callback(update, 43, 7) is None
    assert owner_callback(update, 42, 8) is None
    query["data"] = "frame:/pause"
    assert owner_callback(update, 42, 7) is None
    assert panel_buttons("/stats")[0][0]["style"] == "primary"


def test_panel_click_updates_one_message_without_sending_another(monkeypatch):
    store = Store(mongomock.MongoClient(tz_aware=True).project)
    telegram = Mock()
    stop = Mock()
    stop.is_set.side_effect = [False, False, True]
    lease = Mock()
    lease.is_set.return_value = True
    monkeypatch.setattr(store, "renew", lambda: True)
    monkeypatch.setattr("manhwa.admin_bot.verified_owner", lambda *_: 42)
    query = {"id": "query", "data": "frame:/queue", "from": {"id": 42},
             "message": {"chat": {"type": "private", "id": 42}, "from": {"id": 7}, "message_id": 123}}
    results = {"getWebhookInfo": {}, "getMe": {"id": 7, "username": "framebot"},
               "getUpdates": [{"update_id": 11, "callback_query": query}]}
    telegram.call.side_effect = lambda method, *_, **__: results.get(method, True)
    run(store, telegram, stop, lease)
    telegram.message.assert_not_called()
    edit = next(call.args[1] for call in telegram.call.call_args_list if call.args[0] == "editMessageText")
    assert edit["message_id"] == 123 and "FRAME · Очередь глав" in edit["text"]
    assert edit["reply_markup"]["inline_keyboard"][1][0]["style"] == "primary"


def test_analytics_captures_subscribers_comments_and_reactions():
    from manhwa.admin_bot import channel_index, daily_digest, handle_analytics_update

    store = Store(mongomock.MongoClient(tz_aware=True).project)
    store.subs.insert_one({
        "_id": "sub1",
        "channel": "-100111",
        "title": "Test Title",
        "main_title_override": "Тестовая манхва",
        "telegram_stats": {"linked_chat_id": -100222, "subscribers": 10},
    })
    store.jobs.insert_one({"subscription": "sub1", "sent_parts": [{"message_id": 55}]})
    by_channel, by_discussion = channel_index(store)
    telegram = Mock()

    # Subscriber join
    handle_analytics_update(store, {
        "chat_member": {
            "chat": {"id": -100111},
            "old_chat_member": {"status": "left", "user": {"id": 900, "is_bot": False, "first_name": "Али", "username": "ali"}},
            "new_chat_member": {"status": "member", "user": {"id": 900, "is_bot": False, "first_name": "Али", "username": "ali"}},
        }
    }, by_channel, by_discussion, telegram=telegram, owner=42)

    # Comment in linked discussion group
    handle_analytics_update(store, {
        "message": {
            "message_id": 77,
            "chat": {"id": -100222},
            "from": {"id": 901, "is_bot": False, "first_name": "Дана"},
            "text": "Глава огонь!",
            "reply_to_message": {"caption": "Тестовая манхва — Глава 5"},
        }
    }, by_channel, by_discussion, telegram=telegram, owner=42)

    # Reaction count update
    handle_analytics_update(store, {
        "message_reaction_count": {
            "chat": {"id": -100111},
            "message_id": 55,
            "reactions": [{"type": {"type": "emoji", "emoji": "🔥"}, "total_count": 4}],
        }
    }, by_channel, by_discussion, telegram=telegram, owner=42)

    kinds = [doc["kind"] for doc in store.db.activity.find()]
    assert kinds == ["subscriber_joined", "comment_created", "reaction_updated"]
    assert store.jobs.find_one({"subscription": "sub1"})["reactions_total"] == 4
    telegram.message.assert_called_once()
    assert "Глава огонь!" in telegram.message.call_args.args[1]
    digest = daily_digest(store)
    assert "Новые подписчики: <b>+1</b>" in digest
    assert "Комментарии: <b>1</b>" in digest
