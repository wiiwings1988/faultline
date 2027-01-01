// Compare two real captures at the same camera and weather.
// Both rows come from the same decoded frames. No grading or synthetic motion.
import {chromium} from 'playwright'
import {execFileSync} from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'

const [edit,previous,current,destination]=process.argv.slice(2)
const plan=JSON.parse(fs.readFileSync(edit))
const work=path.resolve(current,'split')
for(const dir of [work,destination])fs.mkdirSync(dir,{recursive:true})
const run=(...args)=>execFileSync('ffmpeg',['-nostdin','-hide_banner','-v','error','-xerror','-y',...args],{stdio:'inherit'})
function read(take,name){
  const file=path.join(take,name)
  const {settings,shot,errors,url}=JSON.parse(fs.readFileSync(file+'.json'))
  assert.equal(errors.length,0,name)
  assert.ok(settings.clip.ticks>0)
  const video=file+'.webm'
  const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-show_entries','stream=width,height','-of','json',video]))
  assert.equal(probe.streams[0].width,1600)
  assert.equal(probe.streams[0].height,904)
  return {settings,url,shot,video}
}
const pairs=plan.parts.map(({name,site,condition,focus,note,x,y})=>{
  for(const text of [name,site,condition,focus,note])assert.ok(typeof text==='string'&&text.trim(),name+' caption')
  assert.ok(Number.isInteger(x)&&Number.isInteger(y)&&x>=0&&y>=0&&x+922<=1600&&y+258<=904,name+' crop')
  const a=read(previous,name),b=read(current,name)
  assert.deepEqual(a.shot,b.shot,name)
  for(const key of ['pitch','scale','center','span','daytime','weather','aspect'])
    assert.deepEqual(a.settings[key],b.settings[key],name+' / '+key)
  assert.equal(a.settings.surface.art,1)
  assert.equal(b.settings.surface.art,2)
  assert.equal(a.settings.surface.wind,b.settings.surface.wind)
  for(const key of ['surface','clip']){
    const s1=a.settings[key].snow,s2=b.settings[key].snow
    assert.ok(Math.abs(s1-s2)<.025,name+' snow drift '+s1+' / '+s2)
    if(a.shot.waitCover===1)assert.ok(s1===1&&s2===1,name)
  }
  return {name,site,condition,focus,note,x,y,a,b}
})

const browser=await chromium.launch({channel:'chrome',headless:true})
const page=await browser.newPage({viewport:{width:1920,height:1080}})
let start=0
const report=[]
try{
  for(const [i,row] of pairs.entries()){
    const {name,a,b,x,y}=row
    const secs=a.shot.seconds-.3
    const key=path.join(work,String(i))
    await page.evaluate(async ({row,i,total,title,left,right})=>{
      document.body.replaceChildren()
      document.body.style.cssText='margin:0;background:transparent;font-family:"PingFang SC",sans-serif;color:#eff7ff'
      function caption(x,y,size,text,color='#edf6ff',weight=500){
        const el=document.createElement('div')
        el.style.cssText='position:absolute;line-height:1.2;white-space:nowrap;left:'+x+'px;top:'+y+'px;font-size:'+size+'px;color:'+color+';font-weight:'+weight
        el.textContent=text
        document.body.append(el)
        if(el.getBoundingClientRect().right>1904)throw Error(text)
      }
      caption(30,22,42,title+'    /    '+row.site,undefined,650)
      caption(1655,34,24,'同机位对照     '+String(i+1).padStart(2,'0')+'  /  '+total,'#a8bcca')
      const weather=row.a.shot.waitCover===1?'降雪中    ·    积雪量 100%':row.condition
      caption(30,93,28,'01    '+left+'     /     '+weather,'#c4d2e1',600)
      caption(970,93,28,'02    '+right+'     /     '+weather,'#77ebdd',600)
      caption(30,665,24,'同步局部    /    '+row.focus,'#b9cde0')
      caption(1670,665,22,'原始像素    1 : 1','#a8bcca')
      caption(30,994,32,row.note,'#edf6ff',550)
      await document.fonts.ready
    },{row,i,total:pairs.length,title:plan.title,left:plan.left||'优化前',right:plan.right||'优化后'})
    await page.screenshot({path:key+'.png',omitBackground:true})
    const graph=[
      ...[0,1].flatMap(id=>[
        '['+id+':v]setpts=PTS-STARTPTS,fps=30,setsar=1,split=2[s'+id+'][d'+id+']',
        '[s'+id+']scale=922:522:force_original_aspect_ratio=increase:flags=lanczos,crop=922:522,setsar=1[v'+id+']',
        '[d'+id+']crop=922:258:'+x+':'+y+'[p'+id+']',
      ]),
      '[v0]pad=1920:1080:30:134:color=0x0C1925[bg]',
      '[bg][v1]overlay=970:134:shortest=1[top]',
      '[top][p0]overlay=30:706:shortest=1[bottom]',
      '[bottom][p1]overlay=970:706:shortest=1[pair]',
      '[pair][2:v]overlay=0:0:repeatlast=1,format=yuv420p',
    ].join(';')
    run('-i',a.video,'-i',b.video,'-i',key+'.png','-filter_complex',graph,'-t',String(secs),'-an',
      '-c:v','libx264','-crf','16','-preset','veryfast',key+'.mp4')
    const n=Number(execFileSync('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=nb_frames','-of','csv=p=0',key+'.mp4']))
    assert.equal(n,Math.round(secs*30),name+' incomplete')
    report.push({at:+start.toFixed(2),name,shot:a.shot,crop:[x,y,922,258],previous:a.settings,current:b.settings})
    console.log(name,start.toFixed(1),secs)
    start+=secs
  }
}finally{await browser.close()}
const list=path.join(work,'list.txt')
fs.writeFileSync(list,pairs.map((_,i)=>'file '+i+'.mp4').join('\n')+'\n')
const result=path.join(destination,'comparison.mp4')
run('-f','concat','-safe','1','-i',list,'-c','copy','-movflags','+faststart',result)
run('-i',result,'-f','null','-')
fs.writeFileSync(path.join(destination,'comparison.json'),JSON.stringify(report,null,2))
