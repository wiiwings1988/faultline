// A cut describes the next rigid donor: [join x, source offset, half
// feather, source, direction]. 'v' is the V20 plate, 'm' the uncut master.
// Horizontal coordinates are always atlas texels, never screen pixels.
import {createCanvas,loadImage} from '@napi-rs/canvas'
import {ease,mix} from './rail.mjs'
import {readFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'

export {clamp,ease,mix} from './rail.mjs'
export const W=2172
export const root=new URL('../../../../assets/hud/',import.meta.url)
export const sourceDir=new URL('../20/',import.meta.url)
export const meta20=JSON.parse(await readFile(new URL('four-holes.json',sourceDir)))
export const dark=(p)=> (p>>>24)>200 && (p&0xf0f0f0)===0

export async function decode(url,h,dy=0) {
  const img=await loadImage(fileURLToPath(url))
  if(img.width!==W || img.height+dy!==h)throw Error('Invalid plate '+url)
  const ctx=createCanvas(W,h).getContext('2d')
  ctx.drawImage(img,0,dy)
  return new Uint32Array(ctx.getImageData(0,0,W,h).data.buffer)
}
export async function sources(race) {
  const die=meta20[race], skin=die.radarRail.asset, fantasy=race.startsWith('wc_')
  const h=fantasy?852:724
  const v=await decode(new URL('20/'+skin+'.webp',root),h)
  const field=await readFile(new URL('20/'+skin+'.bin',root))
  const m=await decode(new URL('masters/'+(race==='zerg'?'zerg-brood':race)+'.png',sourceDir),h,h-724)
  // Use the already separated tips of the tall crests and both fixed ends.
  // No portion of the upper resource or menu ribbon can enter the deck.
  const floor=fantasy?200:race==='terran'?224:158
  for(let y=floor;y<h;y++) for(let x=0;x<W;x++) {
    const i=y*W+x
    if(fantasy && y<300 && !(race==='wc_orc' && x>365 && x<475 && y>284)){
      m[i]=x>=1070 && x<1330 ? v[i+die.portraitShiftDx] : x<310 ? v[i] : x>1920 && race==='wc_undead' ? v[i-13*W] : x>1920 ? v[i] : 0
      continue
    }
    const p=m[i],r=p&255,g=p>>>8&255,b=p>>>16&255,ref=Math.max(r,b)
    const alpha=Math.round((p>>>24)*(1-ease((g-ref-8)/202)))
    m[i]=r|(Math.min(g,ref+4)<<8)|(b<<16)|(alpha<<24)
  }
  // Preserve the full animation mask of the biological plate across cuts.
  const sacs=new Uint8Array(W*h)
  if(race==='zerg')for(let y=0;y<h;y++)for(let x=0;x<W;x++)sacs[y*W+x]=field[2*((y>>2)*(W/4)+(x>>2))+1]
  return {race,h,v,m,die,floor,field,sacs,fantasy}
}

// Assemble top, inner moulding and foot with different cuts. Cross-fades
// use premultiplied colour so the silhouette stays clean on bright terrain.
// Follow low-contrast lines through overlapping lips rather than slicing
// across an illuminated vent or the tip of a shell at a fixed row.
function knit(a,b,h) {
  const back=new Int8Array(W*h)
  let best=new Float64Array(h),next=best.slice()
  for(let x=0;x<W;x++){
    for(let j=0;j<h;j++){
      const i=j*W+x,p=a[i],q=b[i]
      let cost=best[j],dir=0
      if(j && best[j-1]+1<cost){cost=best[j-1]+1;dir=-1}
      if(j+1<h && best[j+1]+1<cost){cost=best[j+1]+1;dir=1}
      for(let c=0;c<=24;c+=8)cost+=Math.abs((p>>>c&255)-(q>>>c&255))*(c===24?2:.33)
      next[j]=cost+.2*(j-h/2)**2
      back[x*h+j]=dir
    }
    ;[best,next]=[next,best]
  }
  const path=new Int32Array(W)
  let j=best.indexOf(Math.min(...best))
  for(let x=W-1;x>=0;x--){path[x]=j;j+=back[x*h+j]}
  return path
}

function bands(src,out,recipe,initial){
  for(const [idx,[top,...cuts]] of recipe.entries()){
    const end=recipe[idx+1]?.[0]??src.h
    const overlap=src.fantasy?4:10
    const feather=idx?overlap:0
    const saved=out.pixels.slice((top-feather)*W,(top+feather)*W)
    const weights=out.sacs.slice((top-feather)*W,(top+feather)*W)
    for(let y=top-feather;y<Math.min(end+overlap,src.h);y++){
      const row=y*W
      let n=0,prev=[0,0,0,initial]
      for(let x=0;x<W;x++){
        while(n<cuts.length && x>=cuts[n][0]+cuts[n][2])prev=cuts[n++]
        const next=cuts[n],a=row+x*(prev[4]??1)+prev[1],donor=prev[3]??initial
        let color=src[donor][a],weight=donor==='v'?src.sacs[a]:0
        if(next && x>=next[0]-next[2]){
          const b=row+x*(next[4]??1)+next[1],donor2=next[3]??initial
          const k=ease((x-next[0]+next[2]+.5)/(2*next[2]))
          color=mix(color,src[donor2][b],k)
          weight=weight*(1-k)+(donor2==='v'?src.sacs[b]*k:0)
        }
        out.pixels[row+x]=color
        out.sacs[row+x]=weight
      }
    }
    if(feather){
      const stripe=out.pixels.subarray((top-feather)*W,(top+feather)*W)
      const path=knit(saved,stripe,2*feather)
      for(let y=0;y<2*feather;y++)for(let x=0;x<W;x++) {
        const i=y*W+x
        const k=ease((y+.5-path[x])/4+.5)
        stripe[i]=mix(saved[i],stripe[i],k)
        const p=(top-feather)*W+i
        out.sacs[p]=weights[i]*(1-k)+out.sacs[p]*k
      }
    }
  }
}

// Four-hole decks retain the entire crest assembly and translate it east.
// The map rail receives a few extra texels on the inspector side.
const east={
  wc_human:{dx:292,post:24,bands:[
    [200,[685,-70,2],[821,-143,3],[962,-217,2],[1034,-292,2],[1760,0,7]],
    [454,[503,156,12],[681,0,22],[830,1659,0,'m',-1],[984,-292,16],[1901,0,18]],
    [772,[769,-292,29],[1885,0,22]],
  ]},
  wc_orc:{dx:274,post:18,bands:[
    [200,[693,75,9,'v'],[965,-274,15],[1705,0,3]],
    [438,[693,75,9,'v'],[965,-274,15],[1704,0,7],[1775,-58,6],[1846,0,6]],
    [456,[512,169,16],[699,0,23],[827,1653,0,'m',-1],[956,-274,12],[1926,0,28]],
    [759,[875,1749,0,'m',-1],[1012,-274,16],[1921,0,27]],
  ]},
  wc_nightelf:{dx:294,post:19,bands:[
    [200,[667,1333,0,'m',-1],[817,-294,16],[1772,0,19]],
    [458,[506,210,21],[682,0,21],[825,1649,0,'m',-1],[970,-294,13],[1945,0,27]],
    [760,[872,1743,0,'m',-1],[1019,-294,14],[1822,0,28]],
  ]},
  wc_undead:{dx:245,post:16,bands:[
    [200,[751,1501,0,'m',-1],[873,-245,9],[1753,0,16]],
    [460,[495,223,16],[702,0,18],[827,1653,0,'m',-1],[949,-245,15],[1912,0,25]],
    [762,[705,1409,0,'m',-1],[828,-245,12],[1888,0,20]],
  ]},
}

function eastPortrait(src,out) {
  const {race,v,m,die}=src,rec=east[race]
  bands(src,out,rec.bands,'m')
  if(race==='wc_orc'){
    // The splintered tip runs behind the loose cloth, not through it.
    for(let x=1652;x<=1710;x++)for(let y=389;y<428;y++){
      const i=y*W+x
      if((m[i]>>>24)>0)out.pixels[i]=mix(m[i],out.pixels[i],(out.pixels[i]>>>24)/255)
    }
  }
  // A narrow mirrored return joins the two sides of the map post.
  for(let y=443;y<778;y++){
    const gain=ease((y-443)/30)*ease((778-y)/28)
    for(let x=378;x<494;x++){
      const i=y*W+x,shift=Math.min(2*(x-378),rec.post)
      out.pixels[i]=mix(out.pixels[i],m[i-shift],gain*ease((494-x)/29))
    }
  }
  // Reuse the decorated sockets and the unlit crypt post, including
  // their backing. Fade only along the outside of the fixed strip.
  const [l,t,r]=die.radarRail.slots.ping,b=die.radarRail.slots.allies[3]
  for(let y=t-13;y<b+13;y++)for(let x=l-11;x<r+10;x++){
    const i=y*W+x
    const t0=ease(Math.min(y-t+13,b+13-y,x-l+11,r+10-x)/8)
    out.pixels[i]=mix(out.pixels[i],v[i],t0)
  }
  out.dx=rec.dx
}

// On five-hole sci-fi decks the instrument crown comes from V20. Both
// free-standing separators are native parts from the six-window master.
const west={
  terran:{dx:-737,bands:[
    [224,[393,1052,6],[742,2070,2,'v',-1],[1224,-379,0],[1798,0,3]],
    [355,[396,1052,3],[813,160,32],[1050,-308,29],[1461,-974,9,'m'],[1640,42,14,'m'],[1890,0,22]],
    [631,[392,1052,6],[853,-145,12],[1128,-92,23],[1413,-100,15],[1687,42,17,'m'],[1886,0,23]],
  ]},
  protoss:{dx:-670,bands:[
    [163,[373,974,13],[807,-199,27],[1270,2340,0,'v',-1],[1587,0,36,'m'],[1910,0,15]],
    [339,[405,974,5],[879,-140,23],[1224,-383,34],[1386,-873,13,'m'],[1580,123,22,'m'],[1805,0,21]],
    [622,[375,974,39],[791,670,29,'m'],[1058,-541,22],[1350,-281,23],[1678,0,31]],
  ]},
  zerg:{dx:-671,bands:[
    [158,[408,971,10],[718,671,16,'m'],[853,-175,21],[1474,52,20,'m'],[1641,0,15]],
    [347,[436,971,5],[822,-239,14],[1156,-293,23],[1330,-818,18,'m'],[1566,90,18,'m'],[1825,0,26]],
    [641,[432,971,12],[855,-138,28],[1152,-284,23],[1352,-387,26],[1726,0,23]],
  ]},
}
function westPortrait(src,out) {
  const {race,die,v}=src,rec=west[race]
  bands(src,out,rec.bands,'v')
  if(race==='terran'){
    // Close the two ends of the exposed conduit on matching steel ribs.
    for(let y=280;y<355;y++)for(let x=731;x<817;x++){
      const p=y*W+x
      out.pixels[p]=mix(out.pixels[p],v[p-188],ease((x-731)/8)*ease((817-x)/32))
    }
  }
  // The outer tips of the original blades overlap the shifted crown.
  if(race==='zerg' || race==='protoss'){
    const organic=race==='zerg'
    for(let y=180;y<328;y++) for(let x=305;x<(organic ? 523:438);x++){
      const i=y*W+x
      const opacity=(v[i]>>>24)/255
      if(organic)out.pixels[i]=mix(out.pixels[i],v[i],opacity*ease((328-y)/45)*ease((520-x)/42))
      else if(y<310)out.pixels[i]=mix(v[i],v[i+974],ease((x-296)/120)*ease((336-y)/28))
    }
  }
  if(race==='zerg'){
    // Align the entire upper horn with the shifted divider. Ease the
    // extra length out along the uninterrupted upper carapace, keeping
    // the right-hand post and the command well rigid.
    for(let y=167;y<373;y++)for(let x=1430;x<2100;x++){
      const p=y*W+x
      const dx=90*ease((2092-x)/380)
      const q=p+Math.floor(dx)
      const k=ease((x-1456-40*ease((318-y)/46))/5)*ease((373-y)/16)
      out.pixels[p]=mix(out.pixels[p],mix(src.m[q],src.m[q+1],dx%1),k)
      out.sacs[p]=out.sacs[p]*(1-k)+(x>1640 ? src.sacs[q] : 0)*k
    }
    // Keep the little amber gland below the rail in front of the portrait lip.
    for(let y=575;y<694;y++)for(let x=376;x<480;x++){
      const p=y*W+x,boundary=424+36*ease((y-580)/57)
      const k=ease((boundary-x)/16)*ease((y-575)/23)*ease((694-y)/15)
      out.pixels[p]=mix(out.pixels[p],v[p],k)
      out.sacs[p]=out.sacs[p]*(1-k)+src.sacs[p]*k
    }
  }
  // Resolve the crest behind the three fixed, fully usable control seats.
  for(const [l,t,r,b] of Object.values(die.radarRail.slots)) {
    for(let y=t-6;y<b+6;y++)for(let x=l-6;x<r+6;x++){
      const i=y*W+x
      out.pixels[i]=mix(out.pixels[i],v[i],ease(Math.min(y-t+6,b+6-y,x-l+6,r+6-x)/4))
    }
  }
  out.dx=rec.dx
}

export function assemble(src,rules) {
  const out={pixels:src.v.slice(),sacs:src.sacs.slice(),dx:src.die.portraitShiftDx}
  if(rules==='warcraft' && !src.fantasy)westPortrait(src,out)
  if(rules==='starcraft' && src.fantasy)eastPortrait(src,out)
  return out
}
