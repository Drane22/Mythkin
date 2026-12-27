import { POSES, type Pose } from '../v5/pose';
import type { CardFormat } from './card';

export const FRAME_IDS = ['classic', 'bloom', 'ember', 'astral'] as const;
export type Frame = typeof FRAME_IDS[number];

export interface Print {
  pose: Pose;
  angle: number;
  format: CardFormat;
  frame?: Frame;
}

export function readPrint(search: string): Print {
  const p = new URLSearchParams(search);
  const angle = Number(p.get('a') ?? -22);
  const frame = FRAME_IDS.find(v => v === p.get('frame'));
  return {
    pose: POSES.find(v => v === p.get('pose')) ?? 'Candid',
    angle: Number.isInteger(angle) && Math.abs(angle) <= 65 ? angle : -22,
    format: p.get('shape') === 'square' ? 'square' : 'portrait',
    ...(frame && frame !== 'classic' && {frame}),
  };
}

export function printUrl(base: string, { pose, angle, format, frame }: Print) {
  const url = new URL(base);
  url.searchParams.set('card','1');
  if (pose !== 'Candid') url.searchParams.set('pose', pose);
  if (angle !== -22) url.searchParams.set('a',String(angle));
  if (format === 'square') url.searchParams.set('shape',format);
  if (frame && frame !== 'classic') url.searchParams.set('frame', frame);
  return url.toString();
}
