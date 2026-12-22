// Paint separation is authored with the pieces. No topology heuristics, UV
// island inference or per-team meshes. Keep all the previous export tools.
import * as T from 'three'
import {Foundry} from '../01/foundry.mjs'
import {accessibility} from '../../firebat/07/model/finish.mjs'

const basePaint={
  mirror:'plate',mirrorLight:'light',wing:'plate',liquid:'steel',
  glass:'brass',smoke:'slot',lamp:'brass',bore:'slot',
}

// The same 28-direction bake used by the SCV. Centre the bind pose in
// the Firebat bake volume. The transform never reaches the exported mesh.
function contactLight(parts){
  const pods=parts.some(({bone})=>bone==='PodR')
  const scale=pods?2.30:2.65
  const rest=new T.Matrix4().makeScale(scale,scale,scale).setPosition(0,1.58-(pods ? .63 : .58)*scale,0)
  const records=parts.map(({g:geo})=>({geo,rest}))
  const light=accessibility(records)
  for(const [i,{paint,surface}] of parts.entries()){
    const {geo,offset}=records[i]
    // Retain colour on moving identifiers. Inside recesses and between
    // separate pieces the occlusion does most of the shading.
    let floor=.24
    if(paint==='decal')floor=.90
    else if(paint==='team'||paint==='navy')floor=.70
    else if(surface==='wing')floor=.52
    else if(paint==='light'||paint==='plate')floor=.41
    for(let j=offset;j<offset+geo.attributes.position.count;j++){
      light[j]=floor+(1-floor)*light[j]
    }
  }
  return light
}

export class Exosuit extends Foundry {
  add(joint,surface,g){
    super.add(joint,basePaint[surface]??surface,g)
    this.parts.at(-1).surface=surface
  }
  finish(){
    const result=super.finish(contactLight(this.parts))
    const {colors,coat}=result
    const mirror=[]
    const missile=this.parts.some(p=>p.bone==='PodR')
    let i=0
    for(const {surface,paint,bone,g} of this.parts){
      const a=g.attributes.position
      const lower=/^Bone(Waist|Leg|Calf|Foot|Toe)/.test(bone)
      const type=surface==='liquid'?2:['mirror','mirrorLight','wing'].includes(surface)?1:0
      for(let k=0;k<a.count;k++,i++){
        const x=a.getX(k),y=a.getY(k),z=a.getZ(k)
        const side=(surface==='wing'||surface==='liquid')?Math.sign(x):0
        // Bend the ripple with the front bevel of the shoulder. The fixed
        // upper and lower limits are in bind units, before the scene scale.
        const u=missile?(Math.abs(x)-.290)/.104:(Math.abs(x)-.365)/.218
        const v=missile?(.129-z+.79*(y-.913))/.138:(z-.05+Math.max(0,.988-y)*.79*(z>.04?1:-1))/.253
        mirror.push(type,side,side?u:0,side?v:0)
        const j=3*i,w=4*i
        // A warm crown, darker rolled edge and steel greaves. Preserve
        // the continuous shoulder normals used by the mirror reflection.
        if(paint==='plate'||paint==='light'){
          let value=1
          if(surface==='wing')value=.64+.39*T.MathUtils.smoothstep(g.attributes.normal.getY(k),.10,.87)
          else if(lower)value=paint==='plate' ? .73 : .88
          for(let c=0;c<3;c++)colors[j+c]*=value
        }
        if(surface==='glass'){
          const portrait=g.attributes.tint
          const rgb=portrait?[portrait.getX(k),portrait.getY(k),portrait.getZ(k)]:[.41,.127,.013]
          colors.splice(j,3,...rgb)
          coat.splice(w,4,.24,.71,3,.025)
        }else if(surface==='smoke'){
          colors.splice(j,3,.010,.013,.019)
          coat.splice(w,4,.42,.69,0,.05)
        }else if(surface==='bore'){
          colors.splice(j,3,.004,.005,.007)
          coat.splice(w,4,.91,.08,0,.05)
        }else if(surface==='lamp'){
          colors.splice(j,3,.9,.157,.023)
          coat.splice(w,4,.45,.48,2,.08)
        }
      }
    }
    result.mirror=mirror
    return result
  }
}

// A succession of YZ profiles. Front -> top -> rear -> bottom, looking
// down the +X beam. Shared normals on the rolled shoulders, separate normals
// on the flat inset armor. Zero-overhang mirrored endcap for the other side.
export function span(s,b,paint,side,stations,smooth=false){
  const points=[],indices=[]
  const rings=stations.map(({x,yz})=>yz.map(([y,z])=>[side*x,y,z]))
  const tri=(a,b,c)=>side>0?indices.push(a,b,c):indices.push(c,b,a)
  function fan(poly){
    const n=points.length/3
    for(const p of poly)points.push(...p)
    for(let j=2;j<poly.length;j++)tri(n,n+j-1,n+j)
  }
  const m=rings[0].length
  if(smooth)for(const row of rings)for(const p of row)points.push(...p)
  for(let k=1;k<rings.length;k++)for(let i=0;i<m;i++){
    const j=(i+1)%m,a=rings[k-1],c=rings[k]
    if(smooth){
      const h=(k-1)*m
      tri(h+i,h+m+i,h+m+j)
      tri(h+i,h+m+j,h+j)
    }else fan([a[i],c[i],c[j],a[j]])
  }
  fan(rings[0])
  fan(rings.at(-1).slice().reverse())
  const geo=new T.BufferGeometry().setIndex(indices)
    .setAttribute('position',new T.Float32BufferAttribute(points,3))
  geo.computeVertexNormals()
  s.add(b,paint,geo)
}

export function grille(s,b,pos,rot,width,height,count,frame='light'){
  s.local(pos,rot,()=>{
    s.box(b,frame,[0,0,0],[width,height,.039],.014)
    s.box(b,'slot',[0,0,.019],[width-.021,height-.020,.014],0)
    const step=(height-.033)/count
    for(let i=0;i<count;i++){
      s.box(b,'joint',[0,(i-(count-1)*.5)*step,.027],
        [width-.029,step*.28,.015],0,[-.37,0,0])
    }
  })
}
