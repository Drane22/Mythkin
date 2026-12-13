import type { Summon } from './links';

// Recent summons stay on this device only; they power swipe-to-browse.
const KEY = 'mythkin:v5:recent';
const MAX = 30;

export function loadRecent(): Summon[] {
  try {
    const arr = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(arr)
      ? arr.filter((x) => x && typeof x.name === 'string' && Number.isFinite(x.salt)).slice(0, MAX)
      : [];
  } catch {
    return [];
  }
}

export function pushRecent(s: Summon): Summon[] {
  const same = (a: Summon) => a.name.toLowerCase() === s.name.toLowerCase() && a.salt === s.salt;
  const list = [s, ...loadRecent().filter((x) => !same(x))].slice(0, MAX);
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* storage full or blocked */ }
  return list;
}
