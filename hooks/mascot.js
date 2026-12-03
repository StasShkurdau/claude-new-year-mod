// The New Year mascot of the welcome header: Claude Code's mascot as the
// engine's logo spells it, in a Santa hat and beard. A Client surface module,
// so it blinks, looks about, waves and sways its pom-pom on the drawing thread
// with no `$`. Self-contained on purpose: no imports.
//
//      ▄▄███▄▄▄
//    ▄▀▀▀▀▀▀▀▀▀
//    ▐▛███▛█
//   ▝▜█▟▀▜▖█▀
//    ▝▝▝█▛▝▝
//
// The engine's own mascot cannot be dressed: a mod may only replace the logo
// whole. So this one is drawn from the same glyphs, its own animation in place
// of the engine's.

const TICK_MS = 150
const BODY = '#d77757'
const EYE = '#000000'
const HAT = '#d42a2a'
const FUR = '#f4f4f4'
const FLAKE = '#8fbdea'
const FLAKE_FAR = '#5f8fc0'

/** The drawing's size in cells: the hat's two rows over the mascot's three. */
export const MASCOT_COLUMNS = 12
export const MASCOT_ROWS = 5

// Where the mascot's first column stands in the drawing.
const LEFT = 1

// The mascot's parts as the engine's logo spells them. An eye span draws on
// the eyes' black; a lid draws black on the body: a closed eye.
const ARMS = {
  down: { r1R: '', r2L: '▝▜', r2R: '█▀' },
  wave: { r1R: '▄', r2L: '▝▜', r2R: '█▘' },
}
const EYES = {
  open: [{ t: '▛███▛█' }],
  left: [{ t: '▟███▟█' }],
  right: [{ t: '█▟███▟' }],
  closed: [{ t: '▂', isLid: true }, { t: '███' }, { t: '▂', isLid: true }, { t: '█' }],
}
const FEET = ' ▝▝   ▝▝ '

// The beard in quarter cells, two to a cell each way, over the mascot's
// columns 2 to 6, on the body's row and the feet's: `W` the beard, `o` the
// mouth, cut through it to the body, a dot whatever is there without it. A
// short moustache, the mouth under it with the beard round it, then the chin
// and its tip between the feet, all centred on the eyes' middle.
const BEARD_COLUMN = 2
const BEARD_ROW = 3
const BEARD = [
  '...WWWWW..',
  '..WWoooWW.',
  '...WWWWW..',
  '....WWW...',
]
// What a dot of the beard leaves showing, by its quarter row: the body on the
// body's row, the ground on the feet's.
const UNDER_BEARD = [BODY, BODY, null, null]
// A cell's glyph by the quarters its colour fills: top left 8, top right 4,
// bottom left 2, bottom right 1.
const QUARTERS = [' ', '▗', '▖', '▄', '▝', '▐', '▞', '▟', '▘', '▚', '▌', '▙', '▀', '▜', '▛', '█']

// The hat in half-cell pixels over the head, by the mascot's columns: `R` its
// red, `W` the white fur of the brim. The pom-pom hangs off the tip, at
// column 9, and bobs between two heights.
const HAT_PIXELS = ['.....RRR..', '...RRRRRR.', '..RRRRRRR.', '.WWWWWWW..']
const POM_ROWS = [
  [1, 2],
  [2, 3],
]

function mulberry(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const between = (random, low, high) => low + Math.floor(random() * (high - low + 1))

function createSim(seed) {
  const random = mulberry(seed)
  const flakes = [0, 1, 2].map(i => ({
    x: [0, 10, 11][i],
    y: between(random, 0, MASCOT_ROWS - 1),
    wait: between(random, 4, 8),
    glyph: i === 1 ? '*' : '·',
  }))
  return {
    random,
    tick: 0,
    flakes,
    eyes: 'open',
    arms: 'down',
    nextBlink: between(random, 12, 30),
    nextLook: between(random, 30, 60),
    lookUntil: -1,
    nextWave: between(random, 60, 110),
    waveUntil: -1,
  }
}

// One frame on: a blink now and then, a look aside, a wave, the snow.
function step(sim) {
  const { random } = sim
  sim.tick += 1
  const t = sim.tick
  if (t >= sim.nextLook) {
    sim.look = random() < 0.5 ? 'left' : 'right'
    sim.lookUntil = t + between(random, 6, 10)
    sim.nextLook = t + between(random, 50, 90)
  }
  const isLooking = t < sim.lookUntil
  if (t >= sim.nextBlink && !isLooking) {
    sim.eyes = 'closed'
    sim.nextBlink = t + between(random, 20, 40)
  } else {
    sim.eyes = isLooking ? sim.look : 'open'
  }
  if (t >= sim.nextWave) {
    sim.waveUntil = t + 10
    sim.nextWave = t + between(random, 100, 160)
  }
  sim.arms = t < sim.waveUntil && Math.floor(t / 2) % 2 === 0 ? 'wave' : 'down'
  for (const flake of sim.flakes) {
    flake.wait -= 1
    if (flake.wait > 0) {
      continue
    }
    flake.wait = between(random, 4, 8)
    flake.y += 1
    if (random() < 0.3) {
      flake.x = Math.min(MASCOT_COLUMNS - 1, Math.max(0, flake.x + (random() < 0.5 ? -1 : 1)))
    }
    if (flake.y >= MASCOT_ROWS) {
      flake.y = 0
      flake.x = [0, 10, 11, 0, 11][between(random, 0, 4)]
    }
  }
}

// The cells of a frame: `{ ch, fg, bg }`, blank where nothing is drawn.
function cellsOf(sim) {
  const cells = Array.from({ length: MASCOT_ROWS }, () =>
    Array.from({ length: MASCOT_COLUMNS }, () => ({ ch: ' ', fg: null, bg: null })),
  )
  const put = (row, column, ch, fg, bg = null) => {
    if (row >= 0 && row < MASCOT_ROWS && column >= 0 && column < MASCOT_COLUMNS) {
      cells[row][column] = { ch, fg, bg }
    }
  }

  // The hat: pixels two to a cell, top over bottom.
  const pom = POM_ROWS[Math.floor(sim.tick / 5) % 2]
  const pixel = (y, x) => {
    if (x === 9 && pom.includes(y)) {
      return FUR
    }
    const mark = HAT_PIXELS[y]?.[x]
    return mark === 'R' ? HAT : mark === 'W' ? FUR : null
  }
  for (let row = 0; row < 2; row++) {
    for (let x = 0; x < MASCOT_COLUMNS - LEFT; x++) {
      const top = pixel(row * 2, x)
      const bottom = pixel(row * 2 + 1, x)
      if (top === null && bottom === null) {
        continue
      }
      if (top === bottom) {
        put(row, LEFT + x, '█', top)
      } else if (top !== null) {
        put(row, LEFT + x, '▀', top, bottom)
      } else {
        put(row, LEFT + x, '▄', bottom)
      }
    }
  }

  // The mascot, from its own glyphs.
  const arms = ARMS[sim.arms]
  const spell = (row, column, text, fg, bg = null) => {
    let at = column
    for (const ch of text) {
      if (ch !== ' ') {
        put(row, LEFT + at, ch, fg, bg)
      }
      at += 1
    }
  }
  spell(2, 1, '▐', BODY)
  let at = 2
  for (const span of EYES[sim.eyes]) {
    if (span.isLid) {
      spell(2, at, span.t, EYE, BODY)
    } else {
      spell(2, at, span.t, BODY, EYE)
    }
    at += span.t.length
  }
  spell(2, 8, arms.r1R, BODY)
  spell(3, 0, arms.r2L, BODY)
  spell(3, 2, '█████', BODY)
  spell(3, 7, arms.r2R, BODY)
  spell(4, 0, FEET, BODY)

  // The beard over it, a cell at a time: the beard's white in front, the
  // body behind. A cell holds two colours, and the map keeps to two in each.
  const colourOf = (y, x) => {
    const mark = BEARD[y]?.[x]
    return mark === 'W' ? FUR : mark === 'o' ? BODY : UNDER_BEARD[y] ?? null
  }
  for (let row = 0; row * 2 < BEARD.length; row++) {
    for (let column = 0; column * 2 < (BEARD[0]?.length ?? 0); column++) {
      const quarters = [
        [row * 2, column * 2],
        [row * 2, column * 2 + 1],
        [row * 2 + 1, column * 2],
        [row * 2 + 1, column * 2 + 1],
      ]
      if (!quarters.some(([y, x]) => BEARD[y]?.[x] === 'W')) {
        continue
      }
      const colours = quarters.map(([y, x]) => colourOf(y, x))
      const fg = colours.includes(FUR) ? FUR : colours.find(colour => colour !== null)
      const mask = colours.reduce((sum, colour, at) => sum + (colour === fg ? 8 >> at : 0), 0)
      const bg = colours.find(colour => colour !== null && colour !== fg) ?? null
      put(BEARD_ROW + row, LEFT + BEARD_COLUMN + column, QUARTERS[mask], fg, bg)
    }
  }

  // The snow, in the cells left blank.
  for (const flake of sim.flakes) {
    const cell = cells[flake.y]?.[flake.x]
    if (cell !== undefined && cell.ch === ' ') {
      put(flake.y, flake.x, flake.glyph, flake.glyph === '*' ? FLAKE : FLAKE_FAR)
    }
  }
  return cells
}

function toTree(cells, elements) {
  const { Box, Text } = elements
  return Box({
    flexDirection: 'column',
    children: cells.map(row => {
      const runs = []
      for (const cell of row) {
        const last = runs.at(-1)
        if (last !== undefined && last.fg === cell.fg && last.bg === cell.bg) {
          last.t += cell.ch
        } else {
          runs.push({ t: cell.ch, fg: cell.fg, bg: cell.bg })
        }
      }
      return Text({
        wrap: 'clip',
        children: runs.map(run => {
          if (run.fg === null && run.bg === null) {
            return run.t
          }
          const props = { children: run.t }
          if (run.fg !== null) {
            props.color = run.fg
          }
          if (run.bg !== null) {
            props.backgroundColor = run.bg
          }
          return Text(props)
        }),
      })
    }),
  })
}

/**
 * The mascot, drawn by `<Client module="./mascot.js" props={...} />` in
 * `MASCOT_COLUMNS` by `MASCOT_ROWS` cells.
 *
 * props: `seed`. It holds still while the window is unfocused or the person
 * asked for reduced motion.
 */
export default function Mascot(props, surface) {
  let state = surface.state
  if (state === undefined) {
    state = { sim: createSim(props.seed ?? 2027), frame: 0 }
    surface.setState(state)
    surface.every(TICK_MS, () => {
      const current = surface.state
      if (current === undefined || !surface.isWindowFocused || surface.isMotionReduced) {
        return
      }
      step(current.sim)
      surface.setState({ sim: current.sim, frame: current.frame + 1 })
    })
  }
  return toTree(cellsOf(state.sim), surface.elements)
}
