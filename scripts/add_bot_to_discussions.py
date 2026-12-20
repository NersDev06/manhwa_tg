"""Add the project Telegram bot to all linked discussion groups so it can log reader comments.

Usage (requires Telethon from requirements-owner.txt and TG_API_ID / TG_API_HASH in .env):
    .venv/bin/python scripts/add_bot_to_discussions.py
"""
import asyncio
import os
from dotenv import load_dotenv
from telethon import TelegramClient
from telethon.tl.functions.channels import InviteToChannelRequest

from manhwa.__main__ import database
from manhwa.telegram import Telegram


async def main():
    load_dotenv()
    api_id = int(os.environ["TG_API_ID"])
    api_hash = os.environ["TG_API_HASH"]
    tg = Telegram(os.environ["TELEGRAM_BOT_TOKEN"])
    bot_me = tg.call("getMe", {})
    bot_username = bot_me["username"]
    bot_id = bot_me["id"]

    store = database()
    linked_groups = []
    for sub in store.subs.find({}):
        lcid = (sub.get("telegram_stats") or {}).get("linked_chat_id")
        if lcid:
            title = sub.get("main_title_override") or sub.get("title") or sub["_id"]
            linked_groups.append((title, int(lcid)))

    print(f"Found {len(linked_groups)} linked discussion groups. Target bot: @{bot_username} ({bot_id})")
    async with TelegramClient("owner_session", api_id, api_hash) as client:
        bot_entity = await client.get_input_entity(bot_username)
        added = skipped = failed = 0
        for title, group_id in linked_groups:
            try:
                member = tg.call("getChatMember", {"chat_id": group_id, "user_id": bot_id})
                if member.get("status") in ("administrator", "member", "creator"):
                    print(f"[OK] {title} ({group_id}): already in group")
                    skipped += 1
                    continue
            except Exception:
                pass
            try:
                group_entity = await client.get_input_entity(group_id)
                await client(InviteToChannelRequest(group_entity, [bot_entity]))
                print(f"[ADDED] {title} ({group_id})")
                added += 1
                await asyncio.sleep(2)
            except Exception as exc:
                print(f"[FAIL] {title} ({group_id}): {type(exc).__name__}: {exc}")
                failed += 1
        print(f"Done: added={added}, already_in={skipped}, failed={failed}")


if __name__ == "__main__":
    asyncio.run(main())
