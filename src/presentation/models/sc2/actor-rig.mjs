import {Bone, Group, Mesh, Object3D, Skeleton, SkinnedMesh} from 'three'

// Parsed GLTF scenes stay immutable. Cache only the source topology, never
// an actor, joint transform, animation binding or mutable matrix palette.
const plans = new WeakMap()
const standardNodes = new Set([Group, Object3D, Bone, Mesh, SkinnedMesh])

function planRig(root) {
  const nodes = [], parents = [], slots = new Map(), skins = []
  root.traverse(node => {
    parents.push(slots.get(node.parent))
    slots.set(node, nodes.length)
    nodes.push(node)
  })
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i]
    if (!standardNodes.has(node.constructor) || node.clone !== Object3D.prototype.clone) return null
    if (!node.isSkinnedMesh) continue
    const source = node.skeleton
    if (source?.constructor !== Skeleton || !source.bones.length ||
        source.boneInverses.length !== source.bones.length || source.clone !== Skeleton.prototype.clone) return null
    let palette = skins.find(({skin}) => skin === source ||
      (skin.boneInverses === source.boneInverses && skin.bones.length === source.bones.length &&
        skin.bones.every((bone, j) => bone === source.bones[j])))
    if (!palette) {
      const joints = source.bones.map(bone => slots.get(bone))
      if (joints.includes(undefined)) return null
      palette = {skin: source, joints, meshes: []}
      skins.push(palette)
    }
    palette.meshes.push(i)
  }
  return skins.length ? {nodes, parents, skins} : null
}

// Reproduce SkeletonUtils.clone for standard GLTF primitives, omitting
// the two per-actor lookup maps and superseded per-primitive skeletons.
export function cloneActorRig(root, pad) {
  let plan = plans.get(root)
  if (plan === undefined) {
    plan = planRig(root)
    plans.set(root, plan)
  }
  if (!plan) return null
  const {nodes, parents, skins} = plan
  const copies = new Array(nodes.length)
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i]
    // Supplying the original geometry/material avoids allocating temporary
    // defaults that Mesh.copy immediately replaces. Morph weights stay local.
    const copy = node.isMesh
      ? new node.constructor(node.geometry, node.material).copy(node, false)
      : node.clone(false)
    copies[i] = copy
    if (i) copies[parents[i]].add(copy)
  }
  for (const {skin, joints, meshes} of skins) {
    const palette = skin.clone()
    for (let i = 0; i < joints.length; i++) palette.bones[i] = copies[joints[i]]
    for (const slot of meshes) {
      const mesh = copies[slot]
      mesh.bind(palette, mesh.bindMatrix)
    }
    pad(palette)
  }
  return copies[0]
}
