// Offline 01B2/01B3/02D/03/04A fitting plates. Body, paint, hardpoints
// and named weights all come from our Low asset. The local development rig
// supplies only pose data in memory. Never load or draw its original mesh.
import {readFile,writeFile} from 'node:fs/promises'
import {createCanvas,GlobalFonts} from '@napi-rs/canvas'
import {Vector3,Matrix4,Matrix3,AnimationMixer,Float32BufferAttribute,Color,MathUtils} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'

const root=new URL('../../../../',import.meta.url)
const pods=process.argv.includes('--04a')
const anvil=process.argv.includes('--anvil')
const punch=process.argv.includes('--punch')
const b3=process.argv.includes('--b3')
const d2=process.argv.includes('--02d')
const march=process.argv.includes('--march')
const carry=process.argv.includes('--carry')
if(carry&&(!pods||march))throw Error('Use --carry with --04a only, separately from --march')
const heavy=process.argv.includes('--weight')
const mirror=process.argv.includes('--mirror')
const legacyEcho=pods&&!mirror&&!march&&!carry&&process.argv.includes('--legacy-echo')
const weighted=b3||d2||anvil
if(pods&&(b3||d2||anvil||punch||heavy) || b3&&d2 || march&&!weighted&&!pods || weighted&&heavy || anvil&&(b3||d2||march) || punch&&!anvil)
  throw Error('Choose --04a [--march], --anvil [--punch], --02d [--march], --b3 [--march], or --weight for 01B2')
const variant=pods?'04A':anvil?'03':d2?'02D':b3?'01B3':'01B2'
// Preserve each historical rig and its gait independently.
const {MarauderWeight}=anvil
  ? {MarauderWeight:(await import('../../../../src/presentation/models/marauder/anvil-pose.mjs')).AnvilPose}
  : d2
  ? await import('../../../../src/presentation/models/marauder/weight-02d.mjs')
  : b3 ? await import('../../../../src/presentation/models/marauder/weight.mjs')
       : await import('./weight-01b2.mjs')
const vec=(...p)=>new Vector3(...p)
async function parse(path,prepare){
  const raw=await readFile(new URL(path,root))
  const reader=new GLTFLoader().register(parser=>({
    name:'Fitting', beforeRoot(){prepare(parser.json)},
  }))
  return reader.parseAsync(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength),'')
}
const suit=await parse('assets/units/sc2_marauder/'+variant.slice(0,2)+'/Marauder-'+variant+'-Low.glb',json=>{
  delete json.meshes[0].primitives[0].material
})
const {geometry,userData:meta}=suit.scene.getObjectByName('Marauder'+variant)
let plate=pods||d2||anvil?geometry.attributes._mirror:null
let {position,normal,color,_bind:bind,_panel:coat}=geometry.attributes
let indices=geometry.index.array
// PLACEHOLDER_SC2. Keep the joint nodes and inverse-bind accessor only.
const {scene,animations:baseClips,parser}=await parse('assets/placeholder-sc2/terran/models/marauder.glb',json=>{
  for(const n of json.nodes)delete n.mesh
  const clips=['Stand','Attack Right','Attack Left']
  if(heavy||anvil||pods)clips.push('Walk')
  json.animations=json.animations.filter(a=>clips.includes(a.name))
})
const rig=await parser.getDependency('skin',0)
const podModule=pods?await import('../../../../src/presentation/models/marauder/pod-rig.mjs'):null
const rack=pods?new podModule.MissileRack(rig,meta.mechanism,{legacyHinges:legacyEcho}):null
const run=pods?await import('../../../../src/presentation/models/marauder/infantry-run.mjs'):null
const animations=pods?run.infantryClips(baseClips,rack.rig):baseClips
const {bones,boneInverses}=rack?.rig??rig
let thorMotion
if(d2){
  const {prepareThorWalk}=await import('../../../../src/presentation/models/marauder/thor-walk.mjs')
  const thorRig=await parse('assets/placeholder-sc2/terran/models/thor.glb',json=>{
    for(const node of json.nodes)delete node.mesh
    json.animations=json.animations.filter(a=>a.name==='Walk')
  })
  thorMotion=await prepareThorWalk(thorRig)
}
if(d2||anvil||pods){
  if(plate?.itemSize!==4||plate.count!==position.count)throw Error('02D requires the _MIRROR vertex channel')
  if(mirror){
    if(!Number.isInteger(meta.platedCount)||meta.platedCount<=0||meta.platedCount>indices.length||meta.platedCount%3)
      throw Error('02D has an invalid mirror draw range')
    indices=indices.subarray(0,meta.platedCount)
  }
}else if(mirror){
  // Same mechanical parts and mount transforms as the field kit. Keep the
  // colour treatment schematic; this is not a capture of the game's shader.
  const {shoulderKit}=await import('../../../../src/presentation/models/marauder/shoulder-kit.mjs')
  geometry.userData.bareCount=meta.unarmouredIndices
  const kit=shoulderKit({geometry,skeleton:{bones}})
  indices=Array.from(indices.subarray(0,meta.unarmouredIndices))
  for(const piece of [kit.cradle(new Color(0x205ad3)),kit.mercury]){
    const a=piece.attributes,material=[],weights=[],rgb=[]
    for(const id of piece.index.array)indices.push(position.count+id)
    for(let k=0;k<a.position.count;k++){
      const index=meta.bindings.indexOf(bones[a.skinIndex.getX(k)].name)
      weights.push(index,index,0)
      if(a.color){
        rgb.push(a.color.getX(k),a.color.getY(k),a.color.getZ(k))
        material.push(.44,.53,0,0)
      }else{
        rgb.push(.92,.95,1)
        material.push(.058,1,3,0)
      }
    }
    const append=(channel,data)=>new Float32BufferAttribute([...channel.array,...data],channel.itemSize)
    position=append(position,a.position.array)
    normal=append(normal,a.normal.array)
    coat=append(coat,material)
    bind=append(bind,weights)
    color=append(color,rgb)
  }
}
// Keep the skinned body intact. Each additional cassette has its own rigid
// transform and the material coordinates used for the black-silver horizon.
if(rack?.lids){
  const maps=[],paint=[],params=[],triangles=Array.from(indices)
  for(const {mesh,s} of rack.lids.parts){
    const {position:p,color:c,floatingPlate}=mesh.geometry.attributes
    const base=position.count+maps.length/4
    for(const index of mesh.geometry.index.array)triangles.push(base+index)
    for(let i=0;i<p.count;i++){
      maps.push(floatingPlate.getX(i)?4:0,s.sign,p.getX(i),p.getZ(i))
      paint.push(c.getX(i),c.getY(i),c.getZ(i))
      params.push(.41,.65,0,0)
    }
  }
  const extend=(channel,data)=>new Float32BufferAttribute([...channel.array,...data],channel.itemSize)
  plate=extend(plate,maps)
  coat=extend(coat,params)
  color=extend(color,paint)
  indices=triangles
}
const mixer=new AnimationMixer(scene)
function pose(name,seconds=0,weighted=false){
  mixer.stopAllAction()
  const action=mixer.clipAction(animations.find(c=>c.name===name)).reset().play()
  action.time=seconds
  mixer.update(0)
  let layer
  if(weighted){
    const moving=name==='Walk',firing=name.startsWith('Attack')
    const key=moving?'walk':firing?'attack':'stand'
    layer=new MarauderWeight(rig,32,thorMotion)
    const entity={id:5,x:0,y:0,angle:0,moveRate:1,moving,firing,combatReady:firing}
    for(let i=0;i<=5;i++){
      layer.restore()
      layer.apply(entity,i*.1,key,action)
    }
    layer.restore()
    if(firing)layer.fire(name.endsWith('Right')?'right':'left',.5)
    layer.apply(entity,.5+seconds,key,action)
  }
  const result=samplePose(name,seconds)
  layer?.restore()
  layer?.dispose?.()
  return result
}
function samplePose(name,seconds){
  scene.updateMatrixWorld(true)
  const matrices=meta.bindings.map(id=>{
    const i=bones.findIndex(b=>b.name===id)
    if(i<0)throw Error('Missing rig joint '+id)
    return new Matrix4().multiplyMatrices(bones[i].matrixWorld,boneInverses[i])
  })
  const rotations=matrices.map(m=>new Matrix3().setFromMatrix4(m))
  const points=[],normals=[]
  for(let i=0;i<position.count;i++){
    const a=bind.getX(i),b=bind.getY(i),t=bind.getZ(i)
    const p=vec().fromBufferAttribute(position,i),n=vec().fromBufferAttribute(normal,i)
    points.push(p.clone().applyMatrix4(matrices[a]).lerp(p.applyMatrix4(matrices[b]),t))
    normals.push(n.clone().applyMatrix3(rotations[a]).lerp(n.applyMatrix3(rotations[b]),t).normalize())
  }
  for(const {mesh,u} of rack?.lids?.parts??[]){
    const {position:p,normal:n,floatingPlate}=mesh.geometry.attributes
    const rot=new Matrix3().getNormalMatrix(mesh.matrixWorld)
    for(let i=0;i<p.count;i++){
      const point=vec().fromBufferAttribute(p,i)
      point.y+=floatingPlate.getX(i)*u.lidHover.value
      points.push(point.applyMatrix4(mesh.matrixWorld))
      normals.push(vec().fromBufferAttribute(n,i).applyNormalMatrix(rot))
    }
  }
  const ports={}
  for(const {side,joint,tip} of meta.ports){
    ports[side]=vec(...tip).applyMatrix4(matrices[meta.bindings.indexOf(joint)])
  }
  return {points,normals,ports,name,seconds,lidOpen:rack?.lids?.parts[0].u.lidOpen.value}
}

// One uninterrupted, 60 Hz, straight-line pass. Let the actual controller
// settle before the first landing. Continue sampling at the same position
// after the stop, including the transition back to the idle clip.
const fps=60,stopTick=pods?56:136
const speed=pods ? JSON.parse(await readFile(new URL('src/units/marauder.spec.json',root),'utf8'))
  .runtime.groundMovement.customRosterBaseSpeed : d2 ? JSON.parse(await readFile(new URL('tools/art/sc2_marauder/02/field-manifest.json',root),'utf8'))
  .runtime.groundMovement.customRosterBaseSpeed : 67.2
function marchViews(){
  const takes=d2?new Map([[14,'右脚落地'],[34,'右腿承重'],[54,'左膝前送'],
    [74,'左脚落地'],[94,'左腿承重'],[114,'右膝前送'],
    [stopTick,'停步'],[stopTick+6,'收势'],[stopTick+18,'回稳']])
    :new Map([[86,'落跟'],[91,'承重'],[97,'压稳'],[104,'提跟'],[114,'前送'],
    [126,'换脚'],[stopTick,'停步'],[stopTick+6,'制动'],[stopTick+18,'回稳']])
  const frames=[]
  mixer.stopAllAction()
  const action=mixer.clipAction(animations.find(c=>c.name==='Stand')).reset().play()
  const layer=new MarauderWeight(rig,32,thorMotion)
  for(let tick=0;tick<=stopTick+18;tick++){
    const time=tick/fps,moving=tick<stopTick,x=Math.min(tick,stopTick)/fps*speed
    layer.restore()
    action.time=moving?0:(tick-stopTick)/fps
    mixer.update(0)
    layer.apply({id:5,x,y:0,angle:0,moving,moveRate:speed/100.8,marauderWalkRate:d2?1:undefined},
      time,moving?'walk':'stand',action)
    if(!takes.has(tick))continue
    const label=takes.get(tick)
    const frame=samplePose(moving?'March':'Stand',time)
    frame.travel=x
    frames.push([label,frame,-90,0])
  }
  layer.restore()
  layer.dispose?.()
  return frames
}
function carryViews(){
  mixer.stopAllAction()
  const layer=new podModule.MissilePose(rack)
  const walk=mixer.clipAction(animations.find(c=>c.name==='Walk')).reset().play()
  const idle=mixer.clipAction(animations.find(c=>c.name==='Stand'))
  const poses=carry?new Map([[3,'右手压镜'],[9,'左手离柄'],[21,'左足着地'],
    [29,'左臂回摆'],[38,'右足着地'],[47,'左臂换向'],
    [stopTick+4,'停步 · 接镜'],[stopTick+12,'双手举镜'],[stopTick+24,'锁定 · 待发']])
    :new Map([[21,'左脚落地'],[24,'左腿承重'],[29,'提跟'],
    [38,'右脚落地'],[42,'右腿承重'],[47,'换脚'],[stopTick,'停步'],[stopTick+4,'卸力'],[stopTick+12,'回稳']])
  const frames=[]
  layer.beginWalk(walk,0)
  for(let tick=0;tick<=stopTick+(carry?24:12);tick++){
    const t=tick/fps,moving=tick<stopTick
    layer.restore()
    if(tick===stopTick){
      walk.fadeOut(.14)
      idle.reset().fadeIn(.14).play()
    }
    mixer.update(tick===0?0:(moving?speed/run.RUN_SPEED:1)/fps)
    const podOpen=carry?Math.max(0,(tick-stopTick)/24):0
    layer.apply({moving,angle:0,podOpen},t,moving?'walk':'pod_stand',moving?walk:idle)
    if(!poses.has(tick))continue
    const frame=samplePose(moving?'Walk':'Stand',t)
    frame.travel=Math.min(tick,stopTick)/fps*speed
    frames.push([poses.get(tick),frame,carry?(tick<21?-38:tick<stopTick?90:45):-90,carry&&tick<21?17:0])
  }
  layer.dispose()
  return frames
}

function deploy(open,seconds=0,moving=false){
  const missile=new podModule.MissilePose(rack)
  mixer.stopAllAction()
  const action=mixer.clipAction(animations.find(c=>c.name===(moving?'Walk':'Stand'))).reset().play()
  action.time=seconds
  mixer.update(0)
  if(moving){
    for(let i=0;i<12;i++){
      action.time=seconds*i/12
      mixer.update(0)
      missile.apply({podOpen:open,moving},i/fps,'walk',action)
      missile.restore()
    }
    action.time=seconds
    mixer.update(0)
  }
  missile.apply({podOpen:open,moving},seconds,moving?'walk':'stand',action)
  const frame=samplePose(moving?'Walk':open===0?'Closed':open===1?'Ready':'Deploy',seconds)
  missile.dispose()
  return frame
}
const stand=march||carry?null:pods?deploy(0):pose('Stand',0,weighted)
function fist(side,seconds){
  mixer.stopAllAction()
  const action=mixer.clipAction(animations.find(c=>c.name==='Stand')).reset().play()
  const layer=new MarauderWeight(rig,32)
  const t=.5+seconds
  const frame={id:5,anvil:true,combatReady:true,moving:false}
  for(let n=0;n<=Math.round(t*60);n++){
    const elapsed=n/60-.5
    layer.restore()
    action.time=n/60
    mixer.update(0)
    if(elapsed>=0)frame.anvilSwing={side,phase:elapsed<.3?'windup':'recovery',
      progress:elapsed<.3?elapsed/.3:Math.min(1,(elapsed-.3)/.35)}
    layer.apply(frame,n/60,'anvil_guard',action)
  }
  const result=samplePose(side==='right'?'Right':'Left',seconds)
  layer.dispose()
  return result
}
const views=pods&&(march||carry)?carryViews():pods?[
  ['收拢 · 正面',stand,0,0],['折叠支架 · 背面',stand,180,0],['接敌行进',deploy(0,.2,true),-35,40],
  ['初始姿态',deploy(0),-90,0],['举镜与外展',deploy(.5,.2),-90,0],['锁定',deploy(1,.4),-90,0],
  ['展开 · 右前',deploy(1,.4),-34,40,'right'],['展开 · 正面',deploy(1,.4),0,5],['展开 · 后侧',deploy(1,.4),144,40],
]:punch?[
  ['接敌步',pose('Walk',.21,true),-37,37],['沉肩蓄力',fist('right',.15),-37,37],['右拳命中',fist('right',.30),-37,37,'right'],
  ['侧身蓄力',fist('right',.15),-90,5],['送肩伸肘',fist('right',.25),-90,5],['击面前压',fist('right',.30),-90,5,'right'],
  ['回收',fist('right',.48),-22,26],['防守',fist('right',.65),0,16],['左拳命中',fist('left',.30),40,32,'left'],
]:march?marchViews():heavy?[
  ['原姿势 · 待机',stand,-30,40],['原姿势 · 跨步',pose('Walk',.11),-30,40],['原姿势 · 后坐',pose('Attack Right',.10),-30,40],
  ['双炮低持',pose('Stand',0,true),-30,40],['重装 · 跨步',pose('Walk',.11,true),-30,40],['重装 · 后坐',pose('Attack Right',.10,true),-30,40],
  ['承重侧视',pose('Walk',.18,true),-90,0],['前脚承重',pose('Walk',.18,true),-30,40],['左炮出膛',pose('Attack Left',0,true),16,12,'left'],
]:[
  ['自身右侧',stand,-90,0],['正面',stand,0,0],['自身左侧',stand,90,0],
  ['前斜俯视',stand,-28,40],['背面',stand,180,0],['后斜俯视',stand,152,40],
  ...(anvil?[[ '右拳命中',fist('right',.30),-34,16,'right'],['顶视',stand,0,90],['左拳命中',fist('left',.30),34,16,'left']]:[
  ['右炮抬起',pose('Attack Right',0,weighted),-16,12,'right'],['顶视',stand,0,90],['左炮抬起',pose('Attack Left',0,weighted),16,12,'left'],
  ]),
]
function camera(az,el){
  const a=az*Math.PI/180,b=el*Math.PI/180
  const x=vec(Math.cos(a),0,-Math.sin(a))
  const z=vec(Math.cos(b)*Math.sin(a),Math.sin(b),Math.cos(b)*Math.cos(a))
  return new Matrix3().setFromMatrix4(new Matrix4().makeBasis(x,vec().crossVectors(z,x),z)).transpose()
}
function project(points,basis){
  const xy=points.map(p=>p.clone().applyMatrix3(basis))
  const low=vec(Infinity,Infinity,Infinity),high=low.clone().negate()
  for(const p of xy){low.min(p);high.max(p)}
  return {xy,size:high.clone().sub(low),centre:low.add(high).multiplyScalar(.5)}
}

// Orthographic depth and optional G-buffer. Backface culling and depth
// interpolation keep the hollow muzzle and the overlapping plates readable.
const aa=2
function raster({xy,centre,size},scale,lit,lidOpen){
  const w=Math.ceil(size.x*scale)+6,h=Math.ceil(size.y*scale)+6
  const map=p=>vec(w/2+(p.x-centre.x)*scale,h/2-(p.y-centre.y)*scale,p.z*scale)
  const q=xy.map(map)
  const depth=new Float32Array(w*h).fill(-Infinity)
  const faces=lit&&new Int32Array(w*h).fill(-1),fg=lit&&new Float32Array(2*w*h)
  for(let i=0;i<indices.length;i+=3){
    const a=q[indices[i]],b=q[indices[i+1]],c=q[indices[i+2]]
    const bx=b.x-c.x,by=b.y-c.y,ax=a.x-c.x,ay=a.y-c.y
    const det=ax*by-bx*ay
    if(det>=-1e-7)continue
    const gap=lidOpen>.001&&plate.getX(indices[i])===4
    const x0=Math.floor(Math.min(a.x,b.x,c.x)),x1=Math.ceil(Math.max(a.x,b.x,c.x))
    const y0=Math.floor(Math.min(a.y,b.y,c.y)),y1=Math.ceil(Math.max(a.y,b.y,c.y))
    for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
      const dx=x+.5-c.x,dy=y+.5-c.y
      const f=(dx*by-dy*bx)/det,g=(dy*ax-dx*ay)/det
      if(f<0||g<0||f+g>1)continue
      const z=a.z*f+b.z*g+c.z*(1-f-g),k=y*w+x
      if(z<=depth[k])continue
      if(gap){
        const [u,,v]=rack.pod.cells[0]
        const du=Math.abs(lidCoord(i,f,g,2))-Math.abs(u),dv=Math.abs(lidCoord(i,f,g,3))-Math.abs(v)
        const x=Math.abs(du),y=Math.abs(dv)
        if(Math.max(x,y)+.25*Math.max(0,.014-Math.abs(x-y))<.034*lidOpen)continue
      }
      depth[k]=z
      if(lit){faces[k]=i;fg[2*k]=f;fg[2*k+1]=g}
    }
  }
  return {w,h,depth,faces,fg,q,map}
}
const sun=vec(-.55,.76,.51).normalize(),half=sun.clone().add(vec(0,0,1)).normalize()
const sunX=vec().crossVectors(vec(0,1,0),sun).normalize()
const lightView=new Matrix3().setFromMatrix4(new Matrix4().makeBasis(sunX,vec().crossVectors(sun,sunX),sun)).transpose()
const clamp=x=>Math.max(0,Math.min(1,x))
const srgb=x=>Math.round(255*Math.pow(clamp(x>.80?.80+.20*(1-Math.exp(-5*(x-.80))):x),1/2.2))
const taps=[.009,.027,.064].flatMap((r,j)=>Array.from({length:8},(_,i)=>{
  const a=i*Math.PI/4+j*.39
  return [r*Math.cos(a),r*Math.sin(a)]
}))
// Studio-light approximation of the rolling horizon in mirror-plate.mjs.
// Reflect the orthographic eye about the interpolated normal, then rotate
// the ray into the suit's environment. No field texture or hit animation.
function silverPlate(pixels,index,ray,shade,shine){
  const {x,y,z}=ray
  const az=Math.atan2(x,z+.00001)
  const h=y-(.32+.072*Math.sin(3*az+.5)+.034*Math.sin(9*az)+.012*Math.sin(22*az+.7))
  const sky=MathUtils.smoothstep(h,-.02,.02),zenith=MathUtils.smoothstep(h,0,.55)
  const bank=y+.87+.07*Math.sin(4*az)
  const cloud=y-.70-.10*x+.067*Math.sin(6*x+2*z)
  const wisp=cloud+.17+.033*Math.sin(14*z+x)
  const white=.78*Math.exp(-156*cloud*cloud)+.58*Math.exp(-650*wisp*wisp)
  const stone=.24*Math.exp(-82*bank*bank)+.079*MathUtils.smoothstep(-h,.32,1.3)
  for(let ch=0;ch<3;ch++){
    const upper=MathUtils.lerp(.88+ch*.08,.12+.10*ch,zenith)+white
    const lower=(stone+.004)*(1+.15*ch)
    pixels[index+ch]=srgb(shade*MathUtils.lerp(lower,upper,sky)+shine)
  }
  pixels[index+3]=255
}
function lidCoord(i,f,g,ch){
  const p=plate.array
  return p[indices[i]*4+ch]*f+p[indices[i+1]*4+ch]*g+p[indices[i+2]*4+ch]*(1-f-g)
}
function lidSilver(pixels,i,ray,x,y,clock,shine){
  const u=x/.135,v=y/.135
  const ripple=Math.sin(3.5*u+2.2*v-1.87*clock)+.54*Math.sin(4.1*v+1.31*clock)
  const bank=.23*Math.sin(2*Math.atan2(ray.x,ray.z+.00001))+.3*ray.y+.076*ripple
  const h=v+.32*u+bank+.068*Math.sin(3*u+clock)
  const cloud=(h+.48+.17*u-.065*ripple)/.11,glint=(h-.69+.09*ripple)/.062
  const lip=MathUtils.smoothstep(Math.max(Math.abs(u),Math.abs(v),(Math.abs(u)+Math.abs(v)+.26)*.707107),.902,.985)
  const sky=MathUtils.lerp(1.04,.13,MathUtils.smoothstep(-h,0,.89))
  const ground=MathUtils.lerp(.002,.047,MathUtils.smoothstep(h,.03,.92))
  const luma=MathUtils.lerp(sky,ground,MathUtils.smoothstep(h,-.032,.032))+.78*lip+
    .81*(1.10*Math.exp(-cloud*cloud)+.63*Math.exp(-glint*glint))+.12*shine
  for(let ch=0;ch<3;ch++)pixels[i+ch]=srgb(luma*(1+.15*ch))
  pixels[i+3]=255
}
function render(view,frame,basis,scale){
  const {w,h,depth,faces,fg,map}=raster(view,scale,true,frame.lidOpen)
  const shadow=raster(project(view.xy,lightView),scale,false,frame.lidOpen)
  const n=frame.normals.map(p=>p.clone().applyMatrix3(basis))
  const canvas=createCanvas(w,h),g=canvas.getContext('2d')
  const data=g.createImageData(w,h),pixels=data.data
  const ao=taps.map(([x,y])=>[Math.round(x*scale),Math.round(y*scale)])
  const N=vec(),sp=vec(),ray=vec(),toWorld=basis.clone().transpose()
  for(let i=0;i<w*h;i++){
    const j=faces[i]
    if(j<0)continue
    const a=indices[j],b=indices[j+1],c=indices[j+2],f=fg[i*2],t=fg[i*2+1],r=1-f-t
    N.copy(n[a]).multiplyScalar(f).addScaledVector(n[b],t).addScaledVector(n[c],r).normalize()
    sp.copy(shadow.q[a]).multiplyScalar(f).addScaledVector(shadow.q[b],t).addScaledVector(shadow.q[c],r)
    const key=clamp(N.dot(sun))
    let lit=0
    for(let dx=-2;dx<=2;dx+=2)for(let dy=-2;dy<=2;dy+=2){
      const z=shadow.depth[(Math.floor(sp.y)+dy)*shadow.w+Math.floor(sp.x)+dx]
      if(!Number.isFinite(z)||z<=sp.z+2.4/Math.max(.15,key))lit+=1/9
    }
    let cavity=0
    const x=i%w,y=Math.floor(i/w)
    for(const [dx,dy] of ao){
      if(x+dx<0||x+dx>=w||y+dy<0||y+dy>=h)continue
      const dz=depth[i+dx+dy*w]-depth[i]
      if(Math.abs(dz)>scale*.22)continue
      const d=Math.sqrt(dx*dx+dy*dy+dz*dz)
      cavity+=clamp((N.x*dx-N.y*dy+N.z*dz)/d-.05)*clamp(1-d/(scale*.26))
    }
    const occlusion=1-.7*clamp(cavity/7)
    const rough=coat.getX(a),metal=coat.getY(a),visor=coat.getZ(a)===2
    const shine=lit*Math.pow(clamp(N.dot(half)),15/rough)*.32
    const fill=clamp(.93*N.x+.36*N.y),rim=clamp(-.5*N.z+.37*N.y+.82*N.x)
    const diffuse=(.27+.11*N.y+.23*fill+.84*lit*key)*occlusion
    const glaze=(shine+.31*rim**3+.13*(1-clamp(N.z))**4)*occlusion
    const layer=plate?.getX(a)
    if(layer===2 || layer===4 || (mirror&&layer===1)){
      ray.copy(N).multiplyScalar(2*N.z)
      ray.z-=1
      ray.applyMatrix3(toWorld)
      if(layer===4){
        lidSilver(pixels,i*4,ray,lidCoord(j,f,t,2),lidCoord(j,f,t,3),frame.seconds+.92*plate.getY(a),shine)
        continue
      }
      if(plate.getY(a)!==0){
        const u=plate.getZ(a)*f+plate.getZ(b)*t+plate.getZ(c)*r
        const v=plate.getW(a)*f+plate.getW(b)*t+plate.getW(c)*r
        ray.y+=.065*Math.sin(3.3*u+2.6*v)-.19*clamp(.5+.5*v)+.095
        ray.normalize()
      }
      silverPlate(pixels,i*4,ray,occlusion*(layer===2 ? .55 : 1),shine)
      continue
    }
    if(!plate&&coat.getZ(a)===3){
      const h=N.y+.19*N.x*N.x-.06*Math.sin(N.x*5)
      const silver=h>.08?.80-.54*h:h<-.24?.20+.37*Math.exp(-30*(h+.55)**2):.008
      for(let ch=0;ch<3;ch++)pixels[4*i+ch]=srgb(silver*(.91+.09*ch)+.70*shine+.25*(1-N.z)**3)
      pixels[4*i+3]=255
      continue
    }
    // 02D's tinted face shield contains the portrait in COLOR_0.
    const glass=plate&&coat.getZ(a)===3
    for(let ch=0;ch<3;ch++){
      const paint=color.array[a*3+ch]*f+color.array[b*3+ch]*t+color.array[c*3+ch]*r
      const reflection=glaze*(.52+paint*metal)*(1+.09*ch)
      pixels[4*i+ch]=srgb(glass?paint*(diffuse+.52)+reflection*.45:paint*(diffuse+(visor?.63:0))+reflection)
    }
    pixels[4*i+3]=255
  }
  g.putImageData(data,0,0)
  return {canvas,map}
}

// Archive only. The current field effect lives on the target's surface.
if(legacyEcho){
  const frame=deploy(1,.4),basis=camera(0,5),view=project(frame.points,basis)
  const {canvas}=render(view,frame,basis,600)
  const echo=createCanvas(256,256),ctx=echo.getContext('2d')
  const span=Math.max(canvas.width,canvas.height*.72)
  ctx.imageSmoothingQuality='high'
  ctx.translate(128,5)
  ctx.scale(-246/span,246/span)
  ctx.drawImage(canvas,-canvas.width/2,0)
  await writeFile(new URL('assets/units/sc2_marauder/04/Adjacency-Echo.png',root),echo.toBuffer('image/png'))
}
GlobalFonts.registerFromPath('/System/Library/Fonts/Hiragino Sans GB.ttc','Han')
GlobalFonts.registerFromPath('/System/Library/Fonts/Menlo.ttc','Mono')
const W=2160,H=2040,pad=54,top=150,cw=(W-pad*2)/3,ch=590
const board=createCanvas(W,H),g=board.getContext('2d')
const amber='#f1bb74',ink='#e6edf4',dim='#a7bacd'
function label(x,y,s,px,colour=ink,align='left',font='Han'){
  g.fillStyle=colour;g.font=px+'px '+font;g.textAlign=align;g.fillText(s,x,y)
}
function line(x,y,u,v,stroke='#3b4b5c',width=1){
  g.beginPath();g.moveTo(x,y);g.lineTo(u,v);g.strokeStyle=stroke;g.lineWidth=width;g.stroke()
}
const panels=views.map(([label,frame,az,el,port])=>{
  const basis=camera(az,el),view=project(frame.points,basis)
  return {label,frame,az,el,port,basis,view}
})
// The camera tracks the actor origin, not the moving bounds of the armour.
// Otherwise a foot lift would move the floor and hide the weight shift.
const fieldBasis=camera(-28,40)
if(march)for(const p of panels)p.field=project(p.frame.points,fieldBasis)
function sharedBox(key,width,height){
  const min=vec(Infinity,Infinity,Infinity),max=min.clone().negate()
  for(const p of panels){
    const {centre,size}=p[key]
    min.min(centre.clone().addScaledVector(size,-.5))
    max.max(centre.clone().addScaledVector(size,.5))
  }
  const scale=Math.floor(Math.min(width/(max.x-min.x),height/(max.y-min.y)))
  if(!Number.isFinite(scale)||scale<1)throw Error('Invalid march projection: '+key)
  return {scale,centre:min.clone().lerp(max,.5)}
}
const sideBox=march&&sharedBox('view',cw-250,ch-156)
const fieldBox=march&&sharedBox('field',181,217)
const scale=march?sideBox.scale:Math.floor(Math.min(...panels.map(({view:{size}})=>Math.min((cw-85)/size.x,(ch-101)/size.y))))
function drawMarch(p,x,y){
  const {frame}=p
  function drawTracked(view,basis,box,cx,cy){
    const {canvas,map}=render(view,frame,basis,box.scale*aa)
    const offset=map(box.centre)
    const left=cx-offset.x/aa,up=cy-offset.y/aa
    g.imageSmoothingQuality='high'
    g.drawImage(canvas,left,up,canvas.width/aa,canvas.height/aa)
    return {x:cx-box.centre.x*box.scale,y:cy+box.centre.y*box.scale}
  }
  const zero=drawTracked(p.view,p.basis,sideBox,x+240,y+ch*.49)
  // Moving reference marks are in map units. Do not bake the unit's
  // displacement into the vertices a second time.
  const px=scale/32,start=x+22,end=x+456
  line(start,zero.y,end,zero.y,'#8899ab')
  const first=Math.ceil(((start-zero.x)/px+frame.travel)/8)
  const last=Math.floor(((end-zero.x)/px+frame.travel)/8)
  for(let k=first;k<=last;k++){
    const at=zero.x+(8*k-frame.travel)*px
    line(at,zero.y,at,zero.y+(k%4===0?16:8),k%4===0?amber:'#8899ab')
  }
  const fx=x+cw-112
  line(x+467,y+72,x+467,y+ch-76)
  label(fx,y+121,'战场斜俯  40°',18,dim,'center')
  drawTracked(p.field,fieldBasis,fieldBox,fx,y+ch*.492)
  label(fx,y+ch-140,'行进距离',17,dim,'center')
  label(fx,y+ch-104,frame.travel.toFixed(1),26,ink,'center','Mono')
  const stopDelta=frame.seconds-stopTick/fps
  label(x+cw-25,y+42,'T + '+frame.seconds.toFixed(3)+' s',18,dim,'right','Mono')
  label(x+22,y+ch-20,stopDelta<0?'匀速推进    '+speed+'  单位 / 秒':'停止后    '+stopDelta.toFixed(2)+'  秒',
    18,stopDelta<0?dim:amber)
}
g.fillStyle='#101720';g.fillRect(0,0,W,H)
// Only the fielded 04A carries this designation. The archived defensive
// shell and old studies retain the names printed on the original sheets.
const woodpecker=pods&&!mirror&&!legacyEcho
label(pad,56,woodpecker?'04A  /  WOODPECKER':anvil?'03  /  ANVIL  07':variant+'  /  MARAUDER',23,amber,'left','Mono')
const title=pods?(carry?'单手持镜 · 摆臂与复握':march?'负重行进与停步':'双箱反甲导弹 · 动作装配'):anvil?(punch?'沉肩与交替重击':'穿戴甲与液压动力拳'):d2?(march?'雷神步态与停步':'穿戴式雷神装配'):march?'重步与停步':heavy?'双炮重装姿态':'低背双炮装配'
const state=rack?.lids?(mirror?'原生二代 · 已研究镜面装甲':'原生二代 · 出厂状态')
  :plate?(mirror?'镜面甲壳':'基础甲壳'):mirror?'水银双肩':'基础肩甲'
label(pad,116,(woodpecker?'啄木鸟    ':anvil?'铁卫·砧式 07    ':'劫掠者    ')+title,45)
label(W-pad,65,state+'   /   战场低模   /   '+(indices.length/3).toLocaleString('en-US')+' 三角面',24,ink,'right')
label(W-pad,112,march?'侧视等比例跟拍    ·    60 Hz 连续取姿    ·    '+(pods?'机枪兵步态与 04A 单手持镜':d2?'雷神 Walk 原速    ·    2 秒一轮':'02–03 落脚停顿'):
  '同尺度正投影    '+scale+' px / 绑定单位    ·    左右以角色自身为准',22,dim,'right')
for(const [i,p] of panels.entries()){
  const x=pad+i%3*cw,y=top+Math.floor(i/3)*ch,cx=x+cw*.5,cy=y+ch*.535
  const bg=g.createRadialGradient(cx,cy,40,cx,cy,420)
  bg.addColorStop(0,'#344454');bg.addColorStop(1,'#151f2b')
  g.fillStyle=bg;g.fillRect(x,y,cw,ch)
  g.strokeStyle='#405162';g.strokeRect(x+.5,y+.5,cw-1,ch-1)
  label(x+24,y+43,String(i+1).padStart(2,'0'),21,amber,'left','Mono')
  label(x+71,y+43,p.label,25)
  if(march){
    drawMarch(p,x,y)
    continue
  }
  label(x+cw-25,y+42,p.frame.name+'  '+p.frame.seconds.toFixed(2)+' s',17,dim,'right','Mono')
  const {canvas,map}=render(p.view,p.frame,p.basis,scale*aa)
  const left=cx-canvas.width/(2*aa),up=cy-canvas.height/(2*aa)
  if(p.el===0)line(x+25,up+canvas.height/aa-1,x+cw-25,up+canvas.height/aa-1,'#546475')
  g.imageSmoothingQuality='high'
  g.drawImage(canvas,left,up,canvas.width/aa,canvas.height/aa)
  if(p.port){
    const q=map(p.frame.ports[p.port].clone().applyMatrix3(p.basis))
    const px=left+q.x/aa,py=up+q.y/aa
    g.strokeStyle=amber;g.lineWidth=2;g.beginPath();g.arc(px,py,13,0,Math.PI*2);g.stroke()
    for(const sign of [-1,1]){
      line(px+sign*5,py,px+sign*21,py,amber,2)
      line(px,py+sign*5,px,py+sign*21,amber,2)
    }
    g.lineWidth=1
  }
  label(x+22,y+ch-17,p.port?(p.port==='right'?'R   ':'L   ')+meta.ports.find(a=>a.side===p.port).joint:
    'AZ '+p.az+'°   EL '+p.el+'°',16,p.port?amber:dim,'left','Mono')
}
label(pad,H-64,carry?'60 Hz 连续取姿。右手始终持镜，左手在停步后重新握住镜柄。':march?'地面短刻度间隔 8 个战场单位，金色长刻度间隔 32。':anvil?'金色准星标记当侧拳面中心。重击时间从蓄力开始计算。':pods?'金色准星标记右箱首孔，八个发射点均随各自箱体运动。':'金色准星标出当侧炮口中心，随对应关节取位。',23,amber)
label(W-pad,H-64,plate?'离线装配图    ·    甲面反射为示意    ·    局内效果待审':
  mirror?'离线装配图    ·    球面为静态反射示意    ·    局内效果待审':'离线装配图    ·    仅绘制自有模型    ·    局内效果待审',23,dim,'right')
if(!legacyEcho){
  const filename=(anvil?'Anvil-':'Marauder-')+variant+(mirror?'-Mirror':'')+(punch?'-Punch':carry?'-Carry':march?'-March':heavy?'-Weight':'-Fit')+'.png'
  await writeFile(new URL('docs/units/sc2_marauder/'+filename,root),board.toBuffer('image/png'))
}
rack?.dispose()
