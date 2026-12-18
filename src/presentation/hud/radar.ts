import {D, mapSize, mapLayout, coastalWalkable, stormRegion,hasRelief,sightRadius, type Pos, type MapId,type MapLayout} from '../../domain/shared.ts'
import type {HudView} from '../../application/contracts.ts'

export type MapInput = (position: Pos, right: boolean, append: boolean) => void

/** A static relief chart from public terrain only. Exploration and actors
 * are drawn separately on every frame and are never baked into this layer. */
function ridgeChart(map:'storm'|'local') {
  const {width,height}=mapSize(map),step=16
  const {fieldAt}=stormRegion(map)
  const canvas=document.createElement('canvas')
  canvas.width=width/step
  canvas.height=height/step
  const ctx=canvas.getContext('2d')!,image=ctx.createImageData(canvas.width,canvas.height)
  const north=new Float32Array(canvas.width)
  for(let z=0;z<canvas.height;z++){
    let west=0
    for(let x=0;x<canvas.width;x++){
      const p=fieldAt(x*step,z*step)
      const light=Math.max(-16,Math.min(18,(p.bed*2-west-north[x])*.55))
      west=north[x]=p.bed
      const k=(z*canvas.width+x)*4
      const colour=p.bed<=p.water ? [9,51,71]
        : !p.walk ? [29,34,40]
        : p.ramp ? [144,112,63]
        : p.bed>44 ? [86,106,101]
        : [49-12*p.grass,64+5*p.grass,56-6*p.grass]
      image.data[k]=colour[0]+light
      image.data[k+1]=colour[1]+light
      image.data[k+2]=colour[2]+light
      image.data[k+3]=255
    }
  }
  ctx.putImageData(image,0,0)
  return canvas
}

/** A chart of the snapshot, not another simulation. It never retains enemy actors. */
export class Radar {
  private canvas: HTMLCanvasElement
  private ink: CanvasRenderingContext2D
  private history = document.createElement('canvas')
  private tick = -1
  private last = ''
  private dragging = false
  private map:MapId='training'
  private water?:HTMLCanvasElement
  private ridge?:HTMLCanvasElement
  private layout?:MapLayout

  constructor(canvas: HTMLCanvasElement, input: MapInput, onJumpClick?: () => void) {
    this.canvas = canvas
    const {width:W,height:H}=mapSize()
    this.history.width = canvas.width = W / 5
    this.history.height = canvas.height = Math.round(H / 5)
    this.ink = this.context(canvas)
    const send = (e: PointerEvent) => {
      const {width:W,height:H}=mapSize(this.map)
      const bounds = canvas.getBoundingClientRect()
      const x = Math.max(0, Math.min(W, (e.clientX - bounds.left) * W / bounds.width))
      const y = Math.max(0, Math.min(H, (e.clientY - bounds.top) * H / bounds.height))
      input({x,y}, e.button === 2, e.shiftKey)
    }
    canvas.onpointerdown = e => {
      if (e.button !== 0 && e.button !== 2) return
      e.preventDefault()
      this.dragging = e.button === 0
      if (this.dragging) {
        canvas.setPointerCapture(e.pointerId)
        onJumpClick?.()
      }
      send(e)
    }
    canvas.onpointermove = e => { if (this.dragging) send(e) }
    canvas.onlostpointercapture = canvas.onpointerup = canvas.onpointercancel = () => { this.dragging = false }
  }

  private context(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
    const {width:W,height:H}=mapSize(this.map)
    const c = canvas.getContext('2d')!
    c.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0)
    return c
  }

  render({frame, view, selection, alarm}: HudView): void {
    const map=frame.map??'training',layout=mapLayout(map)
    const {width:W,height:H}=mapSize(map),storm=hasRelief(map)
    const key = [map,frame.tick,view.x,view.y,view.w,view.h,alarm?.x,alarm?.y,...selection.map(e => e.id)].join()
    if (this.last === key&&this.layout===layout) return
    this.last = key
    if(this.map!==map||this.layout!==layout) {
      this.layout=layout
      this.ridge=undefined
      this.map=map
      this.tick=-1
      const scale=storm?16:5
      this.history.width=this.canvas.width=Math.round(W/scale)
      this.history.height=this.canvas.height=Math.round(H/scale)
      this.ink=this.context(this.canvas)
    }
    const c = this.ink
    const history = this.context(this.history)
    if (frame.tick < this.tick) history.clearRect(0,0,W,H)
    c.fillStyle = '#0a1617'
    c.fillRect(0,0,W,H)
    c.drawImage(this.history,0,0,W,H)
    c.fillStyle = '#355052'
    history.fillStyle = '#1d3034'
    for (const e of frame.entities) {
      if (e.team !== 0) continue
      const sight = sightRadius(e)
      const circle = new Path2D()
      circle.arc(e.x,e.y,sight,0,2*Math.PI)
      c.fill(circle)
      if (this.tick !== frame.tick) history.fill(circle)
    }
    this.tick = frame.tick
    if(storm){
      this.ridge??=ridgeChart(map)
      c.save()
      c.globalCompositeOperation='lighter'
      c.globalAlpha=.78
      c.drawImage(this.ridge,0,0,W,H)
      c.restore()
    }
    const grid=storm?1024:256
    c.strokeStyle = '#92b9a92b'
    c.lineWidth = storm?18:5
    c.beginPath()
    for (let x = 0; x < W; x += grid) { c.moveTo(x,0); c.lineTo(x,H) }
    for (let y = 0; y < H; y += grid) { c.moveTo(0,y); c.lineTo(W,y) }
    c.stroke()
    if(map==='coastal'){
      if(!this.water){
        this.water=document.createElement('canvas');this.water.width=this.canvas.width;this.water.height=this.canvas.height
        const chart=this.context(this.water);chart.fillStyle='#123344'
        for(let y=0;y<H;y+=16)for(let x=0;x<W;x+=16)if(!coastalWalkable({x:x+8,y:y+8}))chart.fillRect(x,y,17,17)
      }
      c.drawImage(this.water,0,0,W,H)
    }
    c.fillStyle = '#526365a0'
    for (const r of layout.rocks) {
      c.beginPath()
      c.arc(r.x,r.y,r.r,0,2*Math.PI)
      c.fill()
    }
    for (const e of frame.entities) {
      const isTown = e.kind === 'hq' || e.kind === 'sc2_command_center' || e.kind === 'sc2_orbital_command' || e.kind === 'sc2_planetary_fortress'
      const isRes = e.kind === 'ore' || e.kind === 'sc2_mineral' || e.kind === 'sc2_geyser'
      const size = (isTown ? 86 : D[e.kind].building ? 52 : 36)*(storm?(isRes?1.6:2.6):1)
      c.fillStyle = e.kind === 'sc2_geyser' ? '#48e582' : e.team === 2 ? '#52d9f7' : e.team === 1 ? '#ff5f4c'
        : selection.some(s => s.id === e.id) ? '#fff9d4' : '#87acff'
      c.fillRect(e.x-size/2,e.y-size/2,size,size)
    }
    if (frame.sweeps) {
      c.strokeStyle = '#52f2c4'
      c.lineWidth = 10 * (storm ? 2.2 : 1)
      for (const s of frame.sweeps) {
        if (s.team !== 0) continue
        c.beginPath()
        c.arc(s.x, s.y, s.r, 0, Math.PI * 2)
        c.stroke()
      }
    }
    const marker=storm?2.3:1
    c.lineWidth = 16*marker
    const starts=layout.starts.length?layout.starts:layout.homes.map((home,team)=>({...home,team}))
    starts.forEach(home => {
      c.save()
      c.translate(home.x,home.y)
      c.rotate(Math.PI/4)
      c.strokeStyle = home.team === 0 ? '#84aef7' : '#f27162'
      c.strokeRect(-71*marker,-71*marker,142*marker,142*marker)
      c.restore()
    })
    if (alarm) {
      c.strokeStyle = '#ff6935'
      c.beginPath()
      c.arc(alarm.x,alarm.y,95*marker,0,Math.PI*2)
      c.stroke()
    }
    c.lineWidth = storm?38:12
    c.strokeStyle = '#ffdf9b'
    const inset=storm?32:8
    const x = Math.max(inset,view.x), y = Math.max(inset,view.y)
    c.strokeRect(x,y,Math.min(W-inset,view.x+view.w)-x,Math.min(H-inset,view.y+view.h)-y)
  }
}
