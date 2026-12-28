// PLACEHOLDER_WC3. A live room owns the four on-demand commanders. Locomotion,
// death and attack clips stay out of a resting turntable presentation.
import * as T from 'three'
import {loadWc3Rig, disposeRig, hangarModels} from '../../models/wc3/load.mjs'

export function createCommanders(loader, resources, optics) {
  const slots = new Map()
  return race => {
    if (!hangarModels[race]) return null
    let slot = slots.get(race)
    if (!slot) {
      const kind = hangarModels[race][0]
      slot = {group:new T.Group()}
      slots.set(race, slot)
      loadWc3Rig(loader, kind).then(gltf => {
        if (resources.disposed) {
          disposeRig(gltf)
          return
        }
        const root = gltf.scene
        resources.roots.add(root)
        const mixer = new T.AnimationMixer(root)
        resources.mixers.push(mixer)
        const idle = gltf.animations.find(c => /^stand( 1)?$/i.test(c.name))
        if (idle) mixer.clipAction(idle).play()
        mixer.update(.03)
        const meshes = []
        root.traverse(n => {
          if (!n.isMesh) return
          meshes.push(n)
          n.visible = n.scale.x > .001
          n.castShadow = !n.material.transparent
          n.receiveShadow = true
          n.frustumCulled = false
          if (n.material.transparent) n.material.depthWrite = false
        })
        const box = optics.computeLiveSkinnedBounds(root)
        if (!box || box.isEmpty()) throw Error('整备站姿缺失 ' + kind)
        const span = box.getSize(new T.Vector3())
        const center = box.getCenter(new T.Vector3())
        const scale = Math.min(24 / span.y, 29 / Math.max(span.x, span.z))
        root.scale.setScalar(scale)
        root.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale)
        slot.group.add(root)
        slot.update = (t, order, turn) => {
          mixer.setTime(t)
          for (const mesh of meshes) mesh.visible = mesh.scale.x > .001
          slot.group.rotation.y = turn + order * .21 - .35
        }
      }).catch(error => { slot.error = error })
    }
    if (slot.error) throw slot.error
    return slot
  }
}
