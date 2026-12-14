"""Enroll verified FRAME expansion channels in the normal publisher queue."""
import json
from pathlib import Path

from pymongo.errors import DuplicateKeyError


def channels():
    path = Path(__file__).resolve().parents[1] / 'config' / 'expansion.json'
    rows = json.loads(path.read_text())
    return [{**row, 'url': row['sources'][0]['url'].rstrip('/') + '/',
             'canonical_volume': 1} for row in rows]


def enroll(store, source, telegram, row):
    chat = telegram.check_channel(row['channel'])
    url = row['url']
    channel = str(chat['id'])
    title, chapters = source.chapters(url)
    if not chapters:
        raise ValueError('No chapters found')
    # Verify a chapter reader before a new subscription can enter the live queue.
    first = chapters[0]
    if not source.pages(first.url):
        raise ValueError('First chapter reader is empty')
    try:
        key = store.add(url, channel, 'archive', first.number)
    except DuplicateKeyError:
        key = store.subs.find_one({'url': url, 'channel': channel})['_id']
    public_url = 'https://t.me/' + row['channel'][1:] if row['channel'].startswith('@') else None
    metadata = {
        'main_title_ru': row['title'],
        'alt_titles_ru': [title] if title != row['title'] else [],
        'alt_titles_other': [],
        'catalog_url': 'https://www.manhwareader.app/catalog/' + row['slug'],
    }
    if row.get('format') == 'manga':
        metadata['format'] = 'manga'
    store.subs.update_one({'_id': key}, {'$set': {
        'catalog_slug': row['slug'], 'public_url': public_url,
        'main_title_override': row['title'], 'metadata': metadata,
    }})
    store.sync(store.subs.find_one({'_id': key}), title, chapters)
    return len(chapters)
