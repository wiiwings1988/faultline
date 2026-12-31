// PLACEHOLDER_WC3. Use only the viewer's current work links and the live
// animation clock. FX cannot start a job, reserve a mine or credit a player.
import * as T from 'three'
import {HZ} from '../../domain/shared.ts'
import {isWc3Race} from '../../units/wc3-catalog.ts'
import {wc3WorkerFxPack} from '../models/wc3/assets.ts'
import {getObjectWorldMatrix,getInverseObjectWorldMatrix} from '../models/wc3/pose-cache.mjs'
import {impactSurface} from '../models/wc3/surface.mjs'
import {WorkerBatch} from './wc3-worker-batch.mjs'

const hands=new Set(['wc3_hpea','wc3_hmil','wc3_opeo','wc3_ugho','wc3_uaco','wc3_ewsp'])
const stock=e=>!e.ugcModel && !e.heroView?.polymorph && e.started!==false && !(e.hp<=0)
const needed=e=>stock(e) && (hands.has(e.kind) || e.kind==='wc3_usap' || e.kind==='wc3_hlum' ||
  e.kind==='wc3_egol' || e.kind==='wc3_ugol' || e.resource?.appearance==='goldMine')
const localArt=frame=>frame?.rules && !frame.campaign?.missionId?.startsWith('wc3_ugc:')
const offscreen=(p,b)=>b && (p.x<b.x-130 || p.x>b.x+b.w+130 || p.z<b.y-130 || p.z>b.y+b.h+130)
const sockets=new WeakMap()
const point=new T.Vector3(),tip=new T.Vector3(),mote=new T.Vector3()
const railA=new T.Vector3(),railB=new T.Vector3()
const up=new T.Vector3(0,1,0)

function socket(rig,key) {
  if (!key) return rig
  let cache=sockets.get(rig)
  if (!cache) sockets.set(rig,cache=new Map())
  if (!cache.has(key)) cache.set(key,rig.getObjectByName(T.PropertyBinding.sanitizeNodeName(key)))
  return cache.get(key)
}

function pivot(body,binding) {
  if (binding.clips.length && !binding.clips.includes(body.active?.name)) return
  const node=socket(body.rig,binding.bone)
  if (node) return point.fromArray(binding.local).applyMatrix4(getObjectWorldMatrix(node))
}

function channelWisp(light,mine,node,offset,time) {
  const keys=offset.frames, ms=time*1000%keys[keys.length-1][0]
  let lo=0,hi=keys.length-1
  while (hi-lo>1) {
    const mid=(hi+lo)>>1
    if (keys[mid][0]<=ms)lo=mid
    else hi=mid
  }
  const a=keys[lo],b=keys[hi]
  point.fromArray(a,1).lerp(tip.fromArray(b,1),(ms-a[0])/(b[0]-a[0]))
  light.position.fromArray(offset.at).add(point)
    .applyMatrix4(getObjectWorldMatrix(node)).applyMatrix4(getInverseObjectWorldMatrix(mine.root))
}

export class Wc3WorkerEffects {
  active=new Set()
  receipts=new Map()
  contacts=new Map()

  constructor(scene,loader) {
    this.scene=scene
    this.loader=loader
  }

  request() {
    if (!wc3WorkerFxPack || !this.loader || this.disposed) return
    return this.pending ??= this.load().catch(error=>{
      console.warn('工人特效图集加载失败，保留模型和作业动作',error)
    })
  }

  async load() {
    const {default:data}=await this.loader.loadModule(wc3WorkerFxPack)
    if (this.disposed) return
    const image=new Image()
    image.src=data.url
    await image.decode()
    if (this.disposed) return
    const map=this.map=new T.Texture(image)
    map.flipY=false
    map.generateMipmaps=false
    map.minFilter=map.magFilter=T.LinearFilter
    map.needsUpdate=true
    this.glow=new WorkerBatch(this.scene,data,map,true)
    this.debris=new WorkerBatch(this.scene,data,map,false)
    this.data=data
  }

  async prepare(frame,holder,upload) {
    if (!localArt(frame) || !(isWc3Race(frame.playerRace) || isWc3Race(frame.aiRace) ||
        frame.players?.some(p=>isWc3Race(p.race)) || frame.entities?.some(needed))) return
    await this.request()
    if (!this.data || this.warmed || this.disposed) return
    upload(this.map)
    this.glow.warm(holder)
    this.debris.warm(holder)
    this.warmed=true
  }

  sync(frame) {
    if (!localArt(frame) || this.disposed) {
      this.reset()
      return
    }
    if (this.tick>frame.tick) this.reset()
    this.tick=frame.tick
    this.active.clear()
    for (const e of frame.entities) {
      if (!needed(e)) continue
      if (!this.pending) this.request()
      if (hands.has(e.kind)) {
        if (!e.moving && e.work?.target!=null) this.active.add(e.id)
      } else if ((e.build??1)>=1 && !e.morphTarget) {
        if (e.sacrificing || (e.activeWorkers ?? e.workers) || e.kind==='wc3_hlum') this.active.add(e.id)
      }
    }
    for (const id of this.contacts.keys()) if (!this.active.has(id)) this.contacts.delete(id)
    for (const [id,when] of this.receipts) if (frame.tick-when>HZ*.45) this.receipts.delete(id)
    // Ordinary unloading changes the worker's actual cargo geoset. The
    // GoldCredit model belongs to BountyArt, never to a gather operation.
    for (const f of frame.fx??[]) {
      if (f.type==='delivery' && f.inPlace && hands.has(f.sourceKind) && this.active.has(f.shooterId)) {
        this.receipts.set(f.shooterId,f.tick??frame.tick)
      } else if (f.type==='mine' && f.style==='wc_gold' && this.active.has(f.targetId)) {
        this.receipts.set(f.targetId,f.tick??frame.tick)
      }
    }
  }

  draw(actors,forest,time,bounds,heightAt) {
    if (!this.data || this.disposed) return
    for (const id of this.active) {
      const a=actors.get(id)
      if (!a || !stock(a.e) || !a.body?.rig || a.body.dead || !a.body.root.visible ||
          offscreen(a.base.position,bounds)) continue
      const {e,body}=a
      const phase=time+id*.37
      const elapsed=time-this.receipts.get(id)/HZ
      const pulse=elapsed>=0 && elapsed<.4 ? Math.sin(elapsed*Math.PI/.4) : 0
      if (!hands.has(e.kind)) {
        this.site(a,phase,pulse)
        continue
      }
      const link=e.work
      if (e.moving || link?.target==null) continue
      const target=actors.get(link.target)
      const tree=!target && link.action==='harvest' && forest.at(link.target)
      if (!tree && (!target || !stock(target.e))) continue
      if (body.kind==='wc3_uaco') this.acolyte(a,phase,pulse,heightAt)
      else if (body.kind==='wc3_ewsp') this.wisp(a,tree,time,phase,pulse,heightAt)
      else this.strike(a,target,time)
    }
    this.glow.finish()
    this.debris.finish()
  }

  acolyte({body,e,base},phase,pulse,heightAt) {
    const fx=this.data.points.uaco, light=this.glow
    const k=.67+.13*Math.sin(phase*6)+pulse*.33
    for (const key of ['Acolyte_Cast1','Acolyte_Cast']) {
      if (body.pkbActive?.has(key)) continue
      const p=pivot(body,fx[key])
      if (p) light.sprite('hand',p,28,28,0x6effa2,k)
    }
    const p=pivot(body,fx.Acolyte_CastRune)
    if (!p) return
    const [width,,depth]=this.data.circle
    // Abgm.Effectart is a distinct ground mesh, not a CORN particle.
    if (e.work.action==='harvest' && e.boundSlot!=null) {
      light.ground('mine',base.position,width,depth,0x90ffcf,.74,0,heightAt)
    }
    if (body.pkbActive?.has('Acolyte_CastRune')) return
    light.ground('rune',p,34,34,0x5ae9a9,.52,phase*.4,heightAt)
    tip.copy(p).addScaledVector(up,37)
    light.strip('beam',tip,p,38,0x64f9a4,k*.55)
  }

  wisp({body,e},tree,time,phase,pulse,heightAt) {
    const fx=this.data.points.ewsp
    const p=pivot(body,tree ? fx.Wisp_Working : fx.Wisp1)
    if (!p) return
    // The base wisp already owns an aura. Add only the work emitters.
    if (!body.pkbActive?.has(tree?'Wisp_Working':'Wisp1')) {
      if (tree) p.y+=body.wisp.root.position.y
      const size=23+(phase%1)*23
      this.glow.sprite(tree?'spiral':'ring',p,size,size,0x81ffb8,1-phase%1,phase*2)
      this.glow.sprite(tree?'glow':'lit',p,25,25,0x91ffbe,.63+pulse*.45)
    }
    if (!tree) return
    const y=heightAt?.(tree.x,tree.y)??0
    const angle=time*1.94+e.id*2.39996
    // Awha.Targetart is bound to the tree origin. Each RIBB track has
    // its own pivot, width, lifetime, opacity and sampling rate.
    for (const r of this.data.ribbons) {
      const [x,h,z]=r.at
      const count=Math.round(r.rate*r.life)
      for (let i=0;i<=count;i++) {
        const u=i/count, a=angle-u*r.life*1.94
        const c=Math.cos(a),s=Math.sin(a)
        railB.set(tree.x+x*c-z*s,y+h,tree.y+x*s+z*c)
        if (i) this.glow.strip('ribbon',railA,railB,r.width,r.color,r.alpha,(i-1)/count,u)
        railA.copy(railB)
      }
    }
  }

  strike({body,e,base},target,time) {
    const {action,resource,target:id}=e.work
    const chop=body.action==='attack lumber'
    if (!(chop || body.action?.startsWith('stand work'))) return
    const code=body.spec.rawcode
    const contact=chop ? this.data.chop[code] : this.data.contacts[code]?.[body.active?.name]
    if (contact==null || !body.anim) return
    // A real SNDXAREP frame, not a periodic timer based on the order's age.
    // Freeze the strike in world space as the hand recoils.
    let hit=this.contacts.get(e.id)
    if (!hit || hit.action!==action || hit.target!==id) {
      hit={action,target:id,point:new T.Vector3(),time:-Infinity,previous:-1}
      this.contacts.set(e.id,hit)
    }
    const now=body.anim.time
    const wrapped=hit.previous>now
    const tail=wrapped && hit.previous<contact && now<contact
    if (tail || (now>=contact && (hit.previous<contact || wrapped))) {
      hit.time=time-(now-contact+(tail ? body.active.duration : 0))
      const node=body.sockets.weapon ?? body.sockets.right
      if (node) hit.point.setFromMatrixPosition(getObjectWorldMatrix(node))
      else hit.point.copy(base.position)
      if (hit.point.y<=base.position.y+2) hit.point.y=base.position.y+10
    }
    hit.previous=now
    const age=time-hit.time
    if (age<0 || age>.36) return
    const harvest=action==='harvest'
    const material=target?.wcKind ? target.body.spec : undefined
    const wood=harvest ? resource==='lumber' : impactSurface(material,target?.e.kind)==='wood'
    const tint=wood ? 0xffbe67 : resource==='mineral' ? 0x9ceeff : resource==='gas' ? 0x85ffc1 : 0xffdf95
    this.chips(hit.point,age,wood,tint,e.id)
  }

  chips(p,age,wood,tint,seed) {
    const t=age/.36
    this.glow.sprite('cross',p,22,22,tint,Math.max(0,1-t*4),seed+age)
    for (let i=0;i<4;i++) {
      const phi=seed*1.7+i*2.4,r=(8+3*i)*t
      mote.set(p.x+r*Math.cos(phi),p.y+(23+i*6)*t-43*t*t,p.z+r*Math.sin(phi))
      if (wood || !i) this.debris.sprite(wood?'wood':'metal',mote,8,8,0xffffff,1-t,phi+t*5,i)
      else this.glow.sprite('lit',mote,4,8,tint,1-t,phi)
    }
    mote.copy(p).addScaledVector(up,7*t)
    this.debris.sprite('dust',mote,13+t*10,12+t*10,tint,.38*(1-t),seed,seed%4)
  }

  site({body,e},phase,pulse) {
    const light=this.glow,fx=this.data.points
    const k=.63+.13*Math.sin(phase*5)+pulse*.32
    if (body.kind==='wc3_ngol' && (e.activeWorkers ?? e.workers)) {
      const mouth=!body.pkbActive?.has('GM_Working') && pivot(body,fx.ngol.GM_Working)
      if (mouth) {
        light.sprite('lit',mouth,38,38,0xffc053,k)
        light.strip('beam',tip.copy(mouth).addScaledVector(up,30),mouth,40,0xffb34e,k)
      }
      const book=!body.pkbActive?.has('ItemBookGlow') && pivot(body,fx.ngol.ItemBookGlow)
      if (book) {
        light.sprite('hand',book,22,22,0xffd45a,k)
        light.sprite('cross',book,34,34,0xffe9a5,k,phase*.65)
      }
    } else if (body.kind==='wc3_ugol' && (e.activeWorkers ?? e.workers)) {
      const crystal=!body.pkbActive?.has('HauntedMine_Glow') && pivot(body,fx.ugol.HauntedMine_Glow)
      if (crystal) light.sprite('glow',crystal,54,54,0x58ffb0,k)
      const crypt=!body.pkbActive?.has('CryptStand') && pivot(body,fx.ugol.CryptStand)
      if (crypt) light.sprite('ember',crypt,52,62,0x55ffa1,.64,0,Math.floor(phase*12)%8)
    } else if (body.mine) {
      // Replace each existing procedural satellite position, never stack
      // another set of five glows over the mine's current occupancy mask.
      for (const [i,light] of body.mine.lights.entries()) {
        if (!light.visible) continue
        const node=socket(body.rig,this.data.wisps[i])
        if (node) channelWisp(light,body.mine,node,this.data.wispOffset,phase+i*.36)
      }
    } else if (body.kind==='wc3_usap' && e.sacrificing) {
      const pool=!body.pkbActive?.has('SacrificialPit_Working') && pivot(body,fx.usap.SacrificialPit_Working)
      if (!pool) return
      light.sprite('lit',pool,50,50,0x87ffc5,k)
      light.strip('beam',tip.copy(pool).addScaledVector(up,59),pool,38,0x60ffb1,k)
      for (let i=0;i<4;i++) {
        const t=(phase*.73+i*.25)%1,a=t*5+i*1.57
        mote.set(pool.x+Math.sin(a)*11,pool.y+t*46,pool.z+Math.cos(a)*11)
        light.sprite('ghost',mote,19,35,0x85ffbe,Math.sin(t*Math.PI)*.7,Math.sin(a)*.3)
      }
    } else if (body.kind==='wc3_hlum' && body.action==='stand work') {
      const saw=!body.pkbActive?.has('Lumber_Saw') && pivot(body,fx.hlum.Lumber_Saw)
      if (saw) this.chips(saw,phase%.36,true,0xffce7b,e.id)
    }
  }

  reset() {
    this.active.clear()
    this.receipts.clear()
    this.contacts.clear()
    this.tick=undefined
    if (this.data) this.glow.mesh.visible=this.debris.mesh.visible=false
  }

  dispose() {
    this.disposed=true
    this.reset()
    this.debris?.dispose()
    this.glow?.dispose()
    this.map?.dispose()
  }
}
