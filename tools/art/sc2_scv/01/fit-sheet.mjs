// Art measurements for SCV 01B. Read posed rigid geometry, not joint boxes.
import {readFile,writeFile} from 'node:fs/promises'
import {AnimationMixer,Box3,LoopOnce,Vector3} from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {createCanvas,loadImage} from '@napi-rs/canvas'

const dir='docs/units/sc2_scv/'
const fixed=(n,k=3)=>Math.abs(n)<.5*10**-k?(0).toFixed(k):n.toFixed(k)
const xyz=p=>p.toArray().map(x=>fixed(x)).join(' / ')
const fit=[]
for(const level of ['Low','High']){
 const data=await readFile('assets/units/sc2_scv/01/SCV-01-'+level+'.glb')
 const loader=new GLTFLoader().register(parser=>({name:'MechanicalData',beforeRoot(){
   for(const m of parser.json.meshes)for(const p of m.primitives)delete p.material
 }}))
 const {scene,animations}=await loader.parseAsync(data.buffer.slice(data.byteOffset,data.byteOffset+data.length),'')
 const mixer=new AnimationMixer(scene)
 const spindle=scene.getObjectByName('Drill'),tip=scene.getObjectByName('DrillTip')
 const box=new Box3().setFromObject(scene,true),point=new Vector3()
 const tool=[]
 let faces=0,diameter=0
 scene.traverse(b=>{if(b.isMesh)faces+=b.geometry.index.count/3})
 spindle.traverse(obj=>{
   if(!obj.isMesh)return
   const pos=obj.geometry.attributes.position
   for(let i=0;i<pos.count;i++){
     point.fromBufferAttribute(pos,i)
     diameter=Math.max(diameter,2*Math.hypot(point.x,point.y))
     tool.push(point.clone())
   }
 })
 const rows=[]
 for(const clip of animations){
   const action=mixer.clipAction(clip).setLoop(LoopOnce,1).play()
   action.clampWhenFinished=true
   const sweep=new Box3()
   let low=Infinity
   const count=Math.ceil(clip.duration*60)
   for(let i=0;i<=count;i++){
     action.time=i/count*clip.duration;mixer.update(0)
     scene.updateMatrixWorld(true)
     sweep.expandByPoint(point.setFromMatrixPosition(tip.matrixWorld))
     const m=spindle.matrixWorld.elements
     for(const p of tool)low=Math.min(low,m[1]*p.x+m[5]*p.y+m[9]*p.z+m[13])
   }
   rows.push({name:clip.name,low,z:sweep.max.z,x:sweep.min.x})
   action.stop()
 }
 fit.push({level,faces,box,diameter,rows})
}
async function blue(name){
 const img=await loadImage(dir+name+'.png')
 const g=createCanvas(img.width,img.height).getContext('2d')
 g.drawImage(img,0,0)
 const rgba=g.getImageData(0,0,img.width,img.height).data
 let count=0
 for(let i=0;i<rgba.length;i+=4){
   const r=rgba[i],v=rgba[i+1],b=rgba[i+2]
   if(b>72&&b-r>44&&b-v>29&&b>1.24*v)count++
 }
 return count
}
let text='# SCV 01B · 结构与斜俯视量测\n\n'
text+='同版高低模在 +Y 向上、+Z 向前的模型局部坐标中量取，单位为米。钻刃外径取旋转轴到螺旋刃最远点的两倍，包含切削凸缘。\n\n'
text+='| 档位 | 三角面 | 绑定包围盒下界 X / Y / Z | 上界 X / Y / Z | 钻刃外径 |\n| --- | ---: | --- | --- | ---: |\n'
for(const s of fit)text+='| '+[s.level,s.faces,xyz(s.box.min),xyz(s.box.max),fixed(s.diameter)].join(' | ')+' |\n'
text+='\n## 工具工作空间\n\n每段按约 60 Hz 取样，使用真实钻刃顶点和 DrillTip 作业挂点。最低高度相对局部地线，前伸和外展相对车体中心。结果不代表和目标、护板、地形的动态碰撞验收。\n\n'
text+='| 原动作 | 低模钻刃最低高度 | 高模钻刃最低高度 | 低模钻尖最前 Z | 低模钻尖最外侧 −X |\n| --- | ---: | ---: | ---: | ---: |\n'
for(const [i,s] of fit[0].rows.entries())text+='| '+[s.name,fixed(s.low),fixed(fit[1].rows[i].low),fixed(s.z),fixed(-s.x)].join(' | ')+' |\n'
text+='\n## 蓝色在画面中的可见面积\n\n相同机位、照明、画幅、动作与取样时间。按 sRGB 8 位像素筛选明显蓝色（B > 72，B − R > 44，B − G > 29，B > 1.24 × G），比较减少量。此处为离线画面估算，受反光和遮挡影响，不是 UV 占比或游戏实测。\n\n| 视图 | 01A 蓝色像素 | 01B 蓝色像素 | 相对减少 |\n| --- | ---: | ---: | ---: |\n'
for(const [view,label] of [['Field','抱矿低模 39°'],['Over','背面高模 40°'],['Top','正俯视高模']]){
 const a=await blue('01A/SCV-01-'+view),b=await blue('SCV-01-'+view)
 text+='| '+[label,a,b,fixed((a-b)*100/a,1)+'%'].join(' | ')+' |\n'
}
await writeFile(dir+'SCV-01B-Fit.md',text)
console.log(text)
