import * as THREE from 'three'
import { makeCamera } from './camera'
import { makeMaterials, type PaletteName } from './materials'
import { makeBranch, makeHeart } from './botany'
import { makeCorolla, seeded } from './tepals'
import { makeHalation } from './halation'

const v = (x:number,y:number,z:number)=>new THREE.Vector3(x,y,z)
const UNFOLD_SECONDS = 3.96
const FLOWERS = [
  { at:v(-1.29,1.39,-.54), axis:v(-.49,.39,.82), size:.95, roll:1.48, start:.28, seed:103 },
  { at:v(.94,.65,.48), axis:v(.28,.30,.91), size:1.13, roll:.96, start:.98, seed:201 },
  { at:v(-.66,-.66,.60), axis:v(-.34,.03,.94), size:.76, roll:1.96, start:1.98, seed:312 },
]
export const DURATION = Math.max(...FLOWERS.map(flower => flower.start)) + UNFOLD_SECONDS + .01
const OPEN_HOLD = 12
const REFOLD_SECONDS = 10
const CYCLE_SECONDS = DURATION + OPEN_HOLD + REFOLD_SECONDS + 1.6

function bloomTime(clock: number) {
  if (clock <= DURATION) return clock
  const closing = THREE.MathUtils.smoothstep(clock, DURATION + OPEN_HOLD, DURATION + OPEN_HOLD + REFOLD_SECONDS)
  return DURATION * (1 - closing)
}
const BUDS = [
  {at:v(.17,1.98,-.65),axis:v(.27,.96,.06)},
  {at:v(1.89,-1.01,-.53),axis:v(.58,.79,.21)}
]
const RIMS = {rose:'#ffceda',amber:'#ffe0b2',violet:'#dcd1f5'}
const LIGHTS = { key:2.64, fill:.90, rim:2.08, sky:.87, bounce:.66 }

interface Events {
  progress: (value:number,paused:boolean)=>void
  macro: (active:boolean)=>void
  ready: ()=>void
  failed: (reason:unknown)=>void
}

export async function createGarden(canvas:HTMLCanvasElement, initialPalette:PaletteName, events:Events, signal:AbortSignal) {
  const media=matchMedia('(prefers-reduced-motion: reduce)')
  const compact=matchMedia('(max-width: 700px), (pointer: coarse)')
  const renderer=new THREE.WebGLRenderer({canvas,alpha:true,antialias:true,premultipliedAlpha:false,powerPreference:'high-performance'})
  const scene=new THREE.Scene()
  const materials=makeMaterials(renderer,initialPalette)
  renderer.outputColorSpace=THREE.SRGBColorSpace
  renderer.toneMapping=THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure=.97
  renderer.setClearColor(0x000000,0)
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=THREE.PCFShadowMap
  renderer.shadowMap.autoUpdate=false
  const key=new THREE.DirectionalLight('#ffecdF',LIGHTS.key)
  key.position.set(-5.5,4.2,3.05); key.castShadow=true
  Object.assign(key.shadow.camera,{left:-3.55,right:3.55,top:3.55,bottom:-3.55,near:2.5,far:13.5})
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.bias=-.00022; key.shadow.normalBias=.007
  key.shadow.radius=5.0; key.shadow.intensity=.61
  const fill=new THREE.DirectionalLight('#d6dfed',LIGHTS.fill); fill.position.set(3.6,1.4,4.6)
  const rim=new THREE.DirectionalLight(RIMS[initialPalette],LIGHTS.rim);rim.position.set(3.5,2.4,-4.8)
  const bounce=new THREE.DirectionalLight('#edddc8',LIGHTS.bounce);bounce.position.set(-3,-2.8,-2.6)
  const hemisphere=new THREE.HemisphereLight('#f5e9e6','#b7a8bb',LIGHTS.sky)
  scene.add(key,fill,rim,bounce,hemisphere)
  const rimGoal=rim.color.clone()
  const bouquet=new THREE.Group(); scene.add(bouquet)
  const root=v(.22,-2.66,-.1)
  const branches=[...FLOWERS,...BUDS].map((item,index)=>{
    const foot=root.clone().add(v(.036*Math.cos(index*2.4),.032*index,.036*Math.sin(index*2.4)))
    const branch=makeBranch(item.at,item.axis,foot,index,index>=3,materials)
    bouquet.add(branch.group)
    return branch
  })
  // The largest corolla is the construction reference for the other two.
  const heads=FLOWERS.map((flower,index)=>{
    const petals=makeCorolla(materials.petal,flower.seed,flower.roll), heart=makeHeart(materials,flower.seed+18)
    const head=new THREE.Group()
    head.scale.setScalar(flower.size); head.add(petals.group,heart.group)
    branches[index].socket.add(head)
    return {petals,heart,open:-1,center:new THREE.Vector3(),normal:flower.axis.clone().normalize()}
  })
  const random=seeded(477)
  const points:number[]=[],sizes:number[]=[],phases:number[]=[]
  while(sizes.length<82) {
    const x=(random()-.5)*9,y=(random()-.5)*7,z=(random()-.66)*6
    if (FLOWERS.some(f=>(x-f.at.x)**2+(y-f.at.y)**2<1.45)) continue
    points.push(x,y,z); sizes.push(.7+random()**2*1.7); phases.push(random()*6.28)
  }
  const dustGeo=new THREE.BufferGeometry()
  dustGeo.setAttribute('position',new THREE.Float32BufferAttribute(points,3))
  dustGeo.setAttribute('size',new THREE.Float32BufferAttribute(sizes,1))
  dustGeo.setAttribute('phase',new THREE.Float32BufferAttribute(phases,1))
  const dustMat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{clock:{value:0},dpr:{value:1}},
    vertexShader:`attribute float size,phase;uniform float clock,dpr;varying float a;
    void main(){vec3 p=position;p.x+=.055*sin(clock*.12+phase);p.y+=.09*sin(clock*.09+phase);vec4 mv=modelViewMatrix*vec4(p,1.);
    gl_Position=projectionMatrix*mv;gl_PointSize=clamp(size*dpr*8./max(2.,-mv.z),1.,5.);a=.10+.15*size;}`,
    fragmentShader:`varying float a;void main(){float r=length(gl_PointCoord-.5);gl_FragColor=vec4(.69,.40,.53,a*(1.-smoothstep(.12,.50,r)));}
    `})
  const particles=new THREE.Points(dustGeo,dustMat); particles.frustumCulled=false;scene.add(particles)

  let reduced=media.matches, elapsed=reduced?DURATION:0, idle=0, paused=false
  let cycleClock=elapsed
  let renderId=0,lastTime=0,frame=0,ready=false,disposed=false
  let low=false, slow=0, recovery=0, shadowDirty=true, dpr=1, w=1,h=1
  let qualityLocked=false
  const viewport=new THREE.Vector2()
  const raycaster=new THREE.Raycaster()
  const offset=new THREE.Vector3(),axisUnit=new THREE.Vector3()
  const hero=FLOWERS[1].at.clone().addScaledVector(heads[1].normal,.36)
  // Oriented bounds keep the eye beyond each corolla when inspecting its back
  // or edge. The last part of the zoom narrows the lens for an extreme close-up.
  function clearance(origin:THREE.Vector3,direction:THREE.Vector3) {
    let distance=.35
    heads.forEach((head,index)=>{
      const s=FLOWERS[index].size, open=THREE.MathUtils.smoothstep(head.open,0,.8)
      const radius=(.39+1.04*open)*s, depth=(.85-.24*open)*s
      axisUnit.copy(head.normal)
      offset.copy(origin).sub(head.center).addScaledVector(axisUnit,-(.72-.34*open)*s)
      const axial=direction.dot(axisUnit), h0=offset.dot(axisUnit)
      const a0=1/(radius*radius), a1=1/(depth*depth)-a0
      const a=a0+a1*axial*axial,b=a0*direction.dot(offset)+a1*axial*h0
      const c=a0*offset.lengthSq()+a1*h0*h0-1, disc=b*b-a*c
      if (disc>=0) distance=Math.max(distance,(-b+Math.sqrt(disc))/a+.065)
    })
    return distance
  }
  const view=makeCamera(canvas,hero,invalidate,()=>reduced,signal,clearance,mouse=>{
    raycaster.setFromCamera(mouse,view.camera)
    return raycaster.intersectObject(bouquet,true)[0]?.point
  },events.macro)
  let post: ReturnType<typeof makeHalation> | null=null
  const supportsHDR=renderer.extensions.has('EXT_color_buffer_float')
  function setQuality() {
    low=compact.matches||qualityLocked
    dpr=Math.min(devicePixelRatio||1, low?1.85:1.7, Math.sqrt(1800000/(w*h)))
    if(qualityLocked) dpr=Math.min(dpr,1)
    renderer.setPixelRatio(dpr)
    renderer.setSize(w,h,false)
    const resolution=low?768:1536
    if(key.shadow.mapSize.width!==resolution) {
      key.shadow.map?.dispose();key.shadow.map=null
      key.shadow.mapSize.set(resolution,resolution)
    }
    if(!low && supportsHDR) {
      post??=makeHalation(renderer)
      renderer.getDrawingBufferSize(viewport);post.resize(viewport.x,viewport.y)
    } else if(post) {post.dispose();post=null}
    dustGeo.setDrawRange(0,low?32:82);dustMat.uniforms.dpr.value=dpr
    shadowDirty=true;invalidate()
  }
  function size() {
    const rect=canvas.getBoundingClientRect()
    w=Math.max(1,Math.round(rect.width));h=Math.max(1,Math.round(rect.height))
    view.resize(w,h);setQuality()
  }
  const observer=new ResizeObserver(size);observer.observe(canvas);size()
  function invalidate() { if(ready && !disposed && !document.hidden && !renderId) renderId=requestAnimationFrame(draw) }
  function pose() {
    for(let i=0;i<branches.length;i++) {
      const flower=FLOWERS[i],head=heads[i]
      const open=flower?THREE.MathUtils.clamp((elapsed-flower.start)/UNFOLD_SECONDS,0,1):0
      if(head) {
        if(head.open!==open) shadowDirty=true
        const air = reduced ? 0 : Math.sin(idle * .74 - i * .38) * .72 + Math.sin(idle * 1.37 + i) * .28
        head.petals.update(open,idle,air,reduced)
        head.heart.update(open,air)
        head.open=open
      }
      branches[i].update(idle,open,reduced)
      if(head) {
        branches[i].socket.getWorldPosition(head.center)
        if(i===1) hero.copy(head.center).addScaledVector(head.normal,.36)
      }
    }
  }
  function draw(now:number) {
    renderId=0
    if(disposed||document.hidden) return
    const interval=lastTime?(now-lastTime)/1000:0
    // Discard background time. Otherwise elapsed time governs the entire bloom.
    const dt=Math.min(interval,.20);lastTime=now
    if(!paused&&!reduced) {
      cycleClock=(cycleClock+dt)%CYCLE_SECONDS
      elapsed=bloomTime(cycleClock)
      idle+=dt
    }
    pose()
    const moving=view.update(dt)
    const coloring=materials.update(reduced?Infinity:dt)
    if(coloring) rim.color.lerp(rimGoal,reduced?1:1-Math.exp(-dt*8.3))
    else rim.color.copy(rimGoal)
    particles.visible=!reduced;dustMat.uniforms.clock.value=idle
    renderer.shadowMap.needsUpdate=shadowDirty || (!paused && !reduced && frame%(low?5:3)===0)
    if(post)post.render(scene,view.camera)
    else renderer.render(scene,view.camera)
    shadowDirty=false;frame++
    events.progress(elapsed/DURATION,paused)
    // Measure only sustained active playback; ignore tab switches and startup.
    if(!reduced&&!paused && frame>45 && interval>0 && interval<.35) {
      slow=interval>.036?slow+1:Math.max(0,slow-1)
      recovery=interval<.020?recovery+1:0
      if(slow>36&&!qualityLocked) {qualityLocked=true;slow=0;setQuality()}
      if(recovery>420 && qualityLocked && !compact.matches) {qualityLocked=false;recovery=0;setQuality()}
    }
    if((!reduced&&!paused)||moving||coloring) invalidate()
    else lastTime=0
  }
  function restart() { if(reduced)return; cycleClock=elapsed=0;paused=false;lastTime=0;invalidate() }
  function toggle() {
    if(reduced)return
    paused=!paused;lastTime=0;invalidate()
  }
  function seek(fraction:number) {
    if(reduced)return
    cycleClock=elapsed=THREE.MathUtils.clamp(fraction,0,1)*DURATION;paused=true;lastTime=0;invalidate()
  }
  function palette(name:PaletteName) { materials.setPalette(name);rimGoal.set(RIMS[name]);invalidate() }
  canvas.addEventListener('keydown',e=>{if(e.code==='Space'){e.preventDefault();toggle()}},{signal})
  function visibility() {
    if(renderId)cancelAnimationFrame(renderId)
    renderId=0;lastTime=0;invalidate()
  }
  document.addEventListener('visibilitychange',visibility,{signal})
  media.addEventListener('change',()=>{
    reduced=media.matches
    if(reduced) {cycleClock=elapsed=DURATION;idle=0;paused=false}
    lastTime=0;shadowDirty=true;invalidate()
  },{signal})
  compact.addEventListener('change',size,{signal})
  function dispose() {
    if(disposed)return
    disposed=true;ready=false;cancelAnimationFrame(renderId);observer.disconnect()
    const geometries=new Set<THREE.BufferGeometry>()
    scene.traverse(item=>{if(item instanceof THREE.Mesh || item instanceof THREE.Points)geometries.add(item.geometry)})
    for(const geo of geometries)geo.dispose()
    materials.dispose();dustMat.dispose();post?.dispose();key.shadow.dispose();renderer.dispose()
  }
  signal.addEventListener('abort',dispose,{once:true})
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();if(!disposed){dispose();events.failed('WebGL context lost')}},{signal})
  try {
    await materials.ready
    if(disposed)throw new Error('Scene closed during loading')
    pose();view.update(0)
    await renderer.compileAsync(scene,view.camera)
    if(disposed)throw new Error('Scene closed during warmup')
    ready=true;draw(performance.now());events.ready()
    return {restart,toggle,seek,palette,reset:view.reset,closeup:view.closeup,dispose}
  } catch(error) {dispose();throw error}
}
