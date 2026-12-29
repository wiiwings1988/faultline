import {AttachedBindMode, Vector3} from 'three'

// GLTFLoader stores the original name in userData and sanitizes object.name.
// Match only the authored barrels: folded launchers also have Ref_Weapon names.
const cleanName = name => name.replace(/\s/g, '_')

export function barrelOrder(groups, weapons) {
  const result = []
  for (let i = 0; groups?.some(side => i < side.length); i++) {
    for (const side of groups) {
      if (!side[i]) continue
      const name = cleanName(side[i])
      const node = weapons.find(n => cleanName(n.userData?.name || n.name) === name)
      if (node) result.push(node)
    }
  }
  return result
}

function active(node, root) {
  let attached = false
  for (let n = node; n; n = n.parent) {
    if (n === root) attached = true
    const {x,y,z} = n.scale
    if (!n.visible || Math.abs(x) < 1e-5 || Math.abs(y) < 1e-5 || Math.abs(z) < 1e-5) return false
  }
  return attached
}

const vertex = new Vector3()
const sample = new Vector3()

// Traverse in parallel, just as SkeletonUtils.clone does. A glTF node may be
// a single mesh or a group whose children carry primitive associations. This
// is also the material/sockets visit, never another walk of the loaded rig.
export class LightSockets {
  nodes = []
  surfaces = []

  constructor(gltf, clone, visit) {
    this.root = clone
    const associations = gltf.parser?.associations
    if (!associations) {
      clone.traverse(visit)
      return
    }
    const walk = (source, copy, owner) => {
      const ref = associations.get(source)
      if (ref?.nodes != null) {
        owner = ref.nodes
        this.nodes[owner] = copy
      }
      if (copy.isMesh && owner != null && ref?.meshes != null) {
        const record = this.surfaces[owner] ??= {mesh: ref.meshes, parts: []}
        if (ref.primitives == null && Array.isArray(copy.material)) record.merged = copy
        else record.parts[ref.primitives ?? 0] = copy
      }
      visit(copy)
      for (let i = 0; i < source.children.length; i++) {
        walk(source.children[i], copy.children[i], owner)
      }
    }
    walk(gltf.scene, clone)
  }

  // Offsets exported with Warcraft emitters are in the original joint
  // frame, so attachment animation and model scale must both be applied.
  local(anchor, out) {
    const node = anchor.node == null ? this.root : this.nodes[anchor.node]
    if (!node || !active(node, this.root)) return false
    node.localToWorld(out.fromArray(anchor.local))
    return Number.isFinite(out.x + out.y + out.z)
  }

  centroid(indices, out) {
    if (!indices?.length || !out) return false
    let x = 0, y = 0, z = 0, count = 0
    for (let i = 0; i < indices.length; i++) {
      const node = this.nodes[indices[i]]
      if (!node || !Number.isInteger(indices[i])) return false
      // Animation may retract just one engine in an otherwise active bank.
      if (!active(node, this.root)) continue
      node.updateWorldMatrix(true, false)
      const m = node.matrixWorld.elements
      x += m[12]; y += m[13]; z += m[14]
      count++
    }
    if (!count || !Number.isFinite(x + y + z)) return false
    out.x = x / count; out.y = y / count; out.z = z / count
    return true
  }

  // Respect the active hull and the material of this specific primitive,
  // including packs where the loader keeps several groups on one mesh.
  visiblePart(node, mesh, primitive) {
    const record = this.surfaces[node]
    if (!record || record.mesh !== mesh) return null
    const part = record.parts[primitive] ?? record.merged
    if (!part || !active(part, this.root)) return null
    const group = Array.isArray(part.material) ? part.geometry.groups[primitive] : null
    const material = group ? part.material[group.materialIndex] : part.material
    if (!material?.visible || (material.transparent && material.opacity <= 0)) return null
    return part
  }

  surface(anchor, out) {
    if (anchor?.kind !== 'triangle' || !out) return false
    const {node, mesh, primitive, triangle, corner} = anchor
    if (!Number.isInteger(node) || !Number.isInteger(primitive) || primitive < 0 ||
        !Number.isInteger(triangle) || triangle < 0 || !Number.isInteger(corner) || corner < 0 || corner > 2) return false
    const part = this.visiblePart(node, mesh, primitive)
    if (!part) return false
    const geometry = part.geometry
    const {index, attributes, drawRange} = geometry
    // Triangle indices are always local to their primitive.
    const group = Array.isArray(part.material) ? geometry.groups[primitive] : null
    const first = (group?.start ?? 0) + triangle * 3
    if (group && first + 2 >= group.start + group.count) return false
    if (!attributes.position || first + 2 >= (index?.count ?? attributes.position.count) ||
        first < drawRange.start || first + 2 >= drawRange.start + drawRange.count) return false

    // This is sampled before the scene-wide matrix update. Refresh only
    // this primitive and its three vertices' influencing bone chains.
    part.updateWorldMatrix(true, false)
    const skinned = part.isSkinnedMesh
    if (skinned) {
      if (!part.skeleton || !attributes.skinWeight || !attributes.skinIndex) return false
      if (part.bindMode === AttachedBindMode) part.bindMatrixInverse.copy(part.matrixWorld).invert()
    }
    sample.set(0, 0, 0)
    for (let i = 0; i < 3; i++) {
      const idx = index ? index.getX(first + i) : first + i
      if (!Number.isInteger(idx) || idx < 0 || idx >= attributes.position.count) return false
      if (skinned) {
        for (let j = 0; j < 4; j++) {
          if (attributes.skinWeight.getComponent(idx,j) === 0) continue
          const bone = part.skeleton.bones[attributes.skinIndex.getComponent(idx,j)]
          if (!bone || !active(bone, this.root)) return false
          bone.updateWorldMatrix(true, false)
        }
      }
      part.getVertexPosition(idx, vertex)
      sample.addScaledVector(vertex, i === corner ? 2/3 : 1/6)
    }
    sample.applyMatrix4(part.matrixWorld)
    if (!Number.isFinite(sample.x + sample.y + sample.z)) return false
    out.x = sample.x; out.y = sample.y; out.z = sample.z
    return true
  }
}
