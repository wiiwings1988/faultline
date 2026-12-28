// Artwork coordinates on each 2172 x 724 master. A pixel on either axis
// has the same size. The only variable spans are cuts between fixed fittings.
import {fantasyFrames} from './fantasy.mjs'

export const atlasWidth = 2172
export const atlasHeight = 724
export const dies = {
  ...fantasyFrames,
  zerg: {
    header: [44,125,804,1040,30,65,108,154], rail: [357,686], gauge:.42,
    deck: [52,2125,162,697], pitch:.615, insert:[708,1026],
    joins:[[552,1690],[718,1723]],
    radar:[86,333,387,638], unit:[422,607], squad:[638,1102],
    radio:[1140,329,1305,635], skills:[1345,359,1773,630], orders:[1800,2091],
  },
  protoss: {
    header: [26,183,848,1037,30,63,123,149], rail:[270,730], gauge:.39,
    deck: [28,2142,171,702], pitch:.605, insert:[643,886],
    joins:[[538,1764],[725,1725]],
    radar:[63,329,353,617], unit:[402,587], squad:[607,1080],
    radio:[1116,307,1302,580], skills:[1338,351,1800,619], orders:[1821,2116],
  },
  terran: {
    header: [55,140,970,1049,43,102,170,207], rail:[380,640], gauge:.33,
    deck: [62,2126,252,690], pitch:.715, insert:[675,970],
    joins:[[534,1755],[670,1752]],
    radar:[87,342,343,606], unit:[416,563], squad:[602,1117],
    radio:[1164,360,1335,611], skills:[1379,382,1777,610], orders:[1827,2092],
  },
}

export function headerLayout(race,screenW) {
  const {header:[l,a,b,r,t,c,d],rail,gauge:nominal}=dies[race]
  const port=Math.min(342,Math.max(284,screenW*.21),screenW*.36)
  const bank=Math.min(528,Math.max(386,screenW*.325),screenW*.63)
  const caps=rail[0]-l+r-rail[1]
  const gauge=Math.min(nominal,port/(caps+4),bank/(caps+4))
  return {
    port,bank,gauge,outer:(a-l)*gauge,inner:(r-b)*gauge,
    mid:((c+d)/2-t)*gauge-1,clearance:(d-c)*gauge,
  }
}

export function instruments(race) {
  const {deck:[l,r,,bottom],pitch,radar,radio,skills,orders,unit,squad}=dies[race]
  const y0=234-bottom*pitch
  const inset=([x,t,right,b],anchor)=>({
    l:x,t,r:right,b,x:(x-anchor)*pitch,y:y0+t*pitch,
    width:(right-x)*pitch,height:(b-t)*pitch,
  })
  const left=([a,b])=>((a+b)/2-l)*pitch
  const right=(a,b)=>(r-(a+b)/2)*pitch
  return {
    y0,radar:inset(radar,l), radio:inset(radio,r),
    unit:left(unit),selection:(squad[0]-l)*pitch+6, selectionEnd:(r-squad[1])*pitch+6,
    skills:right(skills[0],skills[2]), orders:right(...orders),
    top:y0+skills[1]*pitch,cutoff:y0+skills[3]*pitch,
  }
}

// Return [source start, source end, destination start, destination end].
// A narrow well loses material only inside its plain central strip. Wider
// wells add mirrored returns, so adjacent UVs meet without a visible cut.
// Hard corners, lamps, crystals and shoulders never scale with the viewport.
export function fitRail(left,right,start,end,pitch,[lo,hi]) {
  const runs=[]
  let cursor=start
  function put(a,b) {
    if (Math.abs(a-b)<1e-6) return
    const next=cursor+Math.abs(b-a)*pitch
    runs.push([a,b,cursor,next])
    cursor=next
  }
  const extra=(end-start)/pitch-(right-left)
  // A fixed panel round-tripped through fractional CSS pixels must remain
  // one piece. Avoid inserting a cut through its minimap for roundoff alone.
  if (Math.abs(extra)<1e-6) return [[left,right,start,end]]
  if (extra<0) {
    const cut=(lo+hi+extra)/2
    if (cut<lo-1e-5) throw Error('HUD aperture has no room for its two end pieces')
    put(left,cut)
    put(cut-extra,right)
  } else {
    const pairs=Math.ceil(extra/(2*(hi-lo)))
    put(left,hi)
    for(let i=0;i<pairs;i++) {
      const turn=hi-extra/(2*pairs)
      put(hi,turn)
      put(turn,hi)
    }
    put(hi,right)
  }
  return runs
}
