import {D, type Entity, type Pos} from '../domain/shared.ts'
import type {ConsoleInput} from './console.ts'
import type {FieldCamera} from './stage/camera.mjs'

type Picking = (p:Pos)=>Entity|undefined
const bindings:Record<string,string> = {
  ' ':'hq',f1:'firebat',f2:'army',f3:'workers',f4:'bay',h:'help',p:'pause',enter:'start',
  j:'alarm',v:'enemy',tab:'speed',b:'production'
}
const point=(e:MouseEvent)=>({x:e.clientX,y:e.clientY})

/** Turns device events into selections, camera gestures or typed orders. */
export class BattlefieldInput {
  private pointer:Pos|null=null
  private drag?:Pos
  private pan?:Pos
  private lastKey=''
  private lastTime=0
  private held=new Set<string>()
  private abort=new AbortController()

  private get port() { return this.desk.port }
  constructor(private arena:HTMLCanvasElement, private desk:ConsoleInput, private camera:FieldCamera,
              private pick:Picking,private marquee:HTMLElement) {
    const options={signal:this.abort.signal}
    arena.addEventListener('contextmenu',e=>e.preventDefault(),options)
    arena.addEventListener('pointerdown',e=>this.down(e),options)
    arena.addEventListener('pointermove',e=>this.move(e),options)
    arena.addEventListener('pointerup',e=>this.up(e),options)
    arena.addEventListener('pointercancel',()=>this.clear(),options)
    arena.addEventListener('pointerleave',()=>{this.pointer=null},options)
    arena.addEventListener('wheel',e=>{
      e.preventDefault()
      if (!this.desk.shelled && !this.port.modal) camera.zoom(point(e),e.deltaY)
    },{...options,passive:false})
    window.addEventListener('keydown',e=>this.key(e),options)
    window.addEventListener('keyup',e=>{
      const key=e.key.toLowerCase()
      this.held.delete(key)
      if (key==='b') this.desk.releaseProduction(e.timeStamp)
    },options)
    window.addEventListener('blur',()=>this.clear(),options)
    document.addEventListener('visibilitychange',()=>{
      if (document.hidden) { this.clear(); this.port.pause() }
    },options)
  }
  get cursor():Pos|null { return this.pointer?this.camera.ground(this.pointer):null }
  dispose() { this.abort.abort() }
  clear() {
    this.desk.releaseProduction()
    this.held.clear()
    this.pointer=null
    this.pan=this.drag=undefined
    this.marquee.hidden=true
  }
  update(dt:number) {
    this.arena.style.cursor=this.pan?'grabbing':this.port.mode?'crosshair':'default'
    if (this.desk.shelled || this.port.modal) { this.clear(); return }
    if (this.drag||this.pan) return
    const rect=this.camera.rect, p=this.pointer, keys=this.held
    const dx=+(keys.has('arrowright')||!!p&&p.x>rect.right-6) - +(keys.has('arrowleft')||!!p&&p.x<rect.left+6)
    const dy=+(keys.has('arrowdown')||!!p&&p.y>rect.bottom-6) - +(keys.has('arrowup')||!!p&&p.y<rect.top+6)
    if (dx||dy) this.camera.pan(dx*dt*680,dy*dt*550)
  }
  private twice(key:string) {
    const now=performance.now(), repeat=key===this.lastKey && now-this.lastTime<380
    this.lastKey=key
    this.lastTime=now
    return repeat
  }
  private down(e:PointerEvent) {
    if (this.desk.shelled||!this.port.ready||this.port.modal) return
    if (this.desk.open && e.button!==1) {
      this.desk.close()
      if (e.button===2)return
    }
    const p=this.pointer=point(e)
    this.arena.setPointerCapture(e.pointerId)
    if (e.button===1) { e.preventDefault(); this.pan=p; return }
    if (e.button===2||this.port.mode) {
      this.port.target(this.camera.ground(p),e.button===2,e.shiftKey,this.pick(p))
      return
    }
    this.drag=p
  }
  private move(e:PointerEvent) {
    const end=this.pointer=point(e)
    if (this.pan) {
      this.camera.pan(this.pan.x-end.x,this.pan.y-end.y)
      this.pan=end
    }
    if (this.drag) {
      const a=this.drag, w=Math.abs(a.x-end.x),h=Math.abs(a.y-end.y)
      this.marquee.hidden=w+h<6
      Object.assign(this.marquee.style,{left:Math.min(end.x,a.x)+'px',top:Math.min(end.y,a.y)+'px',width:w+'px',height:h+'px'})
    }
  }
  private up(e:PointerEvent) {
    this.pan=undefined
    this.marquee.hidden=true
    const start=this.drag,end=point(e)
    this.drag=undefined
    if (!start||this.port.modal) return
    const inside=(a:Pos,b:Pos,item:Entity)=>{
      const p=this.camera.project(item.x,item.y,10)
      return (p.x-a.x)*(p.x-b.x)<=0 && (p.y-a.y)*(p.y-b.y)<=0
    }
    if (Math.hypot(start.x-end.x,start.y-end.y)>6) {
      this.port.box(this.port.frame.entities.filter(item=>inside(start,end,item)),e.shiftKey,e.altKey)
      return
    }
    const hit=this.pick(end)
    if (!hit) { if (!e.shiftKey) this.port.choose([],false); return }
    const {left,top,right,bottom}=this.camera.rect
    const same=this.twice('entity'+hit.id)&&hit.team===0&&!D[hit.kind].building
    const items=same?this.port.frame.entities.filter(item=>item.team===0&&item.kind===hit.kind&&
      inside({x:left,y:top},{x:right,y:bottom},item)):[hit]
    this.port.choose(items,e.shiftKey)
  }
  private key(e:KeyboardEvent) {
    if (this.desk.shelled||e.isComposing||!this.port.ready) return
    const key=e.key.toLowerCase(), digit=/^\d$/.test(key)
    if ((e.ctrlKey||e.metaKey)&&!digit) return
    if (bindings[key]||key.startsWith('arrow')||digit||key==='escape') e.preventDefault()
    if (e.repeat) return
    const use=(id:string)=>this.desk.use(id)
    if (this.port.modal==='end') {
      if (key==='enter') use('restart')
      else if (key==='escape') use('close')
      return
    }
    if (this.port.frame.winner!==null && ['escape','enter','p'].includes(key)) {
      use(key==='enter'?'restart':'score')
      return
    }
    if (this.port.modal) { if (['escape','enter','p','h',' '].includes(key)) use('close'); return }
    if (key==='b') { this.desk.pressProduction(e.timeStamp); return }
    if (key==='escape') { use(this.desk.open?'production':this.port.mode?'clear':'pause'); return }
    if (digit) { this.desk.group(key,e.ctrlKey||e.metaKey,this.twice(key)); return }
    if (key.startsWith('arrow')) { this.held.add(key); return }
    const id=bindings[key]??this.desk.view(null).actions.find(item=>item.key===key.toUpperCase())?.id
    if (id) use(id)
  }
}
