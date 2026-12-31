// PLACEHOLDER_SC2. WayPointLine's V axis runs from the producer to the
// destination. Keep the original world-space repeat even on long routes.
import * as T from 'three'
import {D} from '../../domain/shared.ts'
import {SC2_SCALE} from '../../units/sc2-terran.ts'
import {sc2DataUnitForKind} from '../../units/sc2-gamedata.generated.ts'
import {applyTacticalGroundDepthBias} from './selection-rings.mjs'

function strip(capacity) {
  const g=new T.PlaneGeometry(1,1,1,capacity)
  g.setAttribute('color',new T.BufferAttribute(new Float32Array((capacity+1)*8),4))
  for (const name of ['position','uv','color']) g.attributes[name].setUsage(T.DynamicDrawUsage)
  return g
}

export function rallyPath(map,route) {
  const material=applyTacticalGroundDepthBias(new T.MeshBasicMaterial({
    map,transparent:true,vertexColors:true,side:T.DoubleSide,depthWrite:false,toneMapped:false,fog:false,
  }),6.8)
  material.forceSinglePass=true
  const mesh=new T.Mesh(strip(128),material)
  mesh.name='SC2 WayPointLine'
  mesh.frustumCulled=false
  mesh.raycast=()=>{}
  mesh.renderOrder=5
  const half=route.width*SC2_SCALE/2
  const tile=route.length*SC2_SCALE
  let previousKind,fromX,fromY,toX,toY,terrain,lastFit
  function fit(e,time,heightAt) {
    const p=e.rally
    if (fromX===e.x && fromY===e.y && toX===p.x && toY===p.y && previousKind===e.kind &&
        terrain===heightAt && (!heightAt || time>=lastFit && time-lastFit<.25)) return
    fromX=e.x;fromY=e.y;toX=p.x;toY=p.y;terrain=heightAt;lastFit=time
    if (previousKind!==e.kind) {
      previousKind=e.kind
      const ability=sc2DataUnitForKind(e.kind)?.abilities?.find(id=>route.colors[id])
      const [a,r,g,b]=route.colors[ability] ?? route.colors.Rally
      material.color.setRGB(r/255,g/255,b/255,T.SRGBColorSpace)
      material.opacity=a/255
    }
    const distance=Math.hypot(p.x-e.x,p.y-e.y)
    const start=(D[e.kind]?.r ?? 0)*1.22+1
    const length=distance-start
    mesh.visible=length>half*2
    if (!mesh.visible) return
    const dx=(p.x-e.x)/distance,dz=(p.y-e.y)/distance
    const n=Math.max(3,Math.ceil(length/(heightAt?8:tile)))
    if (mesh.geometry.attributes.position.count<2*(n+1)) {
      mesh.geometry.dispose()
      mesh.geometry=strip(T.MathUtils.ceilPowerOfTwo(n))
    }
    const {position,uv,color}=mesh.geometry.attributes
    const edge=Math.min(half*2,length/3)
    for (let i=0;i<=n;i++) {
      const d=i===0 ? 0 : i===n ? length : edge+(length-2*edge)*(i-1)/(n-2)
      const alpha=i===0 || i===n ? 0 : 1
      for (let j=0;j<2;j++) {
        const side=j ? half : -half
        const x=e.x+(start+d)*dx-dz*side,z=e.y+(start+d)*dz+dx*side,k=i*2+j
        position.setXYZ(k,x,(heightAt?.(x,z) ?? 0)+1.1,z)
        uv.setXY(k,j,d/tile)
        color.setXYZW(k,1,1,1,alpha)
      }
    }
    mesh.geometry.setDrawRange(0,n*6)
    position.needsUpdate=uv.needsUpdate=color.needsUpdate=true
  }
  return {mesh,fit,dispose(){
    mesh.removeFromParent()
    mesh.geometry.dispose()
    material.dispose()
  }}
}
