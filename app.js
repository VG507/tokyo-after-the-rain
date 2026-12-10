const query = new URLSearchParams(location.search)
const root = document.documentElement
const capture = query.has('screenshot')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const touch = matchMedia('(pointer: coarse)')
const portrait = matchMedia('(max-aspect-ratio: 4/5)')
const probe = document.createElement('canvas').getContext('2d')
probe.font = '100px Impact, monospace'
const displayWidth = probe.measureText('TOKYO').width
probe.font = '100px monospace'
root.classList.toggle('fallback', displayWidth === probe.measureText('TOKYO').width)
const brand = document.querySelector('.brand')
const wipe = document.querySelector('#wipe')
const clamp = n => Math.max(0, Math.min(1, n))
const ease = n => n * n * (3 - 2 * n)
const shots = [
  // Start, end, balloon path in viewport percentages, width in vh, reflection height.
  [0, .20, 50, 62, 59, 49, 14, 89],
  [.14, .42, 63, 53, 71, 44, 11, 86],
  [.36, .64, 56, 49, 65, 42, 9, 85],
  [.58, .86, 59, 48, 73, 35, 8, 88],
  [.80, 1, 62, 52, 50, 57, 12, 87]
]
const scenes = Array.from(document.querySelectorAll('section'), section => {
  const float = document.querySelector('template').content.firstElementChild.cloneNode(true)
  const near = section.querySelector('.near')
  section.insertBefore(float, near)
  return {
    section, near, float, plate:section.querySelector('.plate'),
    copy:section.querySelector('.copy'), balloon:float.querySelector('img'),
    water:float.querySelector('canvas').getContext('2d')
  }
})
let mouseX = 0, mouseY = 0, targetX = 0, targetY = 0
let still, frame, lastWater = -1
function reflection({water,balloon}, time) {
  if (!balloon.naturalWidth) return
  const w = balloon.naturalWidth, h = balloon.naturalHeight
  water.clearRect(0,0,180,180)
  for (let y=0; y<178; y+=5) {
    const wave = Math.sin(y*1.7 + time) * 9 + Math.cos(y*.18-time) * 6
    const width = 137 + 14*Math.cos(y*3 + time)
    water.drawImage(balloon,0,h*(1-(y+5)/185),w,h*5/185,(180-width)/2+wave,y,width,4)
  }
}
function transition(index,t) {
  const vertical = index===1 || index===3
  wipe.className = ['','girder','','stone'][index]
  wipe.style.display = 'block'
  const span = vertical ? innerHeight : innerWidth
  const size = vertical ? wipe.offsetHeight : wipe.offsetWidth
  const seam = (span+size)*(1-ease(t)) - size/2
  const offset = seam-size/2
  wipe.style.transform = vertical ? 'translateY('+offset+'px)' : 'translateX('+offset+'px)'
  scenes[index+1].section.style.clipPath = vertical
    ? 'inset('+Math.max(0,seam)+'px 0 0)' : 'inset(0 0 0 '+Math.max(0,seam)+'px)'
}
function draw(time=0) {
  frame = 0
  const fixed = capture || still
  const p = query.has('p') ? clamp(Number(query.get('p'))||0) :
    clamp(scrollY/Math.max(1,root.scrollHeight-innerHeight))
  mouseX += (targetX-mouseX)*.09
  mouseY += (targetY-mouseY)*.09
  brand.hidden = still || p < .013
  wipe.style.display='none'
  const ripple = fixed || time-lastWater>65
  let seamIndex = -1
  scenes.forEach((scene,i) => {
    const {section,plate,near,copy,float} = scene
    const [start,end,x0,y0,x1,y1,size,water] = shots[i]
    const visible = still || (p>=start && p<=end)
    section.style.visibility = visible?'visible':'hidden'
    if (!visible) return
    section.style.clipPath = 'none'
    if (i<4 && p>=shots[i+1][0] && !still) seamIndex=i
    const restStart = i ? shots[i-1][1] : 0
    const restEnd = i===4 ? 1 : shots[i+1][0]
    const t = still ? 0 : clamp((p-restStart)/(restEnd-restStart))
    const dx = fixed ? 0 : mouseX
    const dy = fixed ? 0 : mouseY
    const zoom = 1.035 + t*(i===2 ? .22 : .105)
    plate.style.transform = 'translate('+dx*5+'px,'+dy*4+'px) scale('+zoom+')'
    near.style.transform = 'translate('+(-dx*17)+'px,'+(-dy*14-t*innerHeight*.12)+'px) scale('+(1+t*.38)+')'
    copy.style.translate = dx*10+'px '+(dy*6-t*innerHeight*.044)+'px'
    const enter = i===0 ? 1 : ease(clamp((p-restStart)/.03))
    const exit = i===4 ? 1 : ease(clamp((restEnd-p)/.06))
    copy.style.opacity = still ? 1 : enter*exit
    copy.inert = !still && enter*exit===0
    const scale = portrait.matches ? .76 : 1
    let bx = x0+(x1-x0)*t
    let y = y0+(y1-y0)*t
    let diameter = size*(1-.18*t)
    if (i<4 && p>=restEnd && !still) {
      const blend = ease((p-restEnd)/(end-restEnd))
      const next = shots[i+1]
      bx += (next[2]-bx)*blend
      y += (next[3]-y)*blend
      diameter += (next[6]-diameter)*blend
    }
    const width = Math.min(innerWidth*.205, innerHeight*diameter*.01*scale)
    const x = 50+(bx-50)*(portrait.matches ? .62 : 1)
    if (portrait.matches && i===0) y+=5*(1-t)
    float.style.setProperty('--size',width+'px')
    float.style.left = x+'%'
    float.style.top = y+'%'
    float.style.translate = 'calc(-50% - '+dx*12+'px) calc(-50% - '+dy*8+'px)'
    float.style.setProperty('--water', ((water-y)*innerHeight/100+width*.28)+'px')
    if (ripple && i!==3) reflection(scene,fixed?0:time/680)
  })
  if (seamIndex>=0) {
    const start = shots[seamIndex+1][0]
    transition(seamIndex,(p-start)/(shots[seamIndex][1]-start))
  }
  if (ripple) lastWater=time
  if (!fixed && (Math.abs(mouseX-targetX)+Math.abs(mouseY-targetY)>.002)) requestDraw()
}
function requestDraw() {
  if (!frame) frame=requestAnimationFrame(draw)
}
function configure() {
  still = reduced.matches || query.has('reducedMotion')
  root.classList.toggle('still',still)
  root.classList.toggle('capture',capture)
  draw()
}
addEventListener('pointermove',event=>{
  if (touch.matches || still || capture) return
  targetX = event.clientX/innerWidth-.5
  targetY = event.clientY/innerHeight-.5
  requestDraw()
})
addEventListener('scroll',requestDraw,{passive:true})
addEventListener('resize',requestDraw)
reduced.addEventListener('change',configure)
setInterval(()=>{
  if (!still && !capture && !document.hidden) requestDraw()
},85)
configure()
addEventListener('load',async()=>{
  await document.fonts.ready
  await Promise.allSettled(Array.from(document.images,img=>img.decode()))
  requestAnimationFrame(()=>{
    draw()
    requestAnimationFrame(()=>document.body.id='screenshot-ready')
  })
})
