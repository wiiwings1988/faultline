import * as T from 'three'
import {surfaceIds} from './atlas-materials.mjs'

// A single authored face or footprint covers [0,1]² once. The atlas keeps
// its original sampling state for the ground and other material instances.
// The caller owns just the returned material, never its source textures.
export function atlasSurface(assets,id,options={}){
  const index=surfaceIds.indexOf(id)
  if(index<0)throw Error('地貌图集缺少款号 '+id)
  const {color,normal,mask}=assets.textures
  const material=new T.MeshStandardMaterial({
    name:id,map:color,normalMap:normal,roughnessMap:mask,
    metalness:1,roughness:1,...options,
  })
  const origin=new T.Vector2(index%6,Math.floor(index/6))
  if(id==='G13-01')material.defines={...material.defines,OPEN_GRATE:1}
  material.customProgramCacheKey=()=>'atlas.surface.patch.01'
  material.onBeforeCompile=shader=>{
    shader.uniforms.patchCell={value:origin}
    // This top-left atlas has flipY=false. Change the UV before computing
    // the tangent frame, so its bitangent follows the image's down axis.
    shader.vertexShader=shader.vertexShader
      .replace('#include <common>','#include <common>\nuniform vec2 patchCell;')
      .replace('#include <uv_vertex>',`#include <uv_vertex>
        vMapUv=(patchCell*512.+8.+vec2(uv.x,1.-uv.y)*496.)/3072.;
        vNormalMapUv=vMapUv;`)
    // Limit the filter footprint to the baked gutter. Preserve the engine's
    // metalness and normal includes for the shared wet-deck and snow stages.
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <map_fragment>',`
        vec2 patchDx=clamp(dFdx(vMapUv),vec2(-.00178),vec2(.00178));
        vec2 patchDy=clamp(dFdy(vMapUv),vec2(-.00178),vec2(.00178));
        diffuseColor*=sRGBTransferEOTF(textureGrad(map,vMapUv,patchDx,patchDy));
        vec3 patchMask=textureGrad(roughnessMap,vMapUv,patchDx,patchDy).rgb;
        #ifdef OPEN_GRATE
          if(patchMask.g<.23)discard;
        #endif
      `)
      .replace('#include <roughnessmap_fragment>','float roughnessFactor=roughness*patchMask.r;')
      .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\nmetalnessFactor*=patchMask.g;')
      .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance+=diffuseColor.rgb*max(0.,patchMask.b-.025);')
  }
  return material
}
