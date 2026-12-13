import { normalizeName } from '../v5/rng';

// Share links carry only the (normalised) name and the reroll salt: the monster is rebuilt from them.
// Shape: ?v=5&n=<base64url(name)>[&r=<salt>]. Older links (v1–v4) still open: their name is summoned in v5.

function b64url(str: string): string {
  let bin = '';
  new TextEncoder().encode(str).forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(s: string): string {
  const b = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4);
  return new TextDecoder().decode(Uint8Array.from(atob(b), (c) => c.charCodeAt(0)));
}

export interface Summon { name: string; salt: number }

export function shareUrl({ name, salt }: Summon): string {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('v', '5');
  url.searchParams.set('n', b64url(normalizeName(name) || 'nameless'));
  if (salt) url.searchParams.set('r', String(salt));
  return url.toString();
}

export function readShareUrl(): Summon | null {
  try {
    const p = new URLSearchParams(window.location.search);
    const n = p.get('n');
    if (!n) return null;
    const name = normalizeName(fromB64url(n));
    const salt = Math.max(0, Math.min(9999, Math.floor(Number(p.get('r') ?? 0)) || 0));
    return name ? { name, salt } : null;
  } catch {
    return null;
  }
}

export function setShareUrl(s: Summon | null): void {
  const url = s ? shareUrl(s) : (() => { const u = new URL(window.location.href); u.search = ''; return u.toString(); })();
  window.history.replaceState({}, '', url);
}
