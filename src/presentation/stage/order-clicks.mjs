import * as T from 'three'
import {D,NEUTRAL_TEAM,isAllyOfViewer,viewerTeamOf} from '../../domain/shared.ts'
import {orderClickPacks} from '../order-click-assets.ts'
import {loadSc2ClickArt} from './sc2-click-art.mjs'
import {loadWc3ClickArt} from './wc3-click-art.mjs'
import {safeInitTexture,safeCompile} from './renderer.mjs'
import {fieldSelection} from './field-selection.mjs'

const kinds=['move','attack','patrol']
const maxActive=12
const variant=(kind,target,air)=>kind+(target?':unit':air?':air':':ground')

// A separate pool per local pack. Four Warcraft skins share a single pack.
// All first-use variants are created and posed before any input is required.
function poolFor(art,wc) {
  const idle=new Map()
  try {
    for (const kind of kinds) {
      for (const type of wc ? ['ground','unit'] : ['ground','air','unit']) {
        const target=type==='unit',air=type==='air'
        const item=art.create(kind,target,air)
        idle.set(variant(kind,target,air),[item])
      }
    }
    return {art,wc,idle,selection:fieldSelection(art,wc),warmed:false}
  } catch (error) {
    art.dispose()
    throw error
  }
}

export class OrderClickLayer {
  jobs=new Map()
  pools=new Map()
  active=[]
  disposed=false
  lastSeq=-1
  handledSeq=-1

  constructor(scene,loader,rings) {
    this.scene=scene
    this.loader=loader
    this.rings=rings
  }

  prepare(race) {
    const pack=orderClickPacks[race]
    this.currentPack=pack
    if (this.rings) this.rings.fieldStyle=this.pools.get(pack)?.selection
    if (this.disposed || !pack || !this.loader?.loadModule) return
    if (this.jobs.has(pack)) return this.jobs.get(pack)
    const wc=race.startsWith('wc_')
    const job=this.loader.loadModule(pack).then(async ({default:data})=>{
      if (this.disposed) return
      const art=await (wc ? loadWc3ClickArt(data) : loadSc2ClickArt(data))
      if (this.disposed) {art.dispose();return}
      const pool=poolFor(art,wc)
      this.pools.set(pack,pool)
      if (this.rings && this.currentPack===pack) this.rings.fieldStyle=pool.selection
    }).catch(error=>{
      this.jobs.delete(pack)
      console.warn('普通指令美术加载失败，保留通用点击提示',race,error)
    })
    this.jobs.set(pack,job)
    return job
  }

  async prewarm(renderer,camera,scene,fieldTarget,race) {
    await this.prepare(race)
    const pool=this.pools.get(orderClickPacks[race])
    if (!pool || pool.warmed || this.disposed) return
    const holder=new T.Group()
    const point={x:0,y:0,friendly:true,own:true,neutral:false,flying:false}
    // Keep per-object colour and visibility uniforms on the actual instances.
    // Do not start a live cue or consume a slot while compiling.
    try {
      for (const texture of pool.art.textures) safeInitTexture(renderer,texture)
      if (this.rings?.flatPlane) pool.selection?.warmup(holder,this.rings.flatPlane)
      for (const list of pool.idle.values()) {
        const item=list[0]
        if (!item) continue
        item.show(point,.12,null,18)
        if (!pool.wc) item.show(point,item.duration===.5 ? .2 : .36,null,18)
        item.root.traverse(node=>{
          node.visible=true
          if (node.isMesh) node.frustumCulled=false
        })
        holder.add(item.root)
      }
      await safeCompile(renderer,holder,camera,scene,fieldTarget)
      pool.warmed=true
    } finally {holder.clear()}
  }

  retire(slot) {
    slot.item.root.removeFromParent()
    if (slot.list.length<3) slot.list.push(slot.item)
    else slot.item.dispose()
  }

  start(pool,click,now) {
    const target=click.targetId!=null,air=!pool.wc && !target && click.air
    const list=pool.idle.get(variant(click.kind,target,air))
    // Refresh an existing lock instead of stacking flashes over the same unit.
    if (target) {
      const index=this.active.findIndex(slot=>slot.click.targetId===click.targetId)
      if (index>=0) this.retire(this.active.splice(index,1)[0])
    }
    if (this.active.length>=maxActive) this.retire(this.active.shift())
    const item=list.pop() ?? pool.art.create(click.kind,target,air)
    this.scene.add(item.root)
    this.active.push({item,list,click,born:now,point:{x:click.x,y:click.y}})
  }

  // true tells OrderFeedbackRig not to overlay its generic decal. Make that
  // decision once per input, even if a pack finishes loading during fallback.
  draw(view,ping,poses,race,now,heightAt) {
    const clicks=ping?.orderClicks
    if (clicks?.length && ping.seq>this.lastSeq) {
      const pool=this.pools.get(orderClickPacks[race])
      for (const click of clicks) {
        if (click.seq<=this.lastSeq) continue
        this.lastSeq=click.seq
        if (!pool) {this.prepare(race);continue}
        this.start(pool,click,now)
        this.handledSeq=click.seq
      }
    }
    let write=0
    for (const slot of this.active) {
      const {item,click,point}=slot
      const age=now-slot.born
      if (age<0 || age>=item.duration) {this.retire(slot);continue}
      let radius
      if (click.targetId!=null) {
        // A target ring may only use this frame's visible, interpolated pose.
        const hit=poses.find(e=>e.id===click.targetId)
        if (!hit || hit.hp<=0 || hit.unselectable) {this.retire(slot);continue}
        point.x=hit.x
        point.y=hit.y
        point.friendly=isAllyOfViewer(hit.team,view.frame)
        point.own=hit.team===viewerTeamOf(view.frame)
        point.neutral=hit.team===NEUTRAL_TEAM
        point.flying=!!hit.flying
        radius=this.rings?.selectionRadius(hit,view.selection.some(e=>e.id===hit.id)) ??
          (hit.resource?.radius || D[hit.kind]?.r || 18)*1.22
      }
      item.show(point,age,heightAt,radius)
      this.active[write++]=slot
    }
    this.active.length=write
    return !!clicks && ping.seq===this.handledSeq
  }

  reset() {
    for (const slot of this.active) this.retire(slot)
    this.active.length=0
    this.lastSeq=this.handledSeq=-1
    this.currentPack=undefined
    if (this.rings) this.rings.fieldStyle=undefined
  }

  dispose() {
    this.disposed=true
    this.reset()
    for (const {art,selection} of this.pools.values()) {
      selection?.dispose()
      art.dispose()
    }
    this.pools.clear()
    this.jobs.clear()
  }
}
