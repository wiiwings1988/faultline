import * as T from 'three'
import {buildLegs} from './legs.mjs'

// Build-time LOD for F07. Work only in bone-local coordinates. Mesh nodes,
// materials, attachment transforms and the animation graph survive unchanged.
const budgets = {
  F07: 3900, Chassis: 2890, Helmet: 720,
  'Cast iron shell': 799, 'Cobalt shell': 575,
  'Upper R': 235, 'Upper L': 235, Elbow_R: 1150, Elbow_L: 1140
}

function repack(mesh, indices, positions) {
  const source = mesh.geometry, result = new T.BufferGeometry()
  const lookup = new Map(), rows = [], output = []
  const n = source.attributes.position.count
  for (let k = 0; k < indices.length; k++) {
    const i = indices[k], point = positions?.[k], key = (point?.id ?? 0) * n + i
    if (!lookup.has(key)) {
      lookup.set(key, rows.length)
      rows.push({i, point})
    }
    output.push(lookup.get(key))
  }
  for (const [name, attr] of Object.entries(source.attributes)) {
    const size = attr.itemSize, dst = new attr.array.constructor(rows.length * size)
    for (let k = 0; k < rows.length; k++) {
      const {i, point} = rows[k]
      if (name === 'position' && point) point.p.toArray(dst, k * size)
      else for (let j = 0; j < size; j++) dst[k * size + j] = attr.array[i * size + j]
    }
    result.setAttribute(name, new T.BufferAttribute(dst, size, attr.normalized))
  }
  result.setIndex(output)
  mesh.geometry = result
  source.dispose()
}

function flex(mesh) {
  // Keep the two circular bevels on every link. The ends overlap adjacent
  // links in every pose, so the hidden internal caps can be dropped.
  const ix = []
  for (const [r, s] of [[0,3], [3,4], [4,7]]) for (let x = 0; x < 16; x += 2) {
    const a = r * 17 + x, b = s * 17 + x
    ix.push(a,a+2,b, a+2,b+2,b)
  }
  repack(mesh, ix)
  const {position, normal, color} = mesh.geometry.attributes
  for (let i = 0; i < position.count; i++) {
    const y = position.getY(i)
    if (Math.abs(y) < .55) continue
    position.setY(i, Math.sign(y)*.57)
    normal.setY(i, Math.sign(y)*.23)
    color.setXYZ(i,.12,.12,.12)
  }
  mesh.geometry.normalizeNormals()
}

// Symmetric plane quadrics, upper triangle only.
function plane(q, n, d, w) {
  const {x,y,z} = n
  q[0] += w*x*x; q[1] += w*x*y; q[2] += w*x*z; q[3] += w*x*d
  q[4] += w*y*y; q[5] += w*y*z; q[6] += w*y*d
  q[7] += w*z*z; q[8] += w*z*d; q[9] += w*d*d
}
function error(q, {x,y,z}) {
  return x*(q[0]*x + 2*(q[1]*y+q[2]*z+q[3])) +
         y*(q[4]*y + 2*(q[5]*z+q[6])) + z*(q[7]*z + 2*q[8]) + q[9]
}
function edges(faces, stride) {
  const unique = new Map()
  for (const f of faces) for (let j = 0; j < 3; j++) {
    let a = f.p[j], b = f.p[(j+1)%3]
    if (a.id > b.id) [a,b] = [b,a]
    const key = a.id * stride + b.id
    const prev = unique.get(key)
    if (!prev) unique.set(key,{a,b,first:f,boundary:1})
    else prev.boundary = prev.first.part === f.part ? 0 : .45
  }
  return [...unique.values()]
}

// A positional weld must not weld texture seams, hard normals or AO. Match
// each displaced corner only to samples in the same batch, on the nearest
// source projection and smoothing group of the surviving endpoint.
function sourceIndex(part, i, point) {
  const choices = part.samples.get(point.id)
  if (!choices || choices.includes(i)) return i
  const {normal, uv} = part.mesh.geometry.attributes
  let best = i, score = 1.55
  for (const k of choices) {
    const du = uv.getX(i)-uv.getX(k), dv = uv.getY(i)-uv.getY(k)
    const dot = normal.getX(i)*normal.getX(k) + normal.getY(i)*normal.getY(k) + normal.getZ(i)*normal.getZ(k)
    const delta = 1-dot+7*(du*du+dv*dv)
    if (delta < score) {score = delta; best = k}
  }
  return best
}

// Thin concentric washers and the stepped shin are easily flattened by
// unconstrained edge collapses. Recover source component boundaries from
// the existing lower suit builder; all output attributes still come from the
// original actor, including the AO and triplanar UV splits from finish().
function shinDetails(materials, meshes) {
  const source = new T.Group()
  buildLegs(source,materials)
  source.updateMatrixWorld(true)
  const parts = new Map(meshes.map(mesh=>[mesh.material,{
    ix:mesh.geometry.index.array, offset:0, selected:[], skip:new Set()
  }]))
  source.traverse(o=>{
    if (!o.isMesh) return
    const part = parts.get(o.material)
    const start = part.offset, g = o.geometry, count = g.index?.count ?? g.attributes.position.count
    part.offset += count
    const name = o.name || o.parent.name
    const outer = Math.abs(o.matrixWorld.elements[12])>.5
    const keep = (...slots) => {
      for (const slot of slots) part.selected.push(part.ix[start+slot])
    }
    function exclude() {
      for (let j = 0; j < count; j+=3) part.skip.add(j+start)
    }
    // Sample by source triangles so the sharp end normals remain separate.
    function cylinder(step,top,bottom) {
      exclude()
      const n = g.parameters.radialSegments
      for (let j=0; j<n; j+=step) {
        const a=j*6, b=(j+step-1)*6
        keep(a,a+1,b+2, a+1,b+4,b+2)
        const c=6*n+j*3, d=c+(step-1)*3
        if (top) keep(c,d+1,c+2)
        if (bottom) keep(c+n*3,c+n*3+1,d+n*3+2)
      }
    }
    if ((name==='Lower limb' || name==='Knee') && g instanceof T.CylinderGeometry) {
      if (g.parameters.radialSegments < 10) exclude()
      else if (outer) cylinder(2,o.material !== materials.black,false)
      else if (o.material===materials.black) cylinder(4,true,false)
      else exclude()
    }
    if (name==='Calf recess') {
      if (!outer || !(g instanceof T.CylinderGeometry)) exclude()
      else cylinder(2,o.material===materials.dark,o.material===materials.dark)
    }
    if (name==='Shin • compression liner') exclude()
    if (name==='Greave • folded face') {
      exclude()
      const n = count / (11*6)
      const profile = n===6 ? [0,2,4,6] : [0,n]
      const heights = [0,2,4,5,6,8,9,11]
      for (let j=1; j<heights.length; j++) for (let i=1; i<profile.length; i++) {
        const a=6*(heights[j-1]*n+profile[i-1])
        const b=6*(heights[j-1]*n+profile[i]-1)
        const c=6*((heights[j]-1)*n+profile[i]-1)
        const d=6*((heights[j]-1)*n+profile[i-1])
        keep(a,b+1,d+2,b+1,c+4,d+2)
      }
    }
    g.dispose()
  })
  for (const [mat,p] of parts) if (p.offset !== p.ix.length) throw new Error('F07 batch mismatch: '+mat.name)
  return parts
}

export function reduce(meshes, budget, materials) {
  const fixed = materials ? shinDetails(materials,meshes) : null

  const points = new Map(), parts = [], u = new T.Vector3(), v = new T.Vector3()
  let faces = []
  for (const mesh of meshes) {
    const part = {mesh, seen:new Set(), samples:new Map(), indices:[], positions:[]}
    parts.push(part)
    const g = mesh.geometry, at = g.attributes.position, ix = g.index.array
    const verts = []
    for (let i = 0; i < at.count; i++) {
      const p = new T.Vector3().fromBufferAttribute(at,i)
      const key = [p.x,p.y,p.z].map(a=>Math.round(a*1e6)).join(',')
      if (!points.has(key)) points.set(key,{p,id:points.size,q:new Float64Array(10),light:0})
      const point = points.get(key)
      point.light = Math.max(point.light,g.attributes.color.getY(i))
      verts.push(point)
      if (!part.samples.has(point.id)) part.samples.set(point.id,[])
      part.samples.get(point.id).push(i)
    }
    const custom = fixed?.get(mesh.material)
    if (custom) {
      budget -= custom.selected.length/3
      part.indices.push(...custom.selected)
      part.positions.push(...custom.selected.map(i=>verts[i]))
    }
    for (let i = 0; i < ix.length; i += 3) {
      if (custom?.skip.has(i)) continue
      const indices = [ix[i],ix[i+1],ix[i+2]]
      const p = indices.map(i=>verts[i]), [a,b,c] = p
      const n = new T.Vector3().crossVectors(u.subVectors(b.p,a.p),v.subVectors(c.p,a.p))
      const area = n.length()
      if (area < 1e-10) continue
      n.divideScalar(area)
      const light = (a.light+b.light+c.light)/3
      // Preserve the exposed knee grooves, boot toe, tank flutes, visor
      // spine and shoulder ridges, which a geometric error alone erases.
      const name = mesh.name
      let weight = 1
      if (name === 'F07_cast' || name === 'F07_edge') weight = 125
      if (name === 'F07_ivory' || name === 'F07_recess') weight = 4
      if (name === 'F07_steel' && a.p.y < .25 && a.p.z > .123) weight = 3
      if (name === 'Chassis_ivory' && a.p.z < -.777 && a.p.y < .75) weight = 14
      if (name === 'Chassis_steel' && a.p.z > .32) weight = 4
      if (name === 'Chassis_tile' && a.p.z < 0) weight = .46
      if (name === 'Cast iron shell_steel') weight = 7
      // shoulders.mjs appends ribs after the skirt. The latter uses
      // 72 sectors, with the pole's zero-area triangles already removed.
      if (name === 'Cast iron shell_cast' && i >= 3672*3) weight = 12
      if (name === 'Cast iron shell_dark' && i >= 432*3) weight = 8
      if (name === 'Cast iron shell_edge' && i >= 288*3) weight = 10
      if (name === 'Helmet_bronze' && Math.abs(a.p.x) < .07) weight = 10
      if (name === 'Chassis_badge' && a.p.z > .25) weight = 14
      if (name === 'Chassis_ivory' && a.p.z > .25) weight = 5
      if (name === 'Elbow_L_cast') weight = 9
      if (name.startsWith('F07_') && a.p.y > .27 && a.p.y < .655) {
        const side = Math.abs(a.p.x) > .56
        if (name === 'F07_ivory') weight = 14
        if (name === 'F07_bronze' || name === 'F07_steel') weight = side ? 110 : 6
        if (name === 'F07_badge' || name === 'F07_dark') weight = side ? 65 : 3
        if (name === 'F07_recess') weight = 60
      }
      const w = Math.pow(area,.45) * (.16+2*light*light)*weight
      for (const point of p) plane(point.q,n,-n.dot(a.p),w)
      faces.push({part,p,n,indices})
    }
  }
  let candidates = edges(faces,points.size)
  for (const {a,b,boundary,first} of candidates) if (boundary) {
    u.subVectors(b.p,a.p)
    const weight = u.length() * boundary * (1 + 2*(a.light + b.light))
    const n = v.crossVectors(first.n,u).normalize()
    plane(a.q,n,-n.dot(a.p),weight)
    plane(b.q,n,-n.dot(a.p),weight)
  }

  // Collapse independent edges per pass. Endpoints stay on the source
  // surface, retaining the sampled finish, AO and silhouette where possible.
  while (faces.length > budget && candidates.length) {
    for (const edge of candidates) {
      const {a,b} = edge
      const d2 = a.p.distanceToSquared(b.p)
      const atA = error(a.q,a.p) + error(b.q,a.p) + d2*.008*Math.max(0,b.light-a.light)
      const atB = error(a.q,b.p) + error(b.q,b.p) + d2*.008*Math.max(0,a.light-b.light)
      if (atA < atB) {edge.a = b; edge.b = a}
      edge.cost = Math.min(atA,atB) + d2*.00023
    }
    candidates.sort((a,b)=>a.cost-b.cost)
    const taken = new Set(), to = new Map()
    let remaining = faces.length - budget
    const limit = candidates[Math.max(0, Math.floor(candidates.length*.158))].cost
    for (const {a,b,boundary,cost} of candidates) {
      if (cost > limit) break
      if (taken.has(a) || taken.has(b)) continue
      taken.add(a); taken.add(b)
      to.set(a,b)
      for (let k = 0; k < 10; k++) b.q[k] += a.q[k]
      remaining -= boundary === 1 ? 1 : 2
      if (remaining <= 0) break
    }
    const keep = []
    for (const f of faces) {
      const p = f.p
      for (let j = 0; j < 3; j++) p[j] = to.get(p[j]) ?? p[j]
      if (p[0] !== p[1] && p[1] !== p[2] && p[0] !== p[2]) keep.push(f)
    }
    faces = keep
    candidates = faces.length > budget ? edges(faces,points.size) : []
  }
  for (const {part,p,indices} of faces) {
    const key = p.map(t=>t.id).sort((a,b)=>a-b).join(',')
    if (part.seen.has(key)) continue
    part.seen.add(key)
    for (let j = 0; j < 3; j++) {
      part.indices.push(sourceIndex(part, indices[j], p[j]))
      part.positions.push(p[j])
    }
  }
  for (const part of parts) {
    // Rescue very small material batches without dropping a mesh node.
    if (part.indices.length < 18 && parts.length > 1) {
      reduce([part.mesh],32)
      continue
    }
    if (!part.indices.length) throw new Error('Empty LOD batch '+part.mesh.name)
    repack(part.mesh,part.indices,part.positions)
  }
}

export function simplifyActor(a) {
  const {m} = a, batches = new Map()
  a.root.traverse(mesh=>{
    if (!mesh.isMesh) return
    if (mesh.name.startsWith('Flex_')) return flex(mesh)
    const mat = mesh.material, bone = mesh.parent.name
    // Thin moving parts are already budgeted as individual blades. Never
    // weld their edges into the fixed gauntlet or the chest backing.
    if (bone.startsWith('Petal_')){
      if (mat===m.cast) reduce([mesh],32)
      return
    }
    if (bone.startsWith('Louvre_')) return
    if ([m.pale,m.eyes,m.brass,m.gold,m.oxidised].includes(mat)) return
    if (bone === 'Chassis' && mat === m.badge) return reduce([mesh],224)
    if (bone === 'Helmet' && mat === m.bronze) return reduce([mesh],158)
    if (mat === m.team) {
      if (bone === 'Cobalt shell') reduce([mesh],136)
      return
    }
    if (mat === m.lamp) return reduce([mesh],164)
    if (!(bone in budgets)) throw new Error('LOD budget missing for '+bone)
    if (!batches.has(bone)) batches.set(bone,[])
    batches.get(bone).push(mesh)
  })
  for (const [bone,meshes] of batches) reduce(meshes,budgets[bone],bone === 'F07' ? m : null)
  return a
}
