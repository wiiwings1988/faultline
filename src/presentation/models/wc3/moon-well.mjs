// PLACEHOLDER_WC3. The bowl belongs to emow; the two water surfaces and
// their paired KMTF sheets belong to Ambt.Effectart, not to the building.
import * as T from 'three'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import {normalMap,texture,uniform,uv,vec2} from 'three/tsl'
import {WC3_ABILITIES} from '../../../units/wc3-catalog.ts'
import {wc3MoonWellPack} from './assets.ts'
import {RENDER_ORDER} from '../../render-order.mjs'
import {MoonWellParticles} from './moon-well-particles.mjs'

const height=Number(WC3_ABILITIES.Ambt.levelStats[0].data.D)*.375

// Snapshots already contain the real resource and the current capacity,
// including Well Spring. Never simulate regeneration in the renderer.
export function moonWellFill(e) {
  if (e.started===false || (e.build??1)<1 || !(e.maxEnergy>0)) return 0
  return T.MathUtils.clamp((e.energy??0)/e.maxEnergy,0,1)
}

export function moonWaterFrame(keys,period,time) {
  const ms=(time*1000)%period
  let lo=0,hi=keys.length
  while(hi-lo>1) {
    const mid=(lo+hi)>>1
    if(ms<keys[mid])hi=mid
    else lo=mid
  }
  return lo
}

function geometry(raw) {
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(raw.vertices,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(raw.uv,2))
  geo.setIndex(raw.indices)
  geo.computeVertexNormals()
  geo.computeBoundingSphere()
  return geo
}

async function decode(url) {
  const image=new Image()
  image.src=url
  await image.decode()
  return image
}

function mapFor(image,linear=false) {
  const map=new T.Texture(image)
  if(!linear)map.colorSpace=T.SRGBColorSpace
  map.flipY=false
  map.generateMipmaps=false
  map.minFilter=map.magFilter=T.LinearFilter
  map.needsUpdate=true
  return map
}

// Owned by Wc3ModelFactory. The texture sequence uses a single global MDX
// clock; no uploads, texture swaps or new pipelines occur at a frame change.
export class MoonWellAssets {
  constructor(loader) { this.loader=loader }

  prepare() {
    if(!wc3MoonWellPack || this.disposed)return
    return this.pending ??= this.load().catch(error=>{
      console.warn('月亮井水面资源加载失败，保留建筑与补充效果',error)
    })
  }

  async load() {
    const {default:data}=await this.loader.loadModule(wc3MoonWellPack)
    if(this.disposed)return
    const [water,normal,edge,fx]=await Promise.all([data.diffuse,data.normal,data.edge,data.particles.url].map(decode))
    if(this.disposed)return
    this.keys=data.keys
    this.period=data.period
    this.cols=data.cols
    this.particles=data.particles
    const colorMap=mapFor(water),normalTex=mapFor(normal,true)
    const edgeMap=mapFor(edge),fxMap=mapFor(fx,true)
    this.textures=[colorMap,normalTex,edgeMap,fxMap]
    this.offset=uniform(new T.Vector2())
    const coord=uv().add(this.offset).div(vec2(this.cols,Math.ceil(data.keys.length/this.cols)))
    const waterColor=texture(colorMap,coord)
    const surface=new MeshStandardNodeMaterial({
      roughness:data.roughness,metalness:0,transparent:true,depthWrite:false,
    })
    surface.colorNode=waterColor
    surface.normalNode=normalMap(texture(normalTex,coord),vec2(1,1))
    // Leave a low blue floor on the water even under a dark canopy.
    surface.emissiveNode=waterColor.rgb.mul(.32)
    const edgeLight=new T.MeshBasicMaterial({map:edgeMap,transparent:true,depthWrite:false,
      blending:T.AdditiveBlending,toneMapped:false})
    const glow=new T.MeshBasicMaterial({map:fxMap,vertexColors:true,transparent:true,
      blending:T.AdditiveBlending,side:T.DoubleSide,depthWrite:false,toneMapped:false})
    glow.forceSinglePass=true
    this.water=new T.Mesh(geometry(data.water),surface)
    this.rim=new T.Mesh(geometry(data.rim),edgeLight)
    this.glow=glow
  }

  sample(time) {
    if(this.time===time)return
    this.time=time
    const frame=moonWaterFrame(this.keys,this.period,time)
    this.offset.value.set(frame%this.cols,Math.floor(frame/this.cols))
  }

  dispose() {
    this.disposed=true
    for(const mesh of [this.water,this.rim]){
      mesh?.geometry.dispose()
      mesh?.material.dispose()
    }
    this.glow?.dispose()
    for(const map of this.textures ?? [])map.dispose()
  }
}

export class MoonWell {
  constructor(assets) {
    this.assets=assets
    this.ready=assets.prepare()
    this.releases=[]
    this.serial=0
  }

  mount(rig) {
    if(!this.assets.water)return
    const group=this.group=new T.Group()
    group.name='Ambt · MoonWellTarget'
    group.visible=false
    group.userData.skipRemains=true
    const water=this.water=this.assets.water.clone(false)
    const rim=this.rim=this.assets.rim.clone(false)
    water.name='water_geo'
    rim.name='Highlight_geo'
    water.receiveShadow=true
    water.renderOrder=RENDER_ORDER.MODEL_TRANSPARENT
    rim.renderOrder=RENDER_ORDER.MODEL_TRANSPARENT+.01
    for(const part of [water,rim]){
      part.raycast=()=>{}
      part.userData.skipRemains=true
      group.add(part)
    }
    this.particles=new MoonWellParticles(group,this.assets)
    rig.add(group)
  }

  replenish(time,life,mana) {
    if(!(life>0 || mana>0))return
    // One burst per confirmed transfer. A refill or a capacity change
    // alone must never play the caster or the recipient effect.
    const events=this.releases
    if(events.length===4)events.shift()
    events.push({time,life,mana,level:this.fill??0,serial:++this.serial})
    this.lastDraw=undefined
  }

  lightAnchor(out) {
    if(!this.group?.visible || !this.water.visible)return false
    this.water.localToWorld(out.set(0,this.water.geometry.attributes.position.getY(0),0))
    return true
  }

  update(e,time,inView=true) {
    if(!this.group)return
    if(e.started===false || (e.build??1)<1) {
      this.group.visible=false
      this.fill=undefined
      this.lastDraw=undefined
      this.releases.length=0
      return
    }
    const goal=moonWellFill(e)
    if(this.fill===undefined || time<this.time || time-this.time>.5) {
      this.fill=this.goal=goal
      if(time<this.time)this.releases.length=0
    } else if(goal!==this.goal) {
      this.from=this.fill
      this.goal=goal
      this.changed=time
    }
    this.time=time
    if(this.fill!==this.goal) {
      const t=T.MathUtils.smoothstep(time-this.changed,0,.22)
      this.fill=t===1 ? this.goal : T.MathUtils.lerp(this.from,this.goal,t)
    }
    this.group.visible=inView
    if(inView && this.lastDraw!==time){
      this.lastDraw=time
      this.draw(time,this.fill,e.id??0,this.releases)
    }
  }

  draw(time,level,id,releases) {
    this.assets.sample(time)
    this.water.visible=this.rim.visible=level>0
    this.water.position.y=this.rim.position.y=level*height
    if(!this.pkbOwned)this.particles.draw(time,level,height,id,releases)
  }

  // The water level, KMTF animation and rim are independent of the two
  // particle graphs. Missing graphs retain their own fallback cards only.
  usePkb(time,id,pond,burst) {
    if(!this.group || !(pond || burst || this.pkbOwned))return
    this.pkbOwned=pond || burst
    const level=pond?0:this.fill??0
    if(!level && (burst || !this.releases.length))this.particles.mesh.visible=false
    else this.particles.draw(time,level,height,id,burst?[]:this.releases)
  }

  get lift(){return height}

  warmup() {
    if(!this.group)return
    // Include the same geometry and materials even though the prewarm
    // snapshot is still under construction. Do not enqueue a game event.
    this.group.visible=true
    this.draw(.21,1,0,[{time:0,level:1,life:1,mana:1}])
  }

  dispose() {
    this.group?.removeFromParent()
    this.particles?.dispose()
    this.releases.length=0
    this.group=undefined
    this.particles=undefined
  }
}
