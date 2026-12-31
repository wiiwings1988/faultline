// PLACEHOLDER_SC2. Only the lobby's cloned hair mesh gets this denser rig.
// Use the long Edem ponytail, Udea side locks and shorter temple chains as
// density references. Each entry splits one of T1's original spans.
import * as T from 'three'

const layout=[
  {kind:'back',spans:[3,2,2],tipY:.451},
  {kind:'outer',spans:[2,2,1],tipY:.495},
  {kind:'temple',spans:[2,1],tipY:.672},
]
const {clamp}=T.MathUtils

// Cubic B-spline weights blend through each pivot. Clamp repeated end knots
// to the same bone so the four weights still sum to one at a root or tip.
export function lockWeights(at,count,emit){
  // Pin the first ring inside the hairline completely to the root.
  const t=at-.5*(1-T.MathUtils.smoothstep(at,-.5,.5))
  const j=Math.floor(t),f=t-j,g=1-f
  emit(clamp(j-1,0,count-1),g*g*g/6)
  emit(clamp(j,0,count-1),(4-6*f*f+3*f*f*f)/6)
  emit(clamp(j+1,0,count-1),(4-6*g*g+3*g*g*g)/6)
  emit(clamp(j+2,0,count-1),f*f*f/6)
}

function refine(skin,hair,side,{kind,spans,tipY},sources){
  const suffix=side<0?'R':'L'
  const stem=kind==='temple'?'braid':kind==='back'?'braidM':'braid'+suffix
  const original=spans.map((_,i)=>hair.getObjectByName('KRI_'+stem+'_0'+(i+1)+'_'+suffix+'_SkinPoint'))
  const {bones,boneInverses}=skin
  const ids=original.map(bone=>bones.indexOf(bone))
  if(ids.includes(-1))throw Error('凯瑞甘发辫缺少蒙皮关节 '+stem+'_'+suffix)
  const knots=[],joints=[],height=[]
  const chain={kind,side,knots,joints,height}
  const y=id=>boneInverses[id].clone().invert().elements[13]
  // The GLB bind frame is Y up. T1's locks descend monotonically, including
  // their last section beyond the final original joint.
  const levels=ids.map(y)
  const last=original.length-1
  const tail=original[last].position.clone().multiplyScalar(
    (levels[last]-tipY)/(levels[last-1]-levels[last]))
  for(let i=0;i<original.length;i++){
    const joint=original[i],next=original[i+1],steps=spans[i]
    sources.set(ids[i],chain)
    const step=(next?next.position.clone():tail).divideScalar(steps)
    let parent=joint,id=ids[i]
    for(let j=0;j<steps;j++){
      if(j){
        const link=new T.Bone()
        link.name=joint.name+'_bend_'+j
        link.position.copy(step)
        parent.add(link)
        // Translation relative to the unposed parent, never the animated
        // world matrix. Preserve all original inverse bind matrices.
        const inverse=new T.Matrix4().makeTranslation(-step.x,-step.y,-step.z).multiply(boneInverses[id])
        id=bones.push(link)-1
        boneInverses.push(inverse)
        parent=link
      }
      joints.push(parent)
      knots.push(id)
      height.push(y(id))
    }
    if(next&&steps>1){
      next.position.copy(step)
      parent.add(next)
    }
    if(!next)chain.tip=step
  }
  // Preserve length on the original pivots. The wind solver determines
  // lateral sweep, including on the innermost pair of braids.
  if(kind!=='temple'){
    original[1].scale.z=1.4
    original[2].scale.z=1.18
  }
  return chain
}

function coordinate({height},y){
  let j=1
  while(j<height.length-1&&y<height[j])j++
  return j-1.5+(height[j-1]-y)/(height[j-1]-height[j])
}

// Long hair-card edges span nearly a whole new link. Bisect those edges
// once, sharing the new vertex across adjacent faces. Interpolate both UV
// channels and the authored normals, but never interpolate joint indices.
function refineCards(source){
  const {position}=source.attributes
  const pairs=[],cache=new Map(),index=[]
  function midpoint(a,b){
    if(a>=position.count||b>=position.count)return
    if(Math.abs(position.getY(a)-position.getY(b))<.018)return
    const key=Math.min(a,b)*position.count+Math.max(a,b)
    if(!cache.has(key)){
      cache.set(key,position.count+pairs.length)
      pairs.push([a,b])
    }
    return cache.get(key)
  }
  function triangle(a,b,c){
    const ab=midpoint(a,b),bc=midpoint(b,c),ca=midpoint(c,a)
    if(ab!==undefined){
      triangle(a,ab,c)
      triangle(ab,b,c)
    }else if(bc!==undefined){
      triangle(b,bc,a)
      triangle(bc,c,a)
    }else if(ca!==undefined){
      triangle(c,ca,b)
      triangle(ca,a,b)
    }else index.push(a,b,c)
  }
  const ids=source.index.array
  for(let i=0;i<ids.length;i+=3)triangle(ids[i],ids[i+1],ids[i+2])
  const geo=new T.BufferGeometry()
  geo.setIndex(index)
  for(const [name,attr] of Object.entries(source.attributes)){
    if(name==='skinIndex'||name==='skinWeight')continue
    const stride=attr.itemSize
    const dst=new T.BufferAttribute(new Float32Array((attr.count+pairs.length)*stride),stride)
    for(let i=0;i<attr.count;i++)for(let k=0;k<stride;k++){
      dst.setComponent(i,k,attr.getComponent(i,k))
    }
    pairs.forEach(([a,b],j)=>{
      for(let k=0;k<stride;k++){
        dst.setComponent(attr.count+j,k,(attr.getComponent(a,k)+attr.getComponent(b,k))*.5)
      }
    })
    geo.setAttribute(name,dst)
  }
  geo.normalizeNormals()
  return {geo,pairs}
}

// Preserve the original scalp/face contribution and the membership of each
// strand. Repartition only the braid share, retaining four influences.
function reskin(mesh,sources){
  const {geo,pairs}=refineCards(mesh.geometry)
  const {position}=geo.attributes
  const {skinIndex,skinWeight}=mesh.geometry.attributes
  const joints=new Uint16Array(position.count*4),weights=new Float32Array(position.count*4)
  const p=new T.Vector3(),groups=new Map(),moving=new Map(),fixed=new Map()
  function collect(v,share){
    for(let k=0;k<4;k++){
      const id=skinIndex.getComponent(v,k),w=skinWeight.getComponent(v,k)*share
      if(!w)continue
      const group=sources.get(id)
      if(group)groups.set(group,(groups.get(group)??0)+w)
      else fixed.set(id,(fixed.get(id)??0)+w)
    }
  }
  const strongest=(map,n)=>[...map].sort((a,b)=>b[1]-a[1]).slice(0,n)
  const sum=list=>list.reduce((total,pair)=>total+pair[1],0)
  for(let i=0;i<position.count;i++){
    groups.clear()
    moving.clear()
    fixed.clear()
    if(i<skinIndex.count)collect(i,1)
    else{
      const [a,b]=pairs[i-skinIndex.count]
      collect(a,.5)
      collect(b,.5)
    }
    p.fromBufferAttribute(position,i).applyMatrix4(mesh.bindMatrix)
    for(const [chain,total] of groups){
      lockWeights(coordinate(chain,p.y),chain.knots.length,(k,w)=>{
        const id=chain.knots[k]
        moving.set(id,(moving.get(id)??0)+total*w)
      })
    }
    const anchors=strongest(fixed,moving.size?3:4)
    const active=strongest(moving,4-anchors.length)
    const fixedMass=active.length?Math.min(1,sum(anchors)):1
    let slot=i*4
    for(const [list,mass] of [[anchors,fixedMass],[active,1-fixedMass]]){
      if(!list.length)continue
      const scale=mass/sum(list)
      for(const [id,w] of list){
        joints[slot]=id
        weights[slot++]=w*scale
      }
    }
  }
  geo.setAttribute('skinIndex',new T.BufferAttribute(joints,4))
  geo.setAttribute('skinWeight',new T.BufferAttribute(weights,4))
  return geo
}

export function refineBraids(mesh,hair){
  if(!mesh?.isSkinnedMesh)throw Error('凯瑞甘缺少头发蒙皮网格')
  const original=mesh.skeleton
  const skin={bones:original.bones.slice(),boneInverses:original.boneInverses.slice()}
  const sources=new Map(),chains=[]
  for(const side of [1,-1]){
    for(const spec of layout)chains.push(refine(skin,hair,side,spec,sources))
  }
  mesh.geometry=reskin(mesh,sources)
  mesh.bind(new T.Skeleton(skin.bones,skin.boneInverses),mesh.bindMatrix)
  return chains
}
