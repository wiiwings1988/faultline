import {BoxGeometry, InstancedBufferGeometry, Matrix4, Mesh} from 'three'
import {MeshBasicNodeMaterial} from 'three/webgpu'
import {
  Fn, array, uniform, uniformArray, varying, positionGeometry, instanceIndex,
  modelViewMatrix, cameraViewMatrix, cameraProjectionMatrix,
  float, int, vec3, vec4, mat3,
  mix, smoothstep, clamp, sin, cos, fract, exp, sqrt, max, dot, cross, normalize,
  If, Discard, select,
} from 'three/tsl'
import {RENDER_ORDER} from '../../render-order.mjs'

// The recoil rig reads the same peaks. These are the flashes of one burst,
// not additional attacks. All local distances are in muzzle-space metres.
export const RIFLE_PULSES = Object.freeze([.045, .165, .290, .430])
// Steady 3-round automatic Gauss rifle cadence across each ~0.615s cooldown (~200ms/round = ~4.9 rounds/sec,
// ~7.3 rounds/sec under Stimpack): every pulse drives 1 recoil kick, 1 muzzle flash, 1 thick tracer & 1 gunshot.
export const MARINE_BURST_PULSES = Object.freeze([.020, .218, .416])
export const MARINE_CLIP_FASTER = 1.0

export function marineRecoilPoseAge(clipAge) {
  for (let i = MARINE_BURST_PULSES.length - 1; i >= 0; i--) {
    const local = clipAge - (MARINE_BURST_PULSES[i] - .020)
    if (local >= 0) {
      if (local <= .056) return (local / .056) * .066
      if (local >= .188) return 0
      const u = (local - .056) / (.188 - .056)
      return .066 * (1 - u * u * (3 - 2 * u))
    }
  }
  return 0
}
const lead = .014, trail = .36
const lanes = 11 // 2 puffs, 3 sparks, a corona, 4 ports and the hot core

const hash1 = x => fract(sin(x.mul(13.73).add(2.1)).mul(368.52))

// Share the graph per firing cadence. World-space smoke keeps the muzzle
// transform recorded by its own soldier at each pulse, even in a volley.
function buildFlashNodes(pulses) {
  const releasePoseArr = array(pulses.map((_, i) => uniform(new Matrix4())
    .onObjectUpdate(({material}) => material.uniforms.releasePose.value[i])))
  const peaksArr = uniformArray(pulses, 'float')
  const ageU = uniform(0).onObjectUpdate(({material}) => material.uniforms.age.value)
  const seedU = uniform(0).onObjectUpdate(({material}) => material.uniforms.seed.value)

  const vEntry = varying(vec3(0.0), 'vFlashEntry')
  const vRay = varying(vec3(0.0, 0.0, -1.0), 'vFlashRay')
  const vLayer = varying(float(0.0), 'vFlashLayer')
  const vStrength = varying(float(0.0), 'vFlashStrength')
  const vPhase = varying(float(0.0), 'vFlashPhase')

  const vertexNode = Fn(() => {
    const idx = int(instanceIndex)
    const pulse = idx.div(lanes)
    const lane = idx.mod(lanes)
    const t = ageU.sub(peaksArr.element(pulse))
    const attached = lane.greaterThanEqual(5)
    const key = seedU.add(float(pulse).mul(3.78))
    const n = hash1(key.add(float(lane).mul(1.27)))
    const lifetime = select(lane.lessThan(2), float(trail), select(attached, float(0.079), float(0.083).add(n.mul(0.051))))
    const minT = select(attached, float(-lead), float(0.0))

    const clipOut = vec4(2.0, 2.0, 2.0, 1.0).toVar()
    vStrength.assign(0.0)
    vLayer.assign(0.0)
    vPhase.assign(0.0)
    vEntry.assign(vec3(0.0))
    vRay.assign(vec3(0.0, 0.0, -1.0))

    If(t.greaterThanEqual(minT).and(t.lessThan(lifetime)), () => {
      const pose = select(attached, modelViewMatrix, cameraViewMatrix.mul(releasePoseArr.element(pulse)))
      const angle = key.mul(4.71).add(float(lane).mul(1.571)).add(n.mul(0.47))
      const side = vec3(cos(angle), sin(angle), 0.0)
      const axis = vec3(0.0, 0.0, 1.0).toVar()
      const u = t.div(lifetime)
      vPhase.assign(key.add(n.mul(11.0)).add(u.mul(1.8)))
      const center = vec3(0.0).toVar()
      const radius = vec3(0.1).toVar()

      If(lane.lessThan(2), () => {
        vLayer.assign(0.0)
        const advance = float(1.0).sub(exp(u.mul(-5.0)))
        center.assign(vec3(0.0, u.mul(0.24), float(0.09).add(advance.mul(float(0.14).add(n.mul(0.26))))).add(side.mul(float(0.02).add(u.mul(0.105)))))
        radius.assign(vec3(0.84, 0.96, 1.24).mul(float(0.071).add(float(0.14).add(n.mul(0.09)).mul(u))))
        vStrength.assign(smoothstep(0.025, 0.18, u).mul(float(1.0).sub(smoothstep(0.23, 1.0, u))).mul(0.22))
      }).ElseIf(lane.lessThan(5), () => {
        vLayer.assign(1.0)
        axis.assign(normalize(axis.add(side.mul(float(0.24).add(n.mul(0.71))))))
        const c = axis.mul(float(0.11).add(t.mul(float(3.5).add(n.mul(3.1))))).toVar()
        c.y.subAssign(t.mul(t).mul(3.9))
        center.assign(c)
        radius.assign(vec3(0.017, 0.017, float(0.11).sub(u.mul(0.045))))
        vStrength.assign(float(1.0).sub(u.mul(u)).mul(0.95))
      }).Else(() => {
        const kick = smoothstep(-lead, 0.0, t).mul(float(1.0).sub(smoothstep(0.009, 0.079, t)))
        const size = float(0.89).add(hash1(key).mul(0.18)).mul(float(0.43).add(kick.mul(0.57)))
        vStrength.assign(kick)
        If(lane.equal(5), () => {
          vLayer.assign(2.0)
          center.assign(axis.mul(0.16))
          radius.assign(vec3(0.28, 0.28, 0.41).mul(size))
        }).ElseIf(lane.lessThan(10), () => {
          vLayer.assign(3.0)
          axis.assign(normalize(axis.add(side.mul(float(0.55).add(n.mul(0.71))))))
          const reach = float(0.115).add(n.mul(0.085)).mul(size)
          center.assign(vec3(0.0, 0.0, 0.045).add(axis.mul(reach)))
          radius.assign(vec3(size.mul(0.047), size.mul(0.055), reach))
        }).Else(() => {
          vLayer.assign(4.0)
          center.assign(axis.mul(size.mul(0.328)))
          radius.assign(vec3(0.122, 0.122, 0.33).mul(size))
        })
      })

      const right = normalize(cross(vec3(0.0, 1.0, 0.0), axis))
      const upVec = cross(axis, right)
      const basis = mat3(pose).mul(mat3(right, upVec, axis))
      const entry = positionGeometry.mul(2.0)
      vEntry.assign(entry)
      const offset = basis.mul(entry.mul(radius))
      const centerView = pose.mul(vec4(center, 1.0))
      clipOut.assign(cameraProjectionMatrix.mul(vec4(centerView.xyz.add(offset), 1.0)))
      // transpose(basis) * vec3(0,0,-1) = (vec3(0,0,-1) * basis) in GLSL
      const negZInLocal = basis.transpose().mul(vec3(0.0, 0.0, -1.0))
      vRay.assign(normalize(negZInLocal.div(max(radius, vec3(1e-4)))))
    })

    return clipOut
  })()

  const frag = Fn(() => {
    const ray = normalize(vRay)
    const mid = dot(vEntry, ray).negate()
    const p = vEntry.add(ray.mul(mid))
    const d2 = dot(p, p)
    If(d2.greaterThanEqual(1.0), () => { Discard() })
    const r = sqrt(max(d2, 0.0))
    const grain = dot(sin(vec3(p.y, p.z, p.x).mul(6.4).add(vPhase)), cos(vec3(p.z, p.x, p.y).mul(4.1).sub(vPhase))).mul(0.33)
    const col = vec3(1.0).toVar()
    const alpha = float(0.0).toVar()

    If(vLayer.lessThan(0.5), () => {
      const curl = grain.add(sin(p.x.mul(15.0).add(p.z.mul(7.0)).sub(vPhase.mul(2.0))).mul(0.32))
      alpha.assign(float(1.0).sub(smoothstep(0.05, 1.0, r)).mul(float(0.78).add(curl.mul(0.50))))
      col.assign(mix(vec3(0.29, 0.25, 0.22), vec3(0.48, 0.49, 0.50), float(0.5).add(grain.mul(0.5))))
    }).ElseIf(vLayer.lessThan(1.5), () => {
      col.assign(mix(vec3(1.0, 0.29, 0.026), vec3(1.0, 0.87, 0.44), float(0.5).add(p.z.mul(0.5))))
      alpha.assign(float(1.0).sub(smoothstep(0.23, 1.0, r)))
    }).ElseIf(vLayer.lessThan(2.5), () => {
      col.assign(vec3(1.0, 0.31, 0.023))
      const omr = float(1.0).sub(r)
      alpha.assign(omr.mul(omr).mul(0.44))
    }).Else(() => {
      const heat = clamp(float(1.0).sub(r).sub(p.z.mul(0.18)).add(grain.mul(0.115)), 0.0, 1.0)
      const c0 = mix(vec3(1.0, 0.22, 0.009), vec3(1.0, 0.66, 0.094), smoothstep(0.08, 0.55, heat))
      col.assign(mix(c0, vec3(1.0, 0.97, 0.79), smoothstep(0.45, 0.96, heat)))
      const a0 = smoothstep(0.01, 0.52, heat).mul(float(1.0).sub(smoothstep(0.78, 1.0, r)))
      alpha.assign(select(vLayer.lessThan(3.5), a0.mul(0.79), a0))
    })

    alpha.mulAssign(vStrength)
    If(alpha.lessThan(0.005), () => { Discard() })
    return vec4(col, alpha)
  })()

  return {vertexNode, colorNode: frag.rgb, opacityNode: frag.a}
}

export class RifleFlashes {
  #nodes = new WeakMap()
  constructor() {
    this.box = new BoxGeometry()
    this.geometries = new Map()
  }

  #geometryFor(count) {
    let geo = this.geometries.get(count)
    if (!geo) {
      geo = new InstancedBufferGeometry().copy(this.box)
      geo.instanceCount = count * lanes
      this.geometries.set(count, geo)
    }
    return geo
  }

  create(parent, pulses = RIFLE_PULSES) {
    const releasePose = pulses.map(()=>new Matrix4())
    if (!this.#nodes.has(pulses)) this.#nodes.set(pulses, buildFlashNodes(pulses))
    const material = new MeshBasicNodeMaterial({transparent: true, depthWrite: false, toneMapped: false})
    Object.assign(material, this.#nodes.get(pulses))
    const uniforms = material.uniforms = {
      releasePose: {value: releasePose}, peaks: {value: pulses}, age: {value: 0}, seed: {value: 0},
    }
    const mesh = new Mesh(this.#geometryFor(pulses.length),material)
    mesh.name = 'RifleFlash'
    mesh.userData.skipRemains = true
    mesh.renderOrder = RENDER_ORDER.VFX_PROJECTILE
    mesh.visible = false
    mesh.raycast = ()=>{}
    parent.add(mesh)
    let captured = 0, previous = Infinity, disposed = false
    return {
      update(age,id) {
        if (disposed) return
        mesh.visible = age>=pulses[0]-lead && age<pulses.at(-1)+trail
        if (!mesh.visible || age<previous) captured = 0
        previous = age
        if (!mesh.visible) return
        if (captured<releasePose.length && age>=pulses[captured]) {
          parent.updateWorldMatrix(true,false)
          do {
            releasePose[captured++].copy(parent.matrixWorld)
          } while (captured<releasePose.length && age>=pulses[captured])
        }
        uniforms.age.value = age
        uniforms.seed.value = (id%4093)*.137
      },
      dispose() {
        if (disposed) return
        disposed = true
        mesh.removeFromParent()
        material.dispose()
      }
    }
  }

  dispose() {
    for (const geo of this.geometries.values()) geo.dispose()
    this.geometries.clear()
    this.box?.dispose()
    this.box = null
  }
}
