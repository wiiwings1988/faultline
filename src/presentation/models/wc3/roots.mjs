import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'

// Only connect two ends present in the same player snapshot. Source and mine
// share a terrain sample; side shoots split from actual points on the root.
function growLink(scene, source, mine, heightAt) {
  const dx = mine.x - source.x, dz = mine.y - source.y
  const length = Math.max(1, Math.hypot(dx,dz))
  const group = new T.Group()
  group.name = 'wc3.living-roots.' + mine.id
  const branches = []
  const phase = source.id * 2.39996
  const point = (t,strand,offset=0) => {
    const wave = Math.sin(t*Math.PI)
    const bend = 11*Math.sin(t*5.7+phase) + 4*Math.sin(t*length*.073+phase)
    const spread = strand*(14+9*Math.sin(t*length*.047 + strand*2))
    const ripple = Math.sin(t*length*.17+strand*3.2+phase)*2.6
    const drift = wave*(bend+spread+ripple)+offset
    const x = source.x + dx*t - drift*dz/length
    const z = source.y + dz*t + drift*dx/length
    const arch = Math.sin(t*length*.085+phase+strand)
    return new T.Vector3(x,heightAt(x,z)+.93+arch*2.8,z)
  }
  const bark = new T.MeshStandardMaterial({vertexColors:true,roughness:.79})
  function branch(points, width, start, end, tip) {
    const path = new T.CatmullRomCurve3(points)
    const sides = 8, steps = points.length * 2
    const geometry = new T.TubeGeometry(path,steps,width,sides,false)
    const p = geometry.attributes.position
    const color = new Float32Array(p.count*3)
    const sample = new T.Vector3()
    const tint = new T.Color()
    for (let k=0; k<p.count; k++) {
      const row = Math.floor(k/(sides+1))
      const axis = k%(sides+1)
      const t = row/steps
      const center = path.getPointAt(t)
      const taper = tip ? t*.95 : .07+.32*Math.sin(phase+t*21)**2+.09*Math.sin(axis*2.5+t*51)
      sample.fromBufferAttribute(p,k).lerp(center,taper)
      p.setXYZ(k,sample.x,sample.y,sample.z)
      const vein = axis === 2 && Math.sin(t*37+phase) > -.65
      tint.setHex(vein ? 0x9cba4f : 0x734632).multiplyScalar(.92+.38*Math.sin(axis*3+t*22+phase))
      tint.toArray(color,k*3)
    }
    geometry.setAttribute('color',new T.BufferAttribute(color,3))
    geometry.computeVertexNormals()
    branches.push({geometry,start,end,steps,sides})
  }
  const sections = Math.max(8,Math.ceil(length/10))
  for (const strand of [-1,0,1]) {
    branch(Array.from({length:sections+1},(_,i)=>point(i/sections,strand)),
      strand===0?4.15:2.68,0,1,false)
    if (!strand) continue
    for (let i=4; i<sections-3; i+=4) {
      const t = i/sections
      const reach = Math.min(.1,30/length)
      const flare = strand*(23+9*Math.cos(t*19+phase))
      branch([point(t,strand),point(t+reach*.32,strand,flare*.34),
        point(t+reach*.55,strand,flare*.71),point(t+reach,strand,flare)],1.96,t,t+reach,true)
      const fork = t+reach*.55
      branch([point(fork,strand,flare*.71),point(fork+reach*.35,strand,flare*.46),
        point(fork+reach*.77,strand,flare*.48)],1.13,fork,fork+reach*.45,true)
    }
  }
  // One draw per link, including all forks. Sort rings once so the draw
  // range can advance down the trunk and side roots together.
  const merged = mergeGeometries(branches.map(b => b.geometry))
  const rings = []
  let offset = 0
  for (const {geometry,start,end,steps,sides} of branches) {
    for (let i=0; i<steps; i++) {
      const begin = offset+i*sides*6
      rings.push({at:start+(end-start)*(i+1)/steps,begin,count:sides*6})
    }
    offset += geometry.index.count
    geometry.dispose()
  }
  const ordered = []
  rings.sort((a,b) => a.at-b.at)
  for (const ring of rings) {
    ordered.push(...merged.index.array.subarray(ring.begin, ring.begin+ring.count))
    ring.end = ordered.length
  }
  merged.setIndex(ordered)
  const mesh = new T.Mesh(merged,bark)
  mesh.castShadow = mesh.receiveShadow = true
  group.add(mesh)
  scene.add(group)
  let last
  return {
    sourceId:source.id,
    draw(progress,pulse) {
      if (last !== progress) {
        const firstHidden = rings.findIndex(r => r.at > progress)
        merged.setDrawRange(0,firstHidden < 0 ? merged.index.count : firstHidden ? rings[firstHidden-1].end : 0)
        last = progress
      }
      bark.emissive.setHex(0x163c1e).multiplyScalar(pulse)
    },
    dispose() {
      group.removeFromParent()
      merged.dispose()
      bark.dispose()
    },
  }
}

export class MineRoots {
  links = new Map()
  constructor(scene,heightAt) {
    this.scene = scene
    this.heightAt = heightAt
  }
  sync(entities, time, team) {
    const visible = new Map()
    for (const e of entities) {
      if (e.kind === 'wc3_egol' || e.kind === 'wc3_etol' || e.kind === 'wc3_etoa' || e.kind === 'wc3_etoe') visible.set(e.id,e)
    }
    for (const [id,link] of this.links) {
      const mine = visible.get(id)
      const source = visible.get(link.sourceId)
      if (!source || (mine && mine.entangledBy !== link.sourceId) || (!mine && link.team !== team)) {
        link.dispose()
        this.links.delete(id)
      } else if (!mine) {
        link.retract ??= time
      }
    }
    for (const mine of visible.values()) {
      const source = visible.get(mine.entangledBy)
      if (!source || source.team !== mine.team || mine.kind !== 'wc3_egol') continue
      let link = this.links.get(mine.id)
      if (!link) {
        link = growLink(this.scene,source,mine,this.heightAt)
        this.links.set(mine.id,link)
      }
      link.team = mine.team
      link.workers = mine.workers ?? 0
      link.growth = mine.build ?? 1
      link.retract = undefined
    }
  }
  draw(time) {
    for (const [id,link] of this.links) {
      const t = link.retract == null ? 1 : 1-T.MathUtils.smoothstep(time-link.retract,0,.86)
      if (t<=0) {
        link.dispose()
        this.links.delete(id)
      } else link.draw(link.growth*t,t*(.18 + (link.workers ? .3+.17*Math.sin(time*4) : 0)))
    }
  }
  reset() {
    for (const link of this.links.values()) link.dispose()
    this.links.clear()
  }
}
