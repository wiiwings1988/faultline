import * as T from 'three'
import {checkGait} from './firebat-gait.mjs'
import {checkFall} from './firebat-fall.mjs'
import {checkPlumes} from './firebat-plume.mjs'
import {FirebatFactory} from '../../src/presentation/models/firebat/index.mjs'
import {fireProfile} from '../../src/units/firebat.ts'
function ok(cond,msg) { if(!cond) throw Error(msg) }

function checkVentWind(unit) {
  const vents=['Plume_L','Plume_R'].map(name=>unit.root.getObjectByName(name))
  for (const angle of [0,Math.PI/2,Math.PI,Math.PI*1.5]) {
    unit.root.rotation.y=Math.PI/2-angle
    const e={id:43,x:820,y:630,angle,moving:false,firebat:{mode:'vent',timer:1,heat:.5}}
    function sample(gust) {
      let reads=0
      unit.update(e,9,(x,z)=>{
        ok(x===e.x && z===e.y,'wrong vent wind coordinates')
        reads++
        return {x:Math.sign(gust),z:0,gust:Math.abs(gust)}
      })
      ok(reads===1,'expected one wind sample per venting suit')
      unit.root.updateMatrixWorld(true)
      return vents.map(mesh=>[-.5,.5].map(z=>new T.Vector3(0,0,z).applyMatrix4(mesh.matrixWorld)))
    }
    const calm=sample(0)
    for (const gust of [3,-3,0]) {
      sample(gust).forEach(([root,tip],i)=>{
        ok(root.distanceTo(calm[i][0])<1e-7,'wind displaced vent socket')
        const delta=tip.sub(calm[i][1])
        ok(Math.abs(delta.z)+Math.abs(delta.y)<1e-7,'wind turned with the unit')
        ok(gust ? delta.x*gust>0 : delta.length()<1e-7,'wind direction or reset')
      })
    }
  }
}

async function verify() {
  const factory = new FirebatFactory()
  await factory.load()
  const a = factory.create('firebat',0)
  const b = factory.create('firebat',1)
  const A = a.root.children[0].children[0]
  const B = b.root.children[0].children[0]
  ok(A.geometry===B.geometry,'geometry not shared')
  ok(A.material!==B.material,'material per team')
  ok(A.skeleton!==B.skeleton,'skeleton shared')
  ok(A.skeleton.bones.length===B.skeleton.bones.length,'skeleton count')
  const bootA = A.skeleton.bones[0]
  const bootB = A.skeleton.bones[1]
  const ground = new T.Vector3()
  const origin = new T.Vector3()
  const end = new T.Vector3()
  const jet = new T.Vector3()
  const left = a.root.getObjectByName('Plume_L'), right = a.root.getObjectByName('Plume_R')
  const outlet = side => A.skeleton.bones.find(b=>b.name==='Flare_'+side)
  const facing = node => new T.Vector3(...node.userData.fxDirection).transformDirection(node.matrixWorld)
  const flareL = outlet('L'), flareR = outlet('R')
  const elbow = A.skeleton.bones.find(b=>b.name==='Elbow_L')
  const result = {boneCount:A.skeleton.bones.length}
  let t=0, maxLateral=0,maxReachError=0,maxAnchorError=0, projections=0, minHeel=Infinity,maxHeel=-Infinity
  for(let i=0;i<16;i++){
    let angle=2*Math.PI*i/16
    const up = new T.Vector3(Math.cos(angle),0,Math.sin(angle))
    const side = new T.Vector3(Math.sin(angle),0,-Math.cos(angle))
    for(let mode of ['idle','push','vent','basic']){
      const count = mode==='idle'?16:mode==='vent'?40:121
      const previousHead={L:0,R:0}
      for(let k=0;k<count;k++){
        const firebat={mode,timer:mode==='vent'?2-k*.05:0,heat:mode==='push'?k/120:mode==='vent'?1-k/40:0}
        const direction = i%4===0 ? up : i%4===1 ? side : i%4===2 ? up.clone().negate() : side.clone().negate()
        const moving = mode!=='basic'
        if(moving) ground.addScaledVector(direction,3.225)
        const e = {x:ground.x,y:ground.z,id:41,angle,moving,firebat}
        a.root.position.copy(ground)
        a.root.rotation.y=Math.PI/2-angle
        a.update(e,t)
        a.root.updateMatrixWorld(true)
        const before=A.skeleton.bones.map(b=>b.matrixWorld.elements.slice())
        a.update(e,t)
        for(const [index,bone] of A.skeleton.bones.entries()){
          ok(before[index].every((v,j)=>Number.isFinite(v)&&v===bone.matrixWorld.elements[j]),'clock immutability')
        }
        if(mode==='basic'){
          const {power,head,clock}=left.material.uniforms
          ok(facing(flareL).z>.95 && facing(flareR).y<-.95,'basic must hold only the left arm up')
          ok(clock.value===t && power.value>0 && head.value>0,'basic ignition')
          if(k>0) ok(power.value>.8,'basic faded mid-stream')
        }
        const diff=Math.abs(bootA.position.y-bootB.position.y)
        minHeel=Math.min(minHeel,diff)
        maxHeel=Math.max(maxHeel,diff)
        const {reach} = fireProfile(firebat)
        for (const s of ['L','R']){
          const steam = mode==='vent'
          const mesh=a.root.getObjectByName('Plume_'+s)
          ok(mesh.visible===(mode==='push'||steam||mode==='basic'&&s==='L'),'visibility')
          if(!mesh.visible) continue
          const anchor=A.skeleton.bones.find(b=>b.name===(steam?'Vent_':'Flare_')+s)
          const socket=new T.Vector3().setFromMatrixPosition(anchor.matrixWorld).applyMatrix4(A.matrixWorld)
          origin.set(0,0,-.5).applyMatrix4(mesh.matrixWorld)
          end.set(0,0,.5).applyMatrix4(mesh.matrixWorld)
          jet.subVectors(end,origin)
          maxAnchorError=Math.max(maxAnchorError,socket.distanceTo(origin))
          if(steam) {
            ok(jet.dot(up)<0,'exhaust does not point backward')
            const {head,power}=mesh.material.uniforms
            ok(mesh.material.defines.VAPOR===1 && power.value>=.85,'cooling smoke cut out')
            ok(head.value>=(k<5 ? .5 : 1),'cooling smoke fell short of shoulders')
            const embers=a.root.getObjectByName('Embers_'+s)
            if(k<4) ok(embers?.visible,'missing residual flame during vent')
            if(k>=6) ok(!embers?.visible,'residual flame persisted during vent')
          } else {
            const head=mesh.material.uniforms.head.value
            ok(head>=previousHead[s],mode+' flame front reset')
            if(k<=2) ok(head>previousHead[s] && head<1,mode+' must spread progressively')
            if(k*.05>=(mode==='basic' ? .18 : .23)) ok(head>=1,mode+' did not reach full length')
            previousHead[s]=head
            maxReachError=Math.max(maxReachError,Math.abs(end.clone().sub(ground).dot(up)-reach))
            if(mode==='push')maxLateral=Math.max(maxLateral,Math.abs(jet.dot(side)))
          }
          projections++
        }
        t+=.05
      }
    }
    // Interrupt the six-second single-arm hold with a move or an immediate Q.
    const next=i%2?'idle':'push'
    const last=elbow.matrix.clone() // Compare within the torso, which now starts marching.
    const lastJet=left.matrixWorld.clone()
    for(let k=0;k<6;k++){
      ground.addScaledVector(up,3.225)
      a.root.position.copy(ground)
      a.update({x:ground.x,y:ground.z,id:41,angle,moving:true,firebat:{mode:next,timer:0,heat:0}},t)
      if(next==='idle'){
        ok(!left.visible && !right.visible,'moving must stop basic immediately')
        const embers=a.root.getObjectByName('Embers_L')
        if(k<3){
          ok(embers?.visible && !a.root.getObjectByName('Embers_R')?.visible,'basic residual must be left only')
          embers.updateWorldMatrix(true,false)
          ok(embers.matrixWorld.elements.every((v,j)=>Math.abs(v-lastJet.elements[j])<1e-8),'residual followed moving unit')
        }
        if(k>=5) ok(!embers?.visible,'basic residual persisted after move')
        if(!k) ok(last.equals(elbow.matrix),'left elbow jumped on release')
        if(k>=4) ok(facing(flareL).y<-.95,'left arm not lowered after moving')
      }else{
        ok(left.visible && right.visible && facing(flareL).z>.98 && facing(flareR).z>.98,'direct basic to push')
      }
      t+=.05
    }
  }
  ok(maxHeel>.12 && minHeel<.01,'gait')
  ok(maxLateral<1e-8 && maxReachError<1e-8 && maxAnchorError<1e-8,JSON.stringify({maxLateral,maxReachError,maxAnchorError}))
  checkVentWind(b)
  result.gait=checkGait(factory)
  result.fall=await checkFall()
  result.plumes=await checkPlumes(factory)
  a.dispose();b.dispose();factory.dispose()
  return {...result,maxLateral,maxReachError,maxAnchorError,projections,minHeel,maxHeel}
}
window.ready=verify()
