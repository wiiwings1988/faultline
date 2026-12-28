import * as T from 'three'

// Small physical pieces complement the real building model within its
// footprint. Each site owns their geometries and material instances.
const themes = {
  wc_human: {timber:0x806044, accent:0x9c8d74, sides:4, pieces:12},
  wc_orc: {timber:0x795034, accent:0x996f49, sides:5, pieces:12},
  wc_nightelf: {timber:0x57452e, accent:0x506e37, sides:6, pieces:10},
  wc_undead: {timber:0x464a46, accent:0x528b63, sides:4, pieces:10},
}
const Y = new T.Vector3(0,1,0)

function footprint(body,bounds) {
  // Actual standing dimensions, limited by the building's simulation radius
  // for compact walls; Orc HD structures (e.g. Voodoo Lounge, Burrow, Hall)
  // extend well past their collision circle and place stakes outside the hull.
  const r = body.spec.r
  if (body.spec.race === 'wc_orc') {
    return {
      x: Math.max(3,(bounds.halfX ?? r)*.96),
      z: Math.max(3,(bounds.halfZ ?? r)*.96),
      cx: bounds.centerX ?? 0,
      cz: bounds.centerZ ?? 0,
      h: Math.max(4,bounds.maxY-bounds.minY),
    }
  }
  return {
    x: Math.max(3,Math.min(bounds.halfX ?? r,r)*.82),
    z: Math.max(3,Math.min(bounds.halfZ ?? r,r)*.82),
    cx: 0,
    cz: 0,
    h: Math.max(4,bounds.maxY-bounds.minY),
  }
}

function ground(body,x,z) {
  if (!body.lastFit) return 0
  const [wx,y,wz,yaw,sample] = body.lastFit
  const c = Math.cos(yaw), s = Math.sin(yaw)
  const scale = body.root.scale
  x *= scale.x
  z *= scale.z
  return (sample(wx+c*x+s*z,wz+c*z-s*x)-y)/Math.max(.001,scale.y)
}

class SiteParts {
  constructor(body,spec,bounds) {
    this.body = body
    this.race = spec.race
    this.theme = themes[spec.race] ?? themes.wc_human
    this.size = footprint(body,bounds)
    this.group = new T.Group()
    this.batches = new Map()
    this.parts = []
    body.root.add(this.group)
    this.wood = new T.MeshStandardMaterial({color:this.theme.timber,roughness:1})
    this.accent = new T.MeshStandardMaterial({color:this.theme.accent,roughness:.89,
      emissive:spec.race==='wc_undead' ? 0x183e29 : 0x000000,emissiveIntensity:.5})
    this.beam = new T.CylinderGeometry(.55,.74,1,this.theme.sides)
    this.rock = new T.IcosahedronGeometry(1,0)
  }

  part(geometry,material) {
    const key = geometry.uuid+':'+material.uuid
    let batch = this.batches.get(key)
    if (!batch) {
      // One draw (and one shadow submission) for each geometry/material
      // combination on this site, regardless of its poles or fragments.
      batch = new T.InstancedMesh(geometry,material,16)
      batch.count = 0
      batch.instanceMatrix.setUsage(T.DynamicDrawUsage)
      batch.castShadow = batch.receiveShadow = true
      this.group.add(batch)
      this.batches.set(key,batch)
    }
    const part = new T.Object3D()
    part.batch = batch
    this.parts.push(part)
    return part
  }

  flush() {
    for (const batch of this.batches.values()) batch.count = 0
    for (const part of this.parts) {
      if (!part.visible) continue
      part.updateMatrix()
      part.batch.setMatrixAt(part.batch.count++,part.matrix)
    }
    for (const batch of this.batches.values()) {
      batch.visible = batch.count>0
      batch.instanceMatrix.needsUpdate = true
      if (batch.visible) batch.computeBoundingSphere()
    }
  }

  dispose() {
    this.group.removeFromParent()
    for (const batch of this.batches.values()) batch.dispose()
    this.batches.clear()
    this.parts.length=0
    this.beam.dispose()
    this.rock.dispose()
    this.wood.dispose()
    this.accent.dispose()
  }
}

export class ConstructionDetails extends SiteParts {
  constructor(body,spec,bounds) {
    super(body,spec,bounds)
    this.sites = []
    // Scaffold frames, palisade posts, growing shoots or small summoning
    // stones are placed around the unfinished model, anchored to relief.
    const count = spec.race==='wc_human' ? 8 : 6
    const cx = this.size.cx ?? 0, cz = this.size.cz ?? 0
    for (let i=0;i<count;i++) {
      const a = (i+.5)*2*Math.PI/count
      const x = cx+Math.cos(a)*this.size.x
      const z = cz+Math.sin(a)*this.size.z
      this.sites.push({a,x,z,post:this.part(this.beam,this.wood),brace:this.part(this.beam,this.accent)})
    }
  }

  update(progress,evolving=false,intact=1) {
    const fade = (1-T.MathUtils.smoothstep(progress,.77,1))*intact*(evolving ? .65 : 1)
    this.group.visible = fade>.015
    if (!this.group.visible) return
    const {x:rx,z:rz,h} = this.size
    const radius = Math.min(rx,rz)
    for (const [i,site] of this.sites.entries()) {
      const base = new T.Vector3(site.x,ground(this.body,site.x,site.z),site.z)
      const growing = T.MathUtils.smoothstep(progress+i*.028,.01,.55)
      const high = Math.min(h,radius*2)*(.19+growing*.31)*fade
      const w = Math.max(.55,radius*.055)*fade
      const c = Math.cos(site.a), s = Math.sin(site.a)
      const lean = this.race==='wc_orc' ? .26 : this.race==='wc_nightelf' ? -.51 : 0
      const top = base.clone().add(new T.Vector3(c*high*lean,high,s*high*lean))
      this.segment(site.post,base,top,w*(this.race==='wc_undead' ? 2.65 : 1))
      if (this.race==='wc_undead') {
        // The dark boundary stones acquire a narrow jade summit.
        this.segment(site.brace,top.clone().lerp(base,.44),top.clone().addScaledVector(Y,high*.17),w*1.24)
      } else {
        const tx = site.x-c*high*.29-s*high*.30, tz = site.z-s*high*.29+c*high*.30
        const foot = new T.Vector3(tx,ground(this.body,tx,tz),tz)
        this.segment(site.brace,foot,base.clone().lerp(top,this.race==='wc_nightelf' ? .57 : .78),w*.64)
      }
    }
    this.flush()
  }

  segment(mesh,from,to,radius) {
    const axis = to.clone().sub(from)
    const length = Math.max(.001,axis.length())
    mesh.position.copy(from).add(to).multiplyScalar(.5)
    mesh.quaternion.setFromUnitVectors(Y,axis.multiplyScalar(1/length))
    mesh.scale.set(radius,length,radius)
  }
}

/** Small timber, stone or root fragments settle on the ground. No emitter or
 * wall clock is needed, so a pause, seek or late-loaded casualty is stable. */
export class BuildingDebris extends SiteParts {
  constructor(body,spec,bounds,progress,id,cancel=false) {
    super(body,spec,bounds)
    this.progress = T.MathUtils.clamp(progress,0,1)
    this.chunks = []
    this.cancel = cancel
    const {x:rx,z:rz,cx=0,cz=0,h} = this.size
    const count = Math.ceil(this.theme.pieces*this.progress)
    for (let i=0;i<count;i++) {
      const a = i*2.399963 + (id%17)*.37
      const k = .45+(i%5)*.115
      const x = cx+Math.cos(a)*rx*k, z = cz+Math.sin(a)*rz*k
      const stone = spec.race==='wc_undead'||(spec.race==='wc_human'&&i%3!==0)
      const mesh = this.part(stone ? this.rock : this.beam,i%3 ? this.wood : this.accent)
      mesh.visible = false
      const radius = Math.min(rx,rz)*(.08+(i%4)*.023)*Math.sqrt(this.progress)
      const length = radius*(stone ? .88 : 2.8)
      this.chunks.push({mesh,x,z,a,radius,length,delay:(i%4)*.062,
        y:h*this.progress*(.27+(i%5)*.11),tilt:stone ? .45 : Math.PI*.5})
    }
  }

  update(age,fallTime,duration,keepWreck) {
    const {x:rx,z:rz} = this.size
    const tail = keepWreck ? 1-T.MathUtils.smoothstep(age,duration-.8,duration) : 1-T.MathUtils.smoothstep(age,Math.min(duration-.05,fallTime+.04),duration)
    for (const c of this.chunks) {
      const t = T.MathUtils.clamp((age-c.delay)/Math.max(.1,fallTime*.78),0,1)
      c.mesh.visible = age>=c.delay && tail>.015
      const scatter = (this.cancel ? .1 : .34)*Math.sin(t*Math.PI*.5)
      const x = c.x+Math.cos(c.a)*rx*scatter
      const z = c.z+Math.sin(c.a)*rz*scatter
      const size = tail*Math.min(1,t*6+.45)
      const restHeight = c.radius*.62*size
      const airborne = c.y*(1-t*t)+Math.sin(t*Math.PI)*c.radius*1.8
      c.mesh.position.set(x,ground(this.body,x,z)+restHeight+airborne,z)
      c.mesh.scale.set(c.radius*size,c.length*size,c.radius*size)
      c.mesh.rotation.set(c.tilt*t,c.a,c.tilt*.23*t)
    }
    this.flush()
  }
}
