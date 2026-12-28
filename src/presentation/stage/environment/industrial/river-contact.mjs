import * as T from 'three'
import {If, abs, dot, float, length, max, min, mix, sin, smoothstep, vec2, vec3} from 'three/tsl'
import {buildOceanMaterial} from '../coastal/materials.mjs'
import {getEnvMeta} from '../tsl-material.mjs'

// Reuse the river's exact displaced surface and current for the waterline.
// Swap only the touched block(s), before any other style takes ownership.
export function riverContact(ground,mount){
  const original=ground.river.material
  const cfg=getEnvMeta(original).oceanConfig
  const mouths=[4,15].map(z=>new T.Vector3(-270,0,z).applyMatrix4(mount.matrixWorld))
  const scale=new T.Vector3().setFromMatrixScale(mount.matrixWorld).x
  const blocks=[]
  ground.root.traverse(mesh=>{
    // The live river may still be wearing another atlas while we prepare.
    // Match the surveyed water geometry, then check material ownership
    // again on activation, after the outgoing atlas has been unbound.
    if(!mesh.isMesh||!mesh.name.startsWith('storm.river')||!mesh.geometry.attributes.current)return
    const g=mesh.geometry
    if(!g.boundingBox)g.computeBoundingBox()
    const a=g.boundingBox.clone().expandByScalar(44)
    if(mouths.some(p=>a.containsPoint(new T.Vector3(p.x,ground.seaLevel,p.z))))blocks.push(mesh)
  })
  const {material}=buildOceanMaterial(cfg.mask,{
    sharedUniforms:cfg.uniforms,stormRiver:true,air:cfg.air,size:cfg.size,
    liquidHook:({pos,oldColour,time,running,riverData,wash})=>{
      const colour=oldColour.toVar()
      const centre=vec2(mouths[0].x,mouths[0].z)
      const offset=pos.sub(centre)
      If(dot(offset,offset).lessThan(50*50),()=>{
        const flow=riverData.xy.div(max(.01,length(riverData.xy)))
        const foam=float(0).toVar(),occlusion=float(0).toVar()
        for(const mouth of mouths){
          const delta=pos.sub(vec2(mouth.x,mouth.z)).div(scale)
          const along=dot(delta,flow)
          const noise=running.y.mul(3.1).add(running.x.mul(1.9))
          const radial=length(delta).sub(5).add(noise)
          const plume=smoothstep(0,7,along).mul(smoothstep(9,30,along).oneMinus())
          const side=abs(dot(delta,vec2(flow.y,flow.x.negate()))).sub(along.mul(.15)).add(noise)
          const wave=sin(radial.mul(1.62).sub(time.mul(3.54))).mul(.35).add(.65)
          const collar=smoothstep(.2,5.9,radial).oneMinus().mul(wave)
          const downstream=plume.mul(smoothstep(2,7,side).oneMinus())
          foam.assign(max(foam,max(collar,downstream).mul(smoothstep(.16,.77,wash.add(running.y)))))
          occlusion.assign(max(occlusion,smoothstep(-.2,6.5,radial).oneMinus()))
        }
        const deep=oldColour.mul(float(1).sub(occlusion.mul(.48)))
        colour.assign(mix(deep,vec3(.77,.92,.85),min(.84,foam.mul(.89))))
      })
      return colour
    },
  })
  return {
    material,
    show(active){
      for(const node of blocks){
        if(active&&node.material===original)node.material=material
        if(!active&&node.material===material)node.material=original
      }
    },
    dispose(){this.show(false);material.dispose()},
  }
}
