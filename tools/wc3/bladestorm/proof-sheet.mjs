// A presentation sheet of actual captures. Same crop, no recolouring.
import {createCanvas,loadImage,GlobalFonts} from '@napi-rs/canvas'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
const dir=fileURLToPath(new URL('../../../.work/bladestorm-pkfx/',import.meta.url))
const target=join(dir,'review')
mkdirSync(target,{recursive:true})
GlobalFonts.registerFromPath('/System/Library/Fonts/Hiragino Sans GB.ttc','BattleText')
const canvas=createCanvas(2272,940)
const ctx=canvas.getContext('2d')
ctx.fillStyle='#0e161b'
ctx.fillRect(0,0,canvas.width,canvas.height)
const write=(s,x,y,size,col)=>{
  ctx.fillStyle=col
  ctx.font=size+'px BattleText'
  ctx.fillText(s,x,y)
}
write('剑刃风暴',38,66,44,'#f5f4ed')
write('同一战场  /  同一姿态  /  施法后 1.70 秒',300,64,26,'#b2c1c9')
write('WebGPU     ·     AOww',1930,63,25,'#82d9c6')
const panels=[
  ['old','现版手绘','红色刀弧和地面符文'],
  ['none','关闭技能特效','保留角色动作和英雄脚下蓝光'],
  ['pkb','原文件实时播放','白色旋风、烟尘与卷起的落叶'],
]
for(const [i,[file,title,note]] of panels.entries()){
  const x=36+740*i
  const bytes=readFileSync(join(dir,'gpu',file+'.png'))
  writeFileSync(join(target,file+'.png'),bytes)
  const img=await loadImage(bytes)
  ctx.fillStyle=i===2?'#82d9c6':'#536774'
  ctx.fillRect(x,102,720,3)
  write(title,x,160,32,i===2?'#82d9c6':'#ecf1f4')
  ctx.drawImage(img,90,0,720,675,x,182,720,675)
  write(note,x,906,25,'#c7d4da')
}
writeFileSync(join(target,'BladeStorm-compare.png'),canvas.toBuffer('image/png'))
if(process.argv.includes('--video')){
  execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-framerate','60','-i',join(dir,'gpu/spin-%03d.png'),
    '-frames:v','531','-vf','pad=ceil(iw/2)*2:ceil(ih/2)*2:0:0','-an','-c:v','libx264','-preset','fast',
    '-crf','15','-pix_fmt','yuv420p','-movflags','+faststart',join(target,'BladeStorm-WebGPU.mp4')])
}
