// PLACEHOLDER_WC3. Share the same offline pool between the two entry points.
// Only samples are packed, never the cache manifest or original source paths.
import {execFileSync} from 'node:child_process'
import {existsSync,readFileSync,statSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'

const root=fileURLToPath(new URL('../',import.meta.url))
export function localWeaponSounds(){
  const file=resolve(root,'.work/wc-p0-1228/sounds.json')
  const bake=resolve(root,'scripts/wc3-weapon-sounds.py')
  if(!existsSync(file)||statSync(bake).mtimeMs>statSync(file).mtimeMs){
    if(!existsSync(resolve(root,'参考/wc3-casc/Data')))return
    execFileSync('python3',['-B','scripts/wc3-weapon-sounds.py'],{cwd:root,stdio:'inherit'})
  }
  const {version,sounds}=JSON.parse(readFileSync(file,'utf8'))
  if(version!==1||!['blade1','blade2','edem1','edem2','acidLaunch','drop','bomb','acid','lightning','glaive','pierce','wood','metal','stone','flesh','axe','claw'].every(key=>sounds?.[key]?.length))
    throw Error('缺少恶魔猎手本地双刃音效，请重新生成武器音效包')
  for(const [key,samples] of Object.entries(sounds)){
    if(!Array.isArray(samples)||!samples.length||!samples.every(clip=>/^data:audio\/[\w.+-]+;base64,/.test(clip)))
      throw Error('WC3 武器音效格式错误 '+key)
  }
  return sounds
}

// Only the match needs the complete bank. Do not expand the showcase payload
// or let file paths from the source manifest enter either runtime.
export function localCombatSounds(){
  const base=localWeaponSounds()
  if(!base)return
  const file=resolve(root,'.work/wc-full-1228/extra-sounds.json')
  const bake=resolve(root,'scripts/wc3-extra-sounds.py')
  if(!existsSync(file)||statSync(bake).mtimeMs>statSync(file).mtimeMs){
    if(!existsSync(resolve(root,'参考/wc3-casc/Data')))return {sounds:base}
    execFileSync('python3',['-B',bake],{cwd:root,stdio:'inherit'})
  }
  const {version,sounds,weapons,spells}=JSON.parse(readFileSync(file,'utf8'))
  if(version!==1 || !sounds || !weapons || !spells)throw Error('WC3 战斗音效清单缺失')
  for(const [key,clips] of Object.entries(sounds)){
    if(Object.hasOwn(base,key) || !/^[\w-]+$/.test(key) || !Array.isArray(clips) ||
      !clips.length || !clips.every(clip=>/^data:audio\/[\w.+-]+;base64,[a-zA-Z0-9+/]+=*$/.test(clip)))
      throw Error('WC3 战斗音效缺失或冲突 '+key)
  }
  const bank={...base,...sounds}
  function routes(entries,idPattern,phases){
    const out={}
    for(const [id,row] of Object.entries(entries)){
      if(!idPattern.test(id)||!row || !Object.keys(row).length)throw Error('WC3 音效索引无效 '+id)
      out[id]={}
      for(const [phase,key] of Object.entries(row)){
        if(!phases.includes(phase)||typeof key!=='string'||!Object.hasOwn(bank,key))
          throw Error('WC3 音效引用无效 '+id+' '+phase+' '+key)
        out[id][phase]=key
      }
    }
    return out
  }
  return {sounds:bank,routes:{
    weapons:routes(weapons,/^[a-zA-Z0-9]{4}:[12]$/,['launch','impact']),
    spells:routes(spells,/^[a-zA-Z0-9_]+$/,['cast','hit','end']),
  }}
}
