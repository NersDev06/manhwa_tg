"""Read public chapter pages from MangaStreak."""
import re
from urllib.parse import urljoin, urlsplit

from bs4 import BeautifulSoup

from .source import Chapter, SourceError

BASE = 'https://mangastreak.com'
READER_PATH = r'/manga/([a-z0-9-]+)/read/(\d+)/(\d+(?:\.\d+)?)'


def catalogue(source, url):
    with source.get(url) as response:
        soup = BeautifulSoup(response.content, 'html.parser')
    heading = soup.select_one('h1')
    if heading is None:
        raise SourceError('MangaStreak title heading missing')
    reader = re.compile(re.escape(url.rstrip('/')) + r'/read/(\d+)/(\d+(?:\.\d+)?)')
    chapters = {}
    for link in soup.select('a[href]'):
        target = urljoin(url, link['href'])
        match = reader.fullmatch(target)
        if match:
            volume, number = match.groups()
            chapters[target] = Chapter(target, 'Глава ' + number, volume, number)
    if not chapters:
        raise SourceError('MangaStreak chapter catalogue empty')
    return heading.get_text(' ', strip=True), list(chapters.values())


def pages(source, url):
    chapter = re.fullmatch(re.escape(BASE) + READER_PATH, url)
    if not chapter:
        raise SourceError('Unexpected MangaStreak reader URL')
    slug, volume, number = chapter.groups()
    with source.get(url) as response:
        soup = BeautifulSoup(response.content, 'html.parser')
    canonical = soup.select_one('link[rel=canonical]')
    reader_title = f' — Том {volume} Глава {number} | MangaStreak'
    if (canonical is None or canonical.get('href') != BASE + '/manga/' + slug
            or soup.title is None or not soup.title.get_text(strip=True).endswith(reader_title)):
        raise SourceError('MangaStreak chapter identity mismatch')
    images = []
    for index, image in enumerate(soup.select('img[alt^="Страница "]'), start=1):
        target = urljoin(url, image.get('src', ''))
        parsed = urlsplit(target)
        if (image['alt'] != f'Страница {index}' or parsed.scheme != 'https'
                or parsed.netloc != 'mangastreak.com' or parsed.path != '/api/img'
                or not parsed.query or target in images):
            raise SourceError('Unexpected MangaStreak reader page')
        images.append(target)
    if not images:
        raise SourceError('MangaStreak reader has no public pages')
    return images
