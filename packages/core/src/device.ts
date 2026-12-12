import type { Tier } from './protocol';

export interface TierBudget {
  tier: Tier;
  /** Tope de triángulos antes de degradar (omitir elementos de baja prioridad). */
  maxTriangles: number;
  chunkVertices: number;
  pixelRatioCap: number;
  antialias: boolean;
  picking: boolean;
}

export const BUDGETS: Record<Tier, TierBudget> = {
  low: { tier: 'low', maxTriangles: 2_500_000, chunkVertices: 80_000, pixelRatioCap: 1, antialias: false, picking: false },
  mid: { tier: 'mid', maxTriangles: 8_000_000, chunkVertices: 160_000, pixelRatioCap: 1.5, antialias: false, picking: true },
  high: { tier: 'high', maxTriangles: 20_000_000, chunkVertices: 300_000, pixelRatioCap: 2, antialias: true, picking: true },
};

/** Heurística de gama del dispositivo (sin dependencias, segura en SSR). */
export function detectTier(): Tier {
  if (typeof navigator === 'undefined') return 'mid';
  const nav = navigator as Navigator & { deviceMemory?: number };
  const mem = nav.deviceMemory; // solo Chromium; en Safari/Firefox es undefined
  const cores = nav.hardwareConcurrency ?? 4;
  const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

  if ((mem !== undefined && mem <= 2) || cores <= 2) return 'low';
  if (coarse) return mem !== undefined && mem >= 8 ? 'mid' : mem !== undefined && mem <= 4 ? 'low' : 'mid';
  if ((mem !== undefined && mem <= 4) || cores <= 4) return 'mid';
  return 'high';
}

export const DEFAULT_WASM_PATH = 'https://cdn.jsdelivr.net/npm/web-ifc@0.0.81/';
