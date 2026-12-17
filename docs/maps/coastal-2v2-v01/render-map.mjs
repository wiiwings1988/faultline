import {writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {chromium} from 'playwright'

// Review drawing only. Coordinates are schematic design units, not simulation units.
// This module is never imported by the game and does not create a playable page.
const folder=new URL('./',import.meta.url)
const nodes=[
 ['A1',170,225,'base'],['A2',170,575,'base'],['B1',830,225,'base'],['B2',830,575,'base'],
 ['AN1',300,280,'natural'],['AN2',300,520,'natural'],['BN1',700,280,'natural'],['BN2',700,520,'natural'],
 ['WTop',240,300,'junction'],['WMid',240,450,'junction'],['WBottom',240,500,'junction'],
 ['ETop',760,300,'junction'],['EMid',760,450,'junction'],['EBottom',760,500,'junction'],
 ['NW',350,330,'junction'],['NC',500,330,'junction'],['NE',650,330,'junction'],
 ['MW',380,450,'junction'],['MC',500,450,'junction'],['ME',620,450,'junction'],
 ['SW',290,680,'junction'],['SC',500,680,'junction'],['SE',710,680,'junction'],
 ['WG',290,620,'junction'],['EG',710,620,'junction'],
 ['MineW',360,625,'exposed-expansion'],['MineE',640,625,'exposed-expansion'],
 ['Boss',500,180,'boss'],['BossW',390,210,'boss-approach'],['BossE',610,210,'boss-approach'],['BossS',500,270,'boss-approach'],
 ['Camp1',325,160,'camp'],['Camp2',675,160,'camp'],['Camp3',190,455,'camp'],['Camp4',810,455,'camp']
].map(([id,x,y,kind])=>({id,x,y,kind}))
const edges=[]
const edge=(from,to,route='common')=>edges.push({from,to,route})
for(const [a,b] of [['A1','WTop'],['A2','WBottom'],['B1','ETop'],['B2','EBottom'],['WTop','WMid'],['WMid','WBottom'],['ETop','EMid'],['EMid','EBottom'],['AN1','WTop'],['AN2','WBottom'],['BN1','ETop'],['BN2','EBottom'],['WTop','NW'],['ETop','NE'],['WMid','MW'],['EMid','ME'],['WBottom','WG'],['EBottom','EG'],['WG','SW'],['EG','SE'],['MineW','WG'],['MineE','EG']])edge(a,b)
for(const [a,b] of [['NW','NC'],['NC','NE']])edge(a,b,'north')
for(const [a,b] of [['MW','MC'],['MC','ME']])edge(a,b,'middle')
for(const [a,b] of [['SW','SC'],['SC','SE']])edge(a,b,'south')
for(const [a,b] of [['AN1','BossW'],['BN1','BossE'],['BossW','Boss'],['BossE','Boss'],['Boss','BossS'],['BossS','NC']])edge(a,b,'boss')
for(const [a,b] of [['WTop','Camp1'],['ETop','Camp2'],['WMid','Camp3'],['EMid','Camp4']])edge(a,b,'camp')
const byId=new Map(nodes.map(n=>[n.id,n]))
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
function path(from,to,allowed=new Set(['common','north','middle','south','boss','camp']),blocked=new Set()){
 const dist=new Map(nodes.map(n=>[n.id,Infinity])),previous=new Map(),queue=new Set(nodes.filter(n=>!blocked.has(n.id)).map(n=>n.id));dist.set(from,0)
 while(queue.size){let at=[...queue].reduce((a,b)=>dist.get(a)<=dist.get(b)?a:b);queue.delete(at);if(!Number.isFinite(dist.get(at)))break;if(at===to)break
  for(const e of edges){if(!allowed.has(e.route))continue;let next=e.from===at?e.to:e.to===at?e.from:null;if(!next||!queue.has(next))continue
   const d=dist.get(at)+distance(byId.get(at),byId.get(next));if(d<dist.get(next)){dist.set(next,d);previous.set(next,at)}
  }
 }
 const ids=[];let at=to;while(at){ids.unshift(at);if(at===from)break;at=previous.get(at)}
 return {distance:dist.get(to),nodes:ids[0]===from?ids:[]}
}
const checks=[]
for(const route of ['north','middle','south'])for(const a of ['A1','A2'])for(const b of ['B1','B2']){
 const p=path(a,b,new Set(['common',route]),new Set(['Boss','BossW','BossE','BossS']));if(!Number.isFinite(p.distance))throw Error(`Disconnected ${a} -> ${b} via ${route}`)
 checks.push({name:`${a}→${b} 经${route}永久路`,pass:true,distance:+p.distance.toFixed(2)})
}
for(const [a,b] of [['A1','B1'],['A2','B2']]){
 const left=path(a,'Boss'),right=path(b,'Boss'),delta=Math.abs(left.distance-right.distance)
 if(delta>1e-7)throw Error('Boss access asymmetry')
 checks.push({name:`${a}/${b} 至巨兽设计线长镜像`,pass:true,left:+left.distance.toFixed(2),right:+right.distance.toFixed(2),delta})
}
const layout={title:'断潮矿湾',version:'01',status:'讨论稿·非实机',coordinateSystem:{units:'schematic design units, not game world units',width:1000,height:800,north:'up'},teams:{west:['A1','A2'],east:['B1','B2']},nodes,edges,
 waterways:{lagoon:{north:365,south:625,west:410,east:590},seaOutlet:{west:475,east:525,north:625,south:800},permanentCrossings:[{id:'north',kind:'land around northern head',y:330},{id:'middle',kind:'wide bridge above lagoon',y:450},{id:'south',kind:'continuous dyke top; water culvert below road',y:680}]},
 boss:{center:[500,180],illustrativeAlertRadius:84,alertRadiusStatus:'not a gameplay range, requires playtest',access:['BossW','BossE','BossS'],normalThroughRoad:'north road y=330 does not enter the illustrated alert circle'},
 optionalSites:[{id:'pump',position:[560,650],enabled:false,notes:'Facility interface only, does not gate the dyke road'},{id:'shoal',position:[500,375],enabled:false,notes:'Later route experiment, not counted as a permanent route'}],
 validation:{scope:'design graph only; no navmesh, traffic, balance or mechanics implementation',checks,allPass:checks.every(c=>c.pass),notes:['Three permanent routes exist with all boss nodes removed.','Pump and shoal are not graph edges; their removal cannot disconnect the base map.','Boss access lengths are mirrored on this design graph, not measured gameplay arrival times.']}}
await writeFile(new URL('layout.json',folder),JSON.stringify(layout,null,2)+'\n')

const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;')
const text=(x,y,copy,size=20,color='#d9dfd8',anchor='start',weight=500)=>`<text x="${x}" y="${y}" fill="${color}" font-size="${size}" text-anchor="${anchor}" font-weight="${weight}">${esc(copy)}</text>`
const line=(d,width,color,extra='')=>`<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`
const pts=s=>s.map(p=>p.join(',')).join(' ')
const drawEdge=(from,to,width=23,color='#d1b879',opacity=.9)=>{const a=byId.get(from),b=byId.get(to);return line(`M${a.x} ${a.y} L${b.x} ${b.y}`,width,color,`opacity="${opacity}"`)}
const marker=(x,y,n,color='#dbc087')=>`<circle cx="${x}" cy="${y}" r="17" fill="#17272b" stroke="${color}" stroke-width="2.5"/>${text(x,y+6,n,19,color,'middle',800)}`
const terrain='M110 70 L205 45 L275 65 L340 45 L405 67 L470 43 L530 43 L595 67 L660 45 L725 65 L795 45 L890 70 L940 135 L923 210 L950 285 L926 350 L951 430 L930 505 L950 575 L915 655 L862 710 L780 726 L690 714 L626 745 L556 724 L532 703 L468 703 L444 724 L374 745 L310 714 L220 726 L138 710 L85 655 L50 575 L70 505 L49 430 L74 350 L50 285 L77 210 L60 135 Z'
const lagoon='M475 365 C445 376 421 404 420 450 C397 493 408 553 438 594 L475 625 L475 800 L525 800 L525 625 L562 594 C592 553 603 493 580 450 C579 404 555 376 525 365 Z'
const palette={sea:'#123c48',seaLight:'#245665',land:'#756f5c',landLight:'#8c8770',rock:'#3d4a4d',road:'#c1aa76',blue:'#78b8da',red:'#e7a270'}
let map=[]
map.push(`<rect x="0" y="0" width="1000" height="800" rx="16" fill="url(#sea)"/>`)
for(let y=32;y<800;y+=42)for(let x=20;x<1000;x+=94){const phase=Math.sin(x*.071+y*.024)*8;map.push(line(`M${x} ${y+phase} q18 -8 34 0 t34 0`,1.3,'#74a5ae','opacity=".12"'))}
map.push(`<path d="${terrain}" fill="#1f2e32" stroke="#1b2c30" stroke-width="25" transform="translate(0 12)"/>`)
map.push(`<path d="${terrain}" fill="url(#land)" stroke="#b3ac87" stroke-width="3"/>`)
map.push(`<path d="${terrain}" fill="url(#rockHatch)" opacity=".15"/>`)
map.push(`<path d="${lagoon}" fill="#0b2835" stroke="#a7b297" stroke-width="7"/><path d="${lagoon}" fill="url(#lagoon)" stroke="#476773" stroke-width="2"/>`)
// Underwater shoals and contour lines are visual terrain, not baseline routes.
map.push(`<path d="M463 378 Q500 348 537 378 L545 396 Q502 374 455 397Z" fill="#7eaaa7" opacity=".25"/>`)
for(let i=0;i<3;i++)map.push(line(`M${435+i*7} 410 C${410+i*9} 470 ${419+i*8} 542 ${458+i*6} 585`,1.3,'#84b2b9','opacity=".22"'))
for(const side of [-1,1]){
 const x=500+side*310
 map.push(`<path d="M${x-50} 87 l53 -22 46 19 -26 30 -46 12Z" fill="#4b5759" opacity=".6"/>`)
}
// Permanent corridors. Wider than symbol sizes for readable strategic clearance.
for(const e of edges.filter(e=>e.route==='common'))map.push(drawEdge(e.from,e.to,27,'#414f51',.7))
for(const e of edges.filter(e=>e.route==='common'))map.push(drawEdge(e.from,e.to,18,palette.road,.9))
map.push(line('M350 330 Q500 318 650 330',39,'#39484b'))
map.push(line('M350 330 Q500 318 650 330',28,palette.road))
// South dyke is continuous solid land; the culvert is below, not a break.
map.push(line('M290 680 Q390 664 500 680 T710 680',61,'#293e43'))
map.push(line('M290 680 Q390 664 500 680 T710 680',48,'#8b8266'))
map.push(line('M290 680 Q390 664 500 680 T710 680',27,palette.road))
map.push(`<path d="M492 659 h16 v11 h-16Z M492 694 h16 v10 h-16Z" fill="#172c33" stroke="#89aeb4" stroke-width="1.5"/>`)
map.push(line('M500 657 V706',2.5,'#8dd0d7','stroke-dasharray="3 5" opacity=".9"'))
// Main permanent bridge, heavy deck with open water and visible supports below.
map.push(`<rect x="380" y="432" width="240" height="43" rx="3" fill="#24373d"/>`)
map.push(`<rect x="380" y="429" width="240" height="38" rx="3" fill="#9ba39b" stroke="#d4d1b5" stroke-width="2"/>`)
map.push(`<rect x="380" y="436" width="240" height="24" fill="#d3bf8c"/>`)
for(let x=400;x<620;x+=22)map.push(line(`M${x} 432 V465`,1.4,'#5e6e6e','opacity=".55"'))
map.push(line('M380 428 H620 M380 468 H620',3,'#e1d4a9'))
for(const x of [380,620])map.push(`<ellipse cx="${x}" cy="450" rx="43" ry="30" fill="#bcab83" stroke="#74827b" stroke-width="2"/>`)
// Boss basin is an off-route spur; side staging areas sit outside its envelope.
map.push(`<ellipse cx="345" cy="250" rx="48" ry="30" fill="#a49b7b" opacity=".7"/><ellipse cx="655" cy="250" rx="48" ry="30" fill="#a49b7b" opacity=".7"/>`)
for(const e of edges.filter(e=>e.route==='boss'))map.push(drawEdge(e.from,e.to,26,'#6a624d',.9))
for(const e of edges.filter(e=>e.route==='boss'))map.push(drawEdge(e.from,e.to,16,'#c0a875',.9))
map.push(`<path d="M402 189 Q400 116 443 103 Q500 75 557 103 Q600 116 598 189 L576 176 Q562 122 500 121 Q438 122 424 176Z" fill="#34474d" stroke="#acaa8b" stroke-width="2"/>`)
map.push(`<path d="M418 177 Q423 125 462 116 Q500 102 538 116 Q577 125 582 177" fill="none" stroke="#5a6864" stroke-width="11"/>`)
map.push(`<ellipse cx="500" cy="180" rx="89" ry="72" fill="#827357" stroke="#b6a077" stroke-width="2"/>`)
map.push(`<circle cx="500" cy="180" r="84" fill="none" stroke="#d1a15b" stroke-width="1.8" stroke-dasharray="6 7" opacity=".65"/>`)
map.push(`<path d="M480 195 l-12 -13 10 -9 -1 -16 18 6 14 -9 10 16 16 3 -10 13 -3 16 -21 -2Z" fill="#3c3930" stroke="#caa264" stroke-width="2"/>`)
map.push(`<circle cx="496" cy="179" r="3" fill="#e9c77f"/><circle cx="509" cy="179" r="3" fill="#e9c77f"/>`)
// Stepped base pads and short natural expansions, with support links unobstructed.
function crystals(x,y,scale=1){let parts=[];for(let i=0;i<5;i++){const xx=x+(i-2)*11*scale,yy=y+Math.sin(i*1.8)*5*scale;parts.push(`<path d="M${xx} ${yy-10*scale} l${6*scale} ${8*scale} -${3*scale} ${12*scale} -${7*scale} ${-2*scale} -${3*scale} ${-11*scale}Z" fill="${i%2?'#5faeca':'#9ad9e1'}" stroke="#c1eef0" stroke-width=".8"/>`)}return parts.join('')}
for(const base of nodes.filter(n=>n.kind==='base')){
 const blue=base.id[0]==='A',c=blue?palette.blue:palette.red
 const poly=[[-73,-50],[-48,-76],[33,-72],[75,-39],[79,37],[45,69],[-41,72],[-76,33]].map(([x,y])=>[base.x+x,base.y+y])
 for(const [offset,stroke] of [[14,'#38484b'],[8,'#65736d'],[2,'#a3a489']])map.push(`<polygon points="${pts(poly.map(([x,y])=>[x,y+offset]))}" fill="#7e816e" stroke="${stroke}" stroke-width="6"/>`)
 map.push(`<polygon points="${pts(poly)}" fill="${blue?'#737e78':'#847965'}" stroke="${c}" stroke-width="2.5"/>`)
 map.push(`<rect x="${base.x-25}" y="${base.y-20}" width="50" height="40" rx="6" fill="#34474b" stroke="${c}" stroke-width="3"/><circle cx="${base.x}" cy="${base.y}" r="12" fill="${c}" opacity=".8"/>`)
 map.push(text(base.x,base.y+50,base.id,24,c,'middle',800))
 map.push(crystals(base.x+(blue?-24:24),base.y-52,.9))
}
// Readable ramps cross the inner pad edges into the same-team links.
for(const [a,b] of [[[200,257],[240,300]],[[200,543],[240,500]],[[800,257],[760,300]],[[800,543],[760,500]]]){
 map.push(line(`M${a[0]} ${a[1]}L${b[0]} ${b[1]}`,25,'#b9ac85'))
 const dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy),nx=-dy/length*10,ny=dx/length*10
 for(const f of [.3,.5,.7]){const x=a[0]+dx*f,y=a[1]+dy*f;map.push(line(`M${x-nx} ${y-ny}L${x+nx} ${y+ny}`,1.5,'#5d706c'))}
}
for(const n of nodes.filter(n=>n.kind==='natural')){
 map.push(`<ellipse cx="${n.x}" cy="${n.y}" rx="42" ry="32" fill="#a39c7e" stroke="#c0b38a" stroke-width="2"/>`)
 map.push(crystals(n.x,n.y,.72))
}
for(const n of nodes.filter(n=>n.kind==='exposed-expansion')){
 map.push(`<ellipse cx="${n.x}" cy="${n.y}" rx="38" ry="27" fill="#9a8b62" stroke="#d2bf88" stroke-width="2"/>`)
 map.push(crystals(n.x,n.y,.72))
}
for(const n of nodes.filter(n=>n.kind==='camp')){
 map.push(`<circle cx="${n.x}" cy="${n.y}" r="23" fill="#4c5148" stroke="#c9b27b" stroke-width="1.5" stroke-dasharray="3 4"/>`)
 map.push(`<path d="M${n.x} ${n.y-12} l12 12 -12 12 -12 -12Z" fill="#d5ba80" stroke="#f0dfb5" stroke-width="1.5"/>`)
}
// Small industrial shoreline silhouettes: decoration, not implied neutral systems.
for(const [x,y,flip] of [[130,365,1],[870,365,-1],[94,645,1],[906,645,-1]]){
 map.push(line(`M${x} ${y} v-31 l${21*flip} -13 h${22*flip}`,3,'#b7b6a0'))
 map.push(line(`M${x+43*flip} ${y-44} v20`,1.5,'#c5b789'))
 map.push(`<rect x="${x-12}" y="${y-4}" width="24" height="11" fill="#465453" stroke="#869489" stroke-width="1"/>`)
}
for(const [x,y] of [[110,145],[890,145],[90,545],[910,545]])map.push(line(`M${x} ${y} v-21 m0 2 l18 6 -18 1`,2.1,'#bbaa7c'))
// Optional sites are grey, disconnected from the baseline navigation graph.
map.push(`<rect x="463" y="367" width="74" height="15" rx="4" fill="#7d928d" opacity=".35" stroke="#c4cbc2" stroke-width="1.5" stroke-dasharray="4 4"/>`)
map.push(`<rect x="540" y="642" width="40" height="19" rx="3" fill="#526366" stroke="#c6cec8" stroke-width="2" stroke-dasharray="4 3"/>`)
map.push(`<circle cx="560" cy="651" r="6" fill="none" stroke="#c6cec8" stroke-width="2"/>`)
// Sparse labels with opaque backing keep routes legible.
function label(x,y,copy,size=17,color='#e3dfce',anchor='middle'){
 const width=[...copy].length*size*.95+16,left=anchor==='middle'?x-width/2:x
 return `<rect x="${left}" y="${y-size}" width="${width}" height="${size+10}" rx="4" fill="#142b31" opacity=".9"/>${text(x,y,copy,size,color,anchor,600)}`
}
map.push(label(500,73,'北侧断崖 · 外海',18,'#a8d6da'))
map.push(marker(616,147,'①'))
map.push(label(500,292,'巨兽采坑 · 三侧可退',17,'#f1d097'))
map.push(marker(535,319,'②'));map.push(label(500,349,'北绕：永久陆路',17))
map.push(marker(651,437,'③'));map.push(label(500,498,'常通主桥 · 两头可展开',17))
map.push(marker(740,676,'④'));map.push(label(500,734,'南堤：路连续，水从涵洞走',17))
map.push(marker(565,612,'⑤','#bcc7c1'))
map.push(label(500,398,'浅滩预留 · 当前不可通行',15,'#c3d2ce'))
map.push(label(130,93,'西队 · 两座独立基地',17,palette.blue,'start'))
map.push(label(870,93,'东队 · 两座独立基地',17,palette.red,'middle'))
map.push(label(337,588,'外露分矿',15,'#ecd69e'))
map.push(label(663,588,'外露分矿',15,'#ecd69e'))
// North and wind markers refer to geography; wind is a permanent visual layer.
map.push(line('M100 768 L164 790',3,'#c0e0dc','marker-end="url(#arrow)"'))
map.push(text(98,758,'常驻风',16,'#c0e0dc'))
map.push(`<path d="M963 65 v-33 m0 0 l-6 12 m6-12 l6 12" fill="none" stroke="#dce3d9" stroke-width="2.4"/>${text(963,24,'N',18,'#dce3d9','middle',700)}`)

const defs=`<defs>
<linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#123b48"/><stop offset="1" stop-color="#1b4c58"/></linearGradient>
<radialGradient id="lagoon"><stop stop-color="#2b6770"/><stop offset="1" stop-color="#1e505f"/></radialGradient>
<linearGradient id="land" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#8b8770"/><stop offset=".5" stop-color="#757563"/><stop offset="1" stop-color="#8b8069"/></linearGradient>
<pattern id="rockHatch" patternUnits="userSpaceOnUse" width="23" height="23" patternTransform="rotate(-20)"><path d="M0 3H23 M2 14H12" stroke="#d8cfac" stroke-width="1"/></pattern>
<marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10Z" fill="#c0e0dc"/></marker>
</defs>`
const panel=[]
const section=(y,n,title,lines,color='#e3c88e')=>{
 panel.push(`<circle cx="1374" cy="${y-7}" r="18" fill="#233439" stroke="${color}" stroke-width="2"/>${text(1374,y,n,21,color,'middle',800)}${text(1410,y,title,28,'#ece8d6','start',700)}`)
 lines.forEach((s,i)=>panel.push(text(1410,y+37+i*30,s,21,'#b8c7c4')))
}
section(208,'①','巨兽旁支',['半开敞采坑，东西宽入口','坑外布阵，南侧可退出','正常过路不必碰怪'])
section(366,'②','北绕陆路',['从潟湖北端绕行','保留另一条进场与回撤线'])
section(496,'③','常通主桥',['永久可走，不受目标开关控制','桥头留两军展开面'])
section(626,'④','南侧交换',['旧堤顶连通，两端可抢分矿','不抢巨兽，也能换经济或侧袭'])
section(756,'⑤','后续通路试验',['泵站 → 北浅滩，仅预留','当前不启用，不抽干外海'],'#b9c5bf')
panel.push(`<path d="M1352 870H1860" stroke="#526768" stroke-width="1"/>`)
panel.push(text(1352,916,'基础配置',23,'#ddd9c8','start',700))
for(const [i,s]of ['四主基地＋四自然扩张','四个一次性小营地，偏离必经线','同一地貌切换雨 / 雪；风常驻','装饰物不遮坡口与目标边界','菌毯由虫族侧机制生成'].entries())panel.push(text(1352,952+i*30,s,21,'#b8c7c4'))
panel.push(text(1352,1140,'线长镜像 ≠ 平衡已验证',20,'#c3b697'))
const legend=[]
legend.push(line('M64 1220H123',12,palette.road));legend.push(text(138,1228,'永久主通路',22))
legend.push(`<path d="M310 1210 l12 12 -12 12 -12 -12Z" fill="#d5ba80"/>`);legend.push(text(335,1228,'小营地',22))
legend.push(`<circle cx="502" cy="1220" r="13" fill="none" stroke="#a2cbd7" stroke-width="3"/>`);legend.push(text(528,1228,'基地 / 扩张',22))
legend.push(line('M752 1220H808',4,'#b7c6c0','stroke-dasharray="7 7"'));legend.push(text(824,1228,'预留，非当前通路',22))
let svg=`<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1320" viewBox="0 0 1920 1320"><style>text{font-family:"DiagramCJK","Hiragino Sans GB","Microsoft YaHei",sans-serif}text{paint-order:stroke;stroke:none}</style>${defs}<rect width="1920" height="1320" fill="#101d23"/>
${text(52,62,'断潮矿湾',43,'#ece8d7','start',750)}${text(277,59,'方案 01 · 紧凑海陆 2v2',25,'#9bb8bd')}${text(52,104,'四基地 / 三条永久主路 / 旁支巨兽；陆地可展开，金线仅作通路示意。',23,'#bbc8c5')}
<rect x="46" y="144" width="1250" height="1010" rx="18" fill="#162e36" stroke="#526c70"/>
<g transform="translate(46 149) scale(1.25)">${map.join('\n')}</g><g>${panel.join('\n')}</g><g>${legend.join('\n')}</g>
${text(52,1284,'讨论稿 · 非实机 / 未接主工程；通路、交通量、奖励与平衡仍需白盒验证。',22,'#8fa8aa')}${text(1868,1284,'候选命名',20,'#8fa8aa','end')}
</svg>`
await writeFile(new URL('layout.svg',folder),svg)
// Render the natively authored SVG through the project's browser; no HTML file
// or game renderer is created, and Chinese uses an installed CJK font.
const browser=await chromium.launch({headless:true})
try{
 const page=await browser.newPage({viewport:{width:1920,height:1320},deviceScaleFactor:1})
 await page.setContent('<style>html,body{margin:0;background:#101d23}svg{display:block}</style>'+svg)
 await page.evaluate(()=>document.fonts.ready)
 await page.locator('svg').screenshot({path:fileURLToPath(new URL('layout.png',folder))})
}finally{await browser.close()}
console.log(JSON.stringify({png:fileURLToPath(new URL('layout.png',folder)),checks:checks.length,allPass:true,notes:layout.validation.notes},null,2))
