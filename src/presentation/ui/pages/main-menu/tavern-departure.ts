import type {UIPage, UIPageTransition} from '../../types.ts'

// The shutters live outside the page mount. The tavern can release its own
// WebGL context behind them before the command room submits its first frame.
export class TavernDeparture implements UIPageTransition {
  private readonly gate=document.createElement('div')
  private readonly controller=new AbortController()
  private readonly mount:HTMLElement
  private readonly effects:Animation[]=[]
  private readonly duration:number
  readonly covered:Promise<void>

  // Sampled by the existing tavern render loop. A hidden or interrupted
  // navigation gives the camera back without changing a player's zoom.
  readonly progress=()=>this.controller.signal.aborted ? null :
    Math.min(1,Number(this.effects[0]?.currentTime??0)/this.duration)

  constructor(host:HTMLElement,root:HTMLElement,approach:boolean,private readonly onOpen:()=>void) {
    const {signal}=this.controller
    const delay=approach?340:75
    this.duration=delay+285
    this.mount=root.parentElement!
    this.mount.inert=true
    this.gate.className='tv-departure'
    this.gate.setAttribute('aria-hidden','true')
    this.gate.innerHTML='<div class="tv-door upper"><i></i></div><div class="tv-door lower"><i></i></div>'
    host.append(this.gate)
    window.addEventListener('keydown',e=>{
      if(e.ctrlKey||e.altKey||e.metaKey||/^F\d+$/.test(e.key))return
      e.preventDefault()
      e.stopImmediatePropagation()
      if(e.key==='Escape')this.dispose()
    },{signal,capture:true})
    document.addEventListener('visibilitychange',()=>{if(document.hidden)this.dispose()},{signal})
    matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change',()=>this.dispose(),{signal})
    this.covered=this.slide(true,delay).catch(error=>{
      console.warn('酒馆转场不可用，直接进入备战',error)
      this.dispose()
    })
  }

  private async slide(closing:boolean,delay:number) {
    const legs=Array.from(this.gate.children,(door,i)=>{
      const open='translateY('+(i===0?-101:101)+'%)'
      const closed='translateY(0)'
      const animation=door.animate({
        transform:closing?[open,closed]:[closed,open]
      },{
        fill:'both',delay,duration:closing?285:385,
        easing:closing?'cubic-bezier(.58,.02,.63,1)':'cubic-bezier(.25,.04,.15,1)'
      })
      this.effects.push(animation)
      return animation.finished.catch(error=>{
        if(!this.controller.signal.aborted)throw error
      })
    })
    await Promise.all(legs)
    if(closing&&!this.controller.signal.aborted)this.gate.classList.add('sealed')
  }

  async reveal(next:UIPage) {
    const {signal}=this.controller
    if(signal.aborted)return
    // Slow model loads fall back to the normal lobby progress message.
    // Neither a missing model nor a lost context can keep the doors closed.
    let timer=0
    const limit=new Promise<void>(done=>{
      timer=window.setTimeout(done,720)
      signal.addEventListener('abort',()=>done(),{once:true})
    })
    try {
      await Promise.race([next.whenSceneReady?.(),limit])
    } finally {
      window.clearTimeout(timer)
    }
    if(signal.aborted)return
    this.gate.classList.add('opening')
    const delay=85
    const cue=window.setTimeout(()=>{if(!signal.aborted)this.onOpen()},delay)
    try { await this.slide(false,delay) }
    finally { window.clearTimeout(cue) }
  }

  dispose() {
    if(this.controller.signal.aborted)return
    this.controller.abort()
    for(const effect of this.effects)effect.cancel()
    this.mount.inert=false
    this.gate.remove()
  }
}
