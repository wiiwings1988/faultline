// Page layout only. Art is placed as whole illustrations without retouching.
import {loadImage} from '@napi-rs/canvas'
import {fileURLToPath} from 'node:url'
import {base} from './reference.mjs'
import {canvas,mesh,H,stand,save} from './panels.mjs'
import {mkdir} from 'node:fs/promises'
const dir='docs/units/sc2_marauder/Marauder-01'
const get=name=>loadImage(fileURLToPath(new URL(dir+name+'.png',base)))
const [hero,low,orthos,field]=await Promise.all(['B-Hero','B2-Low','B-Turnaround','B-Field'].map(get))
const ink='#192a35',muted='#506970',teal='#086b67',paper='#f2f4f1'
let c,g
const fill=(x,y,w,h,t)=>{g.fillStyle=t;g.fillRect(x,y,w,h)}
function label(t,x,y,size,color=ink,bold=false,align='left'){
 g.fillStyle=color;g.font=(bold?'bold ':'')+size+'px Han'
 g.textBaseline='middle';g.textAlign=align;g.fillText(t,x,y)
}
function page(w,h,title,code){
 ;[c,g]=canvas(w,h,paper)
 g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high'
 fill(60,42,11,59,teal)
 label(title,96,71,47,ink,true)
 label('FAULTLINE     /     MARAUDER     +     '+code,w-60,74,23,teal,false,'right')
 fill(60,130,w-120,2,'#bccacb')
}
await mkdir(new URL('output/Marauder-01/',base),{recursive:true})
async function publish(key){
 await save(c,dir+'B-'+key+'.png')
 const [preview,ctx]=canvas(Math.round(c.width/2),Math.round(c.height/2))
 ctx.imageSmoothingQuality='high';ctx.drawImage(c,0,0,preview.width,preview.height)
 await save(preview,'output/Marauder-01/'+key+'-review.png')
}
// All three columns use the same width and a common foot line for the paintings.
page(2310,1120,'劫掠者   /   背部轮廓与双臂火力','01B   +   01B2')
const side=718
for (const [i,name] of ['原模   ·   待机投影','01B   ·   高背散热舱','01B2   ·   下沉式散热舱'].entries()){
 const x=60+i*736
 label(name,x,185,31,i===2?teal:ink,true)
 if(i===0){
   fill(x,230,side,side,'#293442')
   mesh(g,stand,x+side/2,230+side*.505,(1044/1254)*side/H,-27,10)
 }else g.drawImage(i===1?hero:low,x,230,side,side)
}
label('结构色区分双臂与背部。',60,1001,26,muted)
label('中央散热舱高于两侧供给盒。',796,1001,26,muted)
label('中央降至肩线上方，保留两侧软管。',1532,1001,26,teal)
label('原模为离线投影。两张原画按同画幅并列，比较背部变化。姿势与透视有差异，几何尺寸见结构底图。',60,1071,23,muted)
await publish('Review')

// Match the width and visible height of the original three-view art on this page.
page(2103,2050,'劫掠者   /   同高三视对照','01B')
label('原模    /    待机首帧   ·   正面、角色右侧、背面',60,179,29,teal,true)
label('全装宽 1.064 H      侧深 0.691 H',2043,179,25,muted,false,'right')
fill(60,224,1983,793,'#dde5e7')
const px=667/H
for(let i=0;i<=10;i++)fill(60,224+52+i*66.7,1983,i%5?1:2,i%5?'#d4dfe1':'#a4b8be')
for(const [i,az] of [0,-90,180].entries()){
 mesh(g,stand,60+[374,1008,1596][i],224+385.5,px,az)
}
label('高清原画    /    01B   ·   高背稿',60,1060,29,teal,true)
label('图上估读     宽约 1.00 H      侧深约 0.56 H',2043,1060,25,muted,false,'right')
g.drawImage(orthos,60,1102)
label('原画待机姿势更对称，双炮朝前抬起。侧面显薄，后续优先保留原模胸背与肘部的活动空间。',60,1948,27,ink,true)
label('均以全装约 667 px 高排版。上排为正交投影，下排为概念原画，不将画面差值直接换算成骨长或装甲厚度。',60,2005,23,muted)
await publish('Alignment')

// A compact 1:1 reading strip. Repeat the same pair to examine close spacing.
;[c,g]=canvas(960,354,paper)
g.imageSmoothingQuality='high'
label('劫掠者   /   约 40° 前后斜俯',24,32,22,ink,true)
label('01B     /     约 80 px     /     按原尺寸看',936,32,16,teal,false,'right')
fill(24,58,912,1,'#bccacb')
for(const [i,x] of [180,482,660].entries()){
 fill(x,70,178,104,'#394752')
 for (const [j,a] of [-28,152].entries())mesh(g,stand,x+45+89*j,119,80/H,a,40)
 g.drawImage(field,x,182,178,89)
}
label('原模投影',24,121,19,ink,true)
label('01B 原画',24,226,19,ink,true)
label('前后各一',269,294,16,muted,false,'center')
label('四人排列',660,294,16,muted,false,'center')
label('原画缩排仅比较辨识度。未模拟移动、遮挡、照明或游戏内相机。',24,332,16,muted)
await save(c,dir+'B-Size.png')
