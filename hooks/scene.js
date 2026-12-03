// The winter scene: a Client surface module, so it animates on the drawing
// thread with no `$`. Self-contained on purpose: no imports.
//
// Everything is painted on one grid: half-block "pixels" (two to a cell, so
// they come out square) for the tree, gifts, snowdrifts and the sleigh, and a
// layer of glyphs over them for snowflakes, fireworks and the countdown.

const TICK_MS = 110
const TIER = 6

// The sleigh: two deer and the sled, in cells, and the pixel rows it takes.
const SLEIGH_COLUMNS = 32
const SLEIGH_PX = 7
// The sparks it trails behind it, in cells, and its pace in cells a second.
const SLEIGH_TRAIL = 14
const SLEIGH_SPEED = 13
// The sleigh is a rare guest. Its first flight comes some minutes into a
// session and the next ones a quarter of an hour or more apart, each wait
// the least plus a random part of the spread, counted in watched time.
const GUEST_FIRST_MS = 180000
const GUEST_FIRST_SPREAD_MS = 300000
const GUEST_GAP_MS = 900000
const GUEST_GAP_SPREAD_MS = 900000
// One visit in three it turns round past the edge and comes back another way,
// after this long out of sight.
const GUEST_BACK_SHARE = 0.34
const GUEST_TURN_MS = 1600

const G_LIGHT = '#2fae62'
const G_MID = '#1f8f4e'
const G_DARK = '#16703c'
const G_SHADOW = '#0f5630'
const SNOW = '#f2f8ff'
const SNOW_SHADE = '#c9dcee'
const TRUNK = '#7a4a21'
const TRUNK_DARK = '#5c3616'
const STAR = '#ffd23f'
const STAR_HOT = '#fff7c2'
const BULB_ON = '#fff3a6'
const BULB_OFF = '#5f8a2c'

// An ornament is one number: its colour, plus SHAPE_STEP times its shape. A
// tree hung before shapes came holds colours alone, and so plain balls.
export const ORNAMENT_COLORS = ['#ff4d4d', '#ffc400', '#3da5ff', '#c77dff', '#22d3c5', '#e9eef5', '#ff6fb5', '#ff8c1a']
const ORNAMENT_SPARK = ['#ffc2c2', '#fff0b3', '#c7e5ff', '#ecd6ff', '#bff5ef', '#ffffff', '#ffd1e8', '#ffd3a6']
// Shape 0 is a ball, one pixel; the others are glyphs over a cell of foliage.
export const ORNAMENT_GLYPHS = [null, '★', '◆', '♥', '❄']
export const SHAPE_STEP = 16

// A new ornament, by `random` (0 to 1): any colour; half of them balls, the
// rest one of the other shapes.
export function pickOrnament(random) {
  const color = Math.floor(random() * ORNAMENT_COLORS.length)
  const shape = random() < 0.5 ? 0 : 1 + Math.floor(random() * (ORNAMENT_GLYPHS.length - 1))
  return color + SHAPE_STEP * shape
}

const FLAKE_FAR = '#5f8fc0'
const FLAKE_MID = '#8fbdea'
const FLAKE_NEAR = '#cfe6ff'
const FIREWORKS = ['#ff5a5a', '#ffd23f', '#5ad1ff', '#c77dff', '#5aff9d', '#ff8fd0', '#ffffff']

const GIFTS = [
  ['#e63946', '#ffc933'],
  ['#3a86ff', '#f2f8ff'],
  ['#8338ec', '#ffc933'],
  ['#2a9d8f', '#ff6b6b'],
  ['#ff7b00', '#f2f8ff'],
]

const DEER = ['a.a......', '.hh......', 'nhhbbbbbt', '..bbbbbb.', '..b....b.', '.b....b..']
const SLEIGH = ['.....Sw....', '....SSS....', 'g...fww..B.', 'g.RRRRRRBBR', 'gRRRRRRRRRR', '.ggggggggg.']
const flipped = lines => lines.map(line => [...line].reverse().join(''))
const DEER_RIGHT = flipped(DEER)
const SLEIGH_RIGHT = flipped(SLEIGH)
const SPRITE_COLORS = {
  a: '#c9a36a',
  h: '#9b6a3a',
  b: '#9b6a3a',
  n: '#ff4040',
  t: '#e8d9c0',
  S: '#e63946',
  w: '#f2f8ff',
  f: '#f1c9a5',
  B: '#7a4a21',
  R: '#c1121f',
  g: '#ffd23f',
}

function clamp(value, low, high) {
  return value < low ? low : value > high ? high : value
}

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

// ---------- the grid ----------

function makeCanvas(cols, rows) {
  return {
    cols,
    rows,
    px: new Array(cols * rows * 2).fill(null),
    ch: new Array(cols * rows).fill(null),
    fg: new Array(cols * rows).fill(null),
    pr: new Array(cols * rows).fill(0),
  }
}

function setPx(c, x, y, color) {
  if (x >= 0 && x < c.cols && y >= 0 && y < c.rows * 2) {
    c.px[y * c.cols + x] = color
  }
}

// A glyph over the cell: `priority` 1 is behind the pixels, 2 and up in front.
function setGlyph(c, x, y, ch, fg, priority) {
  if (x < 0 || x >= c.cols || y < 0 || y >= c.rows) {
    return
  }
  const at = y * c.cols + x
  if (priority >= c.pr[at]) {
    c.ch[at] = ch
    c.fg[at] = fg
    c.pr[at] = priority
  }
}

function writeText(c, x, y, text, fg) {
  let at = x
  for (const ch of text) {
    setGlyph(c, at, y, ch, fg, 9)
    at += 1
  }
}

function drawSprite(c, lines, x, y) {
  for (let row = 0; row < lines.length; row++) {
    const line = lines[row]
    for (let col = 0; col < line.length; col++) {
      const color = SPRITE_COLORS[line[col]]
      if (color !== undefined) {
        setPx(c, x + col, y + row, color)
      }
    }
  }
}

// Two deer, the sled and a trail of sparks behind it: `SLEIGH_COLUMNS` cells
// from `x`, `SLEIGH_PX` pixel rows from `y`. It flies left, or right `isRight`.
function drawSleigh(c, x, y, frame, isRight) {
  const at = (offset, width) => x + (isRight ? SLEIGH_COLUMNS - offset - width : offset)
  drawSprite(c, isRight ? DEER_RIGHT : DEER, at(0, 9), y)
  drawSprite(c, isRight ? DEER_RIGHT : DEER, at(10, 9), y)
  drawSprite(c, isRight ? SLEIGH_RIGHT : SLEIGH, at(21, 11), y)
  setPx(c, at(19, 1), y + 3, '#ffd23f')
  setPx(c, at(20, 1), y + 3, '#ffd23f')
  for (let k = 0; k < 6; k++) {
    const glyph = ['✦', '*', '·'][(k + frame) % 3]
    setGlyph(c, at(33 + k * 2, 1), Math.floor(y / 2) + 1 + ((k + frame) % 2), glyph, '#ffd23f', 2)
  }
}

// The grid as rows of runs: `{ t, fg?, bg?, b? }`, plain data either side of `$`.
function toRows(c) {
  const rows = []
  for (let y = 0; y < c.rows; y++) {
    const runs = []
    let last = null
    for (let x = 0; x < c.cols; x++) {
      const top = c.px[y * 2 * c.cols + x]
      const bottom = c.px[(y * 2 + 1) * c.cols + x]
      const at = y * c.cols + x
      const priority = c.pr[at]
      let t = ' '
      let fg = null
      let bg = null
      let bold = false
      if (top === null && bottom === null) {
        if (priority > 0) {
          t = c.ch[at]
          fg = c.fg[at]
          bold = priority >= 2
        }
      } else if (priority >= 2 && top === bottom) {
        t = c.ch[at]
        fg = c.fg[at]
        bg = top
        bold = true
      } else if (top === bottom) {
        bg = top
      } else if (top !== null && bottom !== null) {
        t = '▀'
        fg = top
        bg = bottom
      } else if (top !== null) {
        t = '▀'
        fg = top
      } else {
        t = '▄'
        fg = bottom
      }
      const isPlain = t === ' ' && bg === null
      if (last !== null && last.fg === (isPlain ? null : fg) && last.bg === bg && last.b === (isPlain ? false : bold)) {
        last.t += t
      } else {
        last = { t, fg: isPlain ? null : fg, bg, b: isPlain ? false : bold }
        runs.push(last)
      }
    }
    // Trailing blanks are dropped; a row never goes empty, or it would collapse.
    while (runs.length > 1 && runs[runs.length - 1].bg === null && runs[runs.length - 1].t.trim() === '') {
      runs.pop()
    }
    rows.push(runs)
  }
  return rows
}

function toTree(rows, elements, place) {
  const { Box, Text } = elements
  return Box({
    flexDirection: 'column',
    ...place,
    children: rows.map(runs =>
      Text({
        wrap: 'clip',
        children: runs.map(run => {
          if (run.fg === null && run.bg === null && !run.b) {
            return run.t
          }
          const props = { children: run.t }
          if (run.fg !== null) {
            props.color = run.fg
          }
          if (run.bg !== null) {
            props.backgroundColor = run.bg
          }
          if (run.b) {
            props.bold = true
          }
          return Text(props)
        }),
      }),
    ),
  })
}

// ---------- the tree ----------

function halfWidth(y) {
  const tier = Math.floor(y / TIER)
  const within = y % TIER
  return Math.round(1 + tier * 1.6 + within * 0.85)
}

export function treeSize(tiers) {
  const half = halfWidth(tiers * TIER - 1)
  return { half, columns: half * 2 + 1, rows: 3 + tiers * 3 }
}

function garlandRow(tier, dx) {
  const half = halfWidth(tier * TIER + 3)
  return tier * TIER + 2 + Math.floor(((dx + half) / (half * 2 + 1)) * 3)
}

// Where ornaments hang, as `[dx, y]` off the top of the foliage, in the order
// they fill: scattered, and the same for a tree of one size every time.
function treeSlots(tiers) {
  const slots = []
  const foliage = tiers * TIER
  for (let y = 4; y < foliage; y++) {
    const within = y % TIER
    if (within !== 1 && within !== 3 && within !== 4) {
      continue
    }
    const half = halfWidth(y)
    const tier = Math.floor(y / TIER)
    for (let dx = -half + 2; dx <= half - 2; dx++) {
      if ((((dx + y * 2) % 3) + 3) % 3 !== 0) {
        continue
      }
      const garland = garlandRow(tier, dx)
      if (garland === y || garland === y - 1 || garland === y + 1) {
        continue
      }
      slots.push([dx, y])
    }
  }
  const random = mulberry(tiers * 7919)
  for (let i = slots.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    const held = slots[i]
    slots[i] = slots[j]
    slots[j] = held
  }
  return slots
}

const SLOTS = new Map()

function slotsOf(tiers) {
  let slots = SLOTS.get(tiers)
  if (slots === undefined) {
    slots = treeSlots(tiers)
    SLOTS.set(tiers, slots)
  }
  return slots
}

export function slotCount(tiers) {
  return slotsOf(tiers).length
}

// `ground` is the pixel row the trunk stands on. `kinds` are the newest
// ornaments, `total` how many were ever hung: ornament n keeps slot n % slots.
function drawTree(c, cx, ground, tiers, kinds, total, frame, chase) {
  const foliage = tiers * TIER
  const top = ground - 3 - foliage
  for (let y = ground - 3; y < ground; y++) {
    setPx(c, cx - 1, y, TRUNK)
    setPx(c, cx, y, TRUNK)
    setPx(c, cx + 1, y, TRUNK_DARK)
  }
  for (let y = 0; y < foliage; y++) {
    const half = halfWidth(y)
    const within = y % TIER
    const tier = Math.floor(y / TIER)
    for (let dx = -half; dx <= half; dx++) {
      let color = dx < -half * 0.35 ? G_LIGHT : dx > half * 0.4 ? G_DARK : G_MID
      if (within === 0 && tier > 0) {
        color = G_SHADOW
      }
      const edge = half - Math.abs(dx)
      if (within === TIER - 1 && edge < 2) {
        color = SNOW
      } else if (within === TIER - 2 && edge < 1) {
        color = SNOW_SHADE
      }
      setPx(c, cx + dx, top + y, color)
    }
  }
  // The garland: one sagging strand a tier, its lights running along it.
  for (let tier = 0; tier < tiers; tier++) {
    const half = halfWidth(tier * TIER + 3)
    for (let dx = -half + 1; dx <= half - 1; dx++) {
      const y = garlandRow(tier, dx)
      if (Math.abs(dx) > halfWidth(y) - 1 || (dx + 64) % 2 !== 0) {
        continue
      }
      const bulb = (dx + 64) >> 1
      const isOn = (((bulb + tier - chase) % 3) + 3) % 3 === 0
      setPx(c, cx + dx, top + y, isOn ? BULB_ON : BULB_OFF)
    }
  }
  const slots = slotsOf(tiers)
  const shown = Math.min(kinds.length, slots.length)
  for (let k = 0; k < shown; k++) {
    const number = total - 1 - k
    const ornament = kinds[kinds.length - 1 - k]
    const slot = slots[((number % slots.length) + slots.length) % slots.length]
    const isSparkling = (frame + number * 7) % 36 < 3
    const color = (isSparkling ? ORNAMENT_SPARK : ORNAMENT_COLORS)[ornament % SHAPE_STEP] ?? ORNAMENT_COLORS[5]
    const glyph = ORNAMENT_GLYPHS[Math.floor(ornament / SHAPE_STEP)] ?? null
    const x = cx + slot[0]
    const y = top + slot[1]
    if (glyph === null || x < 0 || x >= c.cols || y < 0 || y >= c.rows * 2) {
      setPx(c, x, y, color)
      continue
    }
    // A shape takes its whole cell: the other half of it turns the foliage
    // under the ornament, so the glyph shows on one colour. No two slots
    // share a cell, and none sits by the garland.
    setPx(c, x, y % 2 === 0 ? y + 1 : y - 1, c.px[y * c.cols + x])
    setGlyph(c, x, Math.floor(y / 2), glyph, color, 3)
  }
  // The star, breathing.
  const isHot = frame % 14 < 7
  setPx(c, cx, top - 3, STAR)
  setPx(c, cx - 1, top - 2, STAR)
  setPx(c, cx, top - 2, isHot ? STAR_HOT : STAR)
  setPx(c, cx + 1, top - 2, STAR)
  setPx(c, cx, top - 1, STAR)
  if (isHot) {
    setGlyph(c, cx - 2, Math.floor((top - 2) / 2), '·', STAR, 1)
    setGlyph(c, cx + 2, Math.floor((top - 2) / 2), '·', STAR, 1)
  }
}

function drawGifts(c, cx, ground, count) {
  const places = [-10, 6, -16, 12, -3]
  for (let i = 0; i < Math.min(count, places.length); i++) {
    const [box, ribbon] = GIFTS[i]
    const x = cx + places[i]
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 5; col++) {
        setPx(c, x + col, ground - 4 + row, row === 0 || col === 2 ? ribbon : box)
      }
    }
    setPx(c, x + 1, ground - 5, ribbon)
    setPx(c, x + 3, ground - 5, ribbon)
  }
}

// A still tree, for a place that does not animate (the welcome header).
function treeCanvas(tiers, kinds, total, gifts) {
  const size = treeSize(tiers)
  const columns = size.columns + 12
  const c = makeCanvas(columns, size.rows + 1)
  const cx = Math.floor(columns / 2)
  const ground = size.rows * 2
  for (let x = 0; x < columns; x++) {
    const lift = Math.max(0, Math.round(1.6 * (1 - ((x - cx) / (columns / 2)) ** 2)))
    for (let y = ground - lift; y < ground + 2; y++) {
      setPx(c, x, y, y === ground - lift ? SNOW : SNOW_SHADE)
    }
  }
  drawTree(c, cx, ground, tiers, kinds, total, 0, 0)
  drawGifts(c, cx, ground, gifts)
  return c
}

// The still tree as rows of runs, for the terminal's welcome header.
export function treeRows(tiers, kinds, total, gifts) {
  return toRows(treeCanvas(tiers, kinds, total, gifts))
}

// ---------- the simulation ----------

function createSim(props) {
  return seatGuest(
    {
      random: mulberry(props.seed ?? 20270101),
      frame: 0,
      storm: 0,
      cols: 0,
      rows: 0,
      flakes: [],
      drift: [],
      rockets: [],
      sparks: [],
      seenBurst: props.burst ?? 0,
      startedAt: typeof Date === 'undefined' ? null : Date.now(),
      props,
    },
    props,
  )
}

// What the sleigh needs of a scene. It throws dice of its own, so when it
// comes does not hang on how much snow was drawn before. Also given to a
// scene an earlier version of this module started, when the mod is loaded
// again under it.
function seatGuest(sim, props) {
  sim.guest = mulberry((props.seed ?? 20270101) + 7411)
  sim.sleigh = null
  // The time the scene was watched, the tick it was last counted at, and the
  // watched time the next flight is due at.
  sim.watched = 0
  sim.seenAt = null
  sim.nextSleigh = GUEST_FIRST_MS + sim.guest() * GUEST_FIRST_SPREAD_MS
  sim.seenCall = props.sleighCall ?? 0
  return sim
}

// The region changed size: what is in the air keeps its place in proportion,
// so dragging the window's edge or zooming does not restart the snowfall.
function resize(sim, cols, rows) {
  const random = sim.random
  const wide = sim.cols > 0 ? cols / sim.cols : 1
  const tall = sim.rows > 0 ? rows / sim.rows : 1
  const drift = new Array(cols).fill(0)
  if (sim.cols > 0) {
    for (let x = 0; x < cols; x++) {
      drift[x] = sim.drift[Math.min(sim.cols - 1, Math.floor(x / wide))] ?? 0
    }
  }
  sim.drift = drift
  sim.cols = cols
  sim.rows = rows
  for (const flake of sim.flakes) {
    flake.x = Math.min(cols - 0.01, flake.x * wide)
    flake.y *= tall
  }
  for (const rocket of sim.rockets) {
    rocket.x *= wide
    rocket.y *= tall
    rocket.target *= tall
  }
  for (const spark of sim.sparks) {
    spark.x *= wide
    spark.y *= tall
  }
  const count = clamp(Math.round((cols * rows) / 45), 10, 170) * 2
  if (sim.flakes.length > count) {
    sim.flakes.length = count
  }
  for (let i = sim.flakes.length; i < count; i++) {
    const layer = i % 10 < 5 ? 0 : i % 10 < 8 ? 1 : 2
    sim.flakes.push({
      x: random() * cols,
      y: random() * rows,
      layer,
      speed: layer === 0 ? 0.045 + random() * 0.04 : layer === 1 ? 0.1 + random() * 0.06 : 0.18 + random() * 0.1,
      sway: random() * 6.28,
      glyph: random() < 0.5 ? '❅' : '❆',
    })
  }
}

// The share of the snow that falls, as the person set it: all of it unless told.
function snowOf(sim) {
  const share = sim.props.snow
  return typeof share === 'number' ? clamp(share, 0, 1) : 1
}

// How many of the flakes are in the air: half the pool when calm, all of it
// in a blizzard, and of those the person's share.
function activeFlakes(sim) {
  return Math.min(sim.flakes.length, Math.round((sim.flakes.length / 2) * (1 + sim.storm) * snowOf(sim)))
}

// With the snow off and nothing else in the air, a window's layer has nothing
// to animate: its frame stays as drawn until a salute or the snow comes back.
function isStill(sim) {
  return (
    sim.props.mode !== 'pane' &&
    snowOf(sim) === 0 &&
    sim.rockets.length === 0 &&
    sim.sparks.length === 0 &&
    sim.sleigh === null &&
    !isSleighDue(sim) &&
    !isCelebrating(sim)
  )
}

// ---------- the sleigh ----------

// The time since the last tick. The frame clock may run slower than asked:
// the sleigh and its waits keep their pace. A long pause (a hidden window, a
// sleeping machine) counts as one slow frame.
function sinceLast(sim) {
  const now = typeof Date === 'undefined' ? null : Date.now()
  const real = now !== null && sim.seenAt !== null ? now - sim.seenAt : 0
  sim.seenAt = now
  return real > TICK_MS ? Math.min(real, 400) : TICK_MS
}

function isSleighDue(sim) {
  return sim.props.showSleigh !== false && sim.sleigh === null && sim.watched >= sim.nextSleigh && sim.rows >= 5
}

// A flight: from one side of the region to the other, between two heights
// picked anywhere in it and never close to each other, so it crosses the
// region corner to corner, each time another way. The heights are shares of
// the room: a flight stays on its line when the window is resized.
function takeOff(sim) {
  const dice = sim.guest
  const from = dice()
  const lean = 0.35 + dice() * 0.4
  const travel = sim.cols + SLEIGH_COLUMNS + SLEIGH_TRAIL
  return {
    ms: 0,
    duration: clamp((travel / SLEIGH_SPEED) * 1000, 7000, 18000),
    isRight: dice() < 0.5,
    from,
    to: from < 0.5 ? Math.min(1, from + lean) : Math.max(0, from - lean),
    sway: dice() * 6.283,
  }
}

// Where the sleigh in flight is now: its left cell and its top pixel row.
function sleighPlace(sim) {
  const flight = sim.sleigh
  const part = flight.ms / flight.duration
  const travel = sim.cols + SLEIGH_COLUMNS + SLEIGH_TRAIL
  const x = flight.isRight ? part * travel - SLEIGH_COLUMNS : sim.cols - part * travel
  // A pane keeps it over its drifts; the window's layer, over the prompt.
  const room = Math.max(0, (sim.props.mode === 'pane' ? sim.rows * 1.2 : (sim.rows - 6) * 2) - SLEIGH_PX - 2)
  const glide = part * part * (3 - 2 * part)
  const wave = Math.sin(part * 9.42 + flight.sway) * Math.min(5, room * 0.1)
  return { x: Math.round(x), y: Math.max(0, Math.round(1 + room * (flight.from + (flight.to - flight.from) * glide) + wave)) }
}

// One tick of the sleigh: it sets off when due, flies on, and is gone past
// the far edge, the next visit a long wait away.
function flySleigh(sim, passed) {
  if (sim.props.showSleigh === false) {
    sim.sleigh = null
    return
  }
  if (isSleighDue(sim)) {
    sim.sleigh = takeOff(sim)
  }
  const flight = sim.sleigh
  if (flight === null) {
    return
  }
  flight.ms += passed
  if (flight.ms >= flight.duration) {
    if (flight.isBack !== true && sim.guest() < GUEST_BACK_SHARE) {
      sim.sleigh = { ...takeOff(sim), isRight: !flight.isRight, ms: -GUEST_TURN_MS, isBack: true }
      return
    }
    sim.sleigh = null
    sim.nextSleigh = sim.watched + GUEST_GAP_MS + sim.guest() * GUEST_GAP_SPREAD_MS
    return
  }
  // Stardust falls from its trail, and shows in the gaps even where the text
  // of a window hides the sled itself.
  if (sim.frame % 2 === 0) {
    const random = sim.random
    const at = sleighPlace(sim)
    const back = flight.isRight ? -1 : 1
    const x = (flight.isRight ? at.x : at.x + SLEIGH_COLUMNS) + back * (2 + random() * (SLEIGH_TRAIL - 4))
    if (x >= 0 && x < sim.cols) {
      sim.sparks.push({
        x,
        y: at.y / 2 + 1.5 + random() * 1.5,
        vx: back * (0.1 + random() * 0.25),
        vy: random() * 0.1 - 0.05,
        life: 0,
        max: 9 + random() * 10,
        color: random() < 0.3 ? '#ffffff' : STAR,
      })
    }
  }
}

function launch(sim, count) {
  const random = sim.random
  for (let k = 0; k < count; k++) {
    sim.rockets.push({
      x: (0.12 + 0.76 * random()) * sim.cols,
      y: sim.rows - 2,
      target: sim.rows * (0.12 + 0.28 * random()),
      delay: k * 5 + Math.floor(random() * 3),
      color: FIREWORKS[Math.floor(random() * FIREWORKS.length)],
    })
  }
}

function wallClock(sim) {
  const props = sim.props
  if (typeof Date !== 'undefined') {
    return Date.now()
  }
  return (props.nowMs ?? 0) + sim.frame * TICK_MS
}

function isCelebrating(sim) {
  const target = sim.props.newYearMs
  if (typeof target !== 'number') {
    return false
  }
  const since = wallClock(sim) - target
  return since >= 0 && since < 120000
}

function layout(sim) {
  const props = sim.props
  const { cols, rows } = sim
  if (props.mode === 'pane') {
    let tiers = clamp(Math.floor((rows - 5) / 3), 2, 6)
    while (tiers > 2 && treeSize(tiers).columns > cols - 2) {
      tiers -= 1
    }
    return { tiers, cx: Math.floor(cols / 2), ground: rows * 2 - 2, hasGround: true }
  }
  const tiers = clamp(Math.floor((rows - 10) / 4), 3, 6)
  const size = treeSize(tiers)
  return { tiers, cx: cols - size.half - 6, ground: (rows - 6) * 2, hasGround: false }
}

function step(sim, passed) {
  const random = sim.random
  const props = sim.props
  const { cols, rows } = sim
  sim.frame += 1
  const frame = sim.frame
  const stormy = props.isWorking === true ? 1 : 0
  sim.storm += (stormy - sim.storm) * 0.05

  const wind = 0.02 * Math.sin(frame / 40) + sim.storm * (0.42 + 0.14 * Math.sin(frame / 9))
  const active = activeFlakes(sim)
  const groundPx = rows * 2 - 2
  for (let i = 0; i < active; i++) {
    const flake = sim.flakes[i]
    flake.y += flake.speed * (1 + sim.storm * 1.2)
    flake.x += wind * (0.6 + flake.layer * 0.4) + 0.03 * Math.sin(frame / 14 + flake.sway)
    if (flake.x < 0) {
      flake.x += cols
    } else if (flake.x >= cols) {
      flake.x -= cols
    }
    let isDown = flake.y >= rows
    if (props.mode === 'pane') {
      const column = clamp(Math.floor(flake.x), 0, cols - 1)
      if (flake.y * 2 >= groundPx - sim.drift[column]) {
        isDown = true
        // Calm snow settles; it heaps where the neighbours are no lower.
        if (sim.storm < 0.3 && random() < 0.3) {
          const left = sim.drift[Math.max(0, column - 1)]
          const right = sim.drift[Math.min(cols - 1, column + 1)]
          const lowest = Math.min(left, right, sim.drift[column])
          const at = lowest === left ? Math.max(0, column - 1) : lowest === right ? Math.min(cols - 1, column + 1) : column
          if (sim.drift[at] < 5) {
            sim.drift[at] += 1
          }
        }
      }
    }
    if (isDown) {
      flake.y = -random() * 2
      flake.x = random() * cols
    }
  }
  // A blizzard blows the drifts away again.
  if (sim.storm > 0.4) {
    for (let k = 0; k < Math.ceil(cols / 24); k++) {
      const column = Math.floor(random() * cols)
      if (sim.drift[column] > 0) {
        sim.drift[column] -= 1
      }
    }
  }

  if (isCelebrating(sim) && frame % 6 === 0) {
    launch(sim, 1)
  }
  for (const rocket of sim.rockets) {
    if (rocket.delay > 0) {
      rocket.delay -= 1
      continue
    }
    rocket.y -= Math.max(0.9, rows / 16)
    if (rocket.y <= rocket.target) {
      rocket.isDone = true
      const count = 20 + Math.floor(random() * 8)
      for (let j = 0; j < count; j++) {
        const angle = (j / count) * 6.283 + random() * 0.3
        const speed = 0.3 + random() * 0.55
        sim.sparks.push({
          x: rocket.x,
          y: rocket.y,
          vx: Math.cos(angle) * speed * 2,
          vy: Math.sin(angle) * speed,
          life: 0,
          max: 12 + random() * 9,
          color: random() < 0.2 ? '#ffffff' : rocket.color,
        })
      }
    }
  }
  sim.rockets = sim.rockets.filter(rocket => rocket.isDone !== true)
  for (const spark of sim.sparks) {
    spark.x += spark.vx
    spark.y += spark.vy
    spark.vx *= 0.9
    spark.vy = spark.vy * 0.9 + 0.035
    spark.life += 1
  }
  sim.sparks = sim.sparks.filter(spark => spark.life < spark.max)

  flySleigh(sim, passed)
}

// The time left over the pane's tree, in the language of `props.lang`.
function countdown(sim) {
  const target = sim.props.newYearMs
  if (typeof target !== 'number') {
    return null
  }
  const isEnglish = sim.props.lang === 'en'
  const left = target - wallClock(sim)
  if (left <= 0) {
    return isEnglish ? 'Happy New Year!' : 'С Новым годом!'
  }
  const seconds = Math.floor(left / 1000)
  const days = Math.floor(seconds / 86400)
  const two = n => String(n).padStart(2, '0')
  const clock = `${two(Math.floor((seconds % 86400) / 3600))}:${two(Math.floor((seconds % 3600) / 60))}:${two(seconds % 60)}`
  if (isEnglish) {
    return days > 0 ? `New Year in ${days}d ${clock}` : `New Year in ${clock}`
  }
  return days > 0 ? `До Нового года ${days} д ${clock}` : `До Нового года ${clock}`
}

// `detail` 0 paints everything; each step up leaves a layer of snow out, so a
// very large window still fits the size a drawing may have.
function paint(sim, detail) {
  const props = sim.props
  const { cols, rows, frame } = sim
  const c = makeCanvas(cols, rows)
  const place = layout(sim)
  const isPane = props.mode === 'pane'
  const active = activeFlakes(sim)

  // Far and middle snow falls behind everything.
  for (let i = 0; i < active; i++) {
    const flake = sim.flakes[i]
    if (flake.layer === 2 || flake.y < 0 || detail > flake.layer) {
      continue
    }
    const x = Math.floor(flake.x)
    const y = Math.floor(flake.y)
    if (flake.layer === 0) {
      const part = flake.y - y
      setGlyph(c, x, y, part < 0.34 ? '˙' : part < 0.67 ? '·' : '.', FLAKE_FAR, 1)
    } else {
      setGlyph(c, x, y, '*', FLAKE_MID, 1)
    }
  }

  if (place.hasGround) {
    for (let x = 0; x < cols; x++) {
      const topRow = place.ground - sim.drift[x]
      for (let y = topRow; y < rows * 2; y++) {
        setPx(c, x, y, y === topRow ? SNOW : SNOW_SHADE)
      }
    }
  }
  const hasTree = props.showTree !== false && (isPane || cols >= 56)
  if (hasTree) {
    if (!place.hasGround) {
      // No ground under the window's prompt: the tree stands on its own mound.
      const reach = treeSize(place.tiers).half + 5
      for (let dx = -reach; dx <= reach; dx++) {
        const lift = Math.round(2.6 * (1 - (dx / reach) ** 2))
        for (let y = place.ground - lift; y < place.ground + 2; y++) {
          setPx(c, place.cx + dx, y, y === place.ground - lift ? SNOW : SNOW_SHADE)
        }
      }
    }
    const kinds = Array.isArray(props.kinds) ? props.kinds : []
    const chase = Math.floor(frame / (sim.storm > 0.5 ? 2 : 5))
    drawTree(c, place.cx, place.ground, place.tiers, kinds, props.total ?? kinds.length, frame, chase)
    drawGifts(c, place.cx, place.ground, props.gifts ?? 0)
  }

  if (sim.sleigh !== null && props.showSleigh !== false) {
    const at = sleighPlace(sim)
    drawSleigh(c, at.x, at.y + (frame % 8 < 4 ? 0 : 1), frame, sim.sleigh.isRight)
  }

  // Near snow falls in front of the tree.
  for (let i = 0; i < active; i++) {
    const flake = sim.flakes[i]
    if (flake.layer === 2 && flake.y >= 0 && detail < 3) {
      setGlyph(c, Math.floor(flake.x), Math.floor(flake.y), flake.glyph, FLAKE_NEAR, 2)
    }
  }

  for (const rocket of sim.rockets) {
    if (rocket.delay > 0) {
      continue
    }
    setGlyph(c, Math.floor(rocket.x), Math.floor(rocket.y), '|', '#ffe9a8', 3)
    setGlyph(c, Math.floor(rocket.x), Math.floor(rocket.y) + 1, '.', '#ffb703', 3)
  }
  for (const spark of sim.sparks) {
    const part = spark.life / spark.max
    const glyph = part < 0.3 ? '✦' : part < 0.55 ? '*' : part < 0.8 ? '+' : '·'
    setGlyph(c, Math.floor(spark.x), Math.floor(spark.y), glyph, spark.color, part < 0.8 ? 3 : 1)
  }

  if (isPane) {
    const text = countdown(sim)
    if (text !== null && text.length <= cols) {
      const celebrating = isCelebrating(sim)
      const color = celebrating ? FIREWORKS[Math.floor(frame / 3) % FIREWORKS.length] : null
      writeText(c, Math.floor((cols - text.length) / 2), 0, text, color)
    }
  }
  return c
}

// Roughly what the rows come to once serialized: a drawing past 100,000
// characters is not drawn at all, so the frame sheds snow before it gets there.
function weigh(rows) {
  let size = 0
  for (const runs of rows) {
    size += 48
    for (const run of runs) {
      size += run.t.length + 3
      if (run.fg !== null || run.bg !== null || run.b) {
        size += 44 + (run.fg !== null ? 18 : 0) + (run.bg !== null ? 28 : 0) + (run.b ? 12 : 0)
      }
    }
  }
  return size
}

function frameRows(sim) {
  let rows = toRows(paint(sim, 0))
  for (let detail = 1; detail <= 3 && weigh(rows) > 70000; detail++) {
    rows = toRows(paint(sim, detail))
  }
  return rows
}

// The region as it was last laid out; before the first layout, as the hook
// that drew it measured it. The layout is the one that follows every resize: a
// hook is not run again when the height alone changes.
function regionSize(laidOut, asked) {
  return Math.max(1, Math.floor(laidOut > 0 ? laidOut : asked || 1))
}

/**
 * The scene, drawn by `<Client module="./scene.js" props={...} />`.
 *
 * props: `mode` ("underlay" or "pane"), `columns`, `rows`, `isWorking`,
 * `kinds`, `total`, `gifts`, `burst`, `burstSize`, `showTree`, `showSleigh`,
 * `sleighCall` (a count: each change calls the sleigh at once), `snow` (the
 * share of the snow that falls, 0 to 1), `nowMs`, `newYearMs`, `seed`, `lang`
 * (`ru` or `en`, the countdown's language).
 *
 * The sleigh crosses the whole region, rarely, unless `showSleigh` is false.
 * A `"pane"` posts `{ type: "pane-drawn" }` once, so the hooks module learns
 * of a pane the engine seated later.
 */
export default function Scene(props, surface) {
  const cols = regionSize(surface.columns, props.columns)
  const rows = regionSize(surface.rows, props.rows)
  let state = surface.state
  if (state === undefined) {
    state = { sim: createSim(props), frame: 0 }
    surface.setState(state)
    if (props.mode === 'pane' && typeof surface.post === 'function') {
      surface.post({ type: 'pane-drawn' })
    }
    surface.every(TICK_MS, () => {
      const current = surface.state
      if (current === undefined) {
        return
      }
      const passed = sinceLast(current.sim)
      if (!surface.isWindowFocused || surface.isMotionReduced) {
        return
      }
      // The wait for the sleigh runs on while nothing moves, and rests where
      // another scene flies it.
      if (current.sim.props.showSleigh !== false) {
        current.sim.watched += passed
      }
      if (isStill(current.sim)) {
        return
      }
      step(current.sim, passed)
      surface.setState({ sim: current.sim, frame: current.frame + 1 })
    })
  }
  const sim = state.sim
  sim.props = props
  if (typeof sim.guest !== 'function') {
    seatGuest(sim, props)
  }
  if (sim.cols !== cols || sim.rows !== rows) {
    resize(sim, cols, rows)
  }
  // Called for, the sleigh sets off at the next tick, unless one is in the air.
  const call = props.sleighCall ?? 0
  if (call !== sim.seenCall) {
    sim.seenCall = call
    if (props.showSleigh !== false) {
      sim.nextSleigh = sim.watched
    }
  }
  const burst = props.burst ?? 0
  if (burst !== sim.seenBurst) {
    sim.seenBurst = burst
    launch(sim, clamp(props.burstSize ?? 1, 1, 8))
  }
  return toTree(frameRows(sim), surface.elements)
}
