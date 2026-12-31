import * as T from 'three'
import {applyTacticalGroundDepthBias} from './selection-rings.mjs'

// Secondary limits (minimum range, Cyclone lock tether, Zealot minimum charge,
// Baneling splash) share one reusable draw while native cursor textures mark
// the primary casting distance and area of effect.
const STEPS = 96
export function castDetails() {
  const geometry = new T.BufferGeometry()
  const position = new T.BufferAttribute(new Float32Array(3 * STEPS * 6 * 3), 3).setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('position', position)
  geometry.setDrawRange(0, 0)
  const material = applyTacticalGroundDepthBias(new T.MeshBasicMaterial({
    color: 0xffe4a1, transparent: true, side: T.DoubleSide, depthWrite: false, toneMapped: false, fog: false,
  }), 6.9)
  material.forceSinglePass = true
  const mesh = new T.Mesh(geometry, material)
  mesh.renderOrder = 9
  mesh.visible = false
  mesh.frustumCulled = false
  mesh.raycast = () => {}
  let index = 0, sample
  function vertex(x, y) {
    position.setXYZ(index++, x, (sample?.(x, y) ?? 0) + 1.3, y)
  }
  function segment(ax, ay, bx, by, half = 1.15) {
    const length = Math.hypot(bx - ax, by - ay)
    if (length < .001) return
    const x = (ay - by) * half / length, y = (bx - ax) * half / length
    vertex(ax + x, ay + y); vertex(ax - x, ay - y); vertex(bx + x, by + y)
    vertex(bx + x, by + y); vertex(ax - x, ay - y); vertex(bx - x, by - y)
  }
  function arc(center, r, start = 0, count = STEPS) {
    let x = center.x + r * Math.cos(start), y = center.y + r * Math.sin(start)
    for (let i = 1; i <= count; i++) {
      const t = start + 2 * Math.PI * i / STEPS
      const nx = center.x + r * Math.cos(t), ny = center.y + r * Math.sin(t)
      segment(x, y, nx, ny)
      x = nx; y = ny
    }
  }
  function draw(plan, heightAt) {
    index = 0
    sample = heightAt
    if (plan.rings) for (const {center, radius} of plan.rings) arc(center, radius)
    mesh.visible = index > 0
    if (!index) return
    geometry.setDrawRange(0, index)
    position.needsUpdate = true
    material.opacity = plan.approach ? .44 : .82
  }
  return {
    mesh,
    draw,
    dispose() {
      mesh.removeFromParent()
      geometry.dispose()
      material.dispose()
    },
  }
}
