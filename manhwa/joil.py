"""Read chapter pages from the public Joilmang reader."""
import re
from urllib.parse import urljoin, urlsplit

from bs4 import BeautifulSoup

from .source import Chapter, SourceError

BASE = 'https://joilmang.com'
IMAGE_HOST = 'jm-img.lexa86218.workers.dev'
CHAPTER_PATH = r'/(\d+)/(\d+(?:\.\d+)?)'


def catalogue(source, url):
    with source.get(url) as response:
        soup = BeautifulSoup(response.content, 'html.parser')
    heading = soup.select_one('h1')
    if heading is None:
        raise SourceError('Joilmang title heading missing')
    reader = re.compile(re.escape(url.rstrip('/')) + CHAPTER_PATH)
    chapters = {}
    for link in soup.select('a[href]'):
        target = urljoin(url, link['href'])
        match = reader.fullmatch(target)
        if match:
            volume, number = match.groups()
            chapters[target] = Chapter(target, 'Глава ' + number, volume, number)
    if not chapters:
        raise SourceError('Joilmang chapter catalogue empty')
    return heading.get_text(' ', strip=True), list(chapters.values())


def pages(source, url):
    match = re.fullmatch(re.escape(BASE) + r'/manga/[a-z0-9-]+' + CHAPTER_PATH, url)
    if not match:
        raise SourceError('Unexpected Joilmang reader URL')
    volume, number = match.groups()
    with source.get(url) as response:
        soup = BeautifulSoup(response.content, 'html.parser')
    canonical = soup.select_one('link[rel=canonical]')
    reader = soup.select_one(f'[data-chapter="{volume}-{number}"]')
    if canonical is None or canonical.get('href') != url or reader is None:
        raise SourceError('Joilmang chapter identity mismatch')

    images = []
    seen = set()
    for index, picture in enumerate(reader.select('picture[data-reader-page]'), start=1):
        image = picture.find('img')
        if image is None or not image.get('alt', '').endswith(f'Том {volume} · Глава {number}, страница {index}'):
            raise SourceError('Unexpected Joilmang page order')
        target = image.get('src', '')
        parsed = urlsplit(target)
        if (parsed.scheme != 'https' or parsed.netloc != IMAGE_HOST
                or not parsed.path.startswith('/p/') or target in seen):
            raise SourceError('Unexpected Joilmang image URL')
        images.append(target)
        seen.add(target)
    if not images:
        raise SourceError('Joilmang reader has no public pages')
    return images
