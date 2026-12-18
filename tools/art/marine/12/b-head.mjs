// 12 B • Original 2D construction. Run with Node, from any directory.
// Dimensions are normalized to body height. No model or source images loaded.
import {createCanvas,GlobalFonts,Path2D} from '@napi-rs/canvas'
import {writeFileSync} from 'node:fs'
import {humanCrest} from '../../../../src/presentation/human-crest.mjs'

const file=new URL('../../../../docs/units/marine/Marine-12-B-Head.png',import.meta.url)
GlobalFonts.registerFromPath('/System/Library/Fonts/Hiragino Sans GB.ttc','Han')
GlobalFonts.registerFromPath('/System/Library/Fonts/Menlo.ttc','Tech')
const W=3000,H=1900
const page=createCanvas(W,H),g=page.getContext('2d')
const paper='#f1f2ef',ink='#142e43',soft='#536a79',guide='#a4b7be',blue='#21598d',orange='#db5920'
const black='#142332',shadow='#263544',light='#d8d7cd',shine='#f8f7e9',warm='#948674',white='#fffefa'
g.fillStyle=paper;g.fillRect(0,0,W,H)
g.lineCap='round';g.lineJoin='round'
function at(x,y,scale,fn,sy=scale){
  g.save();g.translate(x,y);g.scale(scale,sy);fn();g.restore()
}
function stroke(p,color,w=1){
  g.strokeStyle=color;g.lineWidth=w;g.stroke(p)
}
function d(path,fill=null,edge=ink,w=1){
  const p=typeof path==='string'?new Path2D(path):path
  if(fill){g.fillStyle=fill;g.fill(p)}
  if(edge&&w)stroke(p,edge,w)
  return p
}
function line(path,color=ink,w=1,dash=[]){
  g.setLineDash(dash);d(path,null,color,w);g.setLineDash([])
}
function ellipse(x,y,w,h,fill,edge=ink,lw=1){
  const p=new Path2D()
  p.ellipse(x,y,w,h,0,0,2*Math.PI)
  return d(p,fill,edge,lw)
}
function txt(str,x,y,size,weight=500,col=ink,align='left',family='Han'){
  g.fillStyle=col;g.font=weight+' '+size+'px '+family
  g.textAlign=align;g.textBaseline='middle';g.fillText(str,x,y)
}
function mix(grad,cols){
  cols.forEach((q,i)=>grad.addColorStop(...(Array.isArray(q)?q:[i/(cols.length-1),q])))
  return grad
}
function grad(x,y,u,v,...cols){return mix(g.createLinearGradient(x,y,u,v),cols)}
function spot(x,y,r,...cols){return mix(g.createRadialGradient(x,y,0,x,y,r),cols)}
function poly(pts){return 'M'+pts.map(([x,y])=>x+' '+y).join('L')+'Z'}
function steel(x,y,u,v){return grad(x,y,u,v,'#555e65','#a9a8a0','#e5e0cf','#acaaa2','#66717b')}
function relief(path,base,bevel=shine,r=.9){
  const p=d(path,base,black,1.5)
  g.save();g.clip(p);g.translate(0,r);stroke(p,bevel,r);g.restore()
}
function hatch(path,color='#f0eddf',step=4){
  const p=d(path,color,ink,.98)
  g.save();g.clip(p)
  for(let x=-510;x<410;x+=step)line('M'+x+' -100l520 520','#748490',.5)
  g.restore()
}
function screw(x,y,r=3){
  ellipse(x,y,r,r,'#c7c5b9',black,.76)
  const p=Array.from({length:6},(_,i)=>[x+Math.cos(i*Math.PI/3)*r*.56,y+Math.sin(i*Math.PI/3)*r*.56])
  d(poly(p),shadow,null)
}
function pivot(x,y,r=13){
  ellipse(x,y,r+3,r+3,paper,ink,1.4)
  ellipse(x,y,r,r,orange,null)
  ellipse(x,y,r*.38,r*.38,paper,null)
}
function lead(points,caption,align='left',color=ink){
  const [x,y]=points[0], [u,v]=points.at(-1)
  const path='M'+points.map(p=>p.join(' ')).join('L')
  line(path,paper,5);line(path,color,2)
  ellipse(x,y,5,5,color,paper,1.5)
  txt(caption,u+(align==='left'?12:-12),v,27,600,color,align)
}
function arrow(x,y,angle,size=12,col=blue){
  at(x,y,size,()=>{g.rotate(angle);d('M0 0L-1 -.34L-.83 0L-1 .34Z',col,null)})
}
function measure(x1,x2,y,label){
  line('M'+x1+' '+y+'H'+x2,blue,1.8)
  arrow(x1,y,Math.PI,18);arrow(x2,y,0,18)
  const mid=(x1+x2)/2
  g.fillStyle=paper;g.fillRect(mid-152,y-23,304,46)
  txt(label,mid,y,30,700,blue,'center')
}

function lock(x,y){
  ellipse(x+.7,y+1.8,18.9,20,black)
  ellipse(x,y,17.9,19.1,steel(x-16,y-13,x+13,y+13))
  ellipse(x,y,13.8,15,'#444b50')
  ellipse(x,y,11.9,13.6,steel(x-12,y-8,x+10,y+5))
  line('M'+x+' '+(y-11)+'v22',black,3.8)
  line('M'+(x-1.65)+' '+(y-11)+'v22',shine,.8)
  for(const k of [-1,1])ellipse(x+15.3*k,y,1.2,1.2,black,null)
}
function flex(){
  d('M123 176Q188 178 275 208L323 249L296 343L178 329L143 253Z',black)
  for(let i=0;i<9;i++){
    at(163+i*12,210+i*6,1,()=>{
      g.rotate(.36)
      d('M-9 -38Q17 -23 8 33L-6 51Q2 9 -9 -38Z',grad(-8,0,9,0,'#192535','#636b70','#222c38'),black,.9)
    })
  }
  d('M195 320Q219 247 253 248Q302 240 331 274L334 331L305 347H208Z',steel(201,298,325,319))
  d('M210 304Q224 244 271 242L304 250L328 269L331 284Q255 245 220 317Z',steel(210,266,326,309))
  d('M221 331Q240 274 273 270Q310 268 331 292L334 317Q291 282 262 301L246 344Z',
    grad(218,302,330,299,'#6c7379','#cac6b7','#aaa9a1','#73767b'))
  line('M232 332Q269 235 331 297',shine,1.1)
}
function bridge(){
  d('M45 123L46 34L59 19L100 19L132 45L144 145Z',grad(55,24,112,105,'#d4cbb7','#45535e','#182d3d'),black,1.6)
  relief('M73 79L75 48Q78 17 94 16L113 17Q134 23 140 58L139 91L126 118L105 99L107 65Q105 41 99 41L93 72Z',
    grad(92,16,110,101,'#fff9e5','#e1d4b8','#95836d','#4a5056'))
  d('M108 18Q138 15 143 56L145 83L126 104L125 66Q119 21 108 18Z','#434e5a')
  line('M97 19Q123 20 125 66','#fbfaf3',1.4)
  screw(98,31,3.1)
}
function chest(){
  d('M-142 97Q-72 75 0 104Q72 75 142 97L209 252L165 307L132 345H-132L-165 307L-209 252Z',shadow,black,2)
  d('M-83 165L0 147L83 165L39 296H-39Z','#505861')
  d('M-54 165L-32 151H32L54 165L23 277H-23Z',black)
  for(let i=0;i<4;i++){
    const y=185+i*23,w=46-5*i
    d(poly([[-w,y],[w,y],[w-5,y+11],[-w+5,y+11]]),grad(0,y,0,y+12,'#eadac2','#6d7276','#343c45'))
    line('M'+(5-w)+' '+(y+2)+'H'+(w-4),'#e1daca',.75)
  }
  for(let s of [-1,1])at(0,0,s,()=>{
    d('M111 119L163 161L192 227L170 289L129 317L103 295L73 243Z',steel(105,158,182,245))
    relief('M90 145L126 158L151 217L121 282L83 308L49 277L25 192L52 158Z',
      grad(48,161,141,276,'#dad5c8','#b4ae9f','#a19586','#726b61'))
    d('M111 155L126 159L151 217L117 272L99 281L130 211Z','#847d70')
    d('M28 200L55 272L86 295L116 276L84 309L52 288Z','#585a58')
    line('M38 174L59 158L89 148L109 155','#fff6db',1.35)
    for(const [x,y] of [[57,169],[113,167],[133,217],[60,272],[116,264]])screw(x,y,2.35)
    lock(79,196);lock(79,248)
  },1)
  d('M-35 286H35L50 313H-50Z',steel(-5,283,0,325))
  for(const y of [312,334])d('M-94 '+y+'h188l-13 18h-162Z',grad(0,y,0,y+18,'#777977','#343d47','#131d28'))
}
function helmet(){
  d('M-112 87Q-89 133 0 138Q89 133 112 87L121 118L70 164L0 176L-70 164L-121 118Z',black)
  d('M-91 99Q-97 1 0 0Q97 1 91 99L52 124H-52Z',steel(-75,41,65,79),black,2)
  d('M-81 103Q-86 4 0 4Q86 4 81 103L47 127H-47Z',grad(-80,72,80,82,'#101d31','#425267','#839099','#202c38','#16202c'))
  d('M-73 86C-72 39 -44 13 0 13C44 13 72 39 73 86C68 126 44 130 0 130C-44 130 -68 126 -73 86Z','#3e3428','#b7a896',2.8)
  const lens=d('M-64 86C-64 45 -39 21 0 21C39 21 64 45 64 86C60 111 34 117 0 117C-34 117 -60 111 -64 86Z',
    spot(-14,51,77,'#ffdf65','#ffc440','#d28214','#99510b','#4b2912','#261a14'),'#312225',2)
  g.save();g.clip(lens)
  d('M-73 75Q-40 90 -12 88L2 83L8 84L14 80L22 81L36 74L68 77V125H-73Z',
    grad(0,76,0,113,'#62300c88','#311c1299','#ae570d88'),null)
  d('M-62 73Q-61 24 -7 22Q-48 31 -62 73Z',shine,null)
  d('M-45 52L-24 34L-12 41L-32 62Z','#fffcd2',null)
  d('M-50 64L-46 56L-39 61L-43 71Z','#ffef9a',null)
  line('M53 78Q51 47 23 33','#ffedb584',1.35)
  line('M-63 93Q-31 131 59 97','#f4a21d',1.1)
  g.restore()
  for(const s of [-1,1])at(0,0,s,()=>{
    d('M83 58L99 60L107 76L103 93L75 90L74 68Z',grad(77,57,94,93,'#fcdb86','#aa773a','#72451c','#dba34b'),ink,1.4)
    screw(91,73,4.1)
    d('M73 77L91 85L93 111L64 139L0 150V122Q58 122 73 77Z',steel(57,80,58,150))
    d('M75 89L85 91L73 110Q36 144 0 131V123Q54 124 75 89Z','#454849')
    d('M94 87L116 96L122 122L85 150L53 165L38 138L65 125Z',steel(38,135,109,98),black,2)
    d('M55 145L103 117L98 137L63 155Z','#494944')
    d('M63 145L83 133L84 139L65 150Z','#2a3034')
    line('M69 140L83 133','#b3874d',2.7)
  },1)
  for(const s of [-1,1])for(let i=1;i<4;i++){
    const x=s*i*15
    line('M'+x+' '+(121-.0038*x*x)+'l'+(s*2)+' 12',black,1.1)
  }
  relief('M-42 140L42 140L50 158L38 172H-38L-50 158Z',steel(-3,137,3,174))
  d('M-38 148H38L41 158H-41Z','#43494f')
  line('M-32 143H32',shine,1.4)
}

function mantle(){
  d('M124 132L155 104Q324 128 355 214Q335 249 238 239L199 254L142 220Z',
    grad(159,132,279,254,'#192a3b','#434d59','#101823'),black,1.9)
  d('M126 65Q179 49 244 79Q331 109 355 214Q296 215 223 246L201 255L151 221Q148 172 113 158Z',
    steel(121,133,340,233),black,2.1)
  const enamel=d('M131 66C176 48 242 71 276 97Q324 127 350 192Q284 196 199 233L162 208Q154 158 117 147Z',
    spot(207,103,158,'#518ed8','#306dbd','#225aa9','#12478f','#102f62'),'#0c294c',1.45)
  g.save();g.clip(enamel)
  d('M98 51L181 57Q140 71 140 120L149 148L156 177L108 157Z','#122e5d8f',null)
  d('M203 62Q287 82 351 207L373 172L278 84Z','#99c3ee9e',null)
  line('M139 66Q231 44 307 125','#a5ccf6',2.3)
  for(const [x,y,l] of [[249,180,10],[256,178,19],[163,107,13],[168,110,7],[230,84,5],[318,175,6]]){
    d(poly([[x,y],[x+.71*l,y-l],[x+2,y+1]]),'#0f3062',null)
    line('M'+x+' '+(y+1)+'l'+(.71*l)+' '+(-l),'#d9d8bd',.8)
  }
  g.restore()
  d('M116 86L131 66L117 147Q154 158 162 208L199 233L201 255L151 221Q148 172 113 158Z',
    steel(115,155,175,204),black,1.4)
  line('M123 149Q156 166 160 208L198 234Q293 194 350 193',shine,1.7)
  line('M204 251Q282 217 354 212','#514942',1.5)
  line('M199 233L201 255',shine,1.6)
  for(const [x,y] of [[152,205],[238,229],[329,205]])screw(x,y,2.4)
}
function wearPad(x,y,angle){
  at(x,y,1,()=>{
    g.rotate(angle)
    d('M-49 15L-38 -14L45 -12L55 1L42 23L-41 24Z',shadow,black,1.6)
    relief('M-48 10L-34 -19L38 -20L51 -8L44 10L32 18L-40 18Z',
      grad(0,-17,0,17,'#fffbeb','#e7d6b7','#bbab93'),shine,1.5)
    line('M-42 5L-31 -15L38 -17','#fffef1',1.5)
    screw(24,-1,10.8);screw(-28,7,2.1)
    d('M-6 -19L-10 -14L0 -19Z','#94785c',null)
    d('M5 16L11 12L13 16Z','#867057',null)
  })
}
function badge(){
  at(251,117,1.89,()=>{
    g.rotate(.052)
    for(const pad of humanCrest.plates){
      const p=poly(pad.map(([x,y])=>[x,-y]))
      at(.6,1.2,1,()=>d(p,shadow,ink,.9))
      d(p,grad(0,-10,0,8,'#fff9e8','#e8d8bb','#b4a488'),ink,.55)
    }
  })
}
function frontView(){
  d('M-155 88L-122 50H122L155 88V238H-155Z','#293543')
  for(const s of [-1,1])at(0,0,s,()=>{bridge();flex()},1)
  chest();helmet()
  for(const s of [-1,1])at(0,0,s,mantle,1)
  wearPad(-265,118,-.052)
  wearPad(-285,170,.011)
  badge()
}

function sideView(){
  // Transverse housings are sectioned through the sagittal line of the suit.
  d('M-144 80L-71 44L37 93L142 161L157 240L128 301L48 348H-95L-141 299Z',
    grad(-109,94,67,351,'#6b7479','#3f4c56','#1b2b39'),ink,2)
  d('M-104 75L-56 54L3 86L31 132L-25 164H-123Z','#1e2e3c')
  d('M-143 111L-183 126L-189 219L-178 256L-125 268L-113 241Z','#162635',ink,1.8)
  d('M-190 90L-151 67L-112 79L-116 209L-133 248L-175 247L-194 213Z',steel(-195,149,-139,152),ink,1.7)
  d('M-187 115L-155 104L-150 221L-178 219Z','#313e47')
  for(const y of [124,142,160,178,196])d(poly([[-188,y],[-156,y-6],[-156,y+3],[-186,y+7]]),'#b4966f')
  d('M-173 104Q-157 16 -87 16C-52 16 -29 32 -16 68L-30 98Q-46 57 -85 55Q-117 54 -124 106Z',
    steel(-145,40,-70,108),ink,1.8)
  d('M-142 92Q-134 26 -84 24Q-49 22 -24 72L-34 94Q-69 62 -112 109Z',shadow,ink,1.4)
  d('M-120 78C-120 52 -107 38 -83 38Q-56 40 -55 69L-55 104L-116 96Z',steel(-116,64,-59,69))
  ellipse(-87,68,19,19,black);ellipse(-87,68,14,14,'#7b8083')
  screw(-87,68,8)
  hatch('M-168 89Q-152 15 -89 16Q-29 15 -22 68L-33 68Q-50 27 -88 29Q-142 28 -154 93Z')
  line('M-117 23L-106 32M-64 19L-71 31',ink,1.35)
  // Independent seat and lower neck. The visor stops short of the rim.
  d('M-24 76Q19 21 80 87L122 156L75 199L-6 165Z','#1f2e3a')
  for(let i=0;i<4;i++)d('M-10 '+(111+i*10)+'l91 12v6l-94 -9Z','#53606a')
  d('M-48 78C-54 27 -22 0 23 0Q85 0 94 41L85 68L54 89L13 116L-18 108Z',
    grad(-21,4,16,106,'#99a6ae','#465566','#25384e','#142234'),ink,2)
  hatch('M-49 78Q-54 0 21 0Q84 0 94 35L84 41Q63 8 22 11Q-40 10 -37 79Z')
  d('M36 13Q77 1 110 43Q144 84 125 122Q89 123 59 96L42 85Z',black,ink,1.8)
  const lens=d('M55 21Q89 20 111 54Q134 89 120 114Q79 104 60 81Z',
    spot(91,61,57,'#fff488','#e59418','#a15b0a','#613006','#281c0e'),ink,1.7)
  g.save();g.clip(lens)
  d('M69 45L79 34L93 42L84 57Z','#fffbe5',null)
  line('M73 29Q116 47 122 88','#ffd87a',1.2)
  g.restore()
  d('M38 12Q57 12 63 21L65 79L55 91L42 79Z',steel(33,39,63,38))
  d('M-19 72L19 60L41 72L54 110L15 126L-27 109Z',steel(-8,65,31,121))
  ellipse(15,82,17,17,'#b7945f')
  screw(15,82,10)
  d('M24 105L60 102L116 130L110 141L66 129L19 136Z','#182735')
  hatch('M-32 101L6 99L26 108L74 116L108 130L101 144L60 137L36 130L10 136L-36 121Z')
  d('M28 137L61 137L107 152L128 135L147 147L170 205L167 249L139 292L67 318L38 302L18 254Z',
    steel(73,140,171,223),ink,2)
  hatch('M64 135L107 148L137 131L152 145L164 180L145 178L129 153L109 166L63 149Z')
  d('M98 176L127 169L150 211L144 267L97 302L67 280Z',
    grad(83,171,133,286,'#e0d7c5','#b0a592','#6c6a64'),ink,1.8)
  lock(119,203);lock(111,254)
  // The front and back of the bridge remain visible through the opened bell.
  d('M-125 134L-73 103L-10 100L28 130L19 243L-64 264L-112 229Z','#273843')
  d('M-105 193L-78 167L-51 166L-13 181L37 260L-32 324L-101 274Z',
    steel(-103,179,-48,271),ink,1.7)
  d('M-82 163L-11 145L48 254L-32 305L-103 227Z',shadow)
  for(let j=0;j<7;j++){
    at(-44+j*9,184+j*15,1,()=>{
      g.rotate(-.44)
      d('M-55 0Q-23 -12 52 2L55 12Q-11 2 -55 13Z',grad(0,-5,0,14,'#142435','#63727b','#26343d'),black)
    })
  }
  d('M-52 302L6 245L73 276L100 323L54 353H-38Z',steel(-44,337,62,286))
  d('M-49 316L14 263L64 284L80 309L27 303L-42 344Z','#4d5860')
  d('M-87 126L-59 99L-9 90L25 107L48 146L28 182L-16 209L-60 198L-90 173Z',
    grad(-57,95,7,200,'#b4b6af','#7d868a','#424d56'))
  ellipse(-21,151,44,44,steel(-64,115,17,180),black,2)
  ellipse(-21,151,33,33,'#3e4954');ellipse(-21,151,22,22,'#b3b1a5')
  for(let k=0;k<6;k++)screw(-21+Math.cos(k*Math.PI/3)*38,151+Math.sin(k*Math.PI/3)*38,2.8)
  const outline='M-145 226Q-146 119 -99 84C-65 57 -30 56 -1 64Q69 82 86 167L85 205Q-11 177 -145 226Z'
  d(outline,'rgba(35,105,189,.14)',null)
  d('M-145 226Q-146 119 -99 84C-65 57 -30 56 -1 64Q69 82 86 167L85 205L69 201Q65 95 -13 82Q-126 57 -129 221Z',
    grad(-127,62,85,195,'#14477c','#2d78bf','#2868aa','#153f71'),ink,1.6)
  hatch('M-129 222Q-126 57 -13 82Q65 95 69 201L58 198Q54 112 -15 94Q-114 79 -118 218Z','#cad7e2')
  d('M-148 219Q-31 165 87 197L87 214Q-21 185 -146 236Z',
    steel(-132,211,80,206),ink,1.3)
  line('M-146 223Q-26 170 87 201',shine,1.1)
  line('M-140 219Q-40 172 83 199',blue,1.75,[5,3])
  line('M-113 173Q-116 117 -78 98',orange,1.6,[4,3])
  arrow(-78,98,-.38,7,orange)
}

function neckDetail(){
  d('M-10 -63Q35 -68 56 -14L61 1Q29 2 5 -27Z',
    spot(32,-43,52,'#ffe794','#d69019','#944309','#693515'),ink,1.5)
  d('M-66 -42Q-15 -65 9 -16L12 4L-46 24L-64 16Z','#2c394a')
  hatch('M-66 -19L-28 -10L10 6L8 16L-34 6L-67 1Z')
  d('M-69 16L-24 16L16 29L49 19L69 22L77 50L64 69H-69Z',steel(-50,11,45,67))
  hatch('M-68 13L-31 13L16 26L46 16L69 18L74 36L55 37L49 31L17 42L-42 28L-68 26Z')
  line('M34 1V20',orange,1.4)
  arrow(34,1,-Math.PI/2,6,orange);arrow(34,20,Math.PI/2,6,orange)
  line('M9 16Q42 24 67 7',blue,1.1,[3,3])
}
function skirtDetail(){
  d('M-61 -44L-17 -20L48 45L-5 74L-78 -12Z','#263442')
  for(let k=0;k<5;k++){
    at(-46+k*15,-13+k*16,1,()=>{
      g.rotate(.7)
      d('M-9 -23Q5 -44 6 -18V28H-9Z',grad(-9,0,8,0,black,'#566575',black))
    })
  }
  d('M-72 -64Q16 -70 48 -24L68 12L46 25L19 -5Q0 -23 -68 -24Z',
    grad(-37,-54,-14,15,'#4486d2','#225ea7','#15305d'),ink,1.6)
  hatch('M-72 -24Q-5 -26 17 -10L48 22L40 29L14 1Q-6 -14 -71 -13Z','#c7d7e6')
  d('M34 26L65 4L73 15L42 38Z',steel(43,13,67,29))
  line('M29 59Q58 56 77 31',orange,1.6,[4,3])
  arrow(77,31,-.93,8,orange)
}

function layout(){
  txt('机枪兵 12 B',88,84,64,700)
  line('M513 48V118',guide,2)
  txt('头肩剖面与装配关系',562,84,58,700)
  txt('按 B 主稿估算。全身高度 H = 1000，含背包，不计枪盾。',92,158,31,500,soft)
  pivot(2016,90,11);txt('推定轴心',2042,89,28)
  line('M2246 90H2306',blue,4,[10,7]);txt('肩壳下沿',2324,89,28)
  at(2590,73,1.55,()=>hatch('M0 0H35V19H0Z'))
  txt('剖切面',2661,89,28)
  txt('轮廓与安装位置为二维推定，转动间隙待验证。',2910,158,28,500,soft,'right')
  line('M90 210H2910',ink,2.5)
  const scale=2.275,cx=914,sx=2334,top=432
  const front=(x,y)=>[cx+x*scale,top+y*scale]
  const side=(x,y)=>[sx+x*scale,top+y*scale]
  const c=top+60*scale
  txt('正面肩线',cx,274,39,700,ink,'center')
  txt('角色右侧剖面',sx,274,39,700,ink,'center')
  txt('朝前',2764,274,26,500,soft)
  line('M2831 273H2909',soft,2.2);arrow(2909,273,0,15,soft)
  line('M1795 246V1320',guide,1.5)
  for(const y of [top,c])line('M85 '+y+'H2911',guide,1.6,[11,9])
  line('M91 '+top+'V'+c,blue,2)
  for(const y of [top,c])line('M82 '+y+'h22',blue,2)
  txt('盔顶  1000',111,top-29,29,700,blue)
  txt('肩冠  ≈ 940',111,c-29,29,700,blue)
  line('M914 325V1264',guide,1.4,[20,10,3,10])
  at(cx,top,scale,frontView)
  at(sx,top,scale,sideView)
  // Front axis locations are fitting proposals. Deliberately keep the
  // reference bind measurements in a separate register below.
  const a=front(-220,151),b=front(220,151),head=front(0,107)
  for(const [x,y] of [a,b]){
    line('M'+(x-35)+' '+y+'h70M'+x+' '+(y-28)+'v56','#eaf3ff',1.35,[8,5])
    pivot(x,y,12)
  }
  pivot(...head,12)
  const [sa,sb]=side(-21,151),[hx,hy]=side(43,107)
  for(const [x,y] of [[sa,sb],[hx,hy]]){
    line('M'+(x-50)+' '+y+'h100M'+x+' '+(y-50)+'v100','#f3f5ef',1.7,[9,5])
  }
  line('M'+sa+' '+sb+'H2184L1979 1110H1951',paper,5)
  line('M'+sa+' '+sb+'H2184L1979 1110H1951',ink,2)
  txt('上臂轴',1938,1110,28,700,ink,'right')
  line('M'+hx+' '+hy+'L2598 536H2747',paper,5)
  line('M'+hx+' '+hy+'L2598 536H2747',ink,2)
  txt('头轴',2763,535,28,700)
  pivot(sa,sb,12);pivot(hx,hy,12)
  lead([front(96,31),[1250,365],[1400,365]],'低背桥')
  lead([front(-57,128),[645,587],[536,500],[429,500]],'盔座','right')
  lead([side(-116,32),[1996,362],[1929,362]],'背桥','right')
  lead([side(112,137),[2711,711],[2770,711]],'领口让位')
  lead([side(36,202),[2722,941],[2770,941]],'肩壳下沿')
  line('M'+front(-355,214)[0]+' 943V1308M'+front(355,214)[0]+' 943V1308',blue,1.65)
  measure(front(-355,214)[0],front(355,214)[0],1284,'双肩外宽  ≈ 710')
  txt('肩壳上部剖开，显示盔座和肩轴的相对位置。',sx,1284,27,500,soft,'center')
  line('M90 1360H2910',ink,2.4)
  line('M1056 1407V1776M2050 1407V1776',guide,1.5)
  at(300,1584,2.12,neckDetail)
  txt('盔座与领口',536,1487,36,700)
  txt('盔座固定在胸甲上，头盔绕头轴转动。',536,1574,27,500,ink)
  txt('领口向下退，让出面罩下缘的转动空间。',536,1625,27,500,ink)
  txt('优先核对低头和左右转头。',536,1712,26,500,soft)
  at(1272,1580,2.05,skirtDetail)
  txt('肩冠与下沿',1494,1487,36,700)
  txt('肩冠收低，前缘避开面罩。',1494,1574,27)
  txt('下沿仍包住上臂软接头。',1494,1625,27)
  txt('优先核对屈肘托枪和点射后坐。',1494,1712,26,500,soft)
  txt('SC2  原模型绑定实测',2133,1487,35,700)
  txt('双上臂轴横距',2135,1574,28)
  txt('404 / 1000',2887,1574,31,600,blue,'right','Tech')
  txt('头轴相对上臂轴前置',2135,1635,28)
  txt('58 / 1000',2887,1635,31,600,blue,'right','Tech')
  txt('按原模型绑定身高归一，仅供 B 版装配参考。',2135,1712,26,500,soft)
  line('M90 1810H2910',guide,1.7)
  txt('右肩保留两片骨白耐磨板，左肩沿用六片人族徽记。',90,1853,27,500,soft)
  txt('机枪兵 12 B    /    头肩装配推定图',2910,1853,26,500,blue,'right')
}

layout()
writeFileSync(file,page.toBuffer('image/png'))
