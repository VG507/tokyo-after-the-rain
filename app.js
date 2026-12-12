const query = new URLSearchParams(location.search)
const root = document.documentElement
const capture = query.has('screenshot')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const coarse = matchMedia('(pointer: coarse)')
const portrait = matchMedia('(max-aspect-ratio: 4/5)')
const brand = document.querySelector('.brand')
const wipe = document.querySelector('#wipe')
const balloon = document.querySelector('.float')
const light = document.querySelector('.light').getContext('2d')
const sky = document.querySelector('.sky')
const flight = document.querySelector('.flight').getContext('2d')
const clamp = value => Math.max(0, Math.min(1, value))
const mix = (start, end, t) => start + (end - start) * t
function smooth(value) {
  const t = clamp(value)
  return t * t * (3 - 2 * t)
}

// Each stop has a reading interval followed by a moving foreground transition.
const stops = [
  { start: 0, end: .14, zoom: .13, pan: -2, name: 'the crossing' },
  { start: .20, end: .36, zoom: .12, pan: -4, name: 'the shopping street' },
  { start: .42, end: .58, zoom: .24, pan: -3, name: 'the railway' },
  { start: .64, end: .80, zoom: .13, pan: 3, name: 'the bridge' },
  { start: .86, end: 1, zoom: -.06, pan: 1, name: 'the river' }
]
const scenes = Array.from(document.querySelectorAll('section'), section => ({
  section,
  plate: section.querySelector('.plate'),
  near: section.querySelector('.near'),
  copy: section.querySelector('.copy')
}))

// Scroll position, centre x/y (%), width (vh), reflected centre (%), water visibility.
// One continuous path prevents the balloon from splitting at a scene boundary.
const path = [
  [0,   50, 62, 13.8, 89, 1],
  [.14, 57, 48, 10.2, 88, 1],
  [.20, 67, 55, 10.8, 86, 1],
  [.36, 71, 44,  7.5, 85, .8],
  [.42, 57, 51,  9.5, 85, .9],
  [.58, 60, 43,  7,   83, .7],
  [.64, 54, 51,  8,   84, 0],
  [.80, 72, 36,  6.8, 84, 0],
  [.86, 67, 47,  8,   85, .75],
  [1,   50, 58, 12,   88, 1]
]
const destinations = [0, .26, .48, .70, 1]
const pointer = { x: 0, y: 0, targetX: 0, targetY: 0 }
let still = false
let frame = 0
let previousTime = 0
let lastRipple = -Infinity
let progress = -1
let needsLayout = true
let jet = null
let flightStart = 0
let active = 0
let figures = []

function scrollToScene(index) {
  const top = still ? scenes[index].section.offsetTop :
    destinations[index] * (root.scrollHeight - innerHeight)
  window.scrollTo({ top, behavior: still ? 'instant' : 'smooth' })
}

function setupFigure(element) {
  const button = element.querySelector('button')
  const figure = {
    element, button,
    image: button.querySelector('img'),
    string: button.querySelector('path'),
    water: element.querySelector('canvas').getContext('2d'),
    next: null
  }
  button.onclick = () => scrollToScene(figure.next)
  figure.image.addEventListener('load', requestDraw, {once: true})
  return figure
}

function positionFigure(figure, p, index) {
  const segment = Math.max(1, path.findIndex(point => point[0] >= p))
  const a = path[segment - 1]
  const b = path[segment]
  const t = smooth((p - a[0]) / (b[0] - a[0]))
  const value = column => mix(a[column], b[column], t)
  const mobile = portrait.matches
  const x = 50 + (value(1) - 50) * (mobile ? .72 : 1)
  const y = value(2) + (mobile ? 5 * (1 - smooth(p / .14)) : 0)
  const width = Math.min(innerWidth * .205, innerHeight * value(3) * (mobile ? .0076 : .01))
  const left = innerWidth * x / 100 - width / 2 - pointer.x * 14
  const top = innerHeight * y / 100 - width * .64 - pointer.y * 10
  figure.element.style.width = width + 'px'
  figure.element.style.transform = 'translate3d(' + left + 'px,' + top + 'px,0)'
  figure.water.canvas.style.top = (innerHeight * value(4) / 100 - top - width * .37) + 'px'
  figure.water.canvas.style.opacity = value(5)
  const next = (index + 1) % scenes.length
  if (figure.next !== next) {
    figure.next = next
    const action = next === 0 ? 'Return to the crossing' : 'Follow the balloon to ' + stops[next].name
    figure.button.setAttribute('aria-label', action)
    figure.button.title = action
  }
}

// Both illustrations have an open strip of sky above the title. Sample the
// plane and its adjacent sky once, then animate just that strip.
function prepareFlight() {
  const image = scenes[0].plate
  flight.canvas.hidden = true
  jet = null
  if (capture || still || !image.naturalWidth) return
  const vertical = image.naturalWidth < image.naturalHeight
  const [x, y, w, h] = vertical ? [134, 117, 101, 48] : [390, 35, 108, 40]
  const ratio = image.naturalWidth / (vertical ? 941 : 1672)
  const scale = Math.max(innerWidth / image.naturalWidth, innerHeight / image.naturalHeight)
  const alignY = parseFloat(getComputedStyle(image).objectPosition.split(' ')[1]) / 100
  const top = y * ratio * scale + (innerHeight - image.naturalHeight * scale) * alignY
  if (top < 0) return
  const left = x * ratio * scale + (innerWidth - image.naturalWidth * scale) / 2
  function sample(sourceX) {
    const tile = document.createElement('canvas')
    tile.width = Math.round(w * ratio)
    tile.height = Math.round(h * ratio)
    const ctx = tile.getContext('2d')
    ctx.drawImage(image, sourceX * ratio, y * ratio, w * ratio, h * ratio, 0, 0, tile.width, tile.height)
    ctx.globalCompositeOperation = 'destination-in'
    for (const [dx, dy] of [[tile.width, 0], [0, tile.height]]) {
      const fade = ctx.createLinearGradient(0, 0, dx, dy)
      fade.addColorStop(0, 'transparent')
      fade.addColorStop(.12, 'black')
      fade.addColorStop(.88, 'black')
      fade.addColorStop(1, 'transparent')
      ctx.fillStyle = fade
      ctx.fillRect(0, 0, tile.width, tile.height)
    }
    return tile
  }
  const width = w * ratio * scale
  const height = h * ratio * scale
  flight.canvas.width = Math.round(innerWidth / scale)
  flight.canvas.height = Math.ceil(height * 2 / scale)
  flight.canvas.style.width = innerWidth + 'px'
  flight.canvas.style.height = height * 2 + 'px'
  flight.canvas.style.top = top - height + 'px'
  flight.canvas.style.transformOrigin = '50% ' + (innerHeight * .56 - top + height) + 'px'
  flight.setTransform(1 / scale, 0, 0, 1 / scale, 0, 0)
  jet = { plane: sample(x), patch: sample(x + w), left, width, height }
  flight.canvas.hidden = false
}

function fly(time) {
  if (!jet || progress > stops[1].start) return
  if (!flightStart) flightStart = time
  const { plane, patch, left, width, height } = jet
  const t = ((time - flightStart + 1800) % 32000) / 32000
  const x = mix(left, innerWidth * .84, t)
  flight.clearRect(0, 0, innerWidth, height * 2)
  flight.drawImage(patch, left, height, width, height)
  flight.globalAlpha = smooth(t / .055) * smooth((.92 - t) / .16)
  flight.drawImage(plane, x, height * (1 - .9 * t), width, height)
  flight.globalAlpha = 1
}

// Paint irregular bands of reflected colour, leaving gaps of pavement between them.
function reflect({ water, image }, time) {
  if (!image.naturalWidth || water.canvas.style.opacity === '0') return
  const w = image.naturalWidth
  const h = image.naturalHeight
  water.clearRect(0, 0, 300, 210)
  for (let y = 0; y < 208;) {
    const thickness = 6 + Math.floor(12 * (.5 + .5 * Math.sin(y * .87)))
    const offset = Math.sin(y * .38 + time) * 13 + Math.cos(y * .09 - time) * 10
    const width = 228 + 26 * Math.cos(y * .61 + time)
    water.globalAlpha = .86 + .14 * Math.sin(y * .63 + time)
    water.drawImage(image, 0, h * (1 - (y + thickness) / 222), w, h * thickness / 222,
      (300 - width) / 2 + offset, y, width, thickness)
    y += thickness + 1 + Math.round(3 * (1 + Math.cos(y)))
  }
}

function sway(figure, seconds) {
  const breeze = Math.sin(seconds * 1.24)
  const bob = 3.8 * Math.sin(seconds * 1.57)
  figure.button.style.transform = 'translateY(' + bob + '%) rotate(' + (breeze * 3.4) + 'deg)'
  const tip = 19 + 10 * Math.sin(seconds * 1.24 - .8)
  figure.string.setAttribute('d', 'M20 0 C' + (12 + 6 * breeze) + ' 35 29 62 ' + tip + ' 100')
}

function shimmer(seconds) {
  const { width, height } = light.canvas
  light.clearRect(0, 0, width, height)
  const river = active === 4
  const strength = river ? .75 : .36
  light.fillStyle = '#fff5cb'
  for (let i = 1; i <= 68; i++) {
    const wave = seconds * (1.35 + i % 4 * .2) + i * 7.31
    const intensity = Math.max(0, Math.sin(wave)) ** 5
    if (intensity < .04) continue
    const x = ((i * .61803) % 1) * width + 4 * Math.cos(wave)
    if (!river && Math.abs(x / width - .5) > .31) continue
    const y = ((i * .4371) % 1) * height
    const length = width * .015 * intensity * (1 - .5 * y / height)
    light.globalAlpha = strength * intensity
    light.fillRect(x, y, length, 1.2)
    light.fillRect(x - 2, y + 3, length * .36, .8)
  }
  if (active > 1) return
  light.lineWidth = 1
  light.strokeStyle = '#b7eee8'
  for (let i = 0; i < 5; i++) {
    const phase = (seconds * .28 + i * .38) % 1
    const x = width * (active === 1 ? .61 + (i * .27) % .19 : .16 + (i * .31) % .68)
    const y = height * (.15 + (i * .57) % .76)
    const radius = width * .052 * Math.sqrt(phase)
    light.globalAlpha = .52 * (1 - phase) ** 2
    light.beginPath()
    light.ellipse(x, y, radius, radius * .18, 0, 0, Math.PI * 2)
    light.stroke()
  }
}

function transition(index, t) {
  const vertical = index === 1 || index === 3
  wipe.className = ['', 'girder', '', 'stone'][index]
  wipe.style.display = 'block'
  const span = vertical ? innerHeight : innerWidth
  const size = vertical ? wipe.offsetHeight : wipe.offsetWidth
  const seam = (span + size) * (1 - smooth(t)) - size / 2
  const offset = seam - size / 2
  wipe.style.transform = vertical ? 'translateY(' + offset + 'px)' : 'translateX(' + offset + 'px)'
  scenes[index + 1].section.style.clipPath = vertical
    ? 'inset(' + Math.max(0, seam) + 'px 0 0)' : 'inset(0 0 0 ' + Math.max(0, seam) + 'px)'
}

function compose(p) {
  let transitionIndex = -1
  active = 0
  brand.hidden = still || p < .013
  wipe.style.display = 'none'
  scenes.forEach(({section, plate, near, copy}, i) => {
    const { start, end, zoom, pan } = stops[i]
    const enter = stops[i - 1]?.end ?? 0
    const leave = stops[i + 1]?.start ?? 1
    if (p >= (enter + start) / 2) active = i
    const visible = still || (p >= enter && p <= leave)
    section.style.visibility = visible ? 'visible' : 'hidden'
    if (!visible) return
    section.style.clipPath = 'none'
    if (!still && i < scenes.length - 1 && p >= end) transitionIndex = i
    const t = still ? 0 : smooth((p - enter) / (leave - enter))
    const dx = pointer.x
    const dy = pointer.y
    const scale = 1.035 + Math.max(0, -zoom) + zoom * t
    const shift = pan * t * (portrait.matches ? .4 : 1)
    const transform = 'translate(' + (shift * innerWidth / 100 + dx * 6) + 'px,' +
      (dy * 6) + 'px) scale(' + scale + ')'
    if (i === 0) {
      sky.style.transform = transform
      flight.canvas.style.transform = transform
    } else {
      plate.style.transform = transform
    }
    if (i === 1) {
      const reveal = still ? 0 : smooth((p - .305) / .105)
      plate.style.objectPosition = portrait.matches ? (35 + 36 * reveal) + '% center' : ''
    }
    const lift = t * innerHeight * (i === 1 ? .32 : .1)
    near.style.transform = 'translate(' + (-dx * 22) + 'px,' + (-dy * 16 - lift) +
      'px) scale(' + (1 + t * .24) + ')'
    copy.style.translate = dx * 10 + 'px ' + (dy * 6 - t * innerHeight * .043) + 'px'
    const fadeIn = i === 0 ? 1 : smooth((p - start) / .028)
    const fadeOut = i === scenes.length - 1 ? 1 : smooth((end - p) / .06)
    copy.style.opacity = still ? 1 : fadeIn * fadeOut
    copy.inert = !still && fadeIn * fadeOut === 0
    if (still) positionFigure(figures[i], destinations[i], i)
  })
  if (still) return
  if (transitionIndex >= 0) {
    const start = stops[transitionIndex].end
    transition(transitionIndex, (p - start) / (stops[transitionIndex + 1].start - start))
  }
  light.canvas.style.visibility = (active === 3 || transitionIndex >= 0) ? 'hidden' : 'visible'
  positionFigure(figures[0], p, active)
}

function draw(time) {
  frame = 0
  const elapsed = Math.min(64, time - previousTime)
  previousTime = time
  const fixed = capture || still
  const p = query.has('p') ? clamp(Number(query.get('p')) || 0) :
    clamp(scrollY / Math.max(1, root.scrollHeight - innerHeight))
  const approach = 1 - Math.exp(-elapsed / 115)
  const moving = Math.abs(pointer.targetX - pointer.x) + Math.abs(pointer.targetY - pointer.y) > .001
  if (moving || (!still && p !== progress) || needsLayout) {
    pointer.x += (pointer.targetX - pointer.x) * approach
    pointer.y += (pointer.targetY - pointer.y) * approach
    progress = p
    compose(p)
    needsLayout = false
  }
  if (fixed || time - lastRipple >= 55) {
    const seconds = fixed ? 0 : time / 1000
    for (const figure of figures) reflect(figure, seconds * 1.8)
    if (!still && light.canvas.style.visibility === 'visible') shimmer(seconds)
    fly(time)
    lastRipple = time
  }
  if (!fixed) {
    sway(figures[0], time / 1000)
    requestDraw()
  }
}
function requestDraw() {
  if (!frame && !document.hidden) frame = requestAnimationFrame(draw)
}
function resize() {
  needsLayout = true
  prepareFlight()
  light.canvas.width = Math.min(innerWidth, 1920)
  light.canvas.height = Math.round(innerHeight * .32)
  requestDraw()
}
function configure() {
  still = reduced.matches || query.has('reducedMotion')
  root.classList.toggle('still', still)
  for (const figure of figures) {
    if (figure.element !== balloon) figure.element.remove()
  }
  balloon.remove()
  if (still) {
    figures = scenes.map(({ section }) => {
      const element = balloon.cloneNode(true)
      element.querySelector('button').style.transform = ''
      section.append(element)
      return setupFigure(element)
    })
  } else {
    wipe.before(balloon)
    figures = [setupFigure(balloon)]
  }
  pointer.x = pointer.y = pointer.targetX = pointer.targetY = 0
  resize()
}
addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
  if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return
  event.preventDefault()
  const direction = event.key === 'ArrowRight' ? 1 : -1
  const current = still ? Math.round(scrollY / scenes[0].section.offsetHeight) : active
  scrollToScene(Math.max(0, Math.min(scenes.length - 1, current + direction)))
})
addEventListener('pointermove', event => {
  if (coarse.matches || still || capture || event.pointerType !== 'mouse') return
  pointer.targetX = event.clientX / innerWidth - .5
  pointer.targetY = event.clientY / innerHeight - .5
})
addEventListener('resize', resize)
scenes[0].plate.addEventListener('load', resize)
document.addEventListener('visibilitychange', requestDraw)
reduced.addEventListener('change', configure)
configure()
addEventListener('load', async () => {
  await document.fonts.ready
  await Promise.allSettled(Array.from(document.images, img => img.decode()))
  requestDraw()
  requestAnimationFrame(() => requestAnimationFrame(() => document.body.id = 'screenshot-ready'))
})
