/** The tree every session decorates, kept across sessions in `$.store`. */
export type Tree = {
  /**
   * The newest ornaments, oldest first: each its colour plus 16 times its
   * shape, both picked by chance. A tree from before shapes holds colours alone.
   */
  kinds: number[]
  /** How many ornaments were ever hung; ornament n keeps one place on the tree. */
  total: number
  /** How many gifts the person has opened. */
  opened: number
}

/** The language of the mod's every text, kept across sessions. */
export type Lang = 'ru' | 'en'

/** A round of fireworks: `n` counts the rounds, `size` is its rockets. */
export type Burst = { n: number; size: number }

declare module 'claude-code' {
  interface PluginState {
    'new-year': {
      tree: Shaped<Tree>
      burst: Burst
      isWorking: boolean
      isPaneOpen: boolean
      isOff: boolean
      /** The share of the snow that falls, 0 to 1. */
      snow: number
      /** The prediction of the gift last opened, by its place in the list. */
      fortuneAt: number | null
      lang: Lang
      /** How many times the sleigh was called across the window. */
      sleighCall: number
    }
  }
}
