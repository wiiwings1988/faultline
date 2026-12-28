// PLACEHOLDER_WC3: faction work and notifications share the local battle
// pack. Never ship the source manifest or reference paths to the client.
import {execFileSync} from 'node:child_process'
import {existsSync,readFileSync,statSync} from 'node:fs'
import {resolve} from 'node:path'
import {fileURLToPath} from 'node:url'

const root=fileURLToPath(new URL('../',import.meta.url))
export function appendFactionAudio(bank){
  const data=resolve(root,'.work/wc-fight-1228/faction-sounds.json')
  const script=resolve(root,'scripts/wc3-faction-sounds.py')
  if(!existsSync(data)||statSync(data).mtimeMs<statSync(script).mtimeMs){
    if(!existsSync(resolve(root,'参考/wc3-casc/Data')))return
    execFileSync('python3',['-B',script],{cwd:root,stdio:'inherit'})
  }
  const {version,sounds,races}=JSON.parse(readFileSync(data,'utf8'))
  if(version!==1 || !sounds || !races)throw Error('战场阵营音库版本有误')
  const index={}
  for(const race of ['wc_human','wc_orc','wc_undead','wc_nightelf']){
    const routes=races[race]
    if(!routes || !Object.keys(routes).length)throw Error('阵营音效缺失 '+race)
    const row=index[race]={}
    for(const [phase,key] of Object.entries(routes)){
      const clips=sounds[key]
      if(!/^[\w-]+$/.test(phase)||typeof key!=='string'||!/^[\w-]+$/.test(key) ||
         !Array.isArray(clips)||!clips.length||!clips.every(v=>/^data:audio\/[\w.+-]+;base64,[a-zA-Z0-9+/]+=*$/.test(v)))
        throw Error('阵营音效索引无效 '+race+' '+phase+' '+key)
      bank['faction_'+key]=clips
      row[phase]='faction_'+key
    }
  }
  return index
}
