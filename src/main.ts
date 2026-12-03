import type { createGarden } from './garden'
import type { PaletteName } from './materials'

const $ = <T extends Element>(selector:string) => document.querySelector<T>(selector)!
const studio=$<HTMLElement>('.studio'),canvas=$<HTMLCanvasElement>('#garden')
const play=$<HTMLButtonElement>('#play'),macro=$<HTMLButtonElement>('#macro')
const range=$<HTMLInputElement>('#phase'),percent=$<HTMLOutputElement>('#percent')
const poster=$<HTMLImageElement>('#poster'),status=$<HTMLElement>('#status')
const motion=matchMedia('(prefers-reduced-motion: reduce)')
const lifetime=new AbortController()
const listen={signal:lifetime.signal}
let garden: Awaited<ReturnType<typeof createGarden>> | undefined
let palette=studio.dataset.palette as PaletteName
let replayQueued=false
const cameraControls=[macro,$<HTMLButtonElement>('#reset'),play,range]
for(const control of cameraControls)control.disabled=true
if(motion.matches) {
  poster.src=import.meta.env.BASE_URL+'posters/'+palette+'.webp'
  poster.alt='Three night lilies in the '+palette+' palette'
}

function setPalette(name:PaletteName) {
  palette=name;studio.dataset.palette=name
  document.querySelectorAll<HTMLButtonElement>('[data-color]').forEach(button=>{
    button.setAttribute('aria-pressed',String(button.dataset.color===name))
  })
  if(!studio.classList.contains('ready')) {
    poster.src=import.meta.env.BASE_URL+'posters/'+name+'.webp'
    poster.alt='Three night lilies in the '+name+' palette'
  }
  garden?.palette(name)
}
for(const button of document.querySelectorAll<HTMLButtonElement>('[data-color]')) {
  button.addEventListener('click',()=>setPalette(button.dataset.color as PaletteName),listen)
}
$('#replay').addEventListener('click',()=>{if(garden)garden.restart();else replayQueued=true},listen)
play.addEventListener('click',()=>garden?.toggle(),listen)
macro.addEventListener('click',()=>garden?.closeup(),listen)
$('#reset').addEventListener('click',()=>garden?.reset(),listen)
range.addEventListener('input',()=>garden?.seek(Number(range.value)/1000),listen)
function reducedUI(){studio.classList.toggle('static-mode',motion.matches)}
reducedUI();motion.addEventListener('change',reducedUI,listen)
function fallback(reason:unknown) {
  if(lifetime.signal.aborted)return
  console.warn('Night Lilies switched to the studio photograph.',reason)
  studio.classList.remove('ready');studio.classList.add('fallback')
  canvas.tabIndex=-1
  setPalette(palette)
  status.textContent='Still view · 3D rendering is unavailable'
}
let lastStep=-1,lastAction=''
const icon=play.querySelector('use')!
async function start() {
  try {
    const {createGarden}=await import('./garden')
    if(lifetime.signal.aborted)return
    const startingPalette=palette
    garden=await createGarden(canvas,startingPalette,{
      ready:()=>{
        studio.classList.add('ready');status.textContent=''
        for(const control of cameraControls)control.disabled=false
      },
      failed:fallback,
      macro:active=>{
        macro.setAttribute('aria-pressed',String(active))
        macro.querySelector('span')!.textContent=active?'Whole bouquet':'Close-up'
      },
      progress:(value,paused)=>{
        const step=Math.round(value*1000),percentage=Math.round(value*100)+'%'
        if(lastStep!==step) {
          range.value=String(step);range.setAttribute('aria-valuetext',percentage+' open')
          range.style.setProperty('--pct',percentage);percent.value=percentage;lastStep=step
        }
        const action=paused?'Resume bloom':'Pause bloom'
        if(lastAction!==action) {
          play.setAttribute('aria-label',action);play.title=action
          icon.setAttribute('href',paused?'#play-icon':'#pause-icon');lastAction=action
        }
      }
    },lifetime.signal)
    if(palette!==startingPalette)garden.palette(palette)
    if(replayQueued)garden.restart()
  } catch(error) {fallback(error)}
}
void start()
function teardown(){lifetime.abort();garden?.dispose()}
window.addEventListener('pagehide',e=>{if(!e.persisted)teardown()},listen)
if(import.meta.hot)import.meta.hot.dispose(teardown)
