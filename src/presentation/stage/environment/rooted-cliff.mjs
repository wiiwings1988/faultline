import * as T from 'three'
import {smooth,wave} from './terrain/surface.ts'

// Pigments are in linear space. Use the original per-leaf variation, with
// cooler, darker interiors and yellow-green shoots on the sunlit clusters.
export function tintCliffPart(node){
  const g=node.geometry,p=g.attributes.position
  if(node.name==='D52_Crown'){
    const c=g.attributes.color
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),z=p.getZ(i),h=p.getY(i)
      const light=smooth(143,188,h+15*(wave(253,x/21,z/18)-.42))
      const tip=smooth(.045,.19,c.getY(i))
      const warmth=.62*light+.38*tip
      c.setXYZ(i,c.getX(i)*(.96+2.61*warmth),
        c.getY(i)*(1.07+1.20*warmth),c.getZ(i)*(2.55-1.21*warmth))
    }
    c.needsUpdate=true
  }else if(['A_Slate','E03_West','E03_East'].includes(node.name)){
    // The folded rock meets darker, less blue basalt on either side.
    // All three parts use the same coordinates at their shared end loops.
    const pigment=new Float32Array(p.count*3)
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),z=p.getZ(i),h=p.getY(i)
      const grain=wave(386,x/25,(h+.32*z)/12)
      const shelf=wave(171,x/33,h/37)
      const toe=1-smooth(-1,23,h)
      const blend=smooth(24,157,Math.abs(x-14)+22*(shelf-.5))
      const value=(.84+.19*grain+.10*shelf)*(1-.33*blend-.26*toe)
      pigment.set([value*(1.28+.17*shelf),value*(.98+.08*grain),value*(.78-.14*shelf)],i*3)
    }
    g.setAttribute('color',new T.BufferAttribute(pigment,3))
    node.material.vertexColors=true
  }
}

function deform(root,profile,yieldFrame,shouldYield){
  const meshes=[]
  root.traverse(node=>{
    if(node.isMesh&&!node.name.startsWith('D52_'))meshes.push(node.geometry)
  })
  // The lab calls this synchronously. During a live style change the same
  // vertex profile runs in slices on geometry owned by the hidden layer.
  let index=0,i=0
  function advance(){
    while(index<meshes.length){
      const g=meshes[index],p=g.attributes.position
      const end=Math.min(i+8192,p.count)
      for(;i<end;i++)profile(p,i,p.getX(i),p.getY(i),p.getZ(i))
      if(i===p.count){
        p.needsUpdate=true
        g.computeVertexNormals()
        g.computeBoundingSphere()
        g.computeBoundingBox()
        index++
        i=0
      }
      if(shouldYield?.())return yieldFrame().then(advance)
    }
  }
  return advance()
}

// Preserve both authored seams, running the far ends behind the host shelf
// in irregular ledges. Topsoil and small plants follow exactly the same fold.
export function blendLabEnds(scene){
  deform(scene,(p,i,x,h,z)=>{
    const d=x<0?-x:x-64
    const t=smooth(105,178,d)
    const fault=wave(122,x/17,h/12)-.5
    const fold=smooth(110,164,d+fault*18)
    const shoulder=smooth(35,82,h)
    p.setXYZ(i,x+Math.sign(x)*t*(34+fault*12),
      h-(.64*h+16)*t*t+5*fold*fault,
      z-(14+36*shoulder)*t*t+fold*(6+fault*13))
  })
}

// Take the crest of the original height field, filtering the small steps
// between adjacent 16-unit triangles without introducing a new walk surface.
function cliffLine(region,anchor){
  const offsets=[],width=264
  for(let dx=-width;dx<=width;dx+=4){
    let z=anchor.z-110
    while(z<anchor.z+140&&region.heightAt(anchor.x+dx,z)>70)z+=3
    offsets.push(z-anchor.z)
  }
  const at=i=>offsets[T.MathUtils.clamp(i,0,offsets.length-1)]
  const line=offsets.map((_,i)=>(at(i-4)+2*at(i-2)+3*at(i)+2*at(i+2)+at(i+4))/9)
  return dx=>{
    const f=T.MathUtils.clamp((dx+width)/4,0,line.length-1)
    return T.MathUtils.lerp(line[Math.floor(f)],line[Math.ceil(f)],f%1)
  }
}

// This seam runs along the existing south cliff. The central fork remains
// rigid, while the shale shelves continue west and east into the headland.
export function wrapShore(group,region,anchor,yieldFrame,shouldYield){
  const edge=cliffLine(region,anchor)
  group.position.set(anchor.x,anchor.h,anchor.z)
  group.scale.set(1.52,1.62,.78)
  for(const node of group.children)if(node.name.startsWith('D52_'))node.position.set(-14,0,-12)
  return deform(group,(p,i,x,h,z)=>{
    const u=x-14,side=Math.sign(u),d=Math.abs(u)
    const span=Math.max(0,d-70)
    const dx=side*(Math.min(d,70)+span/(1+span/186))
    const end=smooth(97,u<0?182:220,d)
    const rim=smooth(47,110,d)
    const seam=edge(dx*group.scale.x)
    const vein=wave(438,x/14,h/8)-.5
    const shore=smooth(63,116,d)*(1-smooth(124,186,d))
    const apron=(1-smooth(20,76,h))*shore
    const depth=(seam+24-35*end+vein*8)*rim+apron*(dx>0?66:26)
    p.setXYZ(i,dx,h-(h*.36+16)*end+4*vein*rim,z-12+depth/group.scale.z)
  },yieldFrame,shouldYield)
}

// Single stones sit inside the surveyed obstruction. Let the lip break
// across staggered bedding instead of flattening the sides into a trapezoid.
export function fitOutcrop(root,yieldFrame,shouldYield){
  return deform(root,(p,i,x,h,z)=>{
    const u=x-14,d=Math.abs(u),vein=wave(438,x/12,h/9)-.5
    const edge=smooth(36,73,d)
    const step=smooth(40,74,d+vein*17)
    const shelf=smooth(16,80,h)
    p.setXYZ(i,u+edge*(vein*10-3*shelf)*Math.sign(u),
      h-step*(.64*h+17)+vein*6*edge,(z-12)*(1-.31*edge)-edge*(6+16*shelf-vein*15))
  },yieldFrame,shouldYield)
}

// Find a front-facing, steep ledge wide enough for the whole fork. A rock
// placed at the centre height of the ridge leaves both toes above the air
// when the near side drops by a full level. Here we measure the lower floor
// separately and drape the stone, wood and planting with the same section.
export function frontLedge(anchor,region){
  if(!region||anchor.quay||anchor.r<52)return null
  const {x,z,r}=anchor,stations=[]
  for(let i=-6;i<=6;i++){
    const u=x+i*r/6
    let v=z
    while(v<=z+r+82&&v<region.size.height-8&&!region.walkable({x:u,y:v}))v+=2
    if(v>z+r+82||v>=region.size.height-8)return null
    const floor=region.heightAt(u,v+4),top=region.heightAt(u,v-27)
    if(top-floor<48||region.fieldAt(u,v+4).ramp)return null
    stations.push({v,top,floor})
  }
  const mid=stations[6],rise=mid.top-mid.floor
  if(stations.some(p=>Math.abs(p.floor-mid.floor)>6||Math.abs(p.v-mid.v)>34))return null
  return {stations,rise,mid}
}

export async function seatLedge(group,{x,r,z},ledge,region,yieldFrame,shouldYield){
  const {stations,rise,mid}=ledge
  const width=r/74,base=mid.floor-3,stretch=(rise+10)/79
  // Continue both strata beyond the trunk into the surrounding terrain.
  // Sample the boundary of the actual lower floor, including stepped lips.
  const sides=[]
  for(let i=-44;i<=44;i++){
    const u=x+i*5
    let v=z-24
    while(v<mid.v+40&&!region.walkable({x:u,y:v}))v+=2
    sides.push(v-mid.v)
  }
  const bend=d=>{
    const t=T.MathUtils.clamp(d/74*6+6,0,12)
    const here=T.MathUtils.lerp(stations[Math.floor(t)].v,stations[Math.ceil(t)].v,t%1)-mid.v
    const f=T.MathUtils.clamp(d*width/5+44,1,86),i=Math.floor(f)
    const outer=T.MathUtils.lerp(sides[i],sides[i+1],f-i)
    return T.MathUtils.lerp(here,outer,smooth(43,70,Math.abs(d)))
  }
  group.position.set(x,base,mid.v)
  group.userData.height=83*stretch+94*width
  group.userData.landmarkScale=width
  for(const node of group.children){
    if(!node.isMesh)continue
    if(node.name.startsWith('D52_')){
      node.scale.setScalar(width)
      node.position.set(-14*width,79*(stretch-width),-5*width-12)
      continue
    }
    node.geometry=node.geometry.clone()
    const g=node.geometry,p=g.attributes.position
    for(let i=0;i<p.count;i++){
      if((i&8191)===0&&shouldYield?.())await yieldFrame()
      const u=p.getX(i)-14,h=p.getY(i),v=p.getZ(i)
      const lip=smooth(72,98,h),drop=smooth(114,u<0?179:216,Math.abs(u))
      const knee=1-smooth(1,15,h)
      const bed=bend(u)*.58+(bend(u-6)+bend(u+6))*.21
      const foot=18+23*knee-16*smooth(30,63,h)
      const flank=drop*(16+12*wave(5,u/12,h/9))
      const rockZ=bed-15*T.MathUtils.clamp(h/79,0,1)+(v-foot)*.46+5-flank
      const woodZ=(v-5)*width-12
      const y=Math.min(79,h)*stretch+Math.max(h-79,0)*width
      p.setXYZ(i,u*width,y-flank,T.MathUtils.lerp(rockZ,woodZ,lip*(1-smooth(40,74,Math.abs(u)))))
    }
    g.computeVertexNormals()
    g.computeBoundingBox()
    g.computeBoundingSphere()
  }
}

// The narrow roots remain connected to the fork when the face is fitted
// to a tall escarpment. Control points use the D52-02 buttress coordinates.
// Each runner enters the recess behind a different layer of shale.
export function addAnchoringRoots(scene){
  const paths=[
    [[16,48,25,4.4],[12,42,28,3.6],[10,36,28,3.1],[4,32,27,2.8],[-6,30,25,2.33],[-19,25,24,1.96],[-29,25,22,1.48],[-39,22,25,1.18],[-42,18,26,.77],[-49,16,16,.11]],
    [[-5,30,25,1.68],[-10,28,25,1.44],[-17,19,25,1.13],[-23,16,25,.9],[-29,10,27,.76],[-32,8,29,.5],[-38,5,25,.17]],
    [[-26,25,22,1.08],[-30,28,21,.84],[-35,29,20,.62],[-37,27,15,.12]],
    [[39,31,29,3.51],[46,32,30,2.6],[53,31,31,2.19],[63,25,30,1.84],[71,24,28,1.26],[77,18,22,.72],[78,14,13,.14]],
    [[58,28,30,1.6],[62,23,30,1.14],[61,18,29,.73],[65,15,24,.18]],
    [[27,35,27,3.15],[29,29,29,2.69],[34,21,27,2.06],[32,15,24,1.57],[30,12,23,1.1],[24,10,22,.74],[19,5,27,.49],[14,2,27,.13]],
    [[33,21,27,1.49],[38,17,25,1.06],[40,10,26,.61],[44,7,24,.16]],
    [[-10,12,30,2.84],[-15,8,32,2.27],[-23,6,33,1.7],[-27,2,37,1.11],[-34,1,39,.79],[-42,-2,40,.13]]
  ]
  const points=[],colors=[],indices=[],sides=9
  for(const path of paths){
    const spline=new T.CatmullRomCurve3(path.map(([x,y,z])=>new T.Vector3(x,y,z)))
    let across=new T.Vector3(0,0,1)
    const steps=(path.length-1)*5
    for(let i=0;i<=steps;i++){
      const f=i/steps,p=spline.getPoint(f),axis=spline.getTangent(f)
      const k=Math.min(path.length-2,Math.floor(i/5)),radius=T.MathUtils.lerp(path[k][3],path[k+1][3],i/5-k)
      across.addScaledVector(axis,-axis.dot(across)).normalize()
      const side=new T.Vector3().crossVectors(axis,across)
      const start=points.length/3
      for(let j=0;j<sides;j++){
        const a=2*Math.PI*j/sides,groove=Math.sin(3*a+1.7*f)
        const d=radius*(1+.14*groove+.09*Math.sin(4*a-3*f))
        const v=p.clone().addScaledVector(across,d*Math.cos(a)).addScaledVector(side,d*Math.sin(a))
        points.push(v.x,v.y,v.z)
        const pigment=(.64+.29*groove+.29*wave(27,p.x/4,p.y/5))*(.65+.35*smooth(0,6,p.y))
        colors.push(.143*pigment,.103*pigment,.064*pigment)
        if(i){
          const u=start+j,w=start+(j+1)%sides
          indices.push(u-sides,w-sides,u,u,w-sides,w)
        }
      }
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(points,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.setIndex(indices)
  g.computeVertexNormals()
  const roots=new T.Mesh(g,new T.MeshStandardMaterial({vertexColors:true,roughness:.87}))
  roots.name='C_Anchors'
  scene.add(roots)
}
