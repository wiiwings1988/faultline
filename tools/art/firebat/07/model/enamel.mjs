import {Color,Group,Vector3} from 'three'
import {buildPack} from './pack.mjs'

export const finish='#93867B'
const shoulder='Cobalt shell_ivory',chassis='Chassis_ivory'
export const batches=[shoulder,chassis]
const key=(x,y,z)=>[x,y,z].map(n=>Math.round(Math.fround(n)*1e6)).join(',')

// The tank jackets, lumbar support, centre stripe and chest share one
// Chassis_ivory batch. Recover just Pack.R and Pack.L in Chassis space.
// As with leg-parts, the LOD reducer collapses onto existing positions.
function tankPositions(){
  const pivot=new Group()
  pivot.position.y=-1.49
  const pack=buildPack(pivot,{})
  pivot.updateMatrixWorld(true)
  const points=new Set(),v=new Vector3()
  for(const side of ['R','L'])pack.getObjectByName('Pack.'+side).traverse(mesh=>{
    if(!mesh.isMesh)return
    const a=mesh.geometry.attributes.position
    for(let i=0;i<a.count;i++){
      v.fromBufferAttribute(a,i).applyMatrix4(mesh.matrixWorld)
      points.add(key(v.x,v.y,v.z))
    }
  })
  return points
}

// Preserve the baked accessibility, scratches and shared ivory material.
// Ratios use linear RGB since COLOR_0 multiplies baseColorFactor in glTF.
export function tint(name,positions,colors,base,extras){
  if(extras.firebatEnamel===finish)return 0
  const previous=extras.firebatEnamel?new Color(extras.firebatEnamel).toArray():base
  const scale=new Color(finish).toArray().map((x,k)=>x/previous[k])
  const tanks=name===chassis?tankPositions():null
  let count=0
  for(let i=0;i<positions.length;i+=3){
    if(tanks&&!tanks.has(key(positions[i],positions[i+1],positions[i+2])))continue
    for(let k=0;k<3;k++)colors[i+k]*=scale[k]
    count++
  }
  if(!count)throw Error('Missing Firebat 07 enamel on '+name)
  extras.firebatEnamel=finish
  return count
}

// Run after simplification: low.mjs uses the original AO in collapse costs.
export function paintArmour(root){
  for(const name of batches){
    const {geometry:g,material}=root.getObjectByName(name)
    tint(name,g.attributes.position.array,g.attributes.color.array,material.color.toArray(),g.userData)
  }
}

