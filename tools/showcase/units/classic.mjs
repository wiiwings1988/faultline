// Preserve the original rig samplers, surface shaders, strike trails and
// software renderers from the Anvil and Crown studies behind a common clock.
import {loadModel as anvil} from '../classic/anvil/model.mjs'
import {loadModel as crown} from '../classic/crown/model.mjs'
import {makeRenderer as ironGPU} from '../classic/anvil/renderer.mjs'
import {makeRenderer as bugGPU} from '../classic/crown/renderer.mjs'
import {makeSoftware as ironCPU} from '../classic/anvil/software.mjs'
import {makeSoftware as bugCPU} from '../classic/crown/software.mjs'
import {paintFX as heavy} from '../classic/anvil/effects.mjs'
import {paintFX as blades} from '../classic/crown/effects.mjs'

const modules={anvil:[anvil,ironGPU,ironCPU,heavy],crown:[crown,bugGPU,bugCPU,blades]}
export function classicStage(id,canvas,bytes){
  const [load,gpu,cpu,fx]=modules[id]
  const model=load(bytes)
  const overlay=document.createElement('canvas')
  overlay.id='fx'
  const ctx=overlay.getContext('2d')
  const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,depth:false})
  const draw=gl?gpu(gl,[model]):cpu(canvas,[model])
  return {
    overlay,
    triangles:model.indices.length/3,
    duration(s){return model.clips[s.classic&&s.clip===2?3:s.clip].duration},
    resize(w,h){overlay.width=canvas.width=w;overlay.height=canvas.height=h},
    draw(s){fx(ctx,draw(s),[model],s)},
    dispose(){overlay.remove();gl?.getExtension('WEBGL_lose_context')?.loseContext()}
  }
}
