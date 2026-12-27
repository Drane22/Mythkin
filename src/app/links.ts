import { normalizeName } from '../v5/rng';

// A fusion adds a second normalized name and roll. No image or album data travels with the link.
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

export interface Roll { name: string; salt: number }
export interface Summon extends Roll { donor?: Roll }

export const displayName = (s: Summon) => s.donor ? s.name + ' + ' + s.donor.name : s.name;

export function validRoll(r: Roll) {
  return r && typeof r.name === 'string' && !!normalizeName(r.name) &&
    Number.isInteger(r.salt) && r.salt >= 0 && r.salt <= 9999;
}

export function summonKey(s: Summon): string {
  const base = normalizeName(s.name) + ':' + s.salt;
  return s.donor ? base + '+' + normalizeName(s.donor.name) + ':' + s.donor.salt : base;
}

export function shareUrl({ name, salt, donor }: Summon): string {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set('v', '5');
  url.searchParams.set('n', b64url(normalizeName(name) || 'nameless'));
  if (salt) url.searchParams.set('r', String(salt));
  if (donor) {
    url.searchParams.set('mix', b64url(normalizeName(donor.name)));
    if (donor.salt) url.searchParams.set('mr', String(donor.salt));
  }
  return url.toString();
}

export function readShareUrl(): Summon | null {
  try {
    const p = new URLSearchParams(window.location.search);
    const n = p.get('n');
    if (!n) return null;
    const name = normalizeName(fromB64url(n));
    const salt = Math.max(0, Math.min(9999, Math.floor(Number(p.get('r') ?? 0)) || 0));
    if (!name) return null;
    const mix = p.get('mix');
    if (!mix) return { name, salt };
    const donor = { name: normalizeName(fromB64url(mix)), salt: Number(p.get('mr') ?? 0) };
    return validRoll(donor) ? { name, salt, donor } : null;
  } catch {
    return null;
  }
}

export function setShareUrl(s: Summon | null): void {
  const url = s ? shareUrl(s) : (() => { const u = new URL(window.location.href); u.search = ''; return u.toString(); })();
  window.history.replaceState({}, '', url);
}
