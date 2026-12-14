"""Durable recommendations after every three published chapters, including archives.
Unknown delivery is held for manual inspection, never automatically reposted.
"""
from datetime import timedelta
from .store import now
from .telegram import DeliveryRejected


SHORT_TITLES = {
    'Рыцарь, проживающий один и тот же день': 'Рыцарь дня',
    'Регрессор падшего дома': 'Регрессор',
    'Одиночное фермерство в башне': 'Фермерство',
    'Выживание в игре в роли варвара': 'Варвар',
    'Убийца Петер': 'Петер',
    'Слёзы на увядшем цветке': 'Слёзы',
    'Как выжить странствующему рыцарю': 'Странник',
    'Баллада о воине': 'Баллада',
    'Звёздный мастер меча': 'Звёздный меч',
    'Как выжить в академии': 'Академия',
    'Величайший застройщик': 'Застройщик',
}


def recommendation_buttons(store, subscription):
    buttons = []
    for channel in store.subs.find({'enabled': True, 'public_url': {'$regex': '^https://t.me/'},
                                    '_id': {'$ne': subscription}}):
        title = (channel.get('main_title_override') or channel.get('metadata', {}).get('main_title_ru')
                 or channel.get('title') or 'Манхва')
        label = SHORT_TITLES.get(title, title)
        buttons.append({'text': label if len(label) <= 12 else label[:11].rstrip() + '…',
                        'url': channel['public_url']})
    return [buttons[i:i + 3] for i in range(0, len(buttons), 3)]


def refresh_latest(store, telegram):
    updated = missed = 0
    for sub in store.subs.find({'enabled': True}, {'_id': 1}):
        item = store.db.outbox.find_one({'subscription': sub['_id'], 'kind': 'promotion',
                                        'status': 'sent', 'message_id': {'$exists': True}},
                                       sort=[('sent_at', -1)])
        if not item:
            continue
        buttons = recommendation_buttons(store, sub['_id'])
        if not buttons:
            continue
        try:
            telegram.call('editMessageReplyMarkup', {
                'chat_id': item['channel'], 'message_id': item['message_id'],
                'reply_markup': {'inline_keyboard': buttons},
            })
            updated += 1
        except DeliveryRejected as exc:
            if exc.code == 429:
                raise
            missed += 1
    return updated, missed


def prepare(store):
    for sub in store.subs.find({'enabled': True, 'initialized': True}):
        count = store.jobs.count_documents({'subscription': sub['_id'], 'status': 'sent'})
        anchor = sub.get('promotion_anchor')
        if anchor is None:
            store.subs.update_one({'_id': sub['_id'], 'promotion_anchor': {'$exists': False}},
                                 {'$set': {'promotion_anchor': 0}})
            anchor = 0
        # Keep one unresolved recommendation per channel; never repeat unknown delivery.
        if store.db.outbox.find_one({'subscription': sub['_id'], 'kind': 'promotion',
                'status': {'$in': ['pending', 'sending', 'uncertain', 'failed']}}):
            continue
        # Coalesce any missed older milestones into a single post.
        if count - anchor >= 3:
            key = f"promo:{sub['_id']}:{anchor + 3}"
            store.db.outbox.update_one({'_id': key}, {'$setOnInsert': {
                'subscription': sub['_id'], 'channel': sub['channel'], 'kind': 'promotion', 'status': 'pending',
                'through': count, 'created': now(), 'attempts': 0}}, upsert=True)


def deliver_one(store, telegram):
    item = sub = None
    pending = store.db.outbox.find({'kind': 'promotion', 'status': 'pending', '$or': [
        {'retry_at': {'$exists': False}}, {'retry_at': {'$lte': now()}}]}).sort('created', 1)
    for candidate in pending:
        channel = store.subs.find_one({'_id': candidate['subscription'], 'enabled': True})
        # Never interrupt a multipart chapter. Queued archive chapters do not block ads.
        if channel is None or store.jobs.find_one({'subscription': channel['_id'],
                'status': {'$in': ['processing', 'sending']}}):
            continue
        item, sub = candidate, channel
        break
    if item is None:
        return
    buttons = recommendation_buttons(store, item['subscription'])
    if not buttons:
        return
    through = max(item['through'], store.jobs.count_documents({'subscription': sub['_id'], 'status': 'sent'}))
    claimed = store.db.outbox.update_one({'_id': item['_id'], 'status': 'pending'},
        {'$set': {'status': 'sending', 'through': through}, '$inc': {'attempts': 1}})
    if not claimed.modified_count:
        return
    try:
        result = telegram.message(item['channel'], '📚 Вам также могут понравиться\n\nДругие манхвы в наших каналах:', buttons)
    except DeliveryRejected as exc:
        if exc.retry_after:
            store.db.runtime.update_one({'_id': 'telegram'}, {'$max': {'not_before': now() + timedelta(seconds=exc.retry_after + 5)}}, upsert=True)
        store.db.outbox.update_one({'_id': item['_id']}, {'$set': {
            'status': 'pending' if exc.code in (408, 429) or item['attempts'] < 4 else 'failed',
            'retry_at': now() + timedelta(seconds=max(60, exc.retry_after + 5)), 'error': str(exc)}})
        return
    except Exception as exc:
        store.db.outbox.update_one({'_id': item['_id']}, {'$set': {'status': 'uncertain', 'error': type(exc).__name__}})
        return
    store.db.outbox.update_one({'_id': item['_id']}, {'$set': {'status': 'sent',
        'message_id': result['message_id'], 'sent_at': now()}})
    store.subs.update_one({'_id': item['subscription']}, {'$max': {'promotion_anchor': through}})
    store.event('recommendation_sent', item['subscription'], message_id=result['message_id'])


def recover(store):
    store.db.outbox.update_many({'status': 'sending'}, {'$set': {'status': 'uncertain', 'error': 'Restart during delivery'}})
    # A crash after saving the receipt must advance the anchor, not create another post.
    for item in store.db.outbox.find({'kind': 'promotion', 'status': 'sent'}):
        store.subs.update_one({'_id': item['subscription']}, {'$max': {'promotion_anchor': item['through']}})
