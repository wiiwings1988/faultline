// PLACEHOLDER_WC3. A single private HD rig, with both sources sampled by
// the showcase clock. No animation or material state reaches the match.
import * as T from 'three'
import {disposeRig} from '../../../src/presentation/models/wc3/load.mjs'
import {GlaiveTrail,measureGlaiveCues} from '../../../src/presentation/models/wc3/glaive-trail.mjs'

export async function readDemonHunter(bytes){
  const [hd,classic]=await Promise.all([bytes('wc3-edem','hd'),bytes('wc3-edem','classic')])
    .catch(cause=>{throw Error('缺少本地高清模型或经典动作，请按 tools/showcase/README.md 准备资源并重新构建展示。',{cause})})
  const pack=JSON.parse(new TextDecoder().decode(classic))
  if(pack.version!==1||!pack.clips?.length)throw Error('经典动作数据版本不匹配，请重新构建展示。')
  const stream=new Blob([hd]).stream().pipeThrough(new DecompressionStream('gzip'))
  return {buffer:await new Response(stream).arrayBuffer(),clips:pack.clips}
}

function pairClips(gltf,nodes,{key,label,hd,sd,duration,tracks}){
  const reforged=T.AnimationClip.findByName(gltf.animations,hd)
  if(!reforged||!(reforged.duration>0)||!(duration>0)||!tracks?.length)
    throw Error('缺少对应动作 '+label+' · '+hd)
  const classic=new T.AnimationClip(sd,duration,tracks.map(({node,path,times,values,step})=>{
    const target=nodes[node],rotation=path==='quaternion'
    if(!target||!['quaternion','position','scale'].includes(path)||!times.length||values.length!==times.length*(rotation?4:3))
      throw Error('经典动作与高清骨架不匹配 · '+label+' / '+node)
    const Track=rotation?T.QuaternionKeyframeTrack:T.VectorKeyframeTrack
    return new Track(target.uuid+'.'+path,times,values,step?T.InterpolateDiscrete:T.InterpolateLinear)
  }))
  const cues=measureGlaiveCues(gltf.scene,key,classic,reforged)
  return {key,name:label,classic,reforged,cues,spread:/Alternate|^Morph/i.test(hd),repeat:duration<1?3:1}
}

export async function createDemonHunter(gltf,clips){
  let trail
  try{
    const nodes=await gltf.parser.getDependencies('node')
    const pairs=clips.map(clip=>pairClips(gltf,nodes,clip))
    const rig=gltf.scene,meshes=[]
    rig.traverse(node=>{
      if(!node.isMesh)return
      node.frustumCulled=false
      node.castShadow=node.receiveShadow=true
      if(node.material.aoMap)node.material.aoMapIntensity=.76
      meshes.push(node)
    })
    // Scale the parent, leaving the model's own transforms and animated
    // mesh scales intact. The standing figure is about 52 source units tall.
    const root=new T.Group()
    root.scale.setScalar(.04)
    root.add(rig)
    trail=new GlaiveTrail(rig,{parent:root})
    const mixer=new T.AnimationMixer(rig)
    const source=(index,classic)=>classic?pairs[index].classic:pairs[index].reforged
    let action
    function sample(index,seconds,classic,effects=true){
      const pair=pairs[index]
      const clip=classic?pair.classic:pair.reforged
      if(action?.getClip()!==clip){
        // Restore bind values before swapping named tracks for UUID tracks.
        // Cross-fading GEOA scales would show both forms simultaneously.
        mixer.stopAllAction()
        action=mixer.clipAction(clip).reset().play()
        action.paused=true
      }
      action.time=seconds
      mixer.update(0)
      for(const mesh of meshes)mesh.visible=mesh.scale.x>.001
      trail.sample(clip,seconds,{enabled:Boolean(effects),classic:Boolean(classic),key:pair.key})
    }
    return {
      pairs,
      duration:(index,classic)=>source(index,classic).duration,
      create:()=>({root,sample,dispose:()=>{trail.clear();root.removeFromParent()}}),
      dispose(){
        trail.dispose()
        mixer.stopAllAction()
        mixer.uncacheRoot(rig)
        disposeRig(gltf)
      }
    }
  }catch(error){
    trail?.dispose()
    disposeRig(gltf)
    throw error
  }
}
