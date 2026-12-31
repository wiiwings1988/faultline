// X coordinates below are measured on the assembled plates, before the
// centre is opened. Neither the six-window masters nor V20 is modified.
// The courses start/end on the mortar, bone shaft, cable or undecorated
// shoulder. Top and foot need not change material at the same column.
import {W,ease,mix} from './artwork.mjs'
import {bandColumns,paintColumn} from './rail.mjs'

const sc='starcraft',wc='warcraft'
// A strip selects one intact donor by x and width. The last "blend"
// columns overlap its head when baking a repeating substrate.
const strip=(x,w,blend=0,die=sc)=>({x,w,blend,die})
const row=(y,end,left,right,edge,ground,...ornaments)=>
  ({y,h:end-y,limits:[left,right],edge,ground,ornaments})
const repeat=(step,fade,...frames)=>({kind:'repeat',step,fade,frames})
const course=(step,fade,...frames)=>({kind:'course',step,fade,frames})
const focal=(fade,frame)=>({kind:'centre',step:0,fade,frames:[frame]})

// Chitin uses a forward-only sequence of different interlocking plates.
// The centre shield is a separate, single foreground layer.
function chain(...pieces){
  const sections=pieces.map(([l,r])=>({x:l,w:r-l,blend:26}))
  return {w:sections.reduce((a,v)=>a+v.w-v.blend,0),blend:0,sections}
}

const recipes={
  terran:[
    row(316,388,[796,1190],[872,1320],15,strip(834,147,17),
      repeat(362,9,strip(668,105))),
    row(604,696,[769,1135],[877,1315],15,strip(771,45,11),
      repeat(336,14,strip(825,189),strip(1030,242))),
  ],
  protoss:[
    row(272,356,[653,1014],[828,1303],32,{w:608,blend:0,sweep:1},
      focal(38,strip(683,340))),
    row(608,704,[786,1188],[941,1348],34,{w:704,blend:0,sweep:-1},
      focal(36,strip(882,296))),
  ],
  zerg:[
    row(244,368,[674,972],[847,1148],10,chain([530,683],[1116,1345],[553,706],[1115,1265]),
      focal(9,{...strip(689,258),over:true})),
    row(620,704,[665,1062],[861,1263],17,chain([977,1181],[1147,1340],[564,725]),
      focal(24,strip(702,315))),
  ],
  wc_human:[
    row(408,484,[681,1105],[848,1263],7,
      [strip(676,14,4),strip(630,349,21),443],
      course(66,4,strip(688,56),strip(896,56),strip(757,56),strip(830,56))),
    row(744,828,[691,1118],[855,1276],16,strip(592,314,22)),
  ],
  wc_orc:[
    row(388,484,[676,989],[780,1083],18,strip(851,134,26),
      repeat(592,22,strip(717,176),strip(1132,154,0,wc))),
    row(736,828,[760,1140],[827,1294],22,strip(763,137,27),
      repeat(426,19,strip(934,143),strip(807,212))),
  ],
  wc_nightelf:[
    row(352,484,[663,950],[962,1304],20,strip(650,321,33),
      repeat(864,18,{...strip(1037,212),sprig:true})),
    row(740,828,[676,1136],[763,1248],22,strip(760,303,37),
      repeat(603,32,strip(552,177))),
  ],
  wc_undead:[
    row(384,484,[693,1026],[883,1268],12,strip(1316,32,11,wc),
      course(61,6,strip(937,50,0,wc),strip(1053,48,0,wc),
        strip(999,50,0,wc),strip(1219,48,0,wc))),
    row(732,824,[589,1011],[897,1293],14,strip(691,29,8),
      course(62,6,strip(590,52),strip(921,50,0,wc),strip(768,52),strip(1088,48,0,wc))),
  ],
}

const aligned=n=>Math.ceil(n/4)*4

// Pack both complete courses and their detachable reliefs at original
// resolution. Gutters are unnecessary because sampling clamps per frame.
export function material(race,donors) {
  const specs=recipes[race]
  const width=aligned(Math.max(...specs.map(s=>{
    const base=Array.isArray(s.ground)?s.ground[1]:s.ground
    return aligned(base.w)+s.ornaments.flatMap(o=>o.frames).reduce((n,f)=>n+aligned(f.w),0)
  })))
  const height=specs.reduce((n,r)=>n+r.h,0)
  const pixels=new Uint32Array(width*height),sacs=new Uint8Array(width*height)
  let rowY=0
  // Sweep the gold and ivory profiles along one shallow, periodic curve.
  // Lighting is taken from different points of the existing blade.
  function blade(swatch,x,y){
    const top=swatch.sweep===1, u=x*2*Math.PI/swatch.w
    const pulse=.5-.5*Math.cos(u*2)
    const bend=(.65*Math.sin(u)+.35*Math.sin(3*u))*6
    const dy=bend*ease((top?349-y:y-623)/30)
    const tx=top ? 1002+18*Math.sin(u) : 869+9*Math.sin(2*u)
    const p=(Math.floor(y+dy))*W+Math.floor(tx),v=donors[sc].pixels
    const row=i=>mix(v[i],v[i+1],tx%1)
    const color=mix(row(p),row(p+W),(y+dy)%1)
    const sheen=.79+.17*pulse+.28*Math.pow(.5+.5*Math.cos(u*3+(top?y:-y)*.026),9)
    let result=color&0xff000000
    for(let c=0;c<24;c+=8)result|=Math.min(255,Math.round((color>>>c&255)*sheen))<<c
    return [result,0]
  }
  const bands=specs.map((spec,index)=>{
    const {y,h,edge,ground}=spec
    let cursor=0
    const upper=index===0,face=upper?354:632
    const limits=new Map()
    function chitin(x,j,sy){
      const {pixels,sacs}=donors[sc]
      if(!limits.has(x)){
        let edge=upper?236:701
        while((pixels[edge*W+x]>>>24)<128 && Math.abs(edge-face)>2)edge+=upper?1:-1
        limits.set(x,edge)
      }
      // Match shell depth at overlaps without squeezing the large crest.
      const target=upper?297-8*Math.sin(sy)-2*Math.cos(2.5*sy):691+2*Math.sin(sy)
      const dy=(limits.get(x)-target)*ease((y+j-face)/(target-face))
      const k=Math.floor(dy),p=(y+j+k)*W+x
      return [mix(pixels[p],pixels[p+W],dy-k),sacs[p]]
    }
    function sample(swatch,x,j){
      if(swatch.sweep)return blade(swatch,x,y+j)
      if(swatch.sections){
        let i=0,at=x
        const ring=swatch.sections
        while(at>=ring[i].w-ring[i].blend){at-=ring[i].w-ring[i].blend;i++}
        const part=ring[i],prev=ring[(i+ring.length-1)%ring.length]
        const u=4*Math.PI*x/swatch.w
        const [color,soft]=chitin(part.x+at,j,u)
        if(at>=part.blend)return [color,soft]
        const [base,weight]=chitin(prev.x+prev.w-prev.blend+at,j,u)
        const gain=ease((at+.5)/part.blend)
        return [mix(base,color,gain),weight*(1-gain)+soft*gain]
      }
      const {die,x:s,w,blend}=swatch
      const a=donors[die], k=x%(w-blend), i=(y+j)*W+s+k
      if(k>=blend)return [a.pixels[i],a.sacs[i]]
      const t=ease((k+.5)/blend),p=i+w-blend
      return [mix(a.pixels[p],a.pixels[i],t),a.sacs[p]*(1-t)+a.sacs[i]*t]
    }
    function capture(frame){
      const layered=Array.isArray(frame),stripe=layered?frame[1]:frame
      const w=stripe.w-stripe.blend
      if(cursor+w>width)throw Error('Rail atlas overflow '+race)
      for(let j=0;j<h;j++)for(let i=0;i<w;i++){
        const k=(rowY+j)*width+cursor+i
        let [color,soft]=sample(stripe,i,j)
        if(layered && y+j<frame[2]+4){
          const [course,tissue]=sample(frame[0],i,j)
          const fade=ease((y+j-frame[2]+4)/8)
          color=mix(course,color,fade)
          soft=tissue*(1-fade)+soft*fade
        }
        if(frame.sprig){
          // Keep the full spray, but remove the piece of vine beneath
          // it. The leaf and flower tips lift free of the moving grain.
          color=donors[sc].pixels[(y+j-5)*W+frame.x+i]
          const cx=frame.x+i,cy=y+j-5
          const bottom=424+13*Math.exp(-(((cx-1128)/24)**2))-9*ease((cx-1189)/34)
          const alpha=ease((bottom-cy)/10)*ease((cx-1070)/16)*ease((1248-cx)/12)
          color=(color&0xffffff)|(Math.round((color>>>24)*alpha)<<24)
        }
        pixels[k]=color;sacs[k]=soft
      }
      const box=[cursor,rowY,w]
      cursor+=aligned(w)
      return box
    }
    const base=capture(ground)
    const ornaments=spec.ornaments.map(({kind,step,fade,frames})=>({kind,step,fade,over:!!(frames[0].sprig||frames[0].over),frames:frames.map(capture)}))
    rowY+=h
    return {upper,y,h,edge,join:race==='wc_nightelf'?76:race==='protoss'?48:edge,base,ornaments}
  })
  return {pixels,sacs,width,height,bands,race}
}

export function railCut(race,rules) {
  return Math.min(...recipes[race].map(b=>b.limits[rules===wc?1:0][1]))-60
}

export function mount(die,out,mat,rules,gain=0) {
  const bands=mat.bands.map((band,i)=>{
    const [lo,hi]=recipes[mat.race][i].limits[rules===wc?1:0]
    return {...band,lo,hi:hi+gain}
  })
  const [lo,hi]=[Math.min(...bands.map(b=>b.lo)),Math.max(...bands.map(b=>b.hi))]
  die.insert=[lo,hi]
  die.rail={asset:'rails/'+mat.race,width:mat.width,height:mat.height,bands}
  // The full normal-width plate is also the static fallback. Outside
  // each join it contains the permanent shoulder, feathered to phase 0.
  for(const b of bands){
    const plan=bandColumns(b,0)
    const colors=new Uint32Array(b.h),weights=new Uint8Array(b.h)
    for(let x=b.lo-b.edge;x<b.hi+b.edge;x++){
      const outside=x<b.lo||x>=b.hi
      const fade=outside?ease((b.edge+Math.min(x-b.lo,b.hi-1-x)+.5)/b.edge):1
      const offset=b.y*W+x
      paintColumn(plan,mat,x+.5,(j,color,weight)=>{
        if(outside){colors[j]=color;weights[j]=weight}
        else {out.pixels[offset+j*W]=color;out.sacs[offset+j*W]=weight}
      })
      if(outside)alignShoulder(out,offset,colors,weights,fade,b.upper)
    }
  }
}

// Register the outer edges of both materials before blending. A straight
// cross-fade between silhouettes leaves translucent steps on the edge.
function alignShoulder(out,offset,paint,weights,t,upper){
  const n=paint.length,old=new Uint32Array(n)
  for(let i=0;i<n;i++)old[i]=out.pixels[offset+i*W]
  const edge=a=>upper?a.findIndex(p=>p>>>24>127):a.findLastIndex(p=>p>>>24>127)
  const delta=edge(paint)-edge(old)
  function read(a,y){
    if(y<0||y>n-1)return 0
    const i=Math.floor(y)
    return mix(a[i],a[i+1],y-i)
  }
  for(let i=0;i<n;i++){
    const d=delta*ease(((upper?n-i:i)-10)/32)
    const p=offset+i*W
    out.pixels[p]=mix(read(old,i-d*t),read(paint,i+d*(1-t)),t)
    out.sacs[p]=out.sacs[p]*(1-t)+weights[i]*t
  }
}
