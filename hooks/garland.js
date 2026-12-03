// The garland above the prompt: a Client surface module, so the lights and the
// countdown move on the drawing thread with no `$`. Self-contained: no imports.

const TICK_MS = 220

// Each bulb lit and resting.
const BULBS = [
  ['#ff5a5a', '#8f2f2f'],
  ['#ffd23f', '#8a6f1d'],
  ['#4fd67a', '#2a7341'],
  ['#4da6ff', '#2a5a8c'],
  ['#c77dff', '#6b4390'],
]
const HOT = '#fff7d6'
const WIRE = '#5f7a66'
const FLAKE = '#8fbdea'
const FLAKE_FAR = '#5f8fc0'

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

function wallClock(sim) {
  if (typeof Date !== 'undefined') {
    return Date.now()
  }
  return (sim.props.nowMs ?? 0) + sim.frame * TICK_MS
}

// What the row says, in `lang` (`ru` or `en`): the time left, and the
// greeting once it has run out.
export function countdownLabel(leftMs, lang = 'ru') {
  const isEnglish = lang === 'en'
  if (leftMs <= 0) {
    return isEnglish ? 'Happy New Year!' : 'С Новым годом!'
  }
  const seconds = Math.floor(leftMs / 1000)
  const days = Math.floor(seconds / 86400)
  const two = n => String(n).padStart(2, '0')
  const clock = `${two(Math.floor((seconds % 86400) / 3600))}:${two(Math.floor((seconds % 3600) / 60))}:${two(seconds % 60)}`
  if (isEnglish) {
    return days > 0 ? `New Year in ${days}d ${clock}` : `New Year in ${clock}`
  }
  return days > 0 ? `До Нового года ${days} д ${clock}` : `До Нового года ${clock}`
}

function createSim(props) {
  return { random: mulberry(props.seed ?? 31), frame: 0, cols: 0, flakes: [], props }
}

// A new width keeps the flakes in the air where they were, in proportion.
// `snow` is the share of them the person wants, 0 to 1.
function resize(sim, cols, rows, snow) {
  const wide = sim.cols > 0 ? cols / sim.cols : 1
  sim.cols = cols
  const count = rows > 0 && snow > 0 ? Math.max(2, Math.round(((cols * rows) / 14) * snow)) : 0
  for (const flake of sim.flakes) {
    flake.x = Math.min(cols - 0.01, flake.x * wide)
    flake.y = Math.min(flake.y, Math.max(0, rows - 0.01))
  }
  if (sim.flakes.length > count) {
    sim.flakes.length = count
  }
  for (let i = sim.flakes.length; i < count; i++) {
    sim.flakes.push({
      x: sim.random() * cols,
      y: sim.random() * rows,
      speed: 0.05 + sim.random() * 0.09,
      isNear: i % 3 === 0,
    })
  }
}

function step(sim, rows) {
  sim.frame += 1
  const wind = sim.props.isWorking === true ? 0.5 : 0.04 * Math.sin(sim.frame / 20)
  const hurry = sim.props.isWorking === true ? 2 : 1
  for (const flake of sim.flakes) {
    flake.y += flake.speed * hurry
    flake.x += wind
    if (flake.x >= sim.cols) {
      flake.x -= sim.cols
    } else if (flake.x < 0) {
      flake.x += sim.cols
    }
    if (flake.y >= rows) {
      flake.y = 0
      flake.x = sim.random() * sim.cols
    }
  }
}

function snowRow(sim, row, cols, Text) {
  const cells = new Array(cols).fill(null)
  for (const flake of sim.flakes) {
    if (Math.floor(flake.y) !== row) {
      continue
    }
    const part = flake.y - row
    const glyph = flake.isNear ? '*' : part < 0.34 ? '˙' : part < 0.67 ? '·' : '.'
    cells[Math.min(cols - 1, Math.floor(flake.x))] = [glyph, flake.isNear ? FLAKE : FLAKE_FAR]
  }
  const children = []
  let blank = ''
  for (const cell of cells) {
    if (cell === null) {
      blank += ' '
      continue
    }
    if (blank !== '') {
      children.push(blank)
      blank = ''
    }
    children.push(Text({ color: cell[1], children: cell[0] }))
  }
  if (children.length === 0) {
    children.push(' ')
  }
  return Text({ wrap: 'clip', children })
}

/**
 * The band's row, drawn by `<Client module="./garland.js" props={...} />`.
 *
 * props: `columns`, `snowRows` (rows of snow over the garland, or 0),
 * `showMark` (false where a button beside it already shows the tree),
 * `snow` (the share of the snow that falls, 0 to 1),
 * `isWorking`, `newYearMs`, `nowMs`, `seed`, `lang` (`ru` or `en`).
 */
export default function Garland(props, surface) {
  const { Box, Text } = surface.elements
  // The width as laid out, which follows a resize before the hook is run again.
  const cols = Math.max(8, Math.floor(surface.columns > 0 ? surface.columns : props.columns || 40))
  const rows = Math.max(0, Math.min(3, Math.floor(props.snowRows ?? 0)))
  let state = surface.state
  if (state === undefined) {
    state = { sim: createSim(props), frame: 0 }
    surface.setState(state)
    surface.every(TICK_MS, () => {
      const current = surface.state
      if (current === undefined || !surface.isWindowFocused || surface.isMotionReduced) {
        return
      }
      step(current.sim, current.sim.rows ?? 0)
      surface.setState({ sim: current.sim, frame: current.frame + 1 })
    })
  }
  const sim = state.sim
  sim.props = props
  const snow = typeof props.snow === 'number' ? Math.min(1, Math.max(0, props.snow)) : 1
  if (sim.cols !== cols || sim.rows !== rows || sim.snow !== snow) {
    sim.rows = rows
    sim.snow = snow
    resize(sim, cols, rows, snow)
  }

  const left = typeof props.newYearMs === 'number' ? props.newYearMs - wallClock(sim) : null
  const isNewYear = left !== null && left <= 0
  const label =
    left === null ? (props.lang === 'en' ? 'Happy holidays!' : 'С наступающим!') : countdownLabel(left, props.lang)
  const frame = sim.frame
  const isRunning = props.isWorking === true || isNewYear

  // The lights fill what the label leaves: `●─●─●─`.
  const mark = props.showMark === false ? '' : isNewYear ? '🎆 ' : '🎄 '
  const room = Math.max(0, cols - label.length - (mark === '' ? 1 : 4))
  const lights = []
  for (let i = 0; i * 2 + 1 <= room; i++) {
    const [lit, resting] = BULBS[i % BULBS.length]
    let color = lit
    if (isRunning) {
      const phase = (((i - frame) % 6) + 6) % 6
      color = phase === 0 ? HOT : phase < 3 ? lit : resting
    } else if ((i * 7 + Math.floor(frame / 3)) % 5 === 0) {
      color = resting
    }
    lights.push(Text({ color, children: '●' }))
    if (i * 2 + 2 <= room) {
      lights.push(Text({ color: WIRE, children: '─' }))
    }
  }

  const labelProps = { bold: true, children: label }
  if (isNewYear) {
    labelProps.color = BULBS[Math.floor(frame / 2) % BULBS.length][0]
  }
  const lines = []
  for (let row = 0; row < rows; row++) {
    lines.push(snowRow(sim, row, cols, Text))
  }
  lines.push(Text({ wrap: 'clip', children: [mark, Text(labelProps), ' ', ...lights] }))
  return Box({ flexDirection: 'column', children: lines })
}
