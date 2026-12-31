// PLACEHOLDER_SC2. The local command skin owns both preselection and selection.
// They share the click pack's lifetime.
import * as T from 'three'
import {abs,atan,clamp,float,fract,fwidth,length,smoothstep,uniform,uv} from 'three/tsl'
import {SC2_SCALE} from '../../units/sc2-terran.ts'
import {applyTacticalGroundDepthBias} from './selection-rings.mjs'

function ringMaterial(color,map=null) {
  return applyTacticalGroundDepthBias(new T.MeshBasicMaterial({
    map,color,transparent:true,depthWrite:false,fog:false,toneMapped:false,
    polygonOffset:true,polygonOffsetFactor:-2,
  }))
}

// Keep the local rim concentric on large structures. Rotating just the
// preselection UVs lets it follow the same relief as the selection rim.
function scMasks({local,hover,falloff}) {
  const radius=uniform(20).onObjectUpdate(({object})=>object.fieldRingRadius ?? 20)
  const clock=uniform(0).onObjectUpdate(({object})=>object.fieldRingTime ?? 0)
  const p=uv().mul(2).sub(1).div(.82)
  const distance=length(p)
  const edge=distance.sub(1).mul(radius)
  const fade=falloff*SC2_SCALE
  const outside=width=>float(1).sub(smoothstep(width*SC2_SCALE-fade,width*SC2_SCALE+fade,edge))
  const angle=atan(p.y,p.x.add(.00001)).sub(clock.mul(hover.RotationSpeed))
  const sector=fract(angle.mul(hover.SegmentCount/(2*Math.PI)))
  const segments=smoothstep(0,.025,sector).mul(float(1).sub(
    smoothstep(hover.SegmentPercentSolid-.025,hover.SegmentPercentSolid,sector)))
  const inner=-hover.InnerWidth*SC2_SCALE
  const dotted=segments.mul(smoothstep(inner-fade,inner+fade,edge)).mul(outside(hover.OuterWidth))
  const half=local.OuterWidth*SC2_SCALE
  const aa=clamp(fwidth(edge).mul(.65),fade*local.InnerBoundaryFallOffRatio,half)
  const rim=smoothstep(float(half).sub(aa),float(half).add(aa),abs(edge)).oneMinus()
  return [rim.mul(local.Alpha),dotted.mul(hover.Alpha)]
}

export function fieldSelection(art) {
  if (!art.circles) return
  const {circles,colors}=art
  const palette=[colors.Selected,colors.Enemy,colors.Ally]
  const masks=scMasks(circles)
  const entries=[{hover:false,fraction:.82},{hover:true,fraction:.82}]
  const styles=entries.map(entry=>({
    ...entry,
    materials:palette.map(color=>{
      const mat=ringMaterial(color,entry.map)
      if (masks) mat.opacityNode=masks[Number(entry.hover)]
      return mat
    }),
  }))
  return {
    pick(radius,hover) {
      for (const style of styles) {
        if (style.hover===hover && (style.maxSize==null || radius*2<=style.maxSize)) return style
      }
    },
    warmup(holder,plane) {
      for (const {materials} of styles) for (const mat of materials) {
        const mesh=new T.Mesh(plane,mat)
        mesh.frustumCulled=false
        holder.add(mesh)
      }
    },
    dispose() {
      for (const {materials} of styles) for (const mat of materials) mat.dispose()
    },
  }
}
