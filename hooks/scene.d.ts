import type { ClientModule } from 'claude-code'

/** One stretch of a row drawn alike: its text, colours and weight. */
export type Run = { t: string; fg: string | null; bg: string | null; b: boolean }

/** The ornaments' colours: an ornament's number modulo `SHAPE_STEP`. */
export const ORNAMENT_COLORS: readonly string[]

/** The ornaments' shapes past the first, a ball (null): the number over `SHAPE_STEP`. */
export const ORNAMENT_GLYPHS: readonly (string | null)[]

/** What an ornament's number counts its shape in. */
export const SHAPE_STEP: number

/** A new ornament of a colour and a shape by chance, `random` answering 0 to 1. */
export function pickOrnament(random: () => number): number

/** A tree of `tiers` tiers: its half width and its size in cells. */
export function treeSize(tiers: number): { half: number; columns: number; rows: number }

/** How many ornaments a tree of `tiers` tiers holds. */
export function slotCount(tiers: number): number

/** A still tree as rows of runs, for a place that does not animate. */
export function treeRows(tiers: number, kinds: readonly number[], total: number, gifts: number): Run[][]

/**
 * The animated scene: snow, the tree, fireworks and, as a rare guest, the
 * sleigh crossing the whole region.
 */
declare const Scene: ClientModule
export default Scene
