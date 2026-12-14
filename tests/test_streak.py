from contextlib import nullcontext
from types import SimpleNamespace

import pytest

from manhwa import streak
from manhwa.source import SourceError

TITLE_URL = 'https://mangastreak.com/manga/tsenturiya'
CHAPTER_URL = TITLE_URL + '/read/1/1.1'


def source(html):
    return SimpleNamespace(get=lambda _: nullcontext(SimpleNamespace(content=html)))


def test_catalogue_keeps_decimal_chapter_numbers():
    title, chapters = streak.catalogue(source(
        f'<h1>Центурия</h1><a href="{CHAPTER_URL}">Читать</a>'
        f'<a href="{CHAPTER_URL}">Глава 1.1</a>'
        '<a href="https://mangastreak.com/manga/other/read/1/1">Другая манга</a>'
    ), TITLE_URL)
    assert title == 'Центурия'
    assert [(c.url, c.number) for c in chapters] == [(CHAPTER_URL, '1.1')]


@pytest.mark.parametrize('chapter, image, page_number', [
    ('1.2', '/api/img?u=a&s=signed', 1),
    ('1.1', 'https://example.com/api/img?u=a&s=signed', 1),
    ('1.1', '/api/img?u=a&s=signed', 2),
])
def test_reader_rejects_unmatched_chapters_or_pages(chapter, image, page_number):
    markup = (f'<title>Центурия — Том 1 Глава {chapter} | MangaStreak</title>'
              f'<link rel="canonical" href="{TITLE_URL}">'
              f'<img alt="Страница {page_number}" src="{image}">')
    with pytest.raises(SourceError):
        streak.pages(source(markup), CHAPTER_URL)
