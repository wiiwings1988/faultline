import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {RENDER_ORDER} from '../../render-order.mjs'

function spriteMap() {
  const sheet = document.createElement('canvas')
  sheet.width = sheet.height = 96
  const g = sheet.getContext('2d')
  const fade = g.createRadialGradient(48,48,0,48,48,48)
  fade.addColorStop(0,'#ffffff')
  fade.addColorStop(.11,'#fbffffef')
  fade.addColorStop(.28,'#b4ffefd0')
  fade.addColorStop(.47,'#85dfef58')
  fade.addColorStop(1,'#6cbbff00')
  g.fillStyle = fade
  g.fillRect(0,0,96,96)
  return new T.CanvasTexture(sheet)
}

function mote(root,texture,color,size) {
  const material = new T.SpriteMaterial({map:texture, color, blending:T.AdditiveBlending,
    transparent:true, depthWrite:false, toneMapped:false})
  const spark = new T.Sprite(material)
  spark.scale.setScalar(size)
  spark.renderOrder = RENDER_ORDER.VFX_GLOW
  root.add(spark)
  return spark
}

// Every satellite and trail point is attached to an actual worker. The
// simulation owns occupancy, collection, selection, and release.
export class WispLight {
  root = new T.Group()
  texture = spriteMap()
  wisps = []
  constructor(parent, teamColor) {
    this.aura = mote(this.root,this.texture,teamColor,45)
    this.core = mote(this.root,this.texture,0xecffde,19)
    for (let i=0; i<8; i++) this.wisps.push(mote(this.root,this.texture,i%2 ? 0xb5fff3 : 0xb5cbff,7-i*.4))
    parent.add(this.root)
  }
  update(e, time) {
    const phase = time*3.3 + e.id*2.39996
    const busy = !!e.gathering
    this.root.position.y = (busy ? 23 : 16) + 2*Math.sin(phase)
    this.aura.scale.setScalar((busy ? 52 : 38)+Math.cos(phase*1.76)*4)
    this.core.scale.setScalar((busy ? 22 : 17)+Math.sin(phase*1.7)*3)
    for (let i=0; i<this.wisps.length; i++) {
      const angle = phase-i*.73
      const r = busy ? 8+i*.67 : 6
      this.wisps[i].position.set(Math.sin(angle)*r, Math.cos(angle*1.3)*8, Math.cos(angle)*r)
    }
  }
  enterFoundation(e,time,progress) {
    this.update(e,time)
    const sink = T.MathUtils.smoothstep(progress,0,.72)
    const fade = 1-T.MathUtils.smoothstep(progress,.45,1)
    this.root.position.y *= 1-sink
    this.core.scale.multiplyScalar(1-.68*sink)
    this.aura.scale.multiplyScalar(1+.25*sink)
    this.core.material.opacity = fade
    this.aura.material.opacity = fade
    for (const spark of this.wisps) {
      spark.position.x *= 1+3*sink
      spark.position.z *= 1+3*sink
      spark.position.y = spark.position.y*(1-sink)+2*sink
      spark.material.opacity = fade
    }
  }
  dispose() {
    this.texture.dispose()
    for (const p of this.root.children) p.material.dispose()
    this.root.removeFromParent()
  }
}

// The exported hero rig retains its Dissipate joints but not the soul
// emitter. Carry a small trail up from the body as the last geosets fade.
export class SpiritTrail {
  root = new T.Group()
  texture = spriteMap()

  constructor(parent,undead) {
    for (let i=0;i<8;i++) mote(this.root,this.texture,
      i===0 ? 0xeaffff : undead ? 0x62e5ad : 0x83c9ff, i===0 ? 38 : 13-i)
    parent.add(this.root)
  }

  update(t) {
    const light = T.MathUtils.smoothstep(t,0,.16)*(1-T.MathUtils.smoothstep(t,.63,1))
    this.root.children.forEach((p,i)=>{
      const age = Math.max(0,t-i*.035)
      const angle = age*10+i*.9
      const r = i===0 ? 0 : 2+i*1.5
      p.position.set(Math.cos(angle)*r,10+age*132,Math.sin(angle)*r)
      p.material.opacity=light*(1-i*.055)
    })
  }

  dispose() {
    this.texture.dispose()
    for (const p of this.root.children) p.material.dispose()
    this.root.removeFromParent()
  }
}

function livingRoots() {
  const branches = []
  for (let i=0; i<9; i++) {
    const angle = i*2.39996
    const points = []
    for (let j=0; j<=6; j++) {
      const t = j/6
      const reach = 17+t*(48+Math.sin(i*2.72)*9)
      const a = angle + Math.sin(i + t*4)*.23
      points.push(new T.Vector3(Math.cos(a)*reach,
        28*(1-t)**2 + Math.sin(t*7+i)*2.4+1, Math.sin(a)*reach))
    }
    const path = new T.CatmullRomCurve3(points)
    const tube = new T.TubeGeometry(path,14,3.6,5,false)
    const p = tube.attributes.position
    for (let k=0; k<p.count; k++) {
      const t = Math.floor(k/6)/14
      const center = path.getPointAt(t)
      const point = new T.Vector3().fromBufferAttribute(p,k).lerp(center,t*.85)
      p.setXYZ(k,point.x,point.y,point.z)
    }
    branches.push(tube)
  }
  const geometry = mergeGeometries(branches)
  for (const part of branches) part.dispose()
  const material = new T.MeshStandardMaterial({color:0x67472d,roughness:.82,emissive:0x25480d,emissiveIntensity:.32})
  const roots = new T.Mesh(geometry,material)
  roots.receiveShadow = roots.castShadow = true
  return roots
}

export class EntangledMine {
  root = new T.Group()
  texture = spriteMap()
  roots = livingRoots()
  lights = []
  constructor(parent) {
    this.root.add(this.roots)
    for (let i=0; i<5; i++) this.lights.push(mote(this.root,this.texture,0x9effa3,14))
    parent.add(this.root)
  }
  update(e,time) {
    const build = e.build ?? 1
    const total = Math.min(e.workersMax ?? 5,5)
    const mask = this.slots ?? ((1 << Math.min(total,e.workers ?? 0)) - 1)
    this.root.visible = e.started !== false
    this.roots.scale.setScalar(.08+.92*T.MathUtils.smoothstep(build,0,.85))
    this.roots.material.emissiveIntensity = mask ? .74 : .24
    for (let i=0; i<this.lights.length; i++) {
      const light = this.lights[i]
      light.visible = !!(mask & (1<<i)) && build>=1
      if (!light.visible) continue
      const phase = (time*.72+i/total)%1
      const angle = 2*Math.PI*i/total - Math.PI/4 + phase*.75
      const r = 62-phase*34
      light.position.set(r*Math.cos(angle),8+phase*41,r*Math.sin(angle))
      light.material.opacity = .32+.68*Math.sin(Math.PI*phase)
    }
  }
  loosen(age) {
    const t = T.MathUtils.smoothstep(age,0,.9)
    this.roots.scale.set(1-.55*t,1-t,1-.55*t)
    this.roots.position.y = -8*t
    this.roots.visible = t<1
    for (const mote of this.lights) mote.visible = false
  }
  dispose() {
    this.roots.geometry.dispose()
    this.roots.material.dispose()
    this.texture.dispose()
    for (const light of this.lights) light.material.dispose()
    this.root.removeFromParent()
  }
}
