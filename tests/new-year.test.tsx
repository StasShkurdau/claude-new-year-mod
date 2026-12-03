import { expect, mock, test } from 'claude-code/testing'
import type { On } from 'claude-code'

import { countdownLabel } from '../hooks/garland.js'

const DECEMBER = new Date(2026, 11, 3, 12).getTime()
const JULY = new Date(2026, 6, 10, 12).getTime()
const RED = '#c1121f'

const UNDERLAY = {
  plugin: 'new-year',
  surface: 'terminal',
  component: 'Underlay',
  props: { columns: 120, rows: 40, isWorking: false, view: {} },
  viewport: { columns: 120, rows: 40, isFullscreen: true },
} as const

const BAND = {
  plugin: 'new-year',
  surface: 'terminal',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 12,
    bodyColumns: 90,
    scroll: { offset: 0, bodyRows: 12 },
    view: {},
  },
  viewport: { columns: 95, rows: 40, isFullscreen: false },
} as const

const PANE = {
  plugin: 'new-year',
  surface: 'terminal',
  component: 'Pane',
  requestId: 'new-year',
  props: {
    title: 'Новый год',
    isFocused: false,
    bodyColumns: 46,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 30 },
    view: {},
  },
} as const

// The hooks here stand for the engine: nothing else sits beneath the mod. The
// store is the test's own map, so a test reads what the mod kept.
// How many times the mod opened its pane since the last `engine()`.
let opens = 0

// `isSeated` answers for the pane: whether a surface draws it now.
function engine(on: On, now: number, entries: Record<string, unknown> = {}, isSeated: () => boolean = () => true) {
  const store = new Map<string, unknown>(Object.entries(entries))
  mock.clock(on, { now })
  on('store.get', (_, e) => ({ value: store.get(e.key) }))
  on('store.set', (_, e) => {
    store.set(e.key, e.value)

    return { value: undefined }
  })
  on('command.register', () => ({ value: { command: 'newyear' } }))
  // The pane is listed once the mod opened it, seated or still waiting for room.
  let isOpen = false
  opens = 0
  on('ui.open', () => {
    isOpen = true
    opens += 1

    return { value: isSeated() ? { isPlaced: true } : { isPlaced: false, reason: 'narrow' } }
  })
  on('ui.panes', () => ({
    value: isOpen
      ? [{ id: 'new-year', title: 'Новый год', isShown: isSeated(), isFocused: false, isPlaced: isSeated() }]
      : [],
  }))
  on('ui.toast', () => ({ value: undefined }))
  on('ui.place', () => ({ value: { isPlaced: true, requestId: 'row:snow' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', (_, e) => ({ text: e.answer }))
  on('tool.call', () => ({ result: {} }))

  return store
}

const rowsOf = (drawn: unknown) => (drawn as { children?: unknown[] }).children ?? []

// `/newyear <args>` as the person types it in the fullscreen layout.
const typed = (args: string) =>
  ({ command: 'newyear', args, origin: { kind: 'composer' }, presentation: { isFullscreen: true, columns: 120 } }) as const

// The cells of a scene's drawing that hold the sleigh's red: where it is.
type Drawn = string | { props?: { color?: string; backgroundColor?: string }; children?: Drawn[] | string; text?: string }
const textOf = (node: Drawn): string =>
  typeof node === 'string'
    ? node
    : typeof node.children === 'string'
      ? node.children
      : Array.isArray(node.children)
        ? node.children.map(textOf).join('')
        : (node.text ?? '')
function sleighIn(drawn: unknown): { x: number; y: number }[] {
  const cells: { x: number; y: number }[] = []
  rowsOf(drawn).forEach((row, y) => {
    let x = 0
    for (const run of rowsOf(row) as Drawn[]) {
      const width = textOf(run).length
      if (typeof run !== 'string' && (run.props?.color === RED || run.props?.backgroundColor === RED)) {
        cells.push({ x, y })
      }
      x += width
    }
  })

  return cells
}

// How much snow a drawing holds: its stretches of text in a flake's colour.
const flakesIn = (drawn: unknown) => (JSON.stringify(drawn).match(/#(5f8fc0|8fbdea|cfe6ff)/g) ?? []).length

test('in December only snow falls under the whole window', async ($, on) => {
  engine(on, DECEMBER, { tree: { kinds: [0, 1, 2], total: 3, opened: 0 } })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const ui = await $.ui.mount(UNDERLAY)
  const scene = await ui.drawn({ in: 'scene' })
  expect(scene).toMatchObject({ type: 'Box' })
  expect(rowsOf(scene)).toHaveLength(40)
  expect(JSON.stringify(scene)).toContain('#8fbdea')
  // No tree there: the lines of the transcript would cut it to pieces.
  expect(JSON.stringify(scene)).not.toContain('#1f8f4e')

  // The scene keeps drawing as its frame clock runs.
  await ui.advance(2200)
  expect(rowsOf(await ui.drawn({ in: 'scene' }))).toHaveLength(40)
  await ui.unmount()
})

test('the sleigh is a rare guest: minutes pass before it comes', async ($, on) => {
  engine(on, DECEMBER)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  // A flight lasts seven seconds or more, so a look every five misses none.
  const ui = await $.ui.mount(UNDERLAY)
  let firstAt = 0
  for (let at = 5; at <= 490 && firstAt === 0; at += 5) {
    await ui.advance(5000)
    if (sleighIn(await ui.drawn({ in: 'scene' })).length > 0) {
      firstAt = at
    }
  }
  // It comes by itself, but not in a session's first three minutes.
  expect(firstAt).toBeGreaterThan(180)
  // And once it has gone, there and maybe back, not again for a long while.
  await ui.advance(45000)
  for (let at = 0; at < 600; at += 5) {
    await ui.advance(5000)
    expect(sleighIn(await ui.drawn({ in: 'scene' }))).toHaveLength(0)
  }
  await ui.unmount()
})

test('called, the sleigh crosses the whole window from side to side', async ($, on) => {
  engine(on, DECEMBER)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const ui = await $.ui.mount(UNDERLAY)
  expect((await $.command.run(typed('santa'))).text).toContain('Санта уже летит')
  const looks: { x: number; y: number }[][] = []
  for (let second = 0; second < 45; second++) {
    await ui.advance(1000)
    looks.push(sleighIn(await ui.drawn({ in: 'scene' })))
  }
  const sightings = looks.filter(cells => cells.length > 0)
  expect(sightings.length).toBeGreaterThan(8)
  // From one edge of the 120 columns to the other...
  const columns = sightings.flat().map(cell => cell.x)
  expect(Math.min(...columns)).toBeLessThan(25)
  expect(Math.max(...columns)).toBeGreaterThan(95)
  // ...and from one height to another, not along one lane.
  const rows = sightings.flat().map(cell => cell.y)
  expect(Math.max(...rows) - Math.min(...rows)).toBeGreaterThan(8)
  // Then it is gone.
  expect(looks.at(-1)).toHaveLength(0)
  await ui.unmount()

  // With the snow off the window's layer rests, and hears the call all the same.
  await $.command.run(typed('snow 0'))
  const bare = await $.ui.mount(UNDERLAY)
  await bare.advance(3000)
  await $.command.run(typed('santa'))
  await bare.advance(4000)
  expect(sleighIn(await bare.drawn({ in: 'scene' })).length).toBeGreaterThan(0)
  await bare.advance(45000)
  expect(sleighIn(await bare.drawn({ in: 'scene' }))).toHaveLength(0)
  await bare.unmount()

  // Off the fullscreen layout nothing lies under the window: it says so.
  const narrow = { ...typed('santa'), presentation: { isFullscreen: false, columns: 120 } } as const
  expect((await $.command.run(narrow)).text).toContain('в полноэкранном режиме')
})

test('the sleigh brings each gift, and with the pane up flies there alone', async ($, on) => {
  engine(on, DECEMBER, { tree: { kinds: [0, 0, 0, 0], total: 4, opened: 0 } })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  // The fifth ornament is a gift: the sleigh sets off across the window.
  const under = await $.ui.mount(UNDERLAY)
  await $.turn.start({ text: 'go', turnId: 't1' })
  await $.turn.complete({ answer: 'done', durationMs: 5, isAborted: false, turnId: 't1', reason: 'answer' })
  await under.advance(4000)
  expect(sleighIn(await under.drawn({ in: 'scene' })).length).toBeGreaterThan(0)
  await under.unmount()

  // With the pane up the window's layer leaves the sleigh to the pane.
  const band = await $.ui.mount({ ...BAND, viewport: { columns: 95, rows: 40, isFullscreen: true } })
  await band.press({ key: 'pane' })
  await band.unmount()
  const hidden = await $.ui.mount(UNDERLAY)
  const pane = await $.ui.mount(PANE)
  await $.command.run(typed('santa'))
  let inPane = 0
  for (let second = 0; second < 8; second++) {
    await hidden.advance(1000)
    await pane.advance(1000)
    expect(sleighIn(await hidden.drawn({ in: 'scene' }))).toHaveLength(0)
    inPane += sleighIn(await pane.drawn({ in: 'scene' })).length
  }
  expect(inPane).toBeGreaterThan(0)
  await hidden.unmount()
  await pane.unmount()
})

test('the pane with the big tree opens only when the button is pressed', async ($, on) => {
  engine(on, DECEMBER, { tree: { kinds: [0, 1, 2], total: 3, opened: 0 } })
  // A new session opens nothing by itself: the pane takes room.
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  expect(opens).toBe(0)

  const band = await $.ui.mount({ ...BAND, viewport: { columns: 95, rows: 40, isFullscreen: true } })
  expect((await band.find({ key: 'pane' }))?.props.label).toBe('🎄 Ёлка')
  await band.press({ key: 'pane' })
  expect(opens).toBe(1)
  // Up, the button offers to hide it.
  expect((await band.find({ key: 'pane' }))?.props.label).toBe('🎄 Скрыть')
  await band.unmount()
})

test('the snow thins by the button and by the command, down to none', async ($, on) => {
  const store = engine(on, DECEMBER)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const fullscreen = { columns: 95, rows: 40, isFullscreen: true }

  const usual = await $.ui.mount(UNDERLAY)
  const all = flakesIn(await usual.drawn({ in: 'scene' }))
  expect(all).toBeGreaterThan(40)
  await usual.unmount()

  // Each press of the band's button takes the next level down, and it is kept.
  const band = await $.ui.mount({ ...BAND, viewport: fullscreen })
  expect((await band.find({ key: 'snow' }))?.props.label).toBe('❅ 100%')
  await band.press({ key: 'snow' })
  expect((await band.find({ key: 'snow' }))?.props.label).toBe('❅  50%')
  expect(store.get('snow')).toBe(0.5)
  await band.press({ key: 'snow' })
  expect(store.get('snow')).toBe(0.2)
  await band.unmount()

  const thin = await $.ui.mount(UNDERLAY)
  const few = flakesIn(await thin.drawn({ in: 'scene' }))
  expect(few).toBeGreaterThan(0)
  expect(few).toBeLessThan(all / 2)
  await thin.unmount()

  // The command names a level outright. None is none: under the window, and
  // over the garland where the band snows.
  const said = await $.command.run(typed('snow 0'))
  expect(said.text).toContain('Снег: 0% (выключен)')
  expect(store.get('snow')).toBe(0)
  const bare = await $.ui.mount(UNDERLAY)
  expect(flakesIn(await bare.drawn({ in: 'scene' }))).toBe(0)
  await bare.advance(1500)
  expect(flakesIn(await bare.drawn({ in: 'scene' }))).toBe(0)
  await bare.unmount()
  const plain = await $.ui.mount(BAND)
  expect(rowsOf(await plain.drawn({ in: 'garland' }))).toHaveLength(1)
  expect((await plain.find({ key: 'snow' }))?.props.label).toBe('❅   0%')
  // And from none a press brings all of it back.
  await plain.press({ key: 'snow' })
  expect(store.get('snow')).toBe(1)
  expect(rowsOf(await plain.drawn({ in: 'garland' }))).toHaveLength(3)
  await plain.unmount()

  // Any percentage is a level, and a word that names none changes nothing.
  expect((await $.command.run(typed('snow 35%'))).text).toContain('Снег: 35%')
  expect(store.get('snow')).toBe(0.35)
  await $.command.run(typed('snow обычный'))
  expect((await $.command.run(typed('snow blizzard'))).text).toContain('Такого режима снега нет')
  expect(store.get('snow')).toBe(1)
})

test('every turn that ends in an answer hangs an ornament of a colour and shape by chance', async ($, on) => {
  const store = engine(on, DECEMBER)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  // With tools or without, each answer hangs one.
  for (let n = 1; n <= 40; n++) {
    await $.turn.start({ text: 'go', turnId: `t${n}` })
    if (n % 3 === 0) {
      await $.tool.call({ tool: 'Bash', command: 'ls' })
    }
    await $.turn.complete({ answer: 'done', durationMs: 5, isAborted: false, turnId: `t${n}`, reason: 'answer' })
  }
  // An interrupted turn, or one that failed, hangs nothing.
  await $.turn.start({ text: 'stop', turnId: 'x1' })
  await $.turn.complete({ answer: '', durationMs: 5, isAborted: true, turnId: 'x1', reason: 'aborted' })
  await $.turn.start({ text: 'fail', turnId: 'x2' })
  await $.turn.complete({ answer: '', durationMs: 5, isAborted: false, turnId: 'x2', reason: 'error' })

  const tree = store.get('tree') as { kinds: number[]; total: number; opened: number }
  expect(tree.total).toBe(40)
  expect(tree.kinds).toHaveLength(40)
  // Eight colours and five shapes, and forty draws come out mixed.
  const colors = new Set(tree.kinds.map(kind => kind % 16))
  const shapes = new Set(tree.kinds.map(kind => Math.floor(kind / 16)))
  expect(Math.max(...colors)).toBeLessThan(8)
  expect(Math.max(...shapes)).toBeLessThan(5)
  expect(colors.size).toBeGreaterThan(2)
  expect(shapes.size).toBeGreaterThan(1)
})

test('the tree shows each ornament in its shape', async ($, on) => {
  // A star, a diamond, a heart, a snowflake and a ball.
  engine(on, DECEMBER, { tree: { kinds: [16, 34, 54, 68, 1], total: 5, opened: 1 } })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const ui = await $.ui.mount(PANE)
  const drawn = JSON.stringify(await ui.drawn({ in: 'scene' }))
  for (const glyph of ['★', '◆', '♥', '❄']) {
    expect(drawn).toContain(glyph)
  }
  // The legend of kinds of work is gone with them.
  expect(await ui.find({ type: 'Text', text: /код|беседа/ })).toBeUndefined()
  expect((await ui.find({ type: 'Text', text: /^Игрушек:/ }))?.text).toBe(
    'Игрушек: 5. Каждый ответ Claude вешает новую, до подарка: 5.',
  )
  await ui.unmount()
})

test('a tree hung before shapes came keeps its balls', async ($, on) => {
  engine(on, DECEMBER, { tree: { kinds: [0, 1, 2, 3, 4, 5], total: 6, opened: 1 } })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const ui = await $.ui.mount(PANE)
  const drawn = JSON.stringify(await ui.drawn({ in: 'scene' }))
  expect(drawn).not.toMatch(/[★◆♥❄]/)
  // Its colours are still there, as pixels of the tree.
  expect(drawn).toContain('#3da5ff')
  await ui.unmount()
})

test('the language switch turns every text of the mod, and is kept', async ($, on) => {
  const store = engine(on, DECEMBER, { tree: { kinds: [0, 0, 0, 0, 0], total: 5, opened: 0 } })
  engineDraws(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  // Russian by default; the band's button names the language in use.
  const band = await $.ui.mount(BAND)
  expect((await band.find({ key: 'lang' }))?.props.label).toBe('RUS')
  expect(JSON.stringify(await band.drawn({ in: 'garland' }))).toContain('До Нового года')
  await band.press({ key: 'lang' })
  expect(store.get('lang')).toBe('en')
  expect((await band.find({ key: 'lang' }))?.props.label).toBe('ENG')
  expect((await band.find({ key: 'pane' }))?.props.label).toBe('🎄 Tree')
  expect(JSON.stringify(await band.drawn({ in: 'garland' }))).toContain('New Year in')
  await band.unmount()

  // The pane speaks English too, its prediction included, and holds the switch.
  const pane = await $.ui.mount(PANE)
  expect((await pane.find({ type: 'Text', text: /^Ornaments:/ }))?.text).toBe(
    'Ornaments: 5. Every answer from Claude hangs one; next present in 5.',
  )
  expect((await pane.find({ key: 'gift' }))?.props.label).toBe('🎁 Open a present (1)')
  await pane.press({ key: 'gift' })
  const english = (await pane.find({ type: 'Text', text: /✉/ }))?.text
  expect(english).toMatch(/✉ [A-Z]/)
  expect((await pane.find({ key: 'lang-en' }))?.props.label).toBe('◉ ENG ')
  expect((await pane.find({ key: 'lang-ru' }))?.props.label).toBe('○ RUS ')
  // Back to Russian from the pane: the same prediction, in Russian.
  await pane.press({ key: 'lang-ru' })
  expect(store.get('lang')).toBe('ru')
  const russian = (await pane.find({ type: 'Text', text: /✉/ }))?.text
  expect(russian).toMatch(/✉ [А-ЯЁ]/)
  expect((await pane.find({ type: 'Text', text: /^Игрушек:/ }))?.text).toContain('до подарка: 5')
  await pane.unmount()

  // The command chooses too, and says so in the language chosen.
  expect((await $.command.run(typed('lang en'))).text).toContain('Mod language: English')
  expect((await $.command.run(typed('snow 50'))).text).toBe('Snow: 50%. Set it: /newyear snow 0…100')
  expect((await $.command.run(typed('ru'))).text).toContain('Язык мода: русский')
  expect((await $.command.run(typed('lang klingon'))).text).toContain('Такого языка нет')
  expect(store.get('lang')).toBe('ru')
  // With no word the command takes the other language.
  await $.command.run(typed('lang'))
  expect(store.get('lang')).toBe('en')
})

test('a new session speaks the language chosen before', async ($, on) => {
  engine(on, DECEMBER, { lang: 'en', tree: { kinds: [0], total: 1, opened: 0 } })
  engineDraws(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const ui = await $.ui.mount({
    plugin: 'new-year',
    surface: 'terminal',
    component: 'Welcome',
    requestId: 'site:welcome',
    props: { version: '2.1.0', model: 'model', plan: 'plan', cwd: '/', agent: null, isLive: true },
    viewport: { columns: 120, rows: 40, isFullscreen: false },
  })
  expect((await ui.find({ type: 'Text', text: /New Year is coming/ }))?.text).toBe('The New Year is coming!')
  expect((await ui.find({ type: 'Text', text: /to 2027/ }))?.text).toBe('29 days to 2027.')
  await ui.unmount()

  const spinner = await $.ui.mount({
    plugin: 'new-year',
    surface: 'terminal',
    component: 'Spinner',
    props: { word: 'Baking', message: null, suffix: '…', mode: 'thinking' },
  })
  expect((await spinner.find({ type: 'Text' }))?.text).toMatch(/^[A-Z][a-z]+ /)
  await spinner.unmount()

  const slider = await $.ui.mount({
    plugin: 'new-year',
    surface: 'terminal',
    component: 'Placed',
    requestId: 'row:snow',
    props: { id: 'snow', plugin: 'new-year' },
    viewport: { columns: 120, rows: 40, isFullscreen: true },
  })
  expect(JSON.stringify(await slider.drawn({ in: 'snow' }))).toContain('Snow ')
  await slider.unmount()
})

test('a gift under the tree opens into a prediction', async ($, on) => {
  const store = engine(on, DECEMBER, { tree: { kinds: [0, 0, 0, 0, 0], total: 5, opened: 0 } })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const ui = await $.ui.mount(PANE)
  expect((await ui.find({ key: 'gift' }))?.props.label).toBe('🎁 Открыть подарок (1)')
  expect(rowsOf(await ui.drawn({ in: 'scene' })).length).toBeGreaterThan(9)

  await ui.press({ key: 'gift' })
  expect(await ui.find({ key: 'gift' })).toBeUndefined()
  expect((await ui.find({ type: 'Text', text: /✉/ }))?.text).toMatch(/✉ .+/)
  expect(store.get('tree')).toMatchObject({ total: 5, opened: 1 })
  await ui.unmount()
})

test('off the fullscreen layout the band snows over the garland', async ($, on) => {
  // No pane is up and nothing snows behind the text, so the band does.
  engine(on, DECEMBER)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const ui = await $.ui.mount(BAND)
  const band = await ui.drawn({ in: 'garland' })
  expect(rowsOf(band)).toHaveLength(3)
  expect(JSON.stringify(band)).toContain('До Нового года')
  await ui.advance(1000)
  expect(rowsOf(await ui.drawn({ in: 'garland' }))).toHaveLength(3)
  await ui.unmount()
})

test('out of season the band is left to the engine', async ($, on) => {
  engine(on, JULY)
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)

    return <Text>engine</Text>
  })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const ui = await $.ui.mount(BAND)
  expect((await ui.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine')
  await ui.unmount()
})

test('the countdown reads days and a clock, then the greeting', () => {
  expect(countdownLabel(90_061_000)).toBe('До Нового года 1 д 01:01:01')
  expect(countdownLabel(59_000)).toBe('До Нового года 00:00:59')
  expect(countdownLabel(0)).toBe('С Новым годом!')
  expect(countdownLabel(90_061_000, 'en')).toBe('New Year in 1d 01:01:01')
  expect(countdownLabel(0, 'en')).toBe('Happy New Year!')
})

// Stands for the engine's own drawing: it shows the props the mod handed down.
function engineDraws(on: On) {
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    const props = e.props as { word?: string; text?: string | null }

    return <Text>{props.word ?? props.text ?? 'logo'}</Text>
  })
}

const WELCOME = {
  plugin: 'new-year',
  surface: 'terminal',
  component: 'Welcome',
  requestId: 'site:welcome',
  props: { version: '2.1.0', model: 'Opus', plan: 'Claude Max', cwd: '~/work', agent: null, isLive: true },
  viewport: { columns: 120, rows: 40, isFullscreen: false },
} as const

const HAT_RED = '#d42a2a'
const BODY = '#d77757'

test('a new session is greeted by the mascot in a Santa hat, with the tree under it', async ($, on) => {
  engine(on, DECEMBER, { tree: { kinds: [0, 1, 2, 3], total: 4, opened: 0 } })
  engineDraws(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const ui = await $.ui.mount(WELCOME)
  // The logo is drawn here: the engine's own mascot cannot be dressed.
  expect(await ui.find({ type: 'Text', text: /^logo$/ })).toBeUndefined()
  expect((await ui.find({ type: 'Text', text: /^Claude Code/ }))?.text).toBe('Claude Code v2.1.0')
  expect((await ui.find({ type: 'Text', text: /Opus/ }))?.text).toBe('Opus · Claude Max')
  expect((await ui.find({ type: 'Text', text: /work/ }))?.text).toBe('~/work')
  // The mascot: its body and its eyes as the engine spells them, the hat on
  // top and a white beard under the eyes, cut through to the body for the
  // mouth, its tip between the feet.
  const mascot = JSON.stringify(await ui.drawn({ in: 'mascot' }))
  expect(mascot).toContain(BODY)
  expect(mascot).toContain(HAT_RED)
  expect(mascot).toContain('▛███▛█')
  expect(mascot).toContain('{"color":"#f4f4f4","backgroundColor":"#d77757"},"children":["▟▀▜▖"]')
  expect(mascot).toContain('{"color":"#f4f4f4"},"children":["▝█▛"]')
  expect((await ui.find({ type: 'Text', text: /С наступающим/ }))?.text).toBe('С наступающим Новым годом!')
  expect((await ui.find({ type: 'Text', text: /До 2027 года/ }))?.text).toBe('До 2027 года 29 дней.')
  // The tree itself: its foliage is in the drawing.
  expect(JSON.stringify(await ui.drawn())).toContain('#1f8f4e')

  // It comes alive: within a while it blinks, and it waves.
  let blinked = false
  let waved = false
  for (let look = 0; look < 200 && !(blinked && waved); look++) {
    await ui.advance(150)
    const frame = JSON.stringify(await ui.drawn({ in: 'mascot' }))
    blinked ||= frame.includes('▂')
    waved ||= frame.includes('█▘')
  }
  expect(blinked).toBe(true)
  expect(waved).toBe(true)
  await ui.unmount()
})

test('a narrow header keeps the lines without the mascot, as the engine does', async ($, on) => {
  engine(on, DECEMBER)
  engineDraws(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const ui = await $.ui.mount({ ...WELCOME, viewport: { columns: 60, rows: 40, isFullscreen: false } })
  expect((await ui.find({ type: 'Text', text: /^Claude Code/ }))?.text).toBe('Claude Code v2.1.0')
  expect(JSON.stringify(await ui.drawn())).not.toContain(HAT_RED)
  await ui.unmount()
})

test('out of season, or turned off, the header is the engine own', async ($, on) => {
  engine(on, JULY)
  engineDraws(on)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const ui = await $.ui.mount(WELCOME)
  expect((await ui.find({ type: 'Text', text: /^logo$/ }))?.text).toBe('logo')
  expect(JSON.stringify(await ui.drawn())).not.toContain(HAT_RED)
  await ui.unmount()
})

test('the slider under the welcome sets the snow by a drag', async ($, on) => {
  // An earlier version kept the level by name: it reads as its share.
  const store = engine(on, DECEMBER, { snow: 'half' })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  // The row the session's start placed under the welcome.
  const ui = await $.ui.mount({
    plugin: 'new-year',
    surface: 'terminal',
    component: 'Placed',
    requestId: 'row:snow',
    props: { id: 'snow', plugin: 'new-year' },
    viewport: { columns: 120, rows: 40, isFullscreen: true },
  })
  const shown = async () => JSON.stringify(await ui.drawn({ in: 'snow' }))
  expect(await shown()).toContain(' 50%')
  // No line is drawn in the cell after the knob, where it would cross the circle.
  expect(await shown()).toContain('"●"]}," ",{"type":"Text","props":{"color":"#3d5a78"},"children":["─────────"]}')
  // In the fullscreen layout the row is the slider alone: no hint beside it.
  expect(await ui.find({ type: 'Text', text: /тяните|newyear/ })).toBeUndefined()

  // The track starts after seven cells of flake and word, and is 21 long. A
  // press moves the knob at once; nothing is kept until the button is let go.
  await ui.pointer({ type: 'down', x: 12, y: 0, button: 'left', in: 'snow' })
  expect(await shown()).toContain(' 25%')
  expect(store.get('snow')).toBe('half')
  // The drag holds the pointer past the slider's edges, and its end is kept.
  await ui.pointer({ type: 'move', x: 60, y: 3, button: 'left', in: 'snow' })
  await ui.pointer({ type: 'up', x: 60, y: 3, button: 'left', in: 'snow' })
  expect(await shown()).toContain('100%')
  expect(store.get('snow')).toBe(1)

  // A press on the word beside the track is not a press on the track.
  await ui.pointer({ type: 'down', x: 2, y: 0, button: 'left', in: 'snow' })
  await ui.pointer({ type: 'up', x: 2, y: 0, button: 'left', in: 'snow' })
  expect(store.get('snow')).toBe(1)
  await ui.unmount()
})

test('in season the spinner and the empty prompt speak of the holiday', async ($, on) => {
  engine(on, DECEMBER)
  engineDraws(on)
  // The prompt's example is heard only by a hook naming it: this one stands
  // beneath the mod and keeps the line the mod handed down.
  let example: string | null = null
  on('ui.render', { component: 'Placeholder' }, (_, e, next) => {
    example = e.props.text

    return next(e)
  })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const spinner = await $.ui.mount({
    plugin: 'new-year',
    surface: 'terminal',
    component: 'Spinner',
    props: { word: 'Baking', message: null, suffix: '…', mode: 'thinking' },
  })
  const word = (await spinner.find({ type: 'Text' }))?.text
  expect(word).not.toBe('Baking')
  expect(word).toMatch(/[а-яё]/)
  await spinner.unmount()

  const placeholder = await $.ui.mount({
    plugin: 'new-year',
    surface: 'terminal',
    component: 'Placeholder',
    props: { text: null, sessionId: 'session', file: null },
  })
  expect(example).toBe('С наступающим! Что успеем до боя курантов?')
  await placeholder.unmount()
})
