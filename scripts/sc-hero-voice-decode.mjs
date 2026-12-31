// Decode each shipped MP3 from the offline modules. Track the separate actual
// gameplay audio graph and the per-gesture channel in sc-hero-media-audit.mjs.
import {chromium} from 'playwright'
import {mkdir,readFile,writeFile,readdir} from 'node:fs/promises'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
const root=fileURLToPath(new URL('../',import.meta.url)), dir=join(root,'.work/campaign-heroes/media')
const sha=b=>createHash('sha256').update(b).digest('hex')
await mkdir(dir,{recursive:true})
const poor=[],outputs=[],missing=[]
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--mute-audio','--disk-cache-size=1048576']})
try{
 const page=await browser.newPage()
 for(const name of (await readdir(join(root,'src/units/sc-hero-voices'))).sort()){
  if(!name.endsWith('.spec.json'))continue
  const {id}=JSON.parse(await readFile(join(root,'src/units/sc-hero-voices',name),'utf8'))
  for(const lang of ['zh','en']){
   const content=await readFile(join(root,'out/runtime/presentation/sc2/packs','voice-'+lang+'-'+id+'.js'),'utf8')
   const payloads=new Map([...content.matchAll(/data:audio\/mpeg;base64,([A-Za-z0-9+/=]+)/g)].map(m=>[sha(Buffer.from(m[1],'base64')),m[1]]))
   const assets=join(root,'assets/placeholder-sc2/crosscraft/voices',lang,id)
   const paths=new Map()
   for(const file of await readdir(assets)){
    if(!file.endsWith('.mp3'))continue
    const hash=sha(await readFile(join(assets,file)))
    if(!payloads.has(hash))missing.push([id,lang,file])
    paths.set(hash,file)
   }
   if(!payloads.size)throw Error('No audio bytes in '+id+' '+lang)
   const decoded=await page.evaluate(async chunks=>{
     const output=[]
     const context=new OfflineAudioContext(1,1,24000)
     for(const [hash,b64] of chunks){
       const bytes=Uint8Array.from(atob(b64),c=>c.charCodeAt(0))
       const buffer=await context.decodeAudioData(bytes.buffer)
       const offline=new OfflineAudioContext(1,buffer.length,buffer.sampleRate)
       const src=offline.createBufferSource(),gain=offline.createGain()
       src.buffer=buffer;gain.gain.value=.66
       src.connect(gain);gain.connect(offline.destination);src.start()
       const samples=(await offline.startRendering()).getChannelData(0)
       let power=0,peak=0,hot=0
       for(const n of samples){power+=n*n;peak=Math.max(peak,Math.abs(n));if(Math.abs(n)>.003)hot++}
       output.push({hash,duration:buffer.duration,rms:Math.sqrt(power/samples.length),peak,hot})
     }
     return output
   },[...payloads.entries()])
   for(const clip of decoded){
    const record={id,lang,name:paths.get(clip.hash),...clip}
    if(clip.rms<.0005||clip.peak<.01||clip.hot<300||!record.name)poor.push(record)
    outputs.push(record)
   }
   console.log(lang,id,decoded.length)
  }
 }
}finally{
 await browser.close()
 await writeFile(join(dir,'decode.json'),JSON.stringify({poor,missing,outputs},null,2))
}
console.log({poor,missing,total:outputs.length})
if(poor.length||missing.length)process.exitCode=1
