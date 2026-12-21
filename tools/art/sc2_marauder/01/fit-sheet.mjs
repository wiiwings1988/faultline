// Offline 01B2/01B3 fitting plates. Run after export.mjs. Body, paint, hardpoints
// and named weights all come from our Low asset. The local development rig
// supplies only pose data in memory. Never load or draw its original mesh.
import {readFile,writeFile} from 'node:fs/promises'
import {createCanvas,GlobalFonts} from '@napi-rs/canvas'
import {Vector3,Matrix4,Matrix3,AnimationMixer,Float32BufferAttribute,Color} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {shoulderKit} from '../../../../src/presentation/models/marauder/shoulder-kit.mjs'

const root=new URL('../../../../',import.meta.url)
const b3=process.argv.includes('--b3')
const march=process.argv.includes('--march')
const heavy=process.argv.includes('--weight')
const mirror=process.argv.includes('--mirror')
if(march&&!b3 || b3&&heavy)throw Error('Use --b3 [--march] for 01B3 or --weight for 01B2')
const variant=b3?'01B3':'01B2'
// Historical comparisons must not inherit 01B3's new gait.
const {MarauderWeight}=b3
  ? await import('../../../../src/presentation/models/marauder/weight.mjs')
  : await import('./weight-01b2.mjs')
const vec=(...p)=>new Vector3(...p)
async function parse(path,prepare){
  const raw=await readFile(new URL(path,root))
  const reader=new GLTFLoader().register(parser=>({
    name:'Fitting', beforeRoot(){prepare(parser.json)},
  }))
  return reader.parseAsync(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength),'')
}
const suit=await parse('assets/units/sc2_marauder/01/Marauder-'+variant+'-Low.glb',json=>{
  delete json.meshes[0].primitives[0].material
})
const {geometry,userData:meta}=suit.scene.getObjectByName('Marauder'+variant)
let {position,normal,color,_bind:bind,_panel:coat}=geometry.attributes
let indices=geometry.index.array
// PLACEHOLDER_SC2. Keep the joint nodes and inverse-bind accessor only.
const {scene,animations,parser}=await parse('assets/placeholder-sc2/terran/models/marauder.glb',json=>{
  for(const n of json.nodes)delete n.mesh
  const clips=['Stand','Attack Right','Attack Left']
  if(heavy)clips.push('Walk')
  json.animations=json.animations.filter(a=>clips.includes(a.name))
})
const rig=await parser.getDependency('skin',0)
const {bones,boneInverses}=rig
if(mirror){
  // Same mechanical parts and mount transforms as the field kit. Keep the
  // colour treatment schematic; this is not a capture of the game's shader.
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
    layer=new MarauderWeight(rig,32)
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
  const ports={}
  for(const {side,joint,tip} of meta.ports){
    ports[side]=vec(...tip).applyMatrix4(matrices[meta.bindings.indexOf(joint)])
  }
  return {points,normals,ports,name,seconds}
}

// One uninterrupted, 60 Hz, straight-line pass. Let the actual controller
// settle over the first second. Continue sampling at the same position
// after the stop, including the transition back to the idle clip.
const fps=60,stopTick=136,speed=67.2
function marchViews(){
  const takes=new Map([[86,'落跟'],[91,'承重'],[97,'压稳'],[104,'提跟'],[114,'前送'],
    [126,'换脚'],[stopTick,'停步'],[stopTick+6,'制动'],[stopTick+18,'回稳']])
  const frames=[]
  mixer.stopAllAction()
  const action=mixer.clipAction(animations.find(c=>c.name==='Stand')).reset().play()
  const layer=new MarauderWeight(rig,32)
  for(let tick=0;tick<=stopTick+18;tick++){
    const time=tick/fps,moving=tick<stopTick,x=Math.min(tick,stopTick)/fps*speed
    layer.restore()
    action.time=moving?0:(tick-stopTick)/fps
    mixer.update(0)
    layer.apply({id:5,x,y:0,angle:0,moving,moveRate:speed/100.8},time,moving?'walk':'stand',action)
    if(!takes.has(tick))continue
    const label=takes.get(tick)
    const frame=samplePose(moving?'March':'Stand',time)
    frame.travel=x
    frames.push([label,frame,-90,0])
  }
  layer.restore()
  return frames
}
const stand=march?null:pose('Stand',0,b3)
const views=march?marchViews():heavy?[
  ['原姿势 · 待机',stand,-30,40],['原姿势 · 跨步',pose('Walk',.11),-30,40],['原姿势 · 后坐',pose('Attack Right',.10),-30,40],
  ['双炮低持',pose('Stand',0,true),-30,40],['重装 · 跨步',pose('Walk',.11,true),-30,40],['重装 · 后坐',pose('Attack Right',.10,true),-30,40],
  ['承重侧视',pose('Walk',.18,true),-90,0],['前脚承重',pose('Walk',.18,true),-30,40],['左炮出膛',pose('Attack Left',0,true),16,12,'left'],
]:[
  ['自身右侧',stand,-90,0],['正面',stand,0,0],['自身左侧',stand,90,0],
  ['前斜俯视',stand,-28,40],['背面',stand,180,0],['后斜俯视',stand,152,40],
  ['右炮抬起',pose('Attack Right',0,b3),-16,12,'right'],['顶视',stand,0,90],['左炮抬起',pose('Attack Left',0,b3),16,12,'left'],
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
function raster({xy,centre,size},scale,lit){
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
    const x0=Math.floor(Math.min(a.x,b.x,c.x)),x1=Math.ceil(Math.max(a.x,b.x,c.x))
    const y0=Math.floor(Math.min(a.y,b.y,c.y)),y1=Math.ceil(Math.max(a.y,b.y,c.y))
    for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
      const dx=x+.5-c.x,dy=y+.5-c.y
      const f=(dx*by-dy*bx)/det,g=(dy*ax-dx*ay)/det
      if(f<0||g<0||f+g>1)continue
      const z=a.z*f+b.z*g+c.z*(1-f-g),k=y*w+x
      if(z<=depth[k])continue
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
function render(view,frame,basis,scale){
  const {w,h,depth,faces,fg,map}=raster(view,scale,true)
  const shadow=raster(project(view.xy,lightView),scale,false)
  const n=frame.normals.map(p=>p.clone().applyMatrix3(basis))
  const canvas=createCanvas(w,h),g=canvas.getContext('2d')
  const data=g.createImageData(w,h),pixels=data.data
  const ao=taps.map(([x,y])=>[Math.round(x*scale),Math.round(y*scale)])
  const N=vec(),sp=vec()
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
    if(coat.getZ(a)===3){
      const h=N.y+.19*N.x*N.x-.06*Math.sin(N.x*5)
      const silver=h>.08?.80-.54*h:h<-.24?.20+.37*Math.exp(-30*(h+.55)**2):.008
      for(let ch=0;ch<3;ch++)pixels[4*i+ch]=srgb(silver*(.91+.09*ch)+.70*shine+.25*(1-N.z)**3)
      pixels[4*i+3]=255
      continue
    }
    for(let ch=0;ch<3;ch++){
      const paint=color.array[a*3+ch]*f+color.array[b*3+ch]*t+color.array[c*3+ch]*r
      const reflection=glaze*(.52+paint*metal)*(1+.09*ch)
      pixels[4*i+ch]=srgb(paint*(diffuse+(visor?.63:0))+reflection)
    }
    pixels[4*i+3]=255
  }
  g.putImageData(data,0,0)
  return {canvas,map}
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
label(pad,56,variant+'  /  MARAUDER',23,amber,'left','Mono')
label(pad,116,march?'劫掠者    重步与停步':heavy?'劫掠者    双炮重装姿态':'劫掠者    低背双炮装配',45)
label(W-pad,65,(mirror?'水银双肩':'基础肩甲')+'   /   战场低模   /   '+(indices.length/3).toLocaleString('en-US')+' 三角面',24,ink,'right')
label(W-pad,112,march?'侧视等比例跟拍    ·    60 Hz 连续取姿    ·    02–03 落脚停顿':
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
label(pad,H-64,march?'地面短刻度间隔 8 个战场单位，金色长刻度间隔 32。':'金色准星标出当侧炮口中心，随对应关节取位。',23,amber)
label(W-pad,H-64,mirror?'离线装配图    ·    球面为静态反射示意    ·    局内效果待审':'离线装配图    ·    仅绘制自有模型    ·    局内效果待审',23,dim,'right')
const filename='Marauder-'+variant+(mirror?'-Mirror':'')+(march?'-March':heavy?'-Weight':'-Fit')+'.png'
await writeFile(new URL('docs/units/sc2_marauder/'+filename,root),board.toBuffer('image/png'))
