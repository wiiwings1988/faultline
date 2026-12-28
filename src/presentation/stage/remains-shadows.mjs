import {REVISION} from 'three'

// In r187 each source material gets a fresh shadow Fn, even when the
// underlying mask and maps are identical. The Fn becomes part of the shadow
// shader key. Build it once per shared remains mask. Keep the real material
// on the render item so per-object age, coverage, team and dissolve uniforms
// are still read from the individual mesh in both passes.
export function shareRemainsShadows(renderer) {
  const original=renderer._getShadowNodes
  if(REVISION!=='187'||!renderer.backend?.isWebGPUBackend||typeof original!=='function')return
  const own=Object.hasOwn(renderer,'_getShadowNodes')
  const owners=new WeakMap()
  function shadowNodes(material) {
    const mask=material.maskShadowNode
    if(!material.wreckParams||!mask?.isNode||material.castShadowNode||
      material.castShadowPositionNode||material.positionNode||material.depthNode)
      return original.call(this,material)
    let owner=owners.get(mask)
    if(!owner||owner.map!==material.map||owner.colorNode!==material.colorNode){
      // Three captures a reference to the map's owner. Never retain a
      // pooled material here. Its bindings can change on its next checkout.
      owner={version:0,maskShadowNode:mask,map:material.map,colorNode:material.colorNode}
      owners.set(mask,owner)
    }
    return original.call(this,owner)
  }
  renderer._getShadowNodes=shadowNodes
  return ()=>{
    if(renderer._getShadowNodes!==shadowNodes)return
    if(own)renderer._getShadowNodes=original
    else delete renderer._getShadowNodes
  }
}
