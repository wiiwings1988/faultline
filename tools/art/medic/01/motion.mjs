// PLACEHOLDER_SC2. Only joint directions, rotations and timing from the
// campaign take are used to drive the original 01C suit and attachments.
import * as T from 'three'
import {readFile} from 'node:fs/promises'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'

const V=(...v)=>new T.Vector3(...v),Q=()=>new T.Quaternion()
const X=V(1,0,0),Y=V(0,1,0),Z=V(0,0,1),down=V(0,-1,0)
const {smoothstep,clamp}=T.MathUtils
const relative=(dest,world,parent)=>dest.quaternion.copy(parent).invert().multiply(world)
function heelPoints(boots){
 const list=[]
 for(const boot of boots){
   const inv=boot.matrixWorld.clone().invert()
   boot.traverse(obj=>{
     if(!obj.isMesh)return
     const pos=obj.geometry.attributes.position
     const local=inv.clone().multiply(obj.matrixWorld)
     for(let i=0;i<pos.count;i++)list.push([boot,V().fromBufferAttribute(pos,i).applyMatrix4(local)])
   })
 }
 return list
}

// Each foot carries its own physical tread. Keep the sampled ankle's X/Z,
// re-solve the knee in the original bend plane and leave foot pitch alone.
function plant(root,pelvis,legs,soles,walking){
 const height=legs.map(()=>Infinity)
 for(const [b,p] of soles){
   const m=b.matrixWorld.elements,k=b===legs[0].boot?0:1
   height[k]=Math.min(height[k],m[1]*p.x+m[5]*p.y+m[9]*p.z+m[13])
 }
 if(walking){
   pelvis.position.y-=Math.min(...height)
   return
 }
 const drop=Math.max(...height)
 pelvis.position.y-=drop
 root.updateMatrixWorld(true)
 for(const [k,{thigh,shin,boot,s}] of legs.entries()){
   const world=boot.getWorldQuaternion(Q())
   const h=thigh.getWorldPosition(V()),ankle=boot.getWorldPosition(V())
   ankle.y+=drop-height[k]
   const axis=ankle.clone().sub(h),distance=axis.length()
   axis.normalize()
   const normal=shin.getWorldPosition(V()).sub(h).projectOnPlane(axis)
   if(normal.lengthSq()<.0001)normal.set(.12*s,0,1).projectOnPlane(axis)
   const upper=shin.position.length(),lower=boot.position.length()
   const along=(upper*upper-lower*lower+distance*distance)/(2*distance)
   const knee=h.clone().addScaledVector(axis,along)
      .addScaledVector(normal.normalize(),Math.sqrt(Math.max(0,upper*upper-along*along)))
   const u=Q().setFromUnitVectors(down,knee.clone().sub(h).normalize())
   const l=Q().setFromUnitVectors(down,ankle.sub(knee).normalize())
   relative(thigh,u,pelvis.quaternion)
   relative(shin,l,u)
   relative(boot,world,l)
 }
}

function hose(parts){
 const {tubes,packs,arms,chest}=parts
 const parent=chest.matrixWorld.clone().invert()
 const start=V(.132,-.227,0).applyMatrix4(packs[1].matrixWorld).applyMatrix4(parent)
 const end=V(.074,.112,.12).applyMatrix4(arms[1].elbow.matrixWorld).applyMatrix4(parent)
 const path=new T.CatmullRomCurve3([start,start.clone().add(V(.16,-.036,.026)),
   V(Math.max(end.x+.18,.746),-.033,Math.max(.04,end.z*.52)),end.clone().add(V(.14,.043,.033)),end])
 path.arcLengthDivisions=24
 let last=start
 for(const [i,b] of tubes.entries()){
   const next=path.getPointAt((i+1)/tubes.length)
   b.position.lerpVectors(last,next,.5)
   b.quaternion.setFromUnitVectors(Y,next.clone().sub(last).normalize())
   b.scale.y=next.distanceTo(last)*1.06
   last=next
 }
}

export async function motions(parts,file){
 const bytes=await readFile(file)
 const {scene,animations}=await new GLTFLoader().register(parser=>({name:'Joints',beforeRoot(){
   for(const mesh of parser.json.meshes)for(const p of mesh.primitives)delete p.material
 }})).parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'')
 const {root,pelvis,chest,head,legs,arms,packs,tubes,shield}=parts
 root.updateMatrixWorld(true)
 const soles=heelPoints(legs.map(l=>l.boot))
 const source=new T.AnimationMixer(scene)
 const B=name=>scene.getObjectByName(name)
 const point=name=>V().setFromMatrixPosition(B(name).matrixWorld)
 const orient=name=>B(name).getWorldQuaternion(Q())
 const dir=(from,to)=>point(to).sub(point(from)).normalize()
 function action(name){
   source.stopAllAction()
   const c=T.AnimationClip.findByName(animations,name)
   if(!c)throw Error('缺少医护兵参考片段 '+name)
   const a=source.clipAction(c).setLoop(T.LoopOnce,1)
   a.clampWhenFinished=true
   a.reset().play()
   source.update(0);scene.updateMatrixWorld(true)
   return a
 }
 action('Stand')
 const inv=new Map()
 scene.traverse(b=>inv.set(b.name,b.getWorldQuaternion(Q()).invert()))
 const turn=name=>orient(name).multiply(inv.get(name))
 const waist=point('BoneWaist')
 const clips=[]
 const tracks=[[pelvis,'position'],[pelvis],[chest],[head],[shield],[shield,'position']]
 for(const {thigh,shin,boot} of legs)tracks.push([thigh],[shin],[boot])
 for(const {upper,elbow,pad} of arms)tracks.push([upper],[elbow],[pad])
 for(const b of packs)tracks.push([b])
 for(const b of tubes)tracks.push([b],[b,'position'],[b,'scale'])
 for(const name of ['Stand','Walk','Spell','Stand 01','Fidget','Death','Death Silentkill']){
   const act=action(name),spell=name==='Spell',fall=name.startsWith('Death')
   const duration=fall?3.45:act.getClip().duration
   const steps=Math.ceil(duration*40),times=[],output=tracks.map(()=>[])
   for(let i=0;i<=steps;i++){
     const t=duration*i/steps
     times.push(t)
     act.time=t;source.update(0);scene.updateMatrixWorld(true)
     const hip=turn('BoneWaist'),body=turn('BoneSpineUp')
     pelvis.position.copy(point('BoneWaist')).sub(waist).multiplyScalar(2.17).add(V(0,1.04,0))
     pelvis.quaternion.copy(hip)
     relative(chest,body,hip)
     relative(head,turn('BoneHead'),body)
     const headWeight=spell?.82:.90
     head.quaternion.slerp(Q(),1-headWeight)
     for(const {s,side,thigh,shin,boot} of legs){
       // Retain source extension and stance, keeping the 01C link lengths.
       const upper=dir('BoneLeg'+side,'BoneCalf'+side)
       const lower=dir('BoneCalf'+side,'BoneFoot'+side)
       if(!fall){
         upper.x+=s*.043
         lower.x+=s*.042
         upper.normalize();lower.normalize()
       }
       const u=Q().setFromUnitVectors(down,upper),l=Q().setFromUnitVectors(down,lower)
       relative(thigh,u,hip)
       relative(shin,l,u)
       const sole=turn('BoneFoot'+side).multiply(Q().setFromAxisAngle(Y,s*.14))
       relative(boot,sole,l)
     }
     for(const {s,side,pad,upper,elbow} of arms){
       const arm=dir('BoneArm'+side,'BoneForeArm'+side)
       const fore=dir('BoneForeArm'+side,'BoneHand'+side)
       const raise=spell&&side==='L'
       if(!fall){
         arm.x=s*Math.max(.22,arm.x*s+.065)
         arm.normalize()
         if(!raise){
           fore.x+=s*(side==='R'?.18:.07)
           fore.z+=side==='R'?.16:.33
           fore.normalize()
         }
       }
       const u=Q().setFromUnitVectors(down,arm),f=Q().setFromUnitVectors(Z,fore)
       relative(upper,u,body)
       relative(elbow,f,u)
       pad.quaternion.identity().slerp(upper.quaternion,.24)
       if(side==='R'){
         const hand=turn('BoneHandR').multiply(Q().setFromEuler(new T.Euler(-.06,-.27,-.085,'YXZ')))
         relative(shield,hand,f)
         // Keep the handle at the right glove. Shift the grip out slightly
         // during forward swings to clear the wider gauntlet and thigh.
         shield.position.set(0,0,.375)
         if(!fall)shield.position.add(V(-.054,0,0).applyQuaternion(f.clone().invert()))
       }
     }
     for(const [i,pack] of packs.entries()){
       const relativePack=body.clone().invert().multiply(turn(i?'BoneBackPack01':'BoneBackPack02'))
       pack.quaternion.identity().slerp(relativePack,.53)
     }
     root.updateMatrixWorld(true)
     if(!fall){
       plant(root,pelvis,legs,soles,name==='Walk')
       root.updateMatrixWorld(true)
     }else{
       const b=new T.Box3()
       for(const part of [chest,...legs.map(l=>l.thigh)])part.traverse(o=>{
         if(!o.isMesh||o.parent.name.startsWith('Line_'))return
         b.expandByObject(o,true)
       })
       pelvis.position.y-=b.min.y*smoothstep(t,0,.12)
       root.updateMatrixWorld(true)
     }
     hose(parts)
     for(const [j,[obj,key='quaternion']] of tracks.entries())obj[key].toArray(output[j],output[j].length)
   }
   const channels=tracks.map(([obj,key='quaternion'],j)=>{
      const Type=key==='quaternion'?T.QuaternionKeyframeTrack:T.VectorKeyframeTrack
      return new Type(obj.name+'.'+key,times,output[j])
   })
   clips.push(new T.AnimationClip(name,duration,channels).optimize())
 }
 const mixer=new T.AnimationMixer(root)
 mixer.clipAction(clips[0]).play()
 mixer.update(0);root.updateMatrixWorld(true)
 return clips
}
