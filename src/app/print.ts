import { POSES, type Pose } from '../v5/pose';
import type { CardFormat } from './card';

export interface Print {
  pose: Pose;
  angle: number;
  format: CardFormat;
}

export function readPrint(search: string): Print {
  const p = new URLSearchParams(search);
  const angle = Number(p.get('a') ?? -22);
  return {
    pose: POSES.find(v => v === p.get('pose')) ?? 'Candid',
    angle: Number.isInteger(angle) && Math.abs(angle) <= 65 ? angle : -22,
    format: p.get('shape') === 'square' ? 'square' : 'portrait',
  };
}

export function printUrl(base: string, { pose, angle, format }: Print) {
  const url = new URL(base);
  url.searchParams.set('card','1');
  if (pose !== 'Candid') url.searchParams.set('pose', pose);
  if (angle !== -22) url.searchParams.set('a',String(angle));
  if (format === 'square') url.searchParams.set('shape',format);
  return url.toString();
}
