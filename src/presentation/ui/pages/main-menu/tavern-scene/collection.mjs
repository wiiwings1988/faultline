// 06 only. Local references supplied in the project. Keep the GLB's own
// skins, material maps and named tracks; all placement lives above its root.
import * as T from 'three'
import {clone} from 'three/addons/utils/SkeletonUtils.js'

// Only studio-registered PLACEHOLDER_SC2 / PLACEHOLDER_WC3 packs enter this scene.
export function makeCollection(files){
  const frames=new Map()
  const tick=[],mixers=[]
  function place(parent,id,size,name,{base=false,shadows=false,rate=1,phase=0,animated=false,mini=false}={}){
    const file=files.get(id==='standard'?'Obla':id), model=clone(file.scene)
    const clip=file.animations.find(a=>a.name===name)
    if(!clip)throw new Error(id+' 缺少原动作 '+name)
    const player=new T.AnimationMixer(model)
    mixers.push(player)
    const action=player.clipAction(clip).play()
    const duration=Math.max(.001,clip.duration)
    player.update(0)
    const key=id+'/'+name
    const measured=frames.get(key), bbox=measured||new T.Box3()
    const tmp=new T.Vector3()
    model.updateMatrixWorld(true)
    model.traverse(o=>{
      if(!o.isMesh)return
      if(mini && (Math.abs(o.scale.y)<.001 || /skeleton_geo|organs_geo|wood_geo/i.test(o.userData.name||o.name))){
        o.visible=false
        return
      }
      if(id==='standard'&&!/flag_geo/.test(o.userData.name||o.name)){
        o.visible=false
        return
      }
      const m=o.material
      if(/phoenixoverload|warpline/i.test(m.name+' '+(m.map?.name||''))){
        o.visible=false
        return
      }
      if(m.transparent)m.depthWrite=false
      if(id==='standard')m.side=T.DoubleSide
      o.castShadow=shadows&&!m.transparent
      o.receiveShadow=shadows
      o.userData.dynamic=true
      if(!measured&&!m.transparent){
        o.skeleton?.update()
        for(let i=0;i<o.geometry.attributes.position.count;i++){
          o.getVertexPosition(i,tmp).applyMatrix4(o.matrixWorld)
          if(Number.isFinite(tmp.lengthSq()))bbox.expandByPoint(tmp)
        }
      }
    })
    if(bbox.isEmpty())throw new Error('无法定位 '+id+' 的实体网格')
    frames.set(key,bbox)
    const center=bbox.getCenter(new T.Vector3()),dim=bbox.getSize(new T.Vector3())
    const scale=size/Math.max(dim.x,dim.y,dim.z,.001)
    if(base)center.y=bbox.min.y
    const root=new T.Group(), normalization=new T.Group()
    root.name='Original • '+id+' / '+name
    normalization.scale.setScalar(scale)
    normalization.position.copy(center).multiplyScalar(-scale)
    normalization.add(model)
    root.add(normalization)
    parent.add(root)
    root.userData.fit=dim.multiplyScalar(scale).toArray()
    model.traverse(o=>{
      if(o.isSkinnedMesh&&o.visible){
        o.boundingSphere=new T.Sphere(bbox.getCenter(new T.Vector3()),bbox.getSize(new T.Vector3()).length()*.78)
      }
    })
    const update=t=>{
      action.time=(phase*duration+t*rate)%duration
      player.update(0)
    }
    update(0)
    if(animated){
      // Table actors follow the Worker's movement and fire events instead
      // of unconditionally looping the same clip as a static exhibit.
      const clips=new Map(file.animations.map(take=>[take.name,take]))
      let playing=action
      root.userData.pose=(next,t,once=false)=>{
        const take=clips.get(next)??clip
        if(playing.getClip()!==take){
          playing.stop()
          playing=player.clipAction(take).reset().play()
        }
        playing.time=once?Math.min(t,take.duration-.0001):t%Math.max(.001,take.duration)
        player.update(0)
      }
    }else tick.push(update)
    return root
  }
  return {
    place,has:id=>files.has(id),
    update(t){for(const action of tick)action(t)},
    dispose(){
      for(const mixer of mixers){mixer.stopAllAction();mixer.uncacheRoot(mixer.getRoot())}
      mixers.length=0
      tick.length=0
    }
  }
}

export function furnish(kit,venue){
  const place=kit.collection.place
  const [main,upper]=venue.floors
  // The paired sculptures in 05 have been retired. Put the full models on
  // the floor, using the existing fixtures and window illumination.
  const sites=[
    [main,'ntav',-3.25,.01,7.90,1.97,'Stand Work 1',.28],
    [main,'pylon',3.25,0,7.9,2.31,'Stand',-.24],
    [main,'mineral_field',2.73,0,8.33,.85,'Stand',.58],
    [main,'standard',-1.75,.025,-12.27,2.78,'Stand 1',-.74],
    [main,'standard',-8.65,.025,-12.10,2.62,'Stand 1',-.88],
    [upper,'standard',-10.99,0,-11.05,2.33,'Stand 1',-.87],
    [upper,'pylon',11.14,.01,-10.57,2.1,'Stand',-.62],
    [main,'command_center',12.11,.012,-11.48,1.86,'Stand Work',-.66],
    [main,'mineral_field',12.06,.012,-10.75,.89,'Stand',-.926]
  ]
  for(const [parent,id,x,y,z,size,clip,angle] of sites){
    if(!kit.collection.has(id==='standard'?'Obla':id))continue
    const item=place(parent,id,size,clip,{base:true,shadows:true,phase:Math.abs(x%1)})
    item.position.set(x,y,z)
    item.rotation.y=angle
    const [w,,d]=item.userData.fit
    kit.shade(parent,x,y+.014,z,Math.max(.55,w*1.36),Math.max(.52,d*1.27),.72)
  }
}
