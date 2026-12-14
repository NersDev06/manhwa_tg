export type Chapter = {
  number: string;
  volume: number;
  urls: string[];
  at: string | null;
};
export type Book = {
  slug: string;
  title: string;
  english: string;
  aliases: string[];
  channel: string | null;
  spotlight?: string | null;
  status?: string;
  format?: string;
  cover: string;
  coverWidth: number;
  coverHeight: number;
  genres: string[];
  tone: string;
  description: string;
  about: string;
  reference: string;
  officialPublisher?: string;
  russianReadingUrl?: string;
  announcementChannel?: string;
  chapters: Chapter[];
  checkedAt: string | null;
};
export type BookSummary = Omit<Book, "chapters"> & {
  count: number;
  latest: string | null;
  latestAt: string | null;
};
export type FreshChapter = {
  slug: string;
  title: string;
  number: string;
  url: string;
  at: string;
  label: string;
};
