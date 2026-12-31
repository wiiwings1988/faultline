import * as T from 'three'
import {RENDER_ORDER} from '../../render-order.mjs'
import {applyTacticalGroundDepthBias} from '../selection-rings.mjs'

// Keep the selection ring inside the feathered edge, as in the 512 px study.
const half = 256
const planeExtent = (radius,tier) => radius * 1.34 * tier.size
export const markerRadius = (radius,tier) => planeExtent(radius,tier) * (151/half)

// One white falloff shared by every player. Tint only the instance material.
export function bakeGlow() {
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=half*2
  const g=canvas.getContext('2d')
  const gradient=g.createRadialGradient(half,half,0,half,half,half)
  for(const [at,alpha] of [[0,1],[.14,.98],[.28,.83],[.44,.54],[.59,.27],[.75,.09],[.91,.012],[1,0]]){
    gradient.addColorStop(at,`rgba(255,255,255,${alpha})`)
  }
  g.fillStyle=gradient
  g.fillRect(0,0,canvas.width,canvas.height)
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace
  return map
}

export class GroundHalo {
  constructor(base,map) {
    this.disk=new T.PlaneGeometry(2,2,12,12).rotateX(-Math.PI/2)
    const material=applyTacticalGroundDepthBias(new T.MeshBasicMaterial({
      transparent:true,depthWrite:false,toneMapped:false,map,blending:T.AdditiveBlending,
    }),2.7)
    this.glow=new T.Mesh(this.disk,material)
    this.glow.name='hero.marker.glow'
    this.glow.renderOrder=RENDER_ORDER.GROUND_GUIDE+.1
    base.add(this.glow)
  }
  update(actor,radius,tier,color,heightAt,coverAt) {
    this.glow.visible=!actor.e.flying&&!actor.e.burrowed
    if(!this.glow.visible)return
    if(color!==this.color){
      this.glow.material.color.set(color)
      this.color=color
    }
    this.glow.material.opacity=.62*(tier.level===3 ? 1.08 : 1)
    const ring=actor.ring

    const {x,y,z}=actor.base.position
    // Follow the normal selection pulse without rescaling the hero model.
    const pulse=ring.visible ? ring.scale.x/actor.ringScale : 1
    const extent=planeExtent(radius,tier)*pulse
    const lift=ring.visible ? ring.position.y : .7+(coverAt?.(x,z,radius)??0)
    this.glow.position.y=lift
    const changed=extent!==this.extent
    if(changed) {
      this.extent=extent
      this.glow.scale.set(extent,1,extent)
    }
    if(!actor.relief || (!changed && x===this.x && z===this.z && y===this.y))return
    this.x=x; this.y=y; this.z=z
    const p=this.disk.attributes.position
    for(let i=0;i<p.count;i++){
      p.setY(i,heightAt(x+p.getX(i)*extent,z+p.getZ(i)*extent)-y)
    }
    p.needsUpdate=true
    this.disk.computeBoundingSphere()
  }
  dispose() {
    this.glow.removeFromParent()
    this.glow.material.dispose()
    this.disk.dispose()
  }
}
