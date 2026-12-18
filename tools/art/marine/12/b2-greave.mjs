// B2 design drawing, not an asset export. Dimensions read from the offline
// PLACEHOLDER_SC2 measurements. All plates, bevels and vents are drawn here.
import {createCanvas,GlobalFonts,Path2D} from '@napi-rs/canvas'
import {readFile,writeFile} from 'node:fs/promises'

const root=new URL('../../../../',import.meta.url)
const report=JSON.parse(await readFile(new URL('output/Marine-12/B2/sections.json',root),'utf8'))
const right=report.data.shin.R,ankle=right.length
const stops=right.sections.filter(s=>s.percent<=70)
const W=3000,H=1900,canvas=createCanvas(W,H),g=canvas.getContext('2d')
GlobalFonts.registerFromPath('/System/Library/Fonts/Hiragino Sans GB.ttc','Han')
GlobalFonts.registerFromPath('/System/Library/Fonts/Menlo.ttc','Tech')
const paper='#f1f2ef',ink='#142e43',muted='#526b79',blue='#21598d',ochre='#c16a24',rule='#adbdc3'
const edge='#312b28',shine='#fff0cc',black='#161a1e'
const {PI,cos,sin,abs}=Math
let seed=10222026
function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
const pth=p=>typeof p==='string'?new Path2D(p):p
const poly=points=>'M'+points.map(p=>p.join(' ')).join('L')+'Z'
function at(x,y,f,sx=1,sy=sx){
  g.save();g.translate(x,y);g.scale(sx,sy);f();g.restore()
}
function paint(path,fill,stroke=edge,w=1.8){
  const p=pth(path)
  if(fill){g.fillStyle=fill;g.fill(p)}
  if(stroke&&w){g.lineWidth=w;g.strokeStyle=stroke;g.stroke(p)}
  return p
}
function wire(d,c=edge,w=1.3,dash=[]){
  g.setLineDash(dash);paint(d,null,c,w);g.setLineDash([])
}
const line=(a,b,c,d,col=rule,w=2,dash=[])=>wire('M'+a+' '+b+'L'+c+' '+d,col,w,dash)
function clip(path,draw){g.save();g.clip(pth(path));draw();g.restore()}
function rect(x,y,w,h,c){g.fillStyle=c;g.fillRect(x,y,w,h)}
function ellipse(x,y,a,b,fill,stroke=edge,w=1.5){
  const p=new Path2D();p.ellipse(x,y,a,b,0,0,PI*2);return paint(p,fill,stroke,w)
}
function text(t,x,y,size=30,c=ink,align='left',weight=500,font='Han'){
  g.font=weight+' '+size+'px '+font;g.textBaseline='middle';g.textAlign=align
  g.fillStyle=c;g.fillText(t,x,y)
}
const num=(s,x,y,n=30,c=ink,align='left',w=500)=>text(s,x,y,n,c,align,w,'Tech')
const grad=(x,y,X,Y,...stops)=>{
  const f=g.createLinearGradient(x,y,X,Y)
  stops.forEach((c,i)=>f.addColorStop(i/(stops.length-1),c));return f
}
const metal=(a,b,c=0)=>grad(a,0,b,c,'#62554c','#d7c7ad','#f6e8d2','#ac9883','#766657','#9e8f7d','#5a5047')
const graphite=(a,b)=>grad(a,0,b,0,'#17191b','#514b48','#333435','#1b1c20','#454342','#1c1b1a')
const plate=(a,b,c=20)=>grad(a,0,b,c,'#76645a','#c5af98','#dfcfb9','#b59e87','#8d7d6d','#69594d')
const enamel=(a,b,c=15)=>grad(a,0,b,c,'#101f3c','#24497a','#3672b6','#214e8c','#183965','#0e223c')
function bevel(path,fill,w=6,hue=shine){
  const p=paint(path,fill,edge,3)
  clip(p,()=>{
    wire(p,'#47392eac',w*2)
    g.translate(1.4,2.1);wire(p,grad(-70,0,70,64,hue,'#b8a083d6','#766451c7'),w*1.18)
    wire(p,'#f9e6ca88',1.7)
  })
  return p
}
function seam(path,w=2){
  wire(path,'#201d1cdb',w+1.6)
  at(1.4,1.8,()=>wire(path,'#f9e2bdc0',w*.67))
}
// Local, repeatable tool-edge abrasions. They stay inside the metal cuts.
function distress(path,x,y,w,h,count){
  clip(path,()=>{
    for(let i=0;i<count;i++){
      const a=x+w*random(),b=y+h*random(),t=PI*(.07+random()*.75)
      const r=.8+random()**3*8,u=r*cos(t),v=r*sin(t)
      wire('M'+a+' '+b+'l'+u+' '+v+'l'+(.41*u-1)+' '+(.44*v+1),
        i%3?'#49321d46':'#fff5dbad',.4+random()*1.65)
      if(i%4===1)wire('M'+(a+.6)+' '+(b+1)+'l'+u+' '+v,'#ffe7b8b0',.92)
      if(i%6===0)paint(poly([[a,b],[a-1.2,b+4.1],[a+3.4,b+1.9]]),'#85452088',null)
    }
  })
}
function hex(x,y,r){
  return poly(Array.from({length:6},(_,i)=>[x+cos(i*PI/3+.21)*r,y+sin(i*PI/3+.21)*r]))
}
function bolt(x,y,r=8){
  at(x,y,()=>{
    ellipse(0,.18,1.12,1.12,'#211f1c88',null)
    ellipse(0,0,1,1,metal(-1,1,.3),'#362f29',.11)
    ellipse(0,0,.73,.73,'#7d6e60','#f3e1bf',.065)
    paint(hex(0,0,.54),'#251f1b',edge,.08)
    wire('M-.35 .34L.08 .48L.45 .16','#bea789',.09)
  },r)
}
function slot(x,y,w,h){
  at(x,y,()=>{
    const a=w/2,b=h/2
    const lip=poly([[-a+4,-b],[a-3,-b],[a,-b+3],[a,b],[-a,b],[-a,-b+4]])
    paint(lip,grad(0,-b,0,b,'#594d41','#2d2720','#ddc5a7'),'#463c33',1.6)
    rect(-a+5,-b+3,w-10,h-9,grad(0,-b,0,b,'#040708','#252627','#665950'))
    line(-a+4,b-1,a-4,b-1,shine,1.4)
  })
}
function axle(x,y,r){
  at(x,y,()=>{
    for(const [a,fill] of [[1,graphite(-78,78)],[.93,metal(-68,63,35)],
        [.78,plate(-30,44,-25)],[.66,'#292421'],[.58,graphite(-43,41)],[.4,'#77706a']]){
      ellipse(0,0,78*a,78*a,fill,edge,1.9)
    }
    wire('M-59 25A64 64 0 0 1 23 -60','#ffeaca',3.4)
    wire('M-21 0A21 21 0 0 0 18 12','#aaa399',1.7)
    paint(hex(0,0,16),black,'#baae9b',1.7)
    for(let i=0;i<6;i++)bolt(56*cos(PI*i/3),56*sin(PI*i/3),4.6)
  },r/78)
}
function hinge(){
  const shape='M-107 -222L108 -222L132 -138L128 68L-135 68L-131 -137Z'
  paint(shape,graphite(-140,140))
  clip(shape,()=>{
    for(let y=-211;y<20;y+=22){
      const d='M-139 '+y+'Q-14 '+(y+23)+' 138 '+(y+1)+'v15Q-14 '+(y+39)+' -139 '+(y+15)+'Z'
      paint(d,graphite(-144,157),'#0a0e12',1.5)
      wire('M-124 '+(y+4)+'Q-14 '+(y+26)+' 118 '+(y+8),'#8c878178',2.1)
    }
    for(const s of [-1,1])at(0,0,()=>{
      bevel('M75 -211L102 -214L131 -117L127 13L97 14L98 -113Z',graphite(75,129),4)
    },s,1)
  })
}
function gasket(){
  const p='M-147 439L142 448L129 654L-121 657Z'
  paint(p,graphite(-150,147))
  clip(p,()=>{
    for(let y=456;y<620;y+=19){
      paint('M-154 '+y+'Q0 '+(y-18)+' 154 '+y+'v14Q0 '+(y-4)+' -154 '+(y+14)+'Z',
        graphite(-140,140),'#080c0f',1.6)
      wire('M-108 '+(y-1)+'Q0 '+(y-11)+' 97 '+(y-1),'#bbad9552',1.4)
    }
  })
}
function boot(front){
  at(0,ankle,()=>{
    // B boot and gaiter remain a separate rotating assembly.
    const tread='M-177 185L-171 171L168 171L183 192L185 241L171 251H-169L-184 243Z'
    paint(tread,graphite(-170,182))
    clip(tread,()=>{
      for(let i=-3;i<=3;i++){
        const x=i*54
        bevel(poly([[x-26,187],[x+24,187],[x+25,247],[x+14,251],[x-25,251]]),plate(x-25,x+27),3)
        rect(x-12,231,24,24,'#201c1a')
      }
    })
    const shoe='M-162 184Q-163 127 -139 105L-102 29H99L145 105Q165 131 162 184Z'
    bevel(shoe,front?metal(-168,167):plate(-152,152),7)
    if(front){
      paint('M-115 158L-88 118L-61 86L66 86L99 122L118 158Z',plate(-129,110),null)
      bevel('M-86 178L-81 131L-64 111H63L81 132L87 178Z',metal(-97,116,52),3)
      for(let x of [-124,124])bolt(x,151,7)
      seam('M-154 137L-98 110L-78 91M154 137L98 110L78 91',1.6)
      for(let x of [-74,-39,4,49,91])line(x,68,x*1.09,110,edge,4)
      for(let y of [70,82,94])wire('M-99 '+(y+8)+'Q0 '+(y-19)+' 99 '+(y+8),'#362b21',3)
    }else{
      bevel('M-119 103H113L138 139L135 172L-136 172L-135 127Z',plate(-118,131))
      slot(0,141,123,22)
      for(const x of [-98,98])bolt(x,139,7)
    }
    distress(shoe,-170,85,331,112,132)
    bevel('M-173 179L-151 174H151L174 180L181 195L-179 195Z',metal(-188,191),3)
    for(const s of [-1,1])at(0,0,()=>{
      bevel('M112 -60L155 -52L181 -14L172 58L137 85L105 70Z',graphite(105,184),4)
      ellipse(168,1,24,64,metal(145,192),edge,3)
      ellipse(177,2,15,52,graphite(165,197))
      ellipse(184,2,8,42,metal(175,199))
    },s,1)
    if(front){
      const blueGuard='M-166 66Q-151 4 -111 -43L-66 -63L71 -63L118 -43Q152 -7 166 66L153 83Q0 35 -155 85Z'
      paint('M-167 73Q0 9 167 73L160 91Q0 53 -157 92Z',black)
      bevel(blueGuard,enamel(-152,151),5)
      clip(blueGuard,()=>{
        paint('M-155 74L-97 -30L-70 -55L70 -55L96 -29L154 75Q0 32 -155 74Z',
          grad(-121,28,99,-9,'#183662','#4580ba','#204d8f','#153564'),null)
        wire('M-147 74Q0 35 146 74','#92bce4',3.1)
        distress(blueGuard,-170,-70,350,173,132)
      })
    }else{
      bevel('M-144 -44L-99 -51H106L144 -26L148 41L126 63H-125L-148 38Z',plate(-135,150),6)
      slot(0,1,138,29)
      for(let x of [-103,103])bolt(x,13,8)
    }
  })
}

function sideBoot(){
  at(0,ankle,()=>{
    const base='M-193 163L-185 88L-115 -37L117 -22L224 63L374 77L448 117L471 156L465 216H-177Z'
    paint(base,graphite(-203,478))
    const toe='M171 110Q281 53 371 63L417 77L450 105L460 160L447 177L157 183Z'
    bevel(toe,grad(193,39,365,218,'#433a34','#b7a38b','#fae8cc','#bba793','#6b5e52'),6)
    clip(toe,()=>{
      for(const [x,t] of [[238,180],[277,223],[311,276],[407,372]]){
        seam('M'+x+' 167L'+(x-5)+' 121L'+t+' 58',2.3)
      }
    })
    bevel('M-46 66L94 58L183 99L151 150L62 175L-19 168L-66 105Z',
      graphite(-40,167),6)
    seam('M49 161L98 130L129 91')
    bolt(27,128,7)
    bolt(403,126,8)
    const rear='M-172 -42L-79 -71H74L105 -7L71 62L-135 94L-192 67Z'
    bevel(rear,plate(-171,86),8)
    slot(-120,28,62,22)
    for(let x of [-154,-125,-96])seam('M'+x+' 94L'+(x-7)+' 157',3)
    const strap='M-23 -56L48 -96L115 -93L175 -66L219 -8L251 58L208 67L147 100L67 109L14 77Z'
    bevel(strap,enamel(54,192,139),7)
    paint('M65 -86L118 -86L169 -58L215 2L243 51L210 58L157 83L127 43Z',
      grad(99,-83,188,87,'#123469','#4983bf','#1d4b84'),null)
    distress(strap,21,-98,220,214,163)
    seam('M172 -49L204 13L227 55',1.7)
    axle(0,0,78)
    paint('M-201 161H468L484 194L482 242L466 251H107L77 226H-26L-52 251H-184L-203 237Z',black)
    for(const [x,w] of [[-196,61],[-131,78],[100,54],[159,53],[217,61],[283,58],[346,62],[414,65]]){
      const t=x+w
      bevel(poly([[x,180],[t-5,180],[t,194],[t,238],[t-6,249],[x+5,249],[x,236]]),plate(x,t),4)
      wire('M'+x+' 224h'+w,edge,3)
    }
    const rim='M-195 161L-147 148H-39L-11 178H60L80 152L452 151L472 163L480 183H104L80 209H-32L-63 182H-196Z'
    bevel(rim,metal(-176,475,188),4)
    distress(rim,-195,156,687,57,144)
    for(let x of [-156,-77,134,217,301,388,443])bolt(x,166,5.6)
    distress(toe,173,72,304,117,135)
  })
}

// Only the five interior pairs in each elevation are dimensions of the
// target. The neck, the lip at the gaiter and all panel breaks are proposals.
// x increases inboard on the right leg. z increases towards the toes.
const stations={
  front:[
    [-145,23,142],[-177,52,163],[-192,76,175],
    ...stops.map(({axialDistance:y,SC2:m})=>[m.x[0],y,m.x[1]]),
    [-177,436,150],[-174,465,155],[-144,494,133],[-99,475,97]
  ],
  side:[
    [-140,15,121],[-183,42,150],[-223,65,156],
    ...stops.map(({axialDistance:y,SC2:m})=>[m.z[0],y,m.z[1]]),
    [-197,442,259],[-180,465,210],[-160,490,134],[-119,514,103]
  ]
}
function shell(view){
  const front=view!=='side',rear=view==='back'
  const rows=front?stations.front:stations.side
  const points=rows.slice(0,-1)
  if(!front)points.push(rows.at(-1))
  const hull=poly([...points.map(([a,y])=>[a,y]),
    ...(front?[[-97,477],[-37,470],[49,472],[100,479]]:[]),
    ...[...points].reverse().map(([,y,b])=>[b,y])])
  paint(hull,plate(-249,217,123),edge,3)
  clip(hull,()=>{
    if(front)frontSkin(rear)
    else sideSkin()
    const l=front?-246:-316,range=front?464:620
    // Brush direction, warm grit and a few larger abrasions along folds.
    for(let i=0;i<410;i++){
      const x=l+range*random(),y=24+random()*475
      line(x,y,x+9+random()*35,y-8-random()*7,i%3?'#4e35120e':'#fff8eb20',.4+random()*.7)
    }
    distress(hull,l,28,range,490,720)
    wire(hull,'#422d2295',9)
    wire(hull,'#f9e3c1aa',4)
  })
  wire(hull,edge,2.5)
}
function cheek(sign,rear){
  // Project the two different lateral envelopes onto the shared screw
  // heights. The longer facet is always on the outside of the right leg.
  const outer=sign<0
  function flip(){
    const w=outer?1:.89
    at(0,0,()=>{
      const part='M111 84L150 53L218 96L249 185L247 269L220 323L175 338L128 305L93 155Z'
      paint('M118 135L172 124L217 316L160 405L128 416L89 211Z',graphite(105,206))
      bevel(part,grad(117,54,247,259,'#c8af93','#917962','#f8edd7','#ad9a85','#6b594c'),7)
      paint('M126 161L185 100L238 145L246 237L211 296L157 286Z',plate(127,243,65),null)
      paint('M168 89L194 121L207 263L169 304L149 256L131 136Z',
        grad(151,91,183,293,'#efddc4','#bca58c','#6c5a4d'),null)
      seam('M190 120L203 252L185 282L164 299M194 119L215 125L238 181',1.9)
      if(!rear)axle(193,150,21)
      bolt(202,215,6)
      bolt(171,264,6)
      const rail='M109 137L129 154L143 257L151 287L142 374L159 404L139 432L105 355L95 232Z'
      bevel(rail,rear?graphite(94,143):plate(85,165),5)
      seam('M127 183L143 311L130 372L147 404')
      bolt(136,318,6)
    },w,1)
  }
  at(0,0,flip,sign,1)
}
function frontSkin(rear){
  paint('M-246 110L-108 140L-70 455L-135 464L-224 376Z',graphite(-245,-98))
  paint('M230 117L92 132L60 426L143 488L201 353Z',graphite(62,225))
  cheek(-1,rear);cheek(1,rear)
  if(!rear){
    const face='M-145 48L-20 78L135 39L164 135L119 262L109 346L136 418L153 486L-158 504L-190 438L-143 352L-129 285L-161 108Z'
    bevel(face,plate(-172,141,72),9)
    paint('M-124 94L-10 151L-24 395L-105 404L-135 370L-105 250Z',
      grad(-148,196,-35,223,'#876f59','#e6d2bb','#f1e2ce','#c8ad91'),null)
    paint('M-10 151L104 87L94 286L100 375L91 404L-24 395Z',
      grad(-10,177,110,250,'#bca38c','#8e7766','#cdb99f'),null)
    paint('M-124 106L-98 132L-105 265L-134 353L-123 223Z',
      grad(-132,187,-98,209,'#765d4e','#f2e3cb','#917361'),null)
    paint('M77 144L112 109L116 143L96 290L100 373L78 302Z','#7f6855a8',null)
    wire('M-121 124L-104 141L-105 251L-128 342M-8 154L-15 271L-19 329',shine,2.3)
    seam('M-110 225L-106 257L-132 353L-116 386M113 149L88 278L100 362',1.7)
    for(let x of [-81,61]){
      bolt(x,187,6.2);bolt(x,371,5.4)
    }
    slot(-12,350,123,35)
    rect(-65,353,107,4,'#775739')
    bevel('M-165 418L-112 392L81 394L132 408L161 460L116 479L80 466L-84 465L-148 487L-174 462Z',
      metal(-182,134,10),7)
    paint('M-112 398L82 400L110 435L-139 434Z',plate(-153,111,92),null)
    seam('M-165 458L-104 440H82L144 456',3)
    for(let x of [-119,98])bolt(x,429,6.5)
  }else{
    // A two-piece rear tank with a removable heat shield, return around
    // the broad calf and narrow plates to either side of the ankle socket.
    const main='M-162 54L126 53L163 166L139 268L118 346L130 439L93 473L-115 476L-161 423L-145 334L-176 201Z'
    bevel(main,metal(-154,141,80),6)
    paint('M-119 169H107L82 373H-114Z',plate(-107,139,133),null)
    paint('M-154 151L-96 188L-107 365L-143 418L-132 310Z','#6f594b89',null)
    seam('M-116 190L-102 320L-136 360M106 189L91 324L110 368')
    bevel('M-182 99L-137 49L114 45L157 88L164 180L126 212L-143 212L-180 171Z',
      plate(-192,163,94),9)
    bevel('M-136 92L-122 72L104 72L125 91L117 171L102 193L-124 193L-136 166Z',
      metal(-120,102,32),6)
    slot(-6,134,201,72)
    for(let y of [112,128,144]){
      paint(poly([[-99,y],[85,y],[90,y+6],[-100,y+6]]),
        grad(0,y,0,y+6,'#d9b781','#745139','#382b23'),null)
    }
    for(let x of [-149,130])for(let y of [107,166])bolt(x,y,7)
    for(let x of [-80,60]){
      seam('M'+x+' 231v105');bolt(x,247,7);bolt(x,321,6)
    }
    bevel('M-145 356L-108 335L89 334L124 356L149 437L126 486H-139L-169 434Z',
      plate(-162,120,34),8)
    slot(-8,386,138,35)
    for(let x of [-114,95])bolt(x,386,6)
    seam('M-154 436L-102 423H84L138 433',2.5)
    paint('M-123 433L91 433L106 464H-138Z',metal(-160,128,67),null)
  }
}
function sideSkin(){
  // The posterior shell is longest at 40% and the anterior return at 70%.
  paint('M-212 38L-140 73L-76 154L-79 466L-147 521L-316 315L-309 146Z',
    grad(-298,167,-50,210,'#766254','#bba389','#9d8b79','#443a30'),null)
  const cooling='M-230 78L-91 61L-76 202L-152 256L-300 239L-299 175Z'
  bevel(cooling,plate(-279,-87,27),8)
  paint('M-255 119L-155 103L-103 122L-115 180L-167 202L-295 200Z',
    grad(-286,137,-131,171,'#7f6755','#e8d9bf','#aa9581'),null)
  seam('M-289 196L-191 199L-135 184L-104 122M-222 89L-196 110L-183 185',2.5)
  for(const [x,y] of [[-219,139],[-138,124],[-177,215]])bolt(x,y,7)
  const rear='M-296 246L-171 262L-128 236L-111 309L-165 391L-187 452L-253 395Z'
  bevel(rear,grad(-280,281,-121,307,'#51463b','#b59c84','#96826c','#544937'),6)
  seam('M-267 252L-241 339L-193 397L-148 314')
  wire('M-227 267L-184 287L-171 355','#ebd8b86f',2)
  const nose='M24 48L187 42L202 354L289 408L208 485L114 500L85 429L57 386L37 287Z'
  bevel(nose,metal(44,208,26),6)
  paint('M130 122L166 142L199 355L280 409L216 434L157 368Z',
    grad(125,127,216,266,'#e4d4bb','#c1a78a','#947b65'),null)
  paint('M92 171L108 169L106 242L88 302L98 365L85 404L65 384L80 279Z',graphite(66,108))
  seam('M123 169L119 251L111 310L131 375L156 409')
  const cheek='M-128 66L-33 41L94 103L104 175L68 267L46 343L-59 386L-141 343L-154 262L-175 197L-168 112Z'
  bevel(cheek,plate(-167,97,126),9)
  paint('M-154 115L-43 64L62 110L44 159L-94 199L-150 179Z',metal(-149,62,93),null)
  paint('M-141 199L-61 171L-85 356L-123 330Z',graphite(-157,-78),null)
  bevel('M-101 157L-34 92L64 137L77 168L34 290L20 336L-32 355L-96 320L-79 219Z',
    grad(-103,195,37,309,'#fae6c8','#d1b89b','#aa9076','#756252'),6)
  seam('M-83 218L-69 247L-83 301L-39 327L6 316L26 282')
  axle(-22,150,44)
  bolt(-60,293,8)
  bolt(5,308,7)
  const skirt='M-215 408L-160 372L-77 392L-22 409L55 384L134 362L188 351L283 408L271 465L113 509L28 524L-148 473L-198 458Z'
  bevel(skirt,metal(-202,233,152),9)
  paint('M-169 404L-137 386L-43 412L-11 486L-137 457Z',plate(-166,-22),null)
  paint('M-20 417L133 378L207 389L251 415L60 481L-1 490Z',plate(-10,221,148),null)
  seam('M-185 455L-100 457L-5 504L131 480L243 441',3)
  seam('M-49 415L-26 471M92 390L121 467')
  bolt(-102,430,7);bolt(101,423,8);bolt(205,420,6)
}
function kneeFront(){
  const p='M-169 -43L-128 -66L-91 -116L80 -116L121 -68L167 -48L139 -8L26 102L-9 112L-35 103L-147 -1Z'
  at(0,14,()=>paint(p,'#221f1f'))
  bevel(p,metal(-186,130,59),8)
  paint('M-125 -51L-74 -101L73 -101L126 -46L9 92L-12 97Z',plate(-146,114,40))
  paint('M-123 -51L-75 -101L70 -101L112 -54L-6 -2Z',
    grad(-131,-92,78,-27,'#7d6551','#fff1d6','#cab69e'),null)
  paint('M-123 -51L-6 -2L-11 96Z',grad(-98,-21,-7,56,'#a18b74','#f6e3cb','#bba287'),null)
  paint('M-6 -2L112 -54L118 -45L-11 96Z',plate(-8,127,127),null)
  wire('M-123 -51L-6 -2L111 -54M-6 -2L-11 94M-76 -100L68 -100',shine,2.8)
  bolt(-60,-84,7.4);bolt(55,-84,7.4)
  distress(p,-162,-108,330,203,173)
}
function kneeSide(){
  axle(0,0,67)
  const p='M64 -54L170 -116L211 -82L237 -9L190 101L140 94L101 21L63 16Z'
  at(-5,12,()=>paint(p,black))
  bevel(p,metal(72,216,43),7)
  paint('M84 -45L164 -98L192 -79L148 -18L91 -9Z',plate(65,205,-38),null)
  paint('M164 -98L206 -76L227 -10L189 85L147 -18Z',grad(180,-81,195,82,'#d8be9d','#a48976','#695443'),null)
  wire('M164 -98L147 -18L211 -71M147 -18L188 82',shine,2)
  bolt(117,-42,9)
  distress(p,62,-112,157,210,106)
}

const scale=1.085, knee=554, axes=[411,998,1806]
const yFor=t=>knee+scale*t
const metric=n=>(Math.round((n+1e-8)*10)/10).toFixed(1)
function centre(x,y){
  ellipse(x,y,12,12,'#fcfbf0',blue,2.6)
  ellipse(x,y,5,5,blue,null)
  for(const s of [-1,1]){
    line(x+s*12,y,x+s*20,y,blue,2)
    line(x,y+s*12,x,y+s*20,blue,2)
  }
}
function pin(x,y){
  ellipse(x,y,7.2,7.2,blue,'#f6f5ea',2.1)
}
function deltaMark(row,direction){
  const s=direction===0?-1:1
  const x0=axes[1]+row.B.z[direction]*scale,x1=axes[1]+row.SC2.z[direction]*scale
  const y=yFor(row.axialDistance)
  const value=metric(abs(row.B.z[direction]-row.SC2.z[direction]))
  line(x0,y-27,x0,y+19,'#fff4d9',5)
  line(x0,y-27,x0,y+19,ochre,3)
  line(x0,y,x1,y,shine,6)
  line(x0,y,x1,y,ochre,3)
  paint(poly([[x1-6*s,y],[x1-22*s,y-8],[x1-22*s,y+8]]),ochre,null)
  const x=(x0+x1)/2
  rect(x-65,y-52,130,38,'#fffaf0f5')
  num('+'+value,x,y-33,26,'#9c461a','center',700)
}
function stationMarks(view,cx){
  const profile=view==='side',rev=view==='back'
  for(const row of stops){
    let [l,r]=profile?row.SC2.z:row.SC2.x
    if(rev)[l,r]=[-r,-l]
    const a=cx+l*scale,b=cx+r*scale,y=yFor(row.axialDistance)
    const from=profile?649:rev?1528:134
    const to=profile?1378:rev?2094:656
    line(from,y,a-5,y,'#849ca8',1.7,[6,5])
    line(b+5,y,to,y,'#849ca8',1.7,[6,5])
    if(view==='front')num(row.percent+'%',124,y,25,blue,'right',600)
    if(profile&&row.percent===50)deltaMark(row,0)
    if(profile&&row.percent===70)deltaMark(row,1)
    pin(a,y);pin(b,y)
  }
  centre(cx,knee);centre(cx,yFor(ankle))
}
function layout(){
  rect(0,0,W,H,paper)
  rect(78,63,12,115,blue)
  text('B2  小腿甲结构提案',120,99,60,ink,'left',700)
  text('中段向后扩，下缘向前包住踝甲。沿用 12 B 的膝甲、关节中心和战靴。',120,172,32,muted)
  num('MARINE   /   B2',2918,91,35,blue,'right',700)
  text('右腿  ·  待制作人确认',2918,161,31,ochre,'right',600)
  line(80,225,2920,225,ink,3)
  line(2138,265,2138,1570,rule,1.8)
  for(const [i,name] of ['正面','外侧  ·  脚尖向右','背面'].entries()){
    text(name,axes[i],278,33,ink,'center',700)
  }
  for(const t of [0,ankle])line(86,yFor(t),2094,yFor(t),'#91a5ad',1.4,[9,7])
  text('膝心',86,knee-25,25,muted)
  text('踝心',86,yFor(ankle)-25,25,muted)
  for(const [i,view] of ['front','side','back'].entries()){
    at(axes[i],knee,()=>{
      hinge()
      gasket()
      if(view==='side'){
        sideBoot()
        shell(view)
        kneeSide()
      }else{
        boot(view==='front')
        at(0,0,()=>shell(view),view==='back'?-1:1,1)
        if(view==='front')kneeFront()
        else{
          bevel('M-132 -29L-93 -63L90 -63L132 -28L124 28L93 41L-94 41L-124 29Z',
                graphite(-120,121),4)
          for(let y of [-42,-23,-4,15])wire('M-86 '+y+'Q0 '+(y+15)+' 86 '+y,'#746e65',4)
          bolt(-107,-7,10);bolt(107,-7,10)
        }
      }
    },scale)
    stationMarks(view,axes[i])
  }
  line(80,1509,2092,1509,rule,1.8)
  centre(104,1556)
  text('关节中心',143,1556,27,muted)
  pin(346,1556)
  text('原模截面端点',372,1556,27,muted)
  line(639,1556,681,1556,ochre,3)
  paint('M680 1548L694 1556L680 1564Z',ochre,null)
  text('相对 12 B 的外扩量',712,1556,27,muted)
  for(let i=0;i<4;i++)rect(1552+i*100*scale,1546,100*scale,15,i%2?'#96aab3':ink)
  num('400 mm',2078,1556,23,ink,'right',600)
}
function table(){
  const left=2191,rightEdge=2920
  text('五道控制截面',left,284,38,ink,'left',700)
  num('mm',rightEdge,285,30,blue,'right',600)
  text('从膝心向踝心量，轴长 '+metric(ankle)+' mm。',left,348,28,muted)
  text('每侧单独从轴心量，含凸台和紧固件。',left,398,28,muted)
  const cols=[2241,2352,2486,2610,2742,2864]
  rect(left-8,450,745,68,ink)
  for(const [i,t] of ['层位','距膝','外侧','内侧','向后','向前'].entries()){
    text(t,cols[i],484,27,'#f5f7f6','center',600)
  }
  for(const [i,row] of stops.entries()){
    const y=556+74*i,values=[row.percent+'%',metric(row.axialDistance),...row.SC2.x.map(n=>metric(abs(n))),...row.SC2.z.map(n=>metric(abs(n)))]
    if(i%2===0)rect(left-8,y-37,745,74,'#fafbf8')
    for(const [j,t] of values.entries()){
      const hot=(row.percent===50&&j===4)||(row.percent===70&&j===5)
      num(t,cols[j],y,28,hot?ochre:j===0?blue:ink,'center',hot||j===0?700:500)
    }
    line(left-8,y+37,rightEdge+8,y+37,rule,1.4)
  }
  for(let i of [1,3]){
    const x=.5*(cols[i]+cols[i+1]);line(x,518,x,889,'#cbd5d7',1.5)
  }
  text('两处优先改形',left,960,38,ink,'left',700)
  text('距轴心的前后尺寸',rightEdge,966,25,muted,'right')
  for(let i of [0,1]){
    const row=stops.find(r=>r.percent===(i?70:50))
    const y=1032+i*226
    const a=abs(row.B.z[i]),b=abs(row.SC2.z[i]),delta=b-a
    text(i?'70%   前缘接踝甲':'50%   后缘加厚',left,y,31,ink,'left',700)
    num('+'+metric(delta)+' mm',rightEdge,y,32,ochre,'right',700)
    for(const [k,name,value,color] of [[0,'12 B',a,'#758790'],[1,'B2',b,blue]]){
      const cy=y+60+k*53
      num(name,left,cy,26,color,'left',600)
      rect(left+91,cy-10,489,20,'#dce3e2')
      rect(left+91,cy-10,489*value/304,20,color)
      if(k)rect(left+91+489*a/304,cy-10,489*delta/304,20,ochre)
      num(metric(value),rightEdge,cy,29,color,'right',600)
    }
    line(left-8,y+164,rightEdge+8,y+164,rule,1.6)
  }
  text('80% 仅校核装配',left,1486,30,ink,'left',700)
  text('此处已切到靴件，不能用来限定胫甲外廓。',left,1540,28,muted)
}
function footnotes(){
  line(80,1615,2920,1615,ink,3)
  const columns=[
    [79,'尺寸依据','SC2 右腿待机第 1.30 秒的网格截面。','表中数字拟作 B2 外缘目标，保留至 0.1 mm。'],
    [1066,'截面之间','相邻蓝点先用直线连接，再试小倒角。','前横槽、侧颊、后盖散热口和折面均为设计提案。'],
    [2077,'连接与活动','膝踝轴按竖直方向展开，靴子只示意连接。','接缝、壁厚和弯腿间隙留待单件试装。']
  ]
  for(const [x,title,t1,t2] of columns){
    text(title,x,1686,32,ink,'left',700)
    text(t1,x,1750,28,muted)
    text(t2,x,1801,28,muted)
  }
}
g.lineJoin='round';g.lineCap='round'
layout()
table()
footnotes()
await writeFile(new URL('docs/units/marine/Marine-12-B2-Greave.png',root),canvas.toBuffer('image/png'))
