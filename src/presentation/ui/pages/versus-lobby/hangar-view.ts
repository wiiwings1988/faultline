import type {UIPageContext} from '../../types.ts'

/** The shared #arena remains full size. Aim its camera at the actual CSS
 * viewport instead of scaling the rendered unit into a column. */
export class HangarView {
  private readonly viewport: HTMLElement
  private readonly tip: HTMLElement
  private readonly loading: HTMLElement
  private yaw = 0
  private x = 0
  private y = 0
  private drag?: {start: number, top: number, yaw: number, id: number}
  private turn = 0
  private last = 0
  private kind: 'normal' | 'cinema' | 'classic' = 'normal'
  private failed = false
  private finish!: () => void
  readonly ready = new Promise<void>(resolve=>{this.finish=resolve})
  private toastTimer = 0
  private requestedRace?: string
  private loadTimer = 0
  private room = {x:0,y:0,width:.42,height:1}

  constructor(private readonly root:HTMLElement, private readonly signal:AbortSignal,
              private readonly playSound: UIPageContext['services']['playSound']) {
    this.viewport=root.querySelector<HTMLElement>('.versus-hero-viewport')!
    this.tip=root.querySelector<HTMLElement>('.vs-photo-tip')!
    this.loading=root.querySelector<HTMLElement>('.vs-stage-note')!
    const opts={signal}
    this.viewport.addEventListener('pointerdown',e=>{
      if(!e.isPrimary||e.button!==0||(e.target as Element).closest('button,.vs-unit-dock'))return
      this.drag={start:e.clientX,top:e.clientY,id:e.pointerId,yaw:this.turn}
      this.viewport.setPointerCapture(e.pointerId)
      this.viewport.dataset.dragging='true'
      e.preventDefault()
    },opts)
    this.viewport.addEventListener('pointermove',e=>{
      const r=this.viewport.getBoundingClientRect()
      this.x=Math.max(-1,Math.min(1,2*(e.clientX-r.left)/Math.max(1,r.width)-1))
      this.y=Math.max(-1,Math.min(1,1-2*(e.clientY-r.top)/Math.max(1,r.height)))
      if(e.pointerId===this.drag?.id) {
        this.turn=this.drag.yaw+(e.clientX-this.drag.start)*.012
        if(this.kind!=='classic')this.turn=Math.max(-1.6,Math.min(1.6,this.turn))
      }
    },opts)
    this.viewport.addEventListener('pointerleave',()=>{if(!this.drag)this.x=this.y=0},opts)
    const release=(e:PointerEvent)=>{
      if(e.pointerId!==this.drag?.id)return
      const tap=e.type==='pointerup' && Math.hypot(this.drag.start-e.clientX,this.drag.top-e.clientY)<6
      this.drag=undefined
      delete this.viewport.dataset.dragging
      if(tap&&this.expanded)this.setView('normal')
    }
    this.viewport.addEventListener('pointerup',release,opts)
    this.viewport.addEventListener('lostpointercapture',release,opts)
    this.viewport.addEventListener('pointercancel',release,opts)
    const observer=new ResizeObserver(()=>this.resize())
    observer.observe(this.viewport)
    root.querySelector('.vs-hall')?.addEventListener('scroll',()=>this.resize(),{signal,passive:true})
    signal.addEventListener('abort',()=>{
      observer.disconnect()
      window.clearTimeout(this.toastTimer)
      window.clearTimeout(this.loadTimer)
      this.finish()
    },{once:true})
  }

  private loaded=(error?:unknown)=>{
    if(this.signal.aborted)return
    window.clearTimeout(this.loadTimer)
    this.failed=!!error
    if(error){
      console.error('对战整备场景载入失败',error)
      this.loading.textContent='整备场景未载入，已切回双单位机库'
    }
    this.loading.hidden=!error
    this.finish()
  }
  get expanded(){return this.kind!=='normal'}
  setView(kind:'normal'|'cinema'|'classic'){
    if (this.kind !== kind) this.playSound(kind === 'normal' ? 'close' : 'popup')
    this.kind=kind
    this.turn=this.yaw=0
    this.root.classList.toggle('vs-fullview',this.expanded)
    this.root.classList.toggle('vs-classic-mode',kind==='classic')
    this.root.querySelectorAll<HTMLElement>('.shell-header,.vs-unit-dock,.vs-race-switch,.vs-instruments').forEach(el=>{
      el.inert=this.expanded
    })
    this.tip.hidden=!this.expanded
    this.tip.textContent=kind==='classic'?'双单位机库 · 拖动旋转，轻点返回':'轻点画面或按 H 返回'
    window.clearTimeout(this.toastTimer)
    this.toastTimer=window.setTimeout(()=>{this.tip.hidden=true},2900)
    this.resize()
  }
  resetSelection(){
    if(this.drag){
      const {id}=this.drag
      this.drag=undefined
      delete this.viewport.dataset.dragging
      if(this.viewport.hasPointerCapture(id))this.viewport.releasePointerCapture(id)
    }
    this.turn=this.yaw=0
    if(this.failed){
      this.failed=false
      this.loading.textContent='正在载入整备场景…'
    }
  }
  resize(){
    const rect=this.viewport.getBoundingClientRect()
    const w=Math.max(1,window.innerWidth),h=Math.max(1,window.innerHeight)
    if(rect.width&&rect.height){
      this.room={x:rect.left/w,y:rect.top/h,width:rect.width/w,height:rect.height/h}
    }
  }
  draw(ctx:UIPageContext,now:number,launch:boolean){
    if(this.signal.aborted||document.hidden)return
    const dt=Math.min(.08,Math.max(0,(now-this.last)/1000))
    this.last=now
    if(!this.drag&&this.kind!=='classic')this.turn*=Math.exp(-dt*3.7)
    this.yaw=this.turn
    const {playerRace,skinMode,scenario}=ctx.state
    const legacy=this.kind==='classic'||this.failed
    if(this.requestedRace!==playerRace){
      window.clearTimeout(this.loadTimer)
      if(this.requestedRace&&!legacy){
        this.loadTimer=window.setTimeout(()=>{this.loading.hidden=false},200)
      }
      this.requestedRace=playerRace
    }
    if(!ctx.services.drawLobbyHangar){this.loaded(new Error('缺少机库渲染接口'));return}
    ctx.services.drawLobbyHangar({
      playerRace,skinMode,scenario,now,yaw:this.yaw,pointerX:this.x,pointerY:this.y,
      room:legacy?undefined:{
        ...this.room, cinema:this.kind==='cinema', launch,
        signal:this.signal, onReady:this.loaded,
      },
    })
  }
}
