// Render a narrated-by-caption edit and a clean gameplay-only MP4.
// Usage: node reel.mjs <edit.json> <captures> <references> <destination>
import {chromium} from 'playwright'
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const [plan,folder,library,dest]=process.argv.slice(2)
const job=JSON.parse(fs.readFileSync(plan,'utf8'))
const scratch=path.resolve(folder,'edit')
for(const p of [dest,scratch])fs.mkdirSync(p,{recursive:true})
const run=(...args)=>execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-nostdin','-y',...args],{stdio:'inherit'})
const codec=['-an','-c:v','libx264','-crf','16','-preset','veryfast','-pix_fmt','yuv420p','-movflags','+faststart']
const browser=await chromium.launch({channel:'chrome',headless:true})
const page=await browser.newPage({viewport:{width:1920,height:1080}})
let time=0
const timeline=[]
try{
  for(const [i,part] of job.parts.entries()){
    const base=path.join(folder,part.shot)
    const input=base+'.webm'
    const {settings,errors,shot}=JSON.parse(fs.readFileSync(base+'.json','utf8'))
    if(!settings.clip?.ticks||errors.length||settings.clip.weather!==shot.weather&&!(settings.clip.weather==='clear'&&!shot.weather))throw Error('Capture invalid '+input)
    const secs=shot.seconds-.3
    const key=path.join(scratch,String(i))
    const square=part.square===true
    const frame=part.ref||part.compare? (square?[748,204,1120,632]:[972,262,900,508]):[0,0,1920,1080]
    const peer=part.compare&&path.join(folder,part.compare)
    if(peer){
      const other=JSON.parse(fs.readFileSync(peer+'.json','utf8'))
      if(other.errors.length||!other.settings.clip?.ticks||other.shot.seconds<secs)throw Error('Bad peer '+peer)
      for(const key of ['pitch','scale','center','daytime','aspect']){
        if(JSON.stringify(other.settings[key])!==JSON.stringify(settings[key]))throw Error('Camera mismatch '+key)
      }
      if(JSON.stringify(other.shot.pan)!==JSON.stringify(shot.pan))throw Error('Pan mismatch')
    }
    const ref=part.ref&&path.resolve(part.up?process.env.UP_FRAMES||'../StarCraft/.work/sc2-landmark-reference/frames':library,part.ref)
    const image=ref?'data:image/'+(ref.endsWith('webp')?'webp':'png')+';base64,'+fs.readFileSync(ref).toString('base64'):''
    await page.evaluate(async ({part,frame,image,i,heading,total})=>{
      document.body.replaceChildren()
      document.body.style.cssText='margin:0;background:transparent;color:#f5f9ff;font-family:"PingFang SC",Helvetica,sans-serif'
      const box=(style,label='')=>{
        const e=document.createElement('div')
        e.style.cssText='position:absolute;box-sizing:border-box;'+style
        e.textContent=label
        document.body.append(e)
        return e
      }
      const label=(x,y,txt,style='')=>box('left:'+x+'px;top:'+y+'px;line-height:1.3;white-space:nowrap;'+style,txt)
      const [x,y,w,h]=frame
      const brand='font-size:23px;color:#9ce9ff;letter-spacing:2px;font-weight:600'
      const step=String(i+1).padStart(2,'0')+'   /   '+String(total).padStart(2,'0')
      if(image||part.compare){
        const bg='background:linear-gradient(120deg,#101f2d,#0b1522 62%,#111f33);'
        box('inset:0;'+bg+'clip-path:polygon(evenodd,0 0,100% 0,100% 100%,0 100%,0 0,'+
          x+'px '+y+'px,'+x+'px '+(y+h)+'px,'+(x+w)+'px '+(y+h)+'px,'+(x+w)+'px '+y+'px,'+x+'px '+y+'px)')
        const left=part.square?80:48
        label(left,34,heading+'    /    '+part.section,brand)
        label(left,78,part.title,'font-size:49px;font-weight:650')
        label(1752,45,step,'font-size:22px;color:#acc5db')
        const img=document.createElement('img')
        img.style.cssText='position:absolute;left:'+left+'px;top:'+y+'px;width:'+(part.square?h:w)+'px;height:'+h+'px;object-fit:contain;background:#07101b'
        if(image){
          img.src=image
          document.body.append(img)
          await img.decode()
        }
        label(left,y-48,part.left,'font-size:26px;font-weight:550;color:#dce9f3')
        label(x,y-48,'WC / SC 融合版    ·    '+part.right,'font-size:26px;font-weight:550;color:#99e7ff')
        label(left,part.square?868:825,part.note,'font-size:34px;font-weight:600')
        label(left,part.square?933:899,part.detail,'font-size:27px;color:#bad0e3')
        label(left,1005,part.credit,'font-size:22px;color:#8eaabe')
      }else{
        box('left:0;bottom:0;width:100%;height:320px;background:linear-gradient(transparent,rgba(3,12,22,.93))')
        label(70,846,heading+'    /    '+part.section,brand)
        label(70,889,part.title,'font-size:52px;font-weight:650')
        label(70,977,part.note,'font-size:29px;color:#e0ebf4')
        label(1740,983,step,'font-size:23px;color:#bcd9ee')
      }
      for(const e of document.querySelectorAll('div'))if(e.getBoundingClientRect().right>1921)throw Error('Text overflow '+e.textContent)
      await document.fonts.ready
    },{part,frame,image,i,heading:job.heading,total:job.parts.length})
    await page.screenshot({path:key+'.png',omitBackground:true})
    const [x,y,w,h]=frame
    const baseFilter='fps=30,scale='+w+':'+h+':force_original_aspect_ratio=increase:flags=lanczos,crop='+w+':'+h+
      ',setsar=1,pad=1920:1080:'+x+':'+y+',format=yuv420p'
    if(peer){
      // Trim the longer take in time so the two camera paths stay in step.
      const ratio=shot.seconds/JSON.parse(fs.readFileSync(peer+'.json','utf8')).shot.seconds
      const graph='[1:v]setpts='+ratio+'*(PTS-STARTPTS),'+baseFilter+'[screen];'+
        '[screen][2:v]overlay=0:0:repeatlast=1[bg];[0:v]fps=30,scale=900:508,setsar=1[a];[bg][a]overlay=48:262,format=yuv420p'
      run('-i',input,'-i',peer+'.webm','-i',key+'.png','-filter_complex',graph,'-t',String(secs),...codec,key+'.mp4')
    }else{
      run('-i',input,'-i',key+'.png','-filter_complex','[0:v]'+baseFilter+'[screen];[screen][1:v]overlay=0:0:repeatlast=1,format=yuv420p',
        '-t',String(secs),...codec,key+'.mp4')
    }
    run('-i',input,'-vf','fps=30,setsar=1','-t',String(secs),...codec,key+'-clean.mp4')
    timeline.push({at:+time.toFixed(1),...part,source:part.shot,shot,settings})
    time+=secs
    console.log(part.shot,secs)
  }
}finally{await browser.close()}
for(const suffix of ['','-clean']){
  const list=path.join(scratch,'list'+suffix+'.txt')
  fs.writeFileSync(list,job.parts.map((_,i)=>'file '+i+suffix+'.mp4').join('\n')+'\n')
  run('-f','concat','-safe','1','-i',list,'-map','0:v:0','-c','copy','-movflags','+faststart',path.join(dest,job.id+suffix+'.mp4'))
}
fs.writeFileSync(path.join(dest,'timeline.json'),JSON.stringify(timeline,null,2))
