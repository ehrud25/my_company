import Parser from 'rss-parser';
import { readFileSync } from 'node:fs';

export type Source = { title: string; url: string; summary: string };
type RawItem = { title?: string; link?: string; contentSnippet?: string };
export type Fetcher = (feedUrl: string) => Promise<RawItem[]>;

const parser = new Parser({ timeout: 8000 });
const rssFetcher: Fetcher = async (url) => (await parser.parseURL(url)).items;

export const loadFeeds = (path = 'be/data/feeds.json'): string[] => JSON.parse(readFileSync(path, 'utf8'));

export async function collectNews(feeds: string[], fetcher: Fetcher = rssFetcher): Promise<Source[]> {
  const results = await Promise.allSettled(feeds.map((f) => fetcher(f)));
  const seen = new Set<string>();
  const out: Source[] = [];
  for (const r of results) {
    if (r.status !== 'fulfilled') continue;
    for (const it of r.value.slice(0, 15)) {
      if (!it.link || !it.title || seen.has(it.link)) continue;
      seen.add(it.link);
      out.push({ title: it.title, url: it.link, summary: (it.contentSnippet ?? '').slice(0, 300) });
    }
  }
  return out.slice(0, 30);
}
