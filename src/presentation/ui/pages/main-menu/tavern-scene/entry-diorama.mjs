import * as THREE from 'three'
import {buildEntryGear} from './entry-gear.mjs'
import {buildEntrySky} from './entry-sky.mjs'

// Once the entire gate fills the view, the interior can contribute light
// through the opening. Keep the hall out of the distant porch silhouette.
export function buildEntryDiorama(kit, parent, files, scene) {
  buildEntryGear(kit, parent)
  const sky = buildEntrySky(kit, parent, {files})
  const key = scene.children.find(node => node.isDirectionalLight && node.castShadow)
  const fill = scene.children.find(node => node.isDirectionalLight && !node.castShadow)
  const exposure = scene.environmentIntensity
  const keyPos = key.position.clone()
  const keyTarget = key.target.position.clone()
  const keyColor = key.color.clone()
  const keyPower = key.intensity
  const fillColor = fill.color.clone()
  const fillPower = fill.intensity
  const fillPos = fill.position.clone()
  const shadow = key.shadow.camera
  const limits = {left:shadow.left, right:shadow.right, top:shadow.top, bottom:shadow.bottom}

  // Concentrate the existing shadow map on the two moving leaves and the
  // approach, then return its full extent to the hall as the camera enters.
  key.position.set(-10,13,20)
  key.target.position.set(0,2.3,13.6)
  key.color.setHex(0xffd5a4)
  key.intensity = 1.27
  Object.assign(shadow, {left:-13,right:13,top:11,bottom:-11})
  shadow.updateProjectionMatrix()
  fill.position.set(10,9,-5)
  fill.color.setHex(0x93bbff)
  fill.intensity = 1.26
  scene.environmentIntensity = .32

  // Secondary bounce from the stairs. The casing catches it as the leaves
  // rotate and the open doorway exposes a wider strip of the landing.
  const bounce = new THREE.PointLight(0xffaf62, 3, 7.6)
  bounce.position.set(.36,3.1,16.4)
  parent.add(bounce)
  const amber = new THREE.PointLight(0xff872d, 2.5, 5.9)
  amber.position.set(0,.47,14.78)
  parent.add(amber)

  return {
    update(time, open) {
      sky.update(time)
      bounce.intensity = 2.85 + .09*Math.sin(time*7.1)
      amber.intensity = 2.1 + 3.2*open
    },
    restore() {
      key.position.copy(keyPos)
      key.target.position.copy(keyTarget)
      key.color.copy(keyColor)
      key.intensity = keyPower
      fill.position.copy(fillPos)
      fill.color.copy(fillColor)
      fill.intensity = fillPower
      Object.assign(shadow, limits)
      shadow.updateProjectionMatrix()
      scene.environmentIntensity = exposure
    }
  }
}
