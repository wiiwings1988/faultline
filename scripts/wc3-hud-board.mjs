// Static art sheet from the same local PNGs and life tints as the game.
// Does not open a client, create a preview page, or run a match.
import {mkdir,readFile,writeFile} from 'node:fs/promises'
import {existsSync} from 'node:fs'
import {GlobalFonts,createCanvas,loadImage} from '@napi-rs/canvas'
import {commandMark,commandOperation} from '../src/presentation/hud/wc-command-art.ts'
import {healthColor} from '../src/presentation/health.ts'
import {WC3_UNIT_SPECS as units} from '../src/units/wc3-catalog.ts'

const root=new URL('../.work/wc3/',import.meta.url)
const output=new URL('../.work/wc-art-p1/',import.meta.url)
await mkdir(output,{recursive:true})
const read=name=>readFile(new URL(name,root),'utf8').then(JSON.parse)
const {images}=await read('wires-v2.json')
const old=await read('wires.json').catch(error=>{if(error.code!=='ENOENT')throw error;return {}})
const rows=[
  [['hfoo','hfoo:guard','举盾'],['Hmkg','Hmkg:avatar','天神下凡'],['Hamg'],['hrif']],
  [['ogru'],['Obla'],['otau'],['owyv']],
  [['uaco'],['ugho'],['Udea'],['ucry']],
  [['ewsp','ewsp:work','采集'],['earc'],['emtg','emtg:club','持树'],['etol','etol:mobile','拔根']],
]
const tints=[1,.5,.2].map((hp,i)=>'grayscale(1) brightness(.83) sepia(1) hue-rotate('+[68,9,-42][i]+'deg) saturate(3.2) drop-shadow(0 0 1px '+healthColor(hp)+')')
const font=process.env.WC3_BOARD_FONT??'/System/Library/Fonts/Hiragino Sans GB.ttc'
if(existsSync(font))GlobalFonts.registerFromPath(font,'Han')
const canvas=createCanvas(1320,1284),g=canvas.getContext('2d')
const text=(str,x,y,size,color='#dedfd8',weight=500)=>{
  g.font=weight+' '+size+'px Han,sans-serif'
  g.fillStyle=color;g.fillText(str,x,y)
}
const line=(x,y,w,h,color='#2e3946')=>{g.fillStyle=color;g.fillRect(x,y,w,h)}
const paint=async (src,x,y,sz,tint='none')=>{
  if(!src)return
  const image=await loadImage(Buffer.from(src.split(',')[1],'base64'))
  g.save();g.filter=tint;g.drawImage(image,x,y,sz,sz);g.restore()
}
line(0,0,1320,1284,'#0a1019')
text('断层前线    /    七族同台',34,39,16,'#c8a76d')
text('四族生命线框',33,85,32,'#f2f3ee',600)
text('每组依次为旧图、新图、特殊形态。小图展示三档生命色。',499,83,16,'#a1afc1')
text('P1    /    STATUS ART',1104,38,15,'#8f9aab')
const labels=['联盟人族','兽人','亡灵','暗夜精灵']
for(const [r,group] of rows.entries()){
  const y=110+r*192
  line(34,y,1252,1); text(labels[r],34,y+42,19,['#8ebaf6','#ee965e','#7ed4c1','#c0a4f6'][r],600)
  for(const [c,[key,alt,label]] of group.entries()){
    const x=145+c*286
    const data=units['wc3_'+key]
    text(data.name,x+4,y+34,17)
    if(label)text(label,x+202,y+34,13,'#afb9c8')
    await paint(old[key],x,y+40,96)
    await paint(images[key],x+94,y+40,96)
    if(alt)await paint(images[alt],x+188,y+40,96)
    if(!alt)text(key,x+210,y+95,13,'#727f91')
    for(let i=0;i<3;i++)await paint(images[key],x+49+i*46,y+138,36,tints[i])
    if(c<3)line(x+280,y+23,1,139,'#1e2a36')
  }
}
line(34,878,1252,1)
text('指令图标',33,932,30,'#f2f3ee',600)
text('左侧为普通操作，右侧为反向操作或自动状态。下排为补回的被动技能学习图。',499,930,16,'#a1afc1')
const icons={...(await read('media.json')).icons,...(await read('command-icons.json')).icons}
const actions=[
  ['牧师 · 治疗','Ahea','手动','自动关','自动开'],
  ['灵魂行者','Acpf','恢复实体','转为虚体'],
  ['地穴恶魔','Abur','钻入地下','钻出地面'],
  ['利爪德鲁伊','Abrf','巨熊形态','恢复人形'],
]
const passives=[['辉煌光环','AHab'],['致命一击','AOcr'],['邪恶光环','AUau'],['闪避','AEev']]
async function tile(x,y,label,code,op,reverse=false) {
  const a={id:'ability:hero:'+op+':'+code,label:reverse&&op==='auto'?'关闭自动':label,
    iconKey:reverse?'wc_action:reverse:'+code:code}
  await paint(icons[a.iconKey],x,y,64)
  const m=commandMark(a)
  if(m){
    const operation=commandOperation(a)
    const [bg,fg]=({'auto-on':['#123c28','#a6ffc5'],'auto-off':['#28282d','#e0e3e7'],
      learn:['#223953','#cbeaff'],reverse:['#4c2418','#ffdbbd']})[operation]
    const svg=m.slice(m.indexOf('<svg'),m.indexOf('</svg>')+6).replaceAll('currentColor',fg)
      .replace('<svg ','<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" ')
    g.fillStyle=bg;g.strokeStyle=fg;g.lineWidth=1
    g.beginPath();g.roundRect(x+42.5,y+.5,21,21,4);g.fill();g.stroke()
    g.drawImage(await loadImage(Buffer.from(svg)),x+44,y+2,18,18)
  }
}
for(const [i,[title,code,...states]] of actions.entries()){
  const x=145+i*286
  text(title,x+4,984,17)
  for(const [j,label] of states.entries()){
    const dx=x+8+j*88
    await tile(dx,1001,label,code,code==='Ahea'&&j?'auto':'cast',j===states.length-1)
    g.textAlign='center';text(label,dx+32,1089,14,'#c4cfdb');g.textAlign='left'
  }
  if(i<3)line(x+280,968,1,244,'#1e2a36')
  const [name,id]=passives[i]
  await tile(x+8,1134,name,id,'learn')
  text(name,x+91,1164,17);text(id,x+92,1188,13,'#8291a6')
}
text('操作',34,984,19,'#c8a76d',600)
text('学习',34,1166,19,'#c8a76d',600)
line(34,1230,1252,1)
text('96 px 线框    /    36 px 色阶参考    /    64 px 指令图与操作标记    /    本地素材离线图版，非实机截图',34,1261,14,'#8394a9')
await writeFile(new URL('hud-board.png',output),canvas.toBuffer('image/png'))
