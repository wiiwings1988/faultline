import {Vector3} from 'three'
import {FIREBAT} from '../../units/firebat.ts'

// The suit has a detached skeleton with identity inverse binds. Follow the
// actual pitched sole, including toe-off, instead of estimating a second gait.
function boot(skeleton,side){
  const bone=skeleton.getBoneByName(side<0?'Boot_R':'Boot_L')
  const yaw=side<0?-.095:.321
  const sole=z=>new Vector3(side*.02,0,z).applyAxisAngle(new Vector3(0,1,0),yaw)
    .add(new Vector3(side*.463,0,side<0?.112:-.114))
  const heel=sole(.082-.399),toe=sole(.082+.399),a=new Vector3(),b=new Vector3()
  return ()=>{
    a.copy(heel).applyMatrix4(bone.matrixWorld).multiplyScalar(FIREBAT.unitsPerMetre)
    b.copy(toe).applyMatrix4(bone.matrixWorld).multiplyScalar(FIREBAT.unitsPerMetre)
    return {x:(a.x+b.x)/2,z:(a.z+b.z)/2,width:.55*FIREBAT.unitsPerMetre,
      length:Math.hypot(b.x-a.x,b.z-a.z),cut:1.7,yaw:Math.atan2(b.x-a.x,b.z-a.z),
      heel:a.y,toe:b.y,gait:true}
  }
}

// Resolve attachment points once. Only the current numeric measurements
// are passed to the terrain, relative to the unit centre for tiled snow.
export function readSoles(root,kind){
  if(kind==='scv'){
    const scale=root.getObjectByName('SCV_Hull').parent.scale.x
    const strips=[-1,1].map(side=>({tread:true,x:side*.69*scale,z:-.121*scale,
      width:.45*scale,length:1.14*scale,cut:1.55,heel:0,toe:0,yaw:0}))
    return ()=>strips
  }
  if(kind==='marine'||kind==='medic'){
    const skin=root.getObjectByProperty('isSkinnedMesh',true)
    if(!skin)return
    const scale=skin.parent.scale.x
    const boots=['Boot_R','Boot_L'].map(name=>skin.skeleton.getBoneByName(name))
    const a=new Vector3(),b=new Vector3()
    return ()=>boots.map(foot=>{
      const [height,heel,toe,width]=foot.userData?.sole??[.205,-.22,.37,.42]
      a.set(0,-height,heel).applyMatrix4(foot.matrixWorld).multiplyScalar(scale)
      b.set(0,-height,toe).applyMatrix4(foot.matrixWorld).multiplyScalar(scale)
      return {x:(a.x+b.x)/2,z:(a.z+b.z)/2,width:width*scale,cut:1.1,
        length:Math.hypot(b.x-a.x,b.z-a.z),yaw:Math.atan2(b.x-a.x,b.z-a.z),
        heel:a.y,toe:b.y,gait:true}
    })
  }
  if(kind==='firebat'){
    const skeleton=root.getObjectByProperty('isSkinnedMesh',true)?.skeleton
    if(!skeleton)return
    const right=boot(skeleton,-1),left=boot(skeleton,1)
    return ()=>[right(),left()]
  }
  if(kind==='striker'){
    const feet=[-1,1].map(side=>({side,node:root.getObjectByName('stride '+side)}))
    return ()=>feet.map(({side,node})=>({
      x:side*7.1,z:node.position.z+.7,width:9.7,length:14.2,cut:2.2,
      heel:node.position.y,toe:node.position.y,gait:true
    }))
  }
}
