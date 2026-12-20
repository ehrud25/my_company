import { describe, it, expect } from 'vitest';
import { collectNews, type Fetcher } from './news';

const item = (u: string) => ({ title: `t-${u}`, link: u, contentSnippet: 's' });

describe('collectNews', () => {
  it('skips failing feeds and dedupes urls', async () => {
    const f: Fetcher = async (url) => {
      if (url === 'bad') throw new Error('x');
      return [item('http://a'), item('http://b')];
    };
    const r = await collectNews(['bad', 'f1', 'f2'], f);
    expect(r.map((s) => s.url)).toEqual(['http://a', 'http://b']);
  });
  it('returns [] when all fail', async () => {
    const f: Fetcher = async () => { throw new Error('x'); };
    expect(await collectNews(['a', 'b'], f)).toEqual([]);
  });
  it('caps at 30', async () => {
    const f: Fetcher = async (url) => Array.from({ length: 50 }, (_, i) => item(`http://x/${url}/${i}`));
    expect(await collectNews(['a', 'b', 'c'], f)).toHaveLength(30);
  });
});
