from copy import deepcopy
from unittest.mock import Mock

import mongomock
import pytest

from manhwa.admin_bot import owner_command, reply, verified_owner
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
