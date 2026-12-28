// PLACEHOLDER_WC3. Only the local playtest can read the supplied WC3
// library. Never require the library or ffmpeg in a web/source build.
import {execFileSync} from 'node:child_process'
import {existsSync} from 'node:fs'
import {mkdir,readFile,writeFile,rename} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {join} from 'node:path'

const root=fileURLToPath(new URL('../',import.meta.url))
const local=join(root,'.work/wc3/score')
const races=['human','orc','undead','nightelf']
const source=id=>'war3.w3mod:_hd.w3mod:sound/music/mp3music/'+id+'.flac'
const encoded=id=>join(local,id+'.mp3')

export async function appendLocalWc3Scores(output){
  if(process.env.FAULTLINE_LOCAL_MEDIA!=='1'&&(process.env.FAULTLINE_OUT_DIR||process.env.FAULTLINE_WEB_BINARY==='1'))return
  const library=join(root,'参考/wc3-casc')
  const tool=join(root,'参考/tools/casc_tool')
  if(!existsSync(library)||!existsSync(tool))return
  const tracks=races.flatMap(r=>[r+'1',r+'2'])
  const pending=tracks.filter(id=>!existsSync(encoded(id)))
  if(pending.length){
    await mkdir(local,{recursive:true})
    try{
      const missing=pending.filter(id=>!existsSync(join(local,source(id))))
      if(missing.length){
        const list=join(local,'playlist.txt')
        await writeFile(list,missing.map(source).join('\n')+'\n')
        execFileSync(tool,['batch',library,list,local],{stdio:'inherit'})
      }
      for(const id of pending){
        const input=join(local,source(id))
        if(!existsSync(input))continue
        const tmp=join(local,id+'.pending.mp3')
        execFileSync('ffmpeg',['-v','error','-nostdin','-y','-i',input,'-map','0:a:0',
          '-map_metadata','-1','-ac','2','-ar','44100','-c:a','libmp3lame','-b:a','128k',tmp])
        await rename(tmp,encoded(id))
      }
    }catch(error){
      console.warn('本地魔兽配乐未能全部准备，缺曲阵营将使用星际配乐',error.message)
    }
  }
  let count=0
  for(const race of races){
    const files=[encoded(race+'1'),encoded(race+'2')].filter(path=>existsSync(path))
    if(!files.length)continue
    const tracks=[]
    for(const file of files)tracks.push('data:audio/mpeg;base64,'+(await readFile(file)).toString('base64'))
    output.set('presentation/sc2/packs/music-wc_'+race+'.js',
      'document.currentScript.factory=module=>{module.exports={default:'+JSON.stringify({tracks})+'}}\n')
    count+=tracks.length
  }
  console.log('战场配乐 · PLACEHOLDER_WC3 · 本地按阵营加载 '+count+' 首')
}
