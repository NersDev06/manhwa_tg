export const readingKey = "frame-reading-v1";
export const readingChanged = "frame-reading-changed";

export function saveReadingPosition(slug: string, number: string, url: string) {
  try {
    const saved = JSON.parse(localStorage.getItem(readingKey) || "{}");
    localStorage.setItem(readingKey, JSON.stringify({ ...saved, [slug]: { number, url } }));
    window.dispatchEvent(new Event(readingChanged));
  } catch {}
}
