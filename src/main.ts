import type { createGarden } from './garden'
import type { PaletteName } from './materials'

const $ = <T extends Element>(selector:string) => document.querySelector<T>(selector)!
const studio=$<HTMLElement>('.studio'),canvas=$<HTMLCanvasElement>('#garden')
const play=$<HTMLButtonElement>('#play'),macro=$<HTMLButtonElement>('#macro')
const range=$<HTMLInputElement>('#phase'),percent=$<HTMLOutputElement>('#percent')
const poster=$<HTMLImageElement>('#poster'),status=$<HTMLElement>('#status')
const portraitPoster=$<HTMLSourceElement>('#portrait-poster')
const swatches=document.querySelectorAll<HTMLInputElement>('input[name="palette"]')
const motion=matchMedia('(prefers-reduced-motion: reduce)')
const lifetime=new AbortController()
const listen={signal:lifetime.signal}
let garden: Awaited<ReturnType<typeof createGarden>> | undefined
let palette=studio.dataset.palette as PaletteName
let replayQueued=false
const cameraControls=[macro,$<HTMLButtonElement>('#reset'),play,range]
for(const control of cameraControls)control.disabled=true
function showPoster(name:PaletteName) {
  const base=import.meta.env.BASE_URL+'posters/'
  portraitPoster.srcset=base+'portrait-'+name+'.webp'
  poster.src=base+name+'.webp'
  const label=[...swatches].find(input=>input.value===name)?.labels?.[0]?.textContent?.trim()
  poster.alt=label ? label+' շուշանների փունջ' : 'Շուշանների փունջ'
}
if(motion.matches) showPoster(palette)

function setPalette(name:PaletteName) {
  palette=name;studio.dataset.palette=name
  for(const input of swatches)input.checked=input.value===name
  if(!studio.classList.contains('ready')) {
    showPoster(name)
  }
  garden?.palette(name)
}
for(const input of swatches) {
  input.addEventListener('change',()=>{if(input.checked)setPalette(input.value as PaletteName)},listen)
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
  status.textContent='Ստատիկ տեսք'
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
        macro.querySelector('span')!.textContent=active?'Ամբողջ փունջը':'Մոտիկից'
      },
      progress:(value,paused)=>{
        const step=Math.round(value*1000),percentage=Math.round(value*100)+'%'
        if(lastStep!==step) {
          range.value=String(step);range.setAttribute('aria-valuetext',percentage+' բացված')
          range.style.setProperty('--pct',percentage);percent.value=percentage;lastStep=step
        }
        const action=paused?'Շարունակել':'Դադարեցնել'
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
