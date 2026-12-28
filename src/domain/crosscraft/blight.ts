import {WC3_ABILITIES, WC3_DEPENDENCIES, isWc3Kind} from '../../units/wc3-catalog.ts'
import {hashMix} from '../../units/det-math.ts'
import {BLIGHT_CELL, HZ, blightRadius, coastalWalkable, hasRelief, mapSize, stormRegion, type BlightSnapshot, type MapId, type Pos} from '../shared.ts'
import type {Actor} from '../actor.ts'

interface BlightHost {
  readonly actors: readonly Actor[]
  readonly blightZones: readonly (Pos & {r:number,until:number})[]
  readonly tick: number
  readonly cheats: {mapRevealed?:boolean}
  sees(team:number,at:Pos):boolean
}

const step = WC3_ABILITIES.Abgs.levelStats[0]
const amount = Number(step.data.A)*.375
const pulse = step.durationSec*HZ
type Emitter = Pos & {seed:number, reach:number, maximum:number, team:number}
type Memory = {known:Set<number>, revision:number, checked:number, version:number, snapshot?:BlightSnapshot}

/** Blight is painted into terrain, not derived from an enemy building list on the
 * client. Living sources maintain their own footprint. A dispel or a completed
 * cleansing building can remove unmaintained soil, including a skull patch. */
export class BlightField {
  private readonly map:MapId
  private readonly cols:number
  private readonly rows:number
  private readonly spread = new Map<number,Emitter>()
  private readonly cells = new Map<number,number>()
  private readonly viewers = new Map<number,Memory>()
  private readonly paintedSkulls = new WeakSet<Pos>()
  private readonly cleansing = new Set<number>()
  private revision = 0
  private checksum = 0
  initialized = false

  constructor(map:MapId) {
    this.map=map
    const {width,height}=mapSize(map)
    this.cols=Math.ceil(width/BLIGHT_CELL)
    this.rows=Math.ceil(height/BLIGHT_CELL)
  }

  hasBlightAt(x:number,y:number):boolean {
    const cx=Math.floor(x/BLIGHT_CELL),cy=Math.floor(y/BLIGHT_CELL)
    return cx>=0 && cy>=0 && cx<this.cols && cy<this.rows && this.cells.has(cx+cy*this.cols)
  }

  private stamp(p:Pos,r:number,clear:boolean,team=-1) {
    if (clear && !this.cells.size) return
    const land=hasRelief(this.map) ? stormRegion(this.map) : undefined
    const minX=Math.max(0,Math.floor((p.x-r)/BLIGHT_CELL))
    const maxX=Math.min(this.cols-1,Math.floor((p.x+r)/BLIGHT_CELL))
    const minY=Math.max(0,Math.floor((p.y-r)/BLIGHT_CELL))
    const maxY=Math.min(this.rows-1,Math.floor((p.y+r)/BLIGHT_CELL))
    let changed=false
    for (let row=minY;row<=maxY;row++) for(let col=minX;col<=maxX;col++) {
      const x=(col+.5)*BLIGHT_CELL,y=(row+.5)*BLIGHT_CELL
      if ((p.x-x)**2+(p.y-y)**2>r*r) continue
      const index=col+row*this.cols
      if (clear) {
        if (!this.cells.has(index) || this.protectedAt(x,y)) continue
        this.cells.delete(index)
      } else {
        const previous=this.cells.get(index)
        const owners=(previous ?? 0) | (team<0 ? 0 : 1<<team)
        if (previous===owners) continue
        if (land && land.heightAt(x,y) <= land.fieldAt(x,y).water+2) continue
        if (this.map==='coastal' && !coastalWalkable({x,y},0)) continue
        this.cells.set(index,owners)
        if (previous!==undefined) { changed=true; continue }
      }
      changed=true
      this.checksum ^= hashMix(427,index)
    }
    if (changed) this.revision++
  }

  private protectedAt(x:number,y:number) {
    for(const s of this.spread.values()) {
      if ((s.x-x)**2+(s.y-y)**2<=s.reach**2) return true
    }
    return false
  }

  seedHauntedOpening(at:Pos,team:number) {
    // Opening blight also covers the work site on the town-facing side.
    if (!this.initialized) this.stamp(at,768*.375,false,team)
  }

  dispel(at:Pos,radius:number) { this.stamp(at,radius,true) }

  step(w:BlightHost) {
    const seen = new Set<number>()
    for (const a of w.actors) {
      if (!a.ready || !isWc3Kind(a.kind)) continue
      const maximum=blightRadius(a)
      if (!maximum) continue
      seen.add(a.id)
      let source=this.spread.get(a.id)
      if (!source || source.maximum!==maximum || source.team!==a.team || source.x!==a.x || source.y!==a.y) {
        source={x:a.x,y:a.y,team:a.team,maximum,seed:w.tick,reach:0}
        this.spread.set(a.id,source)
      }
      if (source.reach===maximum) continue
      const reach=!this.initialized ? maximum : Math.min(maximum,(1+Math.floor((w.tick-source.seed)/pulse))*amount)
      if (reach<=source.reach) continue
      source.reach=reach
      this.stamp(a,reach,false,a.team)
    }
    for (const id of this.spread.keys()) if (!seen.has(id)) this.spread.delete(id)
    // Ablp is a one-time placement. Expiry of the animation source does not
    // repaint a dispelled patch or delete ground covered by a later structure.
    for (const zone of w.blightZones) if (zone.until>w.tick && !this.paintedSkulls.has(zone)) {
      this.paintedSkulls.add(zone)
      this.stamp(zone,zone.r,false)
    }
    for (const a of w.actors) {
      if (!a.ready || a.uprooted || this.cleansing.has(a.id) || !isWc3Kind(a.kind)) continue
      const ids=WC3_DEPENDENCIES[a.kind].abilities
      const id=ids.includes('Abdl')?'Abdl':ids.includes('Abds')?'Abds':undefined
      if (!id) continue
      this.cleansing.add(a.id)
      this.dispel(a,WC3_ABILITIES[id].levelStats[0].area*.375)
    }
    this.initialized=true
  }

  snapshot(w:BlightHost,team:number):BlightSnapshot|undefined {
    let view=this.viewers.get(team)
    if (!view) {
      if (!this.cells.size) return
      view={known:new Set(),revision:0,checked:-HZ,version:-1}
      this.viewers.set(team,view)
    }
    if (view.version===this.revision && w.tick-view.checked<4) return view.snapshot
    view.version=this.revision
    view.checked=w.tick
    const reveal=team===0 && w.cheats.mapRevealed
    const seen=(i:number)=>reveal || w.sees(team,{x:(i%this.cols+.5)*BLIGHT_CELL,y:(Math.floor(i/this.cols)+.5)*BLIGHT_CELL})
    let changed=false
    for (const [i,owners] of this.cells) {
      if (view.known.has(i)) continue
      if ((owners & (1<<team)) || seen(i)) {view.known.add(i); changed=true}
    }
    for (const i of view.known) if (!this.cells.has(i) && seen(i)) {view.known.delete(i); changed=true}
    if (changed) {
      const runs:number[]=[]
      let prev=-2
      for (const i of [...view.known].sort((a,b)=>a-b)) {
        if (prev+1===i && i%this.cols!==0) runs[runs.length-1]++
        else runs.push(i,1)
        prev=i
      }
      view.snapshot={cols:this.cols,rows:this.rows,revision:++view.revision,runs}
    }
    return view.snapshot
  }

  stateHash(h:number) {
    h=hashMix(hashMix(h,this.checksum),this.cells.size)
    for (const [id,s] of this.spread) h=hashMix(hashMix(h,id),s.reach)
    return h
  }
}
