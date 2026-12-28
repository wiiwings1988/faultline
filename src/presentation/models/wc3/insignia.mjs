import * as T from 'three'
import {RENDER_ORDER} from '../../render-order.mjs'

// The broken chevrons leave the continuous selection circle and the
// formation colour visible. Facilities use fixed motifs, heroes pulse.
export class FieldInsignia {
  constructor(parent, spec, radius, bias) {
    this.mobile = !spec.building
    const points = []
    const count = this.mobile ? 4 : 6
    const extent = this.mobile ? Math.max(18,radius*1.57) : radius*1.44
    const point = (a,r) => [Math.cos(a)*extent*r,0,Math.sin(a)*extent*r]
    for (let i=0;i<count;i++) {
      const a = Math.PI*i*2/count
      const half = this.mobile ? .42 : .22
      const left = point(a-half,.96), right = point(a+half,.96)
      const tip = point(a,1.08), inner = point(a,.93)
      points.push(...left,...tip,...inner,...right,...tip,...inner)
      if (spec.role === 'recruit' || this.mobile) {
        const diamond = point(a,1.25)
        points.push(...point(a-.08,1.13),...diamond,...point(a+.08,1.13))
      }
    }
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position',new T.Float32BufferAttribute(points,3))
    const material = bias(new T.MeshBasicMaterial({
      color:spec.tint ?? 0xffdb75,blending:T.AdditiveBlending,depthWrite:false,
      transparent:true,side:T.DoubleSide,forceSinglePass:true,toneMapped:false,
    }),3.1)
    this.mesh = new T.Mesh(geometry,material)
    this.mesh.name = this.mobile ? 'commander.insignia' : 'facility.insignia'
    this.mesh.renderOrder = RENDER_ORDER.GROUND_GUIDE
    this.mesh.position.y = .75
    parent.add(this.mesh)
  }
  update(entity,time,relief,position) {
    const mesh = this.mesh
    mesh.visible = !entity.flying && !entity.burrowed && (entity.build ?? 1) >= 1 && entity.started !== false
    if (!mesh.visible) return
    mesh.material.opacity = this.mobile ? .82+.15*Math.sin(time*3.4+entity.id) : .66
    if (!relief || this.x === position.x && this.z === position.z) return
    this.x = position.x
    this.z = position.z
    const p = mesh.geometry.attributes.position
    for (let i=0;i<p.count;i++) {
      p.setY(i,relief(this.x+p.getX(i),this.z+p.getZ(i))-position.y)
    }
    p.needsUpdate = true
    mesh.geometry.computeBoundingSphere()
  }
  dispose() {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
