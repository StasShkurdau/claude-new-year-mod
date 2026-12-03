import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Lang, Tree } from '../types'
import { MASCOT_COLUMNS, MASCOT_ROWS } from './mascot.js'
import { pickOrnament, treeRows } from './scene.js'

// New Year in the terminal. The tree is a diary of the work: every turn that
// ends in an answer hangs one ornament, its colour and shape by chance, and
// every fifth leaves a gift under it. The weather follows Claude: quiet snow
// while idle, a blizzard while a turn runs, fireworks when it ends.
//
// Nothing solid is drawn where the text is: under the window only snow falls.
// A new session is greeted by the mascot in a Santa hat and one tree; the big
// one lives in a pane that opens when the person asks for it, by the button
// over the prompt or by /newyear.
//
// Every text speaks Russian or English, as the person chose: by the button
// over the prompt, the switch in the pane or `/newyear lang`.

const PANE = 'new-year'
const SLIDER = 'snow'
const MAX_KINDS = 64
const GIFT_EVERY = 5
const MAX_GIFTS = 5
const GOLD = '#ffd23f'

const EMPTY: Tree = { kinds: [], total: 0, opened: 0 }

const tree = atom({ plugin: 'new-year', key: 'tree' } as const, EMPTY, { shape: 'tree-1' })
const burst = atom({ plugin: 'new-year', key: 'burst' } as const, { n: 0, size: 1 })
const isWorking = atom({ plugin: 'new-year', key: 'isWorking' } as const, false)
const isPaneOpen = atom({ plugin: 'new-year', key: 'isPaneOpen' } as const, false)
const isOff = atom({ plugin: 'new-year', key: 'isOff' } as const, false)
const snow = atom({ plugin: 'new-year', key: 'snow' } as const, 1)
const fortuneAt = atom({ plugin: 'new-year', key: 'fortuneAt' } as const, null)
const language = atom({ plugin: 'new-year', key: 'lang' } as const, 'ru')
// How many times the sleigh was called: a change sends it across at once.
const sleighCall = atom({ plugin: 'new-year', key: 'sleighCall' } as const, 0)

// How much snow falls is a share of the flakes, 0 to 1. The slider under the
// welcome and the command set any; the button over the prompt steps
// down through these, and from none back to all.
const SNOW_STEPS = [1, 0.5, 0.2, 0]
// The words `/newyear snow` takes beside a percentage.
const SNOW_WORDS: Record<string, number> = {
  full: 1, max: 1, on: 1, обычный: 1, макс: 1, вкл: 1,
  half: 0.5, mid: 0.5, умеренный: 0.5, средний: 0.5,
  light: 0.2, low: 0.2, min: 0.2, редкий: 0.2, мин: 0.2,
  off: 0, выкл: 0, нет: 0,
}
const SNOW_HINT = '/newyear snow 0…100'
// The slider's track, in cells, and the row it is drawn in: the flake and the
// word (7 cells), the track, the percentage (5).
const SLIDER_CELLS = 21
const SLIDER_COLUMNS = 7 + SLIDER_CELLS + 5

// The words that name a language, after `/newyear lang` or alone.
const LANG_WORDS: Record<string, Lang> = {
  ru: 'ru', rus: 'ru', russian: 'ru', ру: 'ru', рус: 'ru', русский: 'ru',
  en: 'en', eng: 'en', english: 'en', англ: 'en', английский: 'en',
}
// What the switch calls each language: the same in either.
const LANG_LABELS: Record<Lang, string> = { ru: 'RUS', en: 'ENG' }

type Texts = {
  spinner: readonly string[]
  /** Both languages hold the same predictions in the same places. */
  fortunes: readonly string[]
  command: string
  greet: string
  newYear: string
  gift: string
  off: string
  on: string
  santaHome: string
  santaWhere: string
  santaFlying: string
  snowUnknown: string
  snowSet: (percent: number) => string
  paneHidden: string
  paneOpened: string
  paneWaiting: string
  langSet: string
  langUnknown: string
  paneTitle: string
  webCount: (total: number) => string
  webNote: string
  openGift: (count: number) => string
  paneLine: (total: number, untilGift: number) => string
  language: string
  tree: string
  hide: string
  greetingBefore: string
  greetingAfter: (year: number) => string
  daysLeft: (year: number, days: number) => string
  welcomeCount: (total: number) => string
  welcomeTree: string
  welcomeSnow: string
  placeholderBefore: string
  placeholderAfter: string
}

function daysWord(days: number): string {
  const tens = days % 100
  const ones = days % 10
  if (tens >= 11 && tens <= 14) {
    return 'дней'
  }
  return ones === 1 ? 'день' : ones >= 2 && ones <= 4 ? 'дня' : 'дней'
}

const TEXTS: Record<Lang, Texts> = {
  ru: {
    spinner: [
      'Наряжаю ёлку',
      'Леплю снеговика',
      'Зажигаю гирлянду',
      'Заворачиваю подарки',
      'Чищу мандарины',
      'Режу оливье',
      'Пишу Деду Морозу',
      'Запрягаю оленей',
      'Вешаю игрушки',
      'Грею глинтвейн',
      'Считаю снежинки',
      'Жду боя курантов',
      'Зажигаю бенгальские огни',
      'Расчищаю сугробы',
      'Ищу подарки под ёлкой',
    ],
    fortunes: [
      'В новом году тесты позеленеют с первого запуска. Ну, почти все.',
      'Прод не упадёт в пятницу вечером: в пятницу вы просто не будете деплоить.',
      'Легаси, которого вы боитесь, окажется на удивление понятным.',
      'Баг, который вы ищете третий день, живёт в конфиге. Как обычно.',
      'Ревью пройдёт за один круг, и никто не попросит переименовать переменную.',
      'Самая страшная миграция года накатится без единой ошибки.',
      'Вас ждёт задача, после которой захочется сказать: «красиво получилось».',
      'Код, написанный в декабре, вы прочитаете в марте и всё поймёте.',
      'Флаки-тест, который падал весь год, наконец признается, в чём дело.',
      'Дедлайн сдвинут не будет. Он просто окажется реальным.',
      'В этом году вы удалите больше кода, чем напишете, и это будет победа.',
      'Документация совпадёт с поведением системы. Хотя бы в одном месте.',
      'Ваш следующий коммит не потребует слова «fix» в следующем за ним.',
      'Созвон, который мог быть письмом, станет письмом.',
      'Зависимость обновится сама и ничего не сломает. Чудеса случаются.',
      'Старый тикет, о котором все забыли, закроется сам: «уже не воспроизводится».',
      'Вы найдёте идеальное имя для функции с первой попытки.',
      'Кэш инвалидируется ровно тогда, когда нужно.',
      'Отпуск совпадёт с самым тихим релизом года.',
      'Мандарины не закончатся до самого боя курантов.',
    ],
    command:
      'Новогодняя ёлка: показать или скрыть панель (on/off: всё оформление, snow: сила снега, santa: позвать Санту, lang: язык)',
    greet: '🎄 С наступающим! Каждый ответ Claude вешает игрушку на ёлку: кнопка «🎄 Ёлка» или /newyear',
    newYear: '🎆 С Новым годом!',
    gift: '🎁 Санта привёз подарок под ёлку: /newyear',
    off: 'Новогоднее оформление выключено. Вернуть: /newyear on',
    on: 'Новогоднее оформление включено. Ёлка: /newyear',
    santaHome: 'Оформление выключено, Санта дома. Включить: /newyear on',
    santaWhere: 'Санта летает в полноэкранном режиме и в панели с ёлкой: /newyear',
    santaFlying: '🎅 Санта уже летит.',
    snowUnknown: `Такого режима снега нет. Задать: ${SNOW_HINT}`,
    snowSet: percent => `Снег: ${percent}%${percent === 0 ? ' (выключен)' : ''}. Задать: ${SNOW_HINT}`,
    paneHidden: 'Панель с ёлкой скрыта. Вернуть: /newyear',
    paneOpened: 'Панель с ёлкой открыта. Скрыть: /newyear',
    paneWaiting: 'Панель откроется, когда для неё найдётся место.',
    langSet: 'Язык мода: русский. English: /newyear lang en',
    langUnknown: 'Такого языка нет. Выбрать: /newyear lang ru или en',
    paneTitle: '🎄 Новый год',
    webCount: total => `🎄 Игрушек на ёлке: ${total}`,
    webNote: 'Ёлка со снегом живёт в терминале.',
    openGift: count => `🎁 Открыть подарок (${count})`,
    paneLine: (total, untilGift) => `Игрушек: ${total}. Каждый ответ Claude вешает новую, до подарка: ${untilGift}.`,
    language: 'Язык:',
    tree: 'Ёлка',
    hide: 'Скрыть',
    greetingBefore: 'С наступающим Новым годом!',
    greetingAfter: year => `С Новым ${year} годом!`,
    daysLeft: (year, days) => `До ${year} года ${days} ${daysWord(days)}.`,
    welcomeCount: total => `Игрушек на ёлке: ${total}. Каждый ответ Claude вешает новую.`,
    welcomeTree: '«🎄 Ёлка» над строкой ввода: большая ёлка и подарки.',
    welcomeSnow: 'Ползунок ниже и «❅» у гирлянды: сила снега, до нуля.',
    placeholderBefore: 'С наступающим! Что успеем до боя курантов?',
    placeholderAfter: 'С Новым годом! С чего начнём?',
  },
  en: {
    spinner: [
      'Trimming the tree',
      'Building a snowman',
      'Lighting the garland',
      'Wrapping presents',
      'Peeling tangerines',
      'Chopping the salad',
      'Writing to Santa',
      'Harnessing the reindeer',
      'Hanging ornaments',
      'Mulling the wine',
      'Counting snowflakes',
      'Waiting for midnight',
      'Lighting sparklers',
      'Shovelling the snow',
      'Peeking under the tree',
    ],
    fortunes: [
      'Next year your tests will go green on the first run. Well, almost all of them.',
      'Prod will not go down on a Friday evening: you simply will not deploy on Friday.',
      'The legacy code you dread will turn out surprisingly clear.',
      'The bug you have hunted for three days lives in the config. As usual.',
      'Review will pass in one round, and nobody will ask you to rename a variable.',
      'The scariest migration of the year will run without a single error.',
      'A task awaits you that will make you say: "that came out beautifully".',
      'Code written in December will still make sense to you in March.',
      'The flaky test that failed all year will finally confess what was wrong.',
      'The deadline will not move. It will simply turn out to be realistic.',
      'This year you will delete more code than you write, and it will be a win.',
      'The docs will match how the system behaves. In one place at least.',
      'Your next commit will not need another one with "fix" in it.',
      'The call that could have been an email will become an email.',
      'A dependency will update itself and break nothing. Miracles happen.',
      'An old ticket everyone forgot will close itself: "no longer reproducible".',
      'You will find the perfect name for a function on the first try.',
      'The cache will be invalidated exactly when it should be.',
      'Your holiday will fall on the quietest release of the year.',
      'The tangerines will last until the clock strikes midnight.',
    ],
    command:
      'New Year tree: show or hide the pane (on/off: all decorations, snow: how much snow, santa: call Santa, lang: language)',
    greet: '🎄 Happy holidays! Every answer from Claude hangs an ornament on the tree: the «🎄 Tree» button or /newyear',
    newYear: '🎆 Happy New Year!',
    gift: '🎁 Santa left a present under the tree: /newyear',
    off: 'New Year decorations are off. Back on: /newyear on',
    on: 'New Year decorations are on. The tree: /newyear',
    santaHome: 'The decorations are off, so Santa stays home. Turn them on: /newyear on',
    santaWhere: 'Santa flies in the fullscreen layout and in the tree pane: /newyear',
    santaFlying: '🎅 Santa is on his way.',
    snowUnknown: `No such snow level. Set it: ${SNOW_HINT}`,
    snowSet: percent => `Snow: ${percent}%${percent === 0 ? ' (off)' : ''}. Set it: ${SNOW_HINT}`,
    paneHidden: 'The tree pane is hidden. Back: /newyear',
    paneOpened: 'The tree pane is open. Hide it: /newyear',
    paneWaiting: 'The pane will open once there is room for it.',
    langSet: 'Mod language: English. Русский: /newyear lang ru',
    langUnknown: 'No such language. Choose: /newyear lang en or ru',
    paneTitle: '🎄 New Year',
    webCount: total => `🎄 Ornaments on the tree: ${total}`,
    webNote: 'The tree with its snow lives in the terminal.',
    openGift: count => `🎁 Open a present (${count})`,
    paneLine: (total, untilGift) => `Ornaments: ${total}. Every answer from Claude hangs one; next present in ${untilGift}.`,
    language: 'Language:',
    tree: 'Tree',
    hide: 'Hide',
    greetingBefore: 'The New Year is coming!',
    greetingAfter: year => `Happy New Year ${year}!`,
    daysLeft: (year, days) => `${days} ${days === 1 ? 'day' : 'days'} to ${year}.`,
    welcomeCount: total => `Ornaments on the tree: ${total}. Every answer from Claude hangs one.`,
    welcomeTree: '«🎄 Tree» above the prompt: the big tree and presents.',
    welcomeSnow: 'The slider below and «❅» by the garland: how much snow, down to none.',
    placeholderBefore: 'Happy holidays! What shall we finish before midnight?',
    placeholderAfter: 'Happy New Year! Where do we start?',
  },
}

type Season = { isOn: boolean; isAfter: boolean; newYearMs: number; year: number }

// December up to Old New Year: the only weeks the decorations show by themselves.
function seasonAt(nowMs: number): Season {
  const now = new Date(nowMs)
  const year = now.getFullYear()
  if (now.getMonth() === 11) {
    return { isOn: true, isAfter: false, newYearMs: new Date(year + 1, 0, 1).getTime(), year: year + 1 }
  }
  if (now.getMonth() === 0 && now.getDate() <= 14) {
    return { isOn: true, isAfter: true, newYearMs: new Date(year, 0, 1).getTime(), year }
  }
  return { isOn: false, isAfter: false, newYearMs: new Date(year + 1, 0, 1).getTime(), year: year + 1 }
}

// What a stored value holds of a tree: anything else reads as a bare one.
function asTree(value: unknown): Tree {
  if (typeof value !== 'object' || value === null) {
    return EMPTY
  }
  const held = value as Partial<Tree>
  if (!Array.isArray(held.kinds) || typeof held.total !== 'number' || typeof held.opened !== 'number') {
    return EMPTY
  }
  const kinds = held.kinds.filter((kind): kind is number => typeof kind === 'number').slice(-MAX_KINDS)
  return { kinds, total: Math.max(kinds.length, Math.floor(held.total)), opened: Math.max(0, Math.floor(held.opened)) }
}

function giftsOf(held: Tree): number {
  return Math.max(0, Math.min(MAX_GIFTS, Math.floor(held.total / GIFT_EVERY) - held.opened))
}

// A share from 0 to 1, by chance.
function chance(): number {
  return (crypto.getRandomValues(new Uint32Array(1))[0] ?? 0) / 4_294_967_296
}

function hash(text: string): number {
  let value = 7
  for (let i = 0; i < text.length; i++) {
    value = (value * 31 + text.charCodeAt(i)) >>> 0
  }
  return value
}

// A kept or posted value as a share. An earlier version kept a level's name.
function shareOf(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return Math.min(1, Math.max(0, value))
  }

  return value === 'half' ? 0.5 : value === 'light' ? 0.2 : value === 'off' ? 0 : 1
}

const percentOf = (share: number) => Math.round(share * 100)

// The share a word names: a percentage, a level's name, or with no word the
// next step down from `now`, then round again.
function snowAsked(word: string, now: number): number | null {
  if (word === '') {
    return SNOW_STEPS.find(step => step < now - 0.001) ?? 1
  }
  const plain = word.replace(/%$/, '')
  if (/^\d{1,3}$/.test(plain) && Number(plain) <= 100) {
    return Number(plain) / 100
  }

  return SNOW_WORDS[plain] ?? null
}

// A kept value as a language: Russian unless English was chosen.
const langOf = (value: unknown): Lang => (value === 'en' ? 'en' : 'ru')

// The texts in the language chosen now.
async function textsOf($: EngineInterface): Promise<Texts> {
  return TEXTS[langOf(await read($, language))]
}

// Kept across sessions: the snow falls as it was left.
async function setSnow($: EngineInterface, share: number): Promise<void> {
  await $.store.set('snow', share)
  await update($, snow, () => share)
}

// The command speaks the language too: registered again, it is described anew.
async function registerCommand($: EngineInterface, lang: Lang): Promise<void> {
  await $.command.register({
    name: 'newyear',
    description: TEXTS[lang].command,
    argumentHint: '[on|off|snow 0-100|santa|lang ru|en]',
  })
}

async function openPane($: EngineInterface): Promise<boolean> {
  const { paneTitle } = await textsOf($)
  const opened = await $.ui.open({ id: PANE, title: paneTitle, rows: 22, columns: 46 })
  await update($, isPaneOpen, () => opened.isPlaced)
  return opened.isPlaced
}

// Whether the pane is on screen now. The atom wakes the drawing (an open, a
// close, the pane's own first frame); the engine's list is the truth, as it
// knows a pane that stayed up while the mod was loaded again.
async function isPaneShown($: EngineInterface): Promise<boolean> {
  const held = await read($, isPaneOpen)
  try {
    const pane = (await $.ui.panes()).find(one => one.id === PANE)

    return pane !== undefined && pane.isPlaced && pane.isShown
  } catch {
    return held
  }
}

// The button's and the command's doing: the pane comes up, or goes if it is up.
async function togglePane($: EngineInterface): Promise<'opened' | 'waiting' | 'closed'> {
  if (await isPaneShown($)) {
    await $.ui.close({ id: PANE })

    return 'closed'
  }

  return (await openPane($)) ? 'opened' : 'waiting'
}

// Every text of the mod turns to `lang` at once: the drawings read the atom,
// the command is described anew and a pane on screen is retitled.
async function setLang($: EngineInterface, lang: Lang): Promise<void> {
  await $.store.set('lang', lang)
  await update($, language, () => lang)
  await registerCommand($, lang)
  if (await isPaneShown($)) {
    await $.ui.open({ id: PANE, title: TEXTS[lang].paneTitle })
  }
}

export const register: Register = on => {
  // The tool calls of the turn in flight: the more, the bigger its salute.
  let calls = 0

  on('session.start', async ($, e, next) => {
    if (!e.isInteractive) {
      return next(e)
    }
    const lang = langOf(await $.store.get('lang'))
    await update($, language, () => lang)
    await registerCommand($, lang)
    const held = asTree(await $.store.get('tree'))
    await update($, tree, () => held)
    const off = (await $.store.get('off')) === true
    await update($, isOff, () => off)
    const fall = shareOf(await $.store.get('snow'))
    await update($, snow, () => fall)

    const nowMs = await $.clock.now()
    const season = seasonAt(nowMs)
    // The pane is never opened here: it takes room, so it waits to be asked
    // for. One that stayed up while the mod was loaded again is counted.
    await update($, isPaneOpen, () => false)
    await update($, isPaneOpen, await isPaneShown($).then(isShown => () => isShown))
    if (season.isOn && !off) {
      // The snow's slider, a row of its own under the welcome: the welcome
      // block itself draws text alone, and a placed row hears the pointer.
      if (e.surface === 'terminal') {
        await $.ui.place({ id: SLIDER })
      }
      if ((await $.store.get('greeted')) !== season.year) {
        await $.store.set('greeted', season.year)
        $.ui.toast(TEXTS[lang].greet, { timeoutMs: 9000 })
      }
      // A session still open at midnight gets the big salute.
      const left = season.newYearMs - nowMs
      if (!season.isAfter && left > 0 && left < 2_000_000_000) {
        $.clock.after(left + 400, async () => {
          $.ui.toast((await textsOf($)).newYear, { timeoutMs: 15000 })
          await update($, burst, held => ({ n: held.n + 1, size: 8 }))
          await update($, sleighCall, calls => calls + 1)
        })
      }
    }

    return next(e)
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      calls = 0
      await update($, isWorking, () => true)
    }

    return next(e)
  })

  on('tool.call', ($, e, next) => {
    calls += 1

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    if (e.agentId !== undefined) {
      return next(e)
    }
    await update($, isWorking, () => false)
    const season = seasonAt(await $.clock.now())
    if (e.reason !== 'answer' || !season.isOn || (await read($, isOff))) {
      return next(e)
    }

    // Any turn that ends in an answer hangs one ornament, whatever it did.
    const kind = pickOrnament(chance)
    const tools = calls
    calls = 0
    // Read from the store, not the session: other sessions hang theirs too.
    const held = asTree(await $.store.get('tree'))
    const grown: Tree = {
      kinds: [...held.kinds, kind].slice(-MAX_KINDS),
      total: held.total + 1,
      opened: held.opened,
    }
    await $.store.set('tree', grown)
    await update($, tree, () => grown)
    const isGift = grown.total % GIFT_EVERY === 0
    const size = Math.min(4, 1 + Math.floor(tools / 6)) + (isGift ? 2 : 0)
    await update($, burst, last => ({ n: last.n + 1, size }))
    if (isGift) {
      // The sleigh is the one that brings it.
      await update($, sleighCall, calls => calls + 1)
      $.ui.toast((await textsOf($)).gift)
    }

    return next(e)
  })

  on('command.run', { command: 'newyear' }, async ($, e) => {
    const arg = e.args.trim().toLowerCase()
    const said = await textsOf($)
    if (arg === 'off' || arg === 'выкл') {
      await $.store.set('off', true)
      await update($, isOff, () => true)
      await $.ui.close({ id: PANE })

      return { text: said.off, isTextDisplayOnly: true }
    }
    if (arg === 'on' || arg === 'вкл') {
      await $.store.set('off', false)
      await update($, isOff, () => false)
      await $.ui.place({ id: SLIDER })

      return { text: said.on, isTextDisplayOnly: true }
    }
    if (arg === 'santa' || arg === 'санта') {
      if (!seasonAt(await $.clock.now()).isOn || (await read($, isOff))) {
        return { text: said.santaHome, isTextDisplayOnly: true }
      }
      // He flies under the whole window, which only the fullscreen layout
      // has, and in the pane.
      if (!e.presentation.isFullscreen && !(await isPaneShown($))) {
        return { text: said.santaWhere, isTextDisplayOnly: true }
      }
      await update($, sleighCall, calls => calls + 1)

      return { text: said.santaFlying, isTextDisplayOnly: true }
    }
    const [head = '', word = ''] = arg.split(/\s+/)
    if (head === 'snow' || head === 'снег') {
      const asked = snowAsked(word, shareOf(await read($, snow)))
      if (asked === null) {
        return { text: said.snowUnknown, isTextDisplayOnly: true }
      }
      await setSnow($, asked)

      return { text: said.snowSet(percentOf(asked)), isTextDisplayOnly: true }
    }
    // `/newyear lang en`, or the language alone; with no word, the other one.
    const isLang = head === 'lang' || head === 'язык'
    if (isLang || LANG_WORDS[head] !== undefined) {
      const now = langOf(await read($, language))
      const asked = isLang ? (word === '' ? (now === 'ru' ? 'en' : 'ru') : LANG_WORDS[word]) : LANG_WORDS[head]
      if (asked === undefined) {
        return { text: said.langUnknown, isTextDisplayOnly: true }
      }
      await setLang($, asked)

      return { text: TEXTS[asked].langSet, isTextDisplayOnly: true }
    }
    const done = await togglePane($)
    const text = done === 'closed' ? said.paneHidden : done === 'opened' ? said.paneOpened : said.paneWaiting

    return { text, isTextDisplayOnly: true }
  })

  on('ui.close', async ($, e, next) => {
    if (e.id === PANE) {
      await update($, isPaneOpen, () => false)
    }

    return next(e)
  })

  // The pane's scene says when it is first drawn, whoever seated the pane.
  // And the slider under the welcome posts the share under the pointer: each
  // one is drawn at once, the one the drag ends on is kept.
  on('ui.message', async ($, e, next) => {
    const data = e.data as { type?: unknown; share?: unknown; isKept?: unknown } | null
    if (typeof data !== 'object' || data === null) {
      return next(e)
    }
    if (e.component === 'Pane' && e.requestId === PANE && data.type === 'pane-drawn') {
      await update($, isPaneOpen, () => true)
    }
    if (e.component === 'Placed' && data.type === 'snow' && typeof data.share === 'number' && Number.isFinite(data.share)) {
      const share = shareOf(data.share)
      if (data.isKept === true) {
        await setSnow($, share)
      } else {
        await update($, snow, () => share)
      }
    }

    return next(e)
  })

  // Snow and fireworks over the whole window, in the fullscreen layout, and
  // now and then the sleigh, from one side to the other. A layer under the
  // interface shows only in the cells the text left blank: no tree is drawn
  // here, and the lines of text hide the parts of the sleigh they cover. No
  // other place reaches across the window: a float over the text is a corner
  // of 40 by 8 cells.
  on('ui.render', { component: 'Underlay' }, async ($, e, next) => {
    if (e.surface !== 'terminal') {
      return next(e)
    }
    const nowMs = await $.clock.now()
    const season = seasonAt(nowMs)
    if (!season.isOn || (await read($, isOff))) {
      return next(e)
    }
    const { Box, Client } = $.ui.resolve(e)
    const last = await read($, burst)

    // The region is the window's, whatever its size now: a change of height
    // alone runs no hook, and the scene follows what is laid out.
    return (
      <Box>
        <Client
          key="scene"
          module="./scene.js"
          width="100%"
          height="100%"
          props={{
            mode: 'underlay',
            columns: e.props.columns,
            rows: e.props.rows,
            isWorking: e.props.isWorking,
            burst: last.n,
            burstSize: last.size,
            showTree: false,
            // The pane flies a sleigh of its own.
            showSleigh: !(await isPaneShown($)),
            sleighCall: await read($, sleighCall),
            snow: shareOf(await read($, snow)),
            nowMs,
            newYearMs: season.newYearMs,
            seed: 11,
          }}
        />
      </Box>
    )
  })

  // Above the prompt: the button that opens the pane with the big tree, the
  // button that thins the snow, the language's switch, the countdown and the
  // garland.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.surface !== 'terminal' || e.props.hasSurvey) {
      return next(e)
    }
    const nowMs = await $.clock.now()
    const season = seasonAt(nowMs)
    if (!season.isOn || (await read($, isOff))) {
      return next(e)
    }
    const { Box, Button, Client, Text } = $.ui.resolve(e)
    const lang = langOf(await read($, language))
    const said = TEXTS[lang]
    // Off the fullscreen layout nothing snows behind the text, so the band does.
    const hasPane = await isPaneShown($)
    const hasSnowElsewhere = e.viewport?.isFullscreen === true || hasPane
    // The button says what a press does. Its cells: the tree, a blank, the word
    // and the blank after it.
    const word = hasPane ? said.hide : said.tree
    // The snow's button shows the share that falls; a press takes the next step
    // down, and from none back to all. Seven cells: the flake, the mark, a blank.
    const share = shareOf(await read($, snow))
    // The language's button names the one in use, a press the other: four cells.
    const columns = Math.max(20, e.props.bodyColumns) - word.length - 4 - 7 - 4

    return (
      <Box flexDirection="row" alignItems="flex-end">
        <Button key="pane" plain label={`🎄 ${word}`} onPress={() => togglePane($)} />
        <Text>{' '}</Text>
        <Button
          key="snow"
          plain
          label={`❅ ${String(percentOf(share)).padStart(3)}%`}
          onPress={async () => setSnow($, snowAsked('', shareOf(await read($, snow))) ?? 1)}
        />
        <Text>{' '}</Text>
        <Button
          key="lang"
          plain
          label={LANG_LABELS[lang]}
          onPress={async () => setLang($, langOf(await read($, language)) === 'ru' ? 'en' : 'ru')}
        />
        <Text>{' '}</Text>
        <Client
          key="garland"
          module="./garland.js"
          width={columns}
          props={{
            columns,
            showMark: false,
            snow: share,
            snowRows: hasSnowElsewhere || share === 0 ? 0 : 2,
            isWorking: e.props.isWorking,
            nowMs,
            newYearMs: season.newYearMs,
            seed: 5,
            lang,
          }}
        />
      </Box>
    )
  })

  // The pane: the big tree, the snowdrifts, the gifts, the language's switch.
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const nowMs = await $.clock.now()
    const season = seasonAt(nowMs)
    const held = await read($, tree)
    const last = await read($, burst)
    const working = await read($, isWorking)
    const lang = langOf(await read($, language))
    const said = TEXTS[lang]
    const at = await read($, fortuneAt)
    const opened = at === null ? null : (said.fortunes[at] ?? null)
    const gifts = giftsOf(held)
    const untilGift = GIFT_EVERY - (held.total % GIFT_EVERY)
    const columns = Math.max(20, e.props.bodyColumns)

    const openGift = async () => {
      const now = asTree(await $.store.get('tree'))
      if (giftsOf(now) <= 0) {
        return
      }
      const next: Tree = { ...now, opened: now.opened + 1 }
      await $.store.set('tree', next)
      await update($, tree, () => next)
      const place = (next.opened * 7 + next.total) % TEXTS.ru.fortunes.length
      await update($, fortuneAt, () => place)
      await update($, burst, held => ({ n: held.n + 1, size: 2 }))
    }

    // The switch: both languages, the one in use marked, a press on the other
    // turns every text of the mod.
    const choices = (['ru', 'en'] as const).map(one => ({
      key: `lang-${one}`,
      label: `${one === lang ? '◉' : '○'} ${LANG_LABELS[one]} `,
      onPress: async () => (one === lang ? undefined : setLang($, one)),
    }))

    if (e.surface !== 'terminal') {
      const { Box, Text, Button } = $.ui.resolve(e)

      return (
        <Box flexDirection="column">
          <Text bold>{said.webCount(held.total)}</Text>
          <Text dimColor>{said.webNote}</Text>
          {gifts > 0 && <Button key="gift" label={said.openGift(gifts)} onPress={openGift} />}
          {opened !== null && <Text>{opened}</Text>}
          <Box flexDirection="row">
            <Text dimColor>{`${said.language} `}</Text>
            {choices.map(choice => (
              <Button key={choice.key} plain label={choice.label} onPress={choice.onPress} />
            ))}
          </Box>
        </Box>
      )
    }

    const { Box, Text, Button, Client } = $.ui.resolve(e)
    // Docked, the scene takes the pane's height; inline, about a third of the window.
    const room = e.props.scroll.bodyRows
    const inline = Math.floor((e.viewport?.rows ?? 40) * 0.38)
    const sceneRows = Math.max(10, Math.min(e.props.placement === 'inline' ? Math.min(18, inline) : 40, room - 5))

    return (
      <Box flexDirection="column">
        <Client
          key="scene"
          module="./scene.js"
          width={columns}
          height={sceneRows}
          props={{
            mode: 'pane',
            columns,
            rows: sceneRows,
            isWorking: working,
            kinds: held.kinds,
            total: held.total,
            gifts,
            burst: last.n,
            burstSize: last.size,
            showTree: true,
            sleighCall: await read($, sleighCall),
            snow: shareOf(await read($, snow)),
            nowMs,
            newYearMs: season.newYearMs,
            seed: 7,
            lang,
          }}
        />
        <Text dimColor>{said.paneLine(held.total, untilGift)}</Text>
        {gifts > 0 && <Button key="gift" label={said.openGift(gifts)} onPress={openGift} />}
        {opened !== null && <Text color={GOLD}>✉ {opened}</Text>}
        <Box flexDirection="row">
          <Text dimColor>{`${said.language} `}</Text>
          {choices.map(choice => (
            <Button key={choice.key} plain label={choice.label} onPress={choice.onPress} />
          ))}
        </Box>
      </Box>
    )
  })

  // The snow's slider: the row placed under the welcome at the session's start.
  // In the fullscreen layout the pointer drags its knob; on the main screen,
  // where the terminal keeps the mouse, it shows the share and names the command.
  on('ui.render', { component: 'Placed' }, async ($, e, next) => {
    if (e.props.plugin !== 'new-year' || e.props.id !== SLIDER || e.surface !== 'terminal') {
      return next(e)
    }
    if (!seasonAt(await $.clock.now()).isOn || (await read($, isOff))) {
      return next(e)
    }
    const { Box, Client, Text } = $.ui.resolve(e)
    // Where the pointer cannot drag the knob, the row names the command.
    const hasPointer = e.viewport?.isFullscreen === true

    return (
      <Box flexDirection="row">
        <Client
          key="snow"
          module="./slider.js"
          width={SLIDER_COLUMNS}
          height={1}
          props={{ share: shareOf(await read($, snow)), cells: SLIDER_CELLS, lang: langOf(await read($, language)) }}
        />
        {!hasPointer && <Text dimColor>{`  ${SNOW_HINT}`}</Text>}
      </Box>
    )
  })

  // A new session's header in season: the mascot in a Santa hat beside the
  // lines the engine's logo writes, and a still tree under them. The engine's
  // own mascot cannot be dressed, only replaced with the whole logo, so the
  // logo is drawn here; out of season, or turned off, it is the engine's.
  on('ui.render', { component: 'Welcome' }, async ($, e, next) => {
    if (e.surface !== 'terminal' || !e.props.isLive) {
      return next(e)
    }
    const nowMs = await $.clock.now()
    const season = seasonAt(nowMs)
    if (!season.isOn || (await read($, isOff))) {
      return next(e)
    }
    const { Box, Client, Text } = $.ui.resolve(e)
    const said = await textsOf($)
    const held = await read($, tree)
    const width = e.viewport?.columns ?? 80
    const isNarrow = width < 76
    // The engine's logo leaves its mascot out below 70 columns; so does this one.
    const hasMascot = width >= 70
    const rows = treeRows(isNarrow ? 3 : 4, held.kinds, held.total, giftsOf(held))
    const days = Math.max(0, Math.ceil((season.newYearMs - nowMs) / 86_400_000))
    const { version, model, plan, cwd, agent } = e.props
    const details = [model, plan, agent ?? ''].filter(part => part !== '').join(' · ')
    // The logo's lines stand beside the mascot's body, under its hat.
    const logo = (
      <Box flexDirection="row">
        {hasMascot && (
          <Client key="mascot" module="./mascot.js" width={MASCOT_COLUMNS} height={MASCOT_ROWS} props={{ seed: 2027 }} />
        )}
        <Box flexDirection="column" marginLeft={hasMascot ? 1 : 0} marginTop={hasMascot ? 2 : 0}>
          <Text wrap="truncate">
            <Text bold>Claude Code</Text>
            <Text dimColor>{` v${version}`}</Text>
          </Text>
          {details !== '' && (
            <Text dimColor wrap="truncate">
              {details}
            </Text>
          )}
          {cwd !== '' && (
            <Text dimColor wrap="truncate">
              {cwd}
            </Text>
          )}
        </Box>
      </Box>
    )

    return (
      <Box flexDirection="column">
        {logo}
        <Box flexDirection="row" marginTop={1}>
          <Box flexDirection="column">
            {rows.map(runs => (
              <Text wrap="clip">
                {runs.map(run =>
                  run.fg === null && run.bg === null
                    ? run.t
                    : Text({
                        ...(run.fg !== null && { color: run.fg }),
                        ...(run.bg !== null && { backgroundColor: run.bg }),
                        ...(run.b && { bold: true }),
                        children: run.t,
                      }),
                )}
              </Text>
            ))}
          </Box>
          {!isNarrow && (
            <Box flexDirection="column" marginLeft={3} justifyContent="center">
              <Text bold color={GOLD}>
                {season.isAfter ? said.greetingAfter(season.year) : said.greetingBefore}
              </Text>
              {!season.isAfter && <Text>{said.daysLeft(season.year, days)}</Text>}
              <Text dimColor>{said.welcomeCount(held.total)}</Text>
              <Text dimColor>{said.welcomeTree}</Text>
              <Text dimColor>{said.welcomeSnow}</Text>
            </Box>
          )}
        </Box>
      </Box>
    )
  })

  // What Claude is busy with while a turn runs.
  on('ui.render', { component: 'Spinner' }, async ($, e, next) => {
    if (e.surface !== 'terminal' || e.props.message !== null) {
      return next(e)
    }
    const season = seasonAt(await $.clock.now())
    if (!season.isOn || (await read($, isOff))) {
      return next(e)
    }
    // One word a turn: the engine's own pick for it chooses ours.
    const { spinner } = await textsOf($)
    const word = spinner[hash(e.props.word) % spinner.length] ?? e.props.word

    return next({ ...e, props: { ...e.props, word } })
  })

  // The dim line in a new session's empty prompt box.
  on('ui.render', { component: 'Placeholder' }, async ($, e, next) => {
    if (e.props.text !== null) {
      return next(e)
    }
    const season = seasonAt(await $.clock.now())
    if (!season.isOn || (await read($, isOff))) {
      return next(e)
    }
    const said = await textsOf($)
    const text = season.isAfter ? said.placeholderAfter : said.placeholderBefore

    return next({ ...e, props: { ...e.props, text } })
  })
}
