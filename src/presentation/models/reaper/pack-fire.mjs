import {Mesh, Vector3} from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {
  Fn, uniform, texture3D, varying, positionGeometry, positionViewDirection, modelViewMatrix,
  float, vec3, vec4, mat3,
  mix, smoothstep, abs, sign, exp, min, max, normalize, length,
  If, Loop, Discard,
} from 'three/tsl'
import {RENDER_ORDER} from '../../render-order.mjs'

// The field and flight suits express the same upper vent in different
// joint frames. Keep the source on the pack as the body rolls over.
const fieldVent = new Vector3(-0.105441, -0.005728, -0.3154)
const wingVent = new Vector3(0, 130, 215)

function buildPackFireMaterial(volume, phaseInit) {
  const noise3d = texture3D(volume.field)
  const ageU = uniform(0)
  const phaseU = uniform(phaseInit)

  const vEntry = varying(positionGeometry, 'vPackEntry')
  // positionViewDirection points from fragment toward camera in view space (works for both ortho & perspective!)
  const vRay = varying(mat3(modelViewMatrix).inverse().mul(positionViewDirection.negate()), 'vPackRay')

  const out = Fn(() => {
    const d = normalize(vRay)
    const span = vec3(0.5).sub(sign(d).mul(vEntry)).div(max(abs(d), vec3(0.00001)))
    const stride = min(span.x, min(span.y, span.z)).div(16.0)
    const p = vEntry.add(d.mul(stride.mul(0.5))).toVar()
    const power = smoothstep(0.0, 0.065, ageU).mul(float(1.0).sub(smoothstep(0.63, 1.35, ageU)))
    const sum = vec4(0.0).toVar()

    Loop(16, () => {
      const h = p.y.add(0.5)
      const uvw = p.mul(1.48).add(vec3(phaseU, ageU.mul(-1.55), phaseU.mul(0.46)))
      const curl = noise3d.sample(uvw).level(0).xyz.sub(0.5)
      const grain = noise3d.sample(uvw.mul(2.3).add(curl)).level(0).x
      const axis = p.xz.add(curl.xz.mul(float(0.14).add(h.mul(0.55))))
      const r = length(axis)
      const flame = float(0.84).sub(h).mul(power).sub(r.mul(2.0)).add(grain.sub(0.5).mul(0.56)).add(curl.y.mul(0.36))
      const heat = smoothstep(0.02, 0.42, flame).mul(power)
      const smoke = smoothstep(0.24, 0.63, grain.add(curl.x)).mul(float(1.0).sub(smoothstep(0.05, float(0.23).add(h.mul(0.21)), r)))
      const edge = float(1.0).sub(smoothstep(0.37, 0.50, max(abs(p.x), abs(p.z))))
      const density = heat.mul(8.0).add(smoke.mul(2.0)).mul(edge).mul(float(1.0).sub(smoothstep(0.74, 1.0, h)))
      const a = float(1.0).sub(exp(stride.negate().mul(density))).mul(float(1.0).sub(smoothstep(1.1, 1.68, ageU)))
      const ember = mix(vec3(1.55, 0.069, 0.004), vec3(3.0, 1.36, 0.12), smoothstep(0.24, 0.68, flame))
      const col = mix(vec3(float(0.045).add(h.mul(0.085))), ember, smoothstep(0.01, 0.5, heat))
      sum.addAssign(vec4(col, 1.0).mul(float(1.0).sub(sum.a)).mul(a))
      p.addAssign(d.mul(stride))
    })

    If(sum.a.lessThan(0.008), () => { Discard() })
    return vec4(sum.rgb.div(sum.a), sum.a)
  })()

  const mat = new MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  })
  mat.uniforms = {noiseMap: noise3d, age: ageU, phase: phaseU}
  mat.colorNode = out.rgb
  mat.opacityNode = out.a
  return mat
}

export class PackFire {
  constructor(view, id) {
    this.view = view
    const volume = view.settings.volume
    this.material = buildPackFireMaterial(volume, (id * 0.618034) % 1)
    this.age = this.material.uniforms.age
    const mesh = this.mesh = new Mesh(volume.box, this.material)
    mesh.name = 'Reaper damaged pack'
    // This volume follows the dying body but owns its own shader and fade.
    mesh.userData.skipRemains = true
    mesh.renderOrder = RENDER_ORDER.VFX_FLAME
    mesh.raycast = () => {}
    mesh.visible = false
    this.vent = view.flight?.root.getObjectByName('R001_Thorax') ??
      view.rig.getObjectByName('Live_Bone_Chest_Top')
    view.local.add(mesh)
  }
  update(age) {
    const {mesh, view, vent} = this
    mesh.visible = age < 1.68
    if (!mesh.visible) return
    if (view.flight) {
      vent.localToWorld(mesh.position.copy(wingVent))
      view.local.worldToLocal(mesh.position)
    } else mesh.position.copy(fieldVent).applyMatrix4(vent.matrixWorld)
    const h = 1.02 + 0.08 * Math.sin(age * 28)
    mesh.position.y += h * 0.5 - 0.13
    mesh.scale.set(0.81, h, 0.81)
    this.age.value = age
  }
  dispose() {
    this.mesh.removeFromParent()
    this.material.dispose()
  }
}
