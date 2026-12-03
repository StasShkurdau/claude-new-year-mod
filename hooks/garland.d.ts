import type { ClientModule } from 'claude-code'

/** The time left as the band words it, in `lang`; the greeting once none is left. */
export function countdownLabel(leftMs: number, lang?: 'ru' | 'en'): string

/** The band's row: the countdown and the running lights. */
declare const Garland: ClientModule
export default Garland
