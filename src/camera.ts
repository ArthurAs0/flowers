import * as THREE from 'three'

const clamp = THREE.MathUtils.clamp
const smooth = THREE.MathUtils.smoothstep
const FOV = 32
export const HOME = new THREE.Vector3(.03, -.03, 0)

export function makeCamera(
  canvas: HTMLCanvasElement, hero: THREE.Vector3, invalidate: () => void,
  reduced: () => boolean, signal: AbortSignal,
  clearance: (origin: THREE.Vector3, direction: THREE.Vector3) => number,
  pick: (mouse: THREE.Vector2) => THREE.Vector3 | undefined,
  onMacro: (active: boolean) => void,
) {
  const camera = new THREE.PerspectiveCamera(FOV, 1, .025, 80)
  const target = new THREE.Vector3(), axis = new THREE.Vector3(), point = new THREE.Vector2()
  const customTarget = new THREE.Vector3()
  let detail = false, macro = false
  let yaw = .015, pitch = .035, zoom = 1
  let goalYaw = yaw, goalPitch = pitch, goalZoom = 1, fullDistance = 10.5
  let width = 1, height = 1
  let lens = FOV
  const pointers = new Map<number, {x:number,y:number, startX:number,startY:number,orbit:boolean}>()
  const setMacro = (active: boolean) => { macro = active; onMacro(active) }
  function rotate(dx: number, dy: number) {
    goalYaw = yaw -= dx
    goalPitch = pitch = clamp(pitch + dy, -1.535, 1.535)
    goalZoom = zoom
    invalidate()
  }
  function magnify(factor: number) {
    goalZoom = clamp(goalZoom * factor, .81, 15)
    setMacro(goalZoom > 1.7)
    invalidate()
  }
  function reset() {
    goalYaw = yaw + Math.atan2(Math.sin(.015 - yaw), Math.cos(.015 - yaw))
    goalPitch = .035
    goalZoom = 1
    // A picked target fades continuously back to HOME as zoom decreases.
    setMacro(false)
    invalidate()
  }
  function closeup() {
    if (macro) { goalZoom = 1; setMacro(false) }
    else { detail = false; goalZoom = 2.65; setMacro(true) }
    invalidate()
  }
  canvas.addEventListener('pointerdown', e => {
    if (e.button !== 0) return
    if(e.pointerType!=='touch') {
      canvas.focus({preventScroll: true})
      canvas.setPointerCapture(e.pointerId)
    }
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY,startX:e.clientX,startY:e.clientY,orbit:e.pointerType!=='touch'})
    goalZoom = zoom; goalPitch = pitch; goalYaw = yaw
  }, {signal})
  canvas.addEventListener('pointermove', e => {
    const p = pointers.get(e.pointerId)
    if (!p) return
    if (pointers.size === 1) {
      if(!p.orbit) {
        const dx=Math.abs(e.clientX-p.startX),dy=Math.abs(e.clientY-p.startY)
        if(dx<6 || dy>dx)return
        p.orbit=true
      }
      rotate((e.clientX-p.x) * 5.8 / Math.min(width,height), (e.clientY-p.y) * 4.2 / height)
    }
    else if (pointers.size === 2) {
      const other = [...pointers.values()].find(q => q !== p)!
      const before = Math.hypot(p.x-other.x,p.y-other.y), after = Math.hypot(e.clientX-other.x,e.clientY-other.y)
      if (before>3 && after>3) { magnify(after/before); zoom=goalZoom }
    }
    p.x=e.clientX; p.y=e.clientY
  }, {signal})
  const release = (e: PointerEvent) => pointers.delete(e.pointerId)
  for (const type of ['pointerup','pointercancel','lostpointercapture'] as const) canvas.addEventListener(type,release,{signal})
  canvas.addEventListener('wheel', e => {
    e.preventDefault()
    const pixels = e.deltaY * (e.deltaMode===1 ? 16 : e.deltaMode===2 ? height : 1)
    magnify(Math.exp(-clamp(pixels,-150,150)*.0025))
  }, {passive:false,signal})
  canvas.addEventListener('dblclick', e => {
    const rect=canvas.getBoundingClientRect()
    point.set((e.clientX-rect.left)/width*2-1,1-(e.clientY-rect.top)/height*2)
    const hit=pick(point)
    if (hit) { customTarget.copy(hit); detail=true; goalZoom=Math.max(goalZoom,4.2); setMacro(true); invalidate() }
  },{signal})
  canvas.addEventListener('keydown',e=>{
    switch (e.key) {
      case 'ArrowLeft': rotate(-.13,0); break
      case 'ArrowRight': rotate(.13,0); break
      case 'ArrowUp': rotate(0,.12); break
      case 'ArrowDown': rotate(0,-.12); break
      case '+': case '=': magnify(1.20); break
      case '-': case '_': magnify(1/1.20); break
      case 'Home': reset(); break
      case 'c': case 'C': closeup(); break
      default: return
    }
    e.preventDefault()
  },{signal})
  function resize(w: number,h: number) {
    width=w; height=h; camera.aspect=w/h
    // Keep the original vertical arrangement with sufficient horizontal room on phones.
    const portrait=camera.aspect<1
    lens=portrait?21:29
    const verticalSpan=Math.max(5.72, (portrait?5.35:5.25)/camera.aspect)
    fullDistance=verticalSpan/(2*Math.tan(THREE.MathUtils.degToRad(lens/2)))+.48
    update(0)
  }
  function update(dt: number) {
    const fraction=reduced()?1:1-Math.exp(-dt*8.5)
    const moving = Math.abs(yaw-goalYaw)+Math.abs(pitch-goalPitch)+Math.abs(zoom-goalZoom)>.0003
    yaw=moving?THREE.MathUtils.lerp(yaw,goalYaw,fraction):goalYaw
    pitch=moving?THREE.MathUtils.lerp(pitch,goalPitch,fraction):goalPitch
    zoom=moving?THREE.MathUtils.lerp(zoom,goalZoom,fraction):goalZoom
    if (zoom<1.005 && goalZoom<=1) detail=false
    target.copy(HOME).lerp(detail?customTarget:hero,smooth(zoom,1.02,2.5))
    axis.set(Math.sin(yaw)*Math.cos(pitch), Math.sin(pitch), Math.cos(yaw)*Math.cos(pitch))
    let distance=fullDistance/zoom
    if (distance<3.7) distance=Math.max(distance, clearance(target,axis))
    camera.position.copy(target).addScaledVector(axis,distance)
    camera.fov=THREE.MathUtils.lerp(lens,9,smooth(zoom,4.5,15))
    camera.lookAt(target)
    camera.updateProjectionMatrix()
    return moving
  }
  return {camera, reset, closeup, resize, update}
}
