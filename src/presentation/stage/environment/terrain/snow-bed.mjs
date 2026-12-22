import {surfaceIds} from '../atlas-materials.mjs'

// Weather deposition is independent of a map's perennial snow. A manual
// ice biome covers its dry land; an authored one follows the source cells.
const powder=surfaceIds.map(id=>id==='G26-01'||id==='G26-02')
export function permanentBed(style,layout,region){
  if(!layout){
    if(style!=='glacier')return null
    return (x,z)=>!region?.fieldAt(x,z).flooded
  }
  const {sampled,width,height}=layout
  if(!sampled?.some(id=>powder[id]))return null
  const stride=width*4
  return (x,z)=>{
    const i=Math.floor(x/16),j=Math.floor(z/16)
    return i>=0&&j>=0&&i<stride&&j<height*4&&powder[sampled[j*stride+i]]===true
  }
}
