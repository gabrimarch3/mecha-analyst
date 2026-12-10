/**
 * Punteggio pesato: UNICO modulo da modificare per cambiare la formula.
 *
 *   score(presenza) = peso(piazzamento) × log2(max(playerCount, MIN_FIELD))
 *
 * Un 1° posto in un torneo da 64 giocatori (3 × 6 = 18) vale più di un 1° posto
 * in un torneo da 8 (3 × 3 = 9). Non è un win-rate: misura solo i podi.
 */
import type { Placement } from "../schema/types";

export const PLACEMENT_WEIGHTS: Record<Placement, number> = { 1: 3, 2: 2, 3: 1 };
export const MIN_FIELD = 4;

export function presenceScore(placement: Placement, playerCount: number): number {
  return PLACEMENT_WEIGHTS[placement] * Math.log2(Math.max(playerCount, MIN_FIELD));
}

export const SCORING_FORMULA = `peso piazzamento (1°=${PLACEMENT_WEIGHTS[1]}, 2°=${PLACEMENT_WEIGHTS[2]}, 3°=${PLACEMENT_WEIGHTS[3]}) × log2(max(giocatori, ${MIN_FIELD}))`;

export const round2 = (n: number) => Math.round(n * 100) / 100;
