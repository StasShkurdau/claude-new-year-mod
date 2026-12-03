// The snow's slider, in the row placed under the welcome: a Client surface
// module, so it follows the pointer on the drawing thread with no `$`.
// Self-contained on purpose: no imports.
//
//   ❅ Снег ━━━━━━━━━━● ─────────  50%
//
// A press on the track, or a drag along it, sets the share of the snow that
// falls. Every change is posted to the hooks module as
// `{ type: "snow", share }`, the last of a drag with `isKept: true`, which is
// the one the hooks module stores.

// The flake and the word: seven cells in either language.
const LEAD = '❅ Снег '
const FLAKE = '#cfe6ff'
const FILL = '#8fbdea'
const REST = '#3d5a78'
const KNOB = '#ffffff'
const KNOB_HELD = '#ffd23f'

function clamp(value, low, high) {
  return value < low ? low : value > high ? high : value
}

/**
 * The slider, drawn by `<Client module="./slider.js" props={...} />` in one
 * row of `LEAD.length + cells + 5` cells.
 *
 * props: `share` (the share of the snow that falls now, 0 to 1), `cells` (the
 * track's length; the knob has that many places), `lang` (`ru` or `en`).
 */
export default function Slider(props, surface) {
  const { Box, Text } = surface.elements
  const cells = clamp(Math.floor(props.cells ?? 21), 5, 60)
  const given = clamp(typeof props.share === 'number' ? props.share : 1, 0, 1)
  let state = surface.state
  if (state === undefined) {
    // What the pointer changes is kept in `slide`, an object of the module's
    // own under the state the surface holds. `held` is the share under the
    // pointer, shown at once: the hooks module's answer comes a frame later.
    state = { slide: { cells, given, isHeld: false, held: null, givenAtUp: null }, tick: 0 }
    surface.setState(state)
    surface.onPointer(event => {
      const current = surface.state
      if (current === undefined) {
        return
      }
      const now = current.slide
      // A press starts on the track; the drag it starts may leave it.
      const isOnTrack = event.y === 0 && event.x >= LEAD.length - 1 && event.x <= LEAD.length + now.cells
      const isDown = event.type === 'down' && (event.button ?? 'left') === 'left' && isOnTrack
      const isDrag = event.type === 'move' && now.isHeld
      const isUp = event.type === 'up' && now.isHeld
      if (!isDown && !isDrag && !isUp) {
        return
      }
      const place = clamp(Math.round(event.x) - LEAD.length, 0, now.cells - 1)
      const share = Math.round((place / (now.cells - 1)) * 100) / 100
      if (isUp) {
        surface.post({ type: 'snow', share, isKept: true })
      } else if (share !== now.held) {
        surface.post({ type: 'snow', share })
      }
      now.isHeld = !isUp
      now.held = share
      now.givenAtUp = isUp ? now.given : null
      surface.setState({ slide: now, tick: current.tick + 1 })
    })
  }
  const slide = state.slide
  slide.cells = cells
  slide.given = given
  // Let go, the knob stays where it was left until the hooks module's value
  // moves: from then on that value is the one shown.
  if (!slide.isHeld && slide.held !== null && given !== slide.givenAtUp) {
    slide.held = null
  }
  const share = slide.held ?? given
  const knob = Math.round(share * (cells - 1))
  const children = [Text({ color: FLAKE, children: '❅ ' }), Text({ bold: true, children: props.lang === 'en' ? 'Snow ' : 'Снег ' })]
  if (knob > 0) {
    children.push(Text({ color: FILL, children: '━'.repeat(knob) }))
  }
  children.push(Text({ color: slide.isHeld ? KNOB_HELD : KNOB, bold: true, children: '●' }))
  // The cell after the knob stays blank: in many fonts the circle is wider
  // than its cell, and a line drawn there would cross it.
  if (knob < cells - 1) {
    children.push(' ')
  }
  if (knob < cells - 2) {
    children.push(Text({ color: REST, children: '─'.repeat(cells - 2 - knob) }))
  }
  children.push(Text({ bold: true, children: ` ${String(Math.round(share * 100)).padStart(3)}%` }))
  return Box({ children: [Text({ wrap: 'clip', children })] })
}
