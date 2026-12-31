// Artwork recipes on the keyed, separated plates. Coordinates are source
// pixels, half-open. The six-window masters stay available as source art.
// Across each band a join is [destination X, source offset, search radius].
// An optional -1 reads the donor backwards (offset - x). The fifth
// coordinate is the half-feather in texels. Non-aligned decorations and
// the inner lip use separate cuts. Never stretch a donor.
// P selects the portrait translation. The portraitSrc interval is the
// common rigid span in all bands (before applying dx), not a viewport clip.
// WC shoulders are [row, map/crest boundary] in the separated atlas.
// Lintels are [upward shift, first post centre, last post centre or edge].
// The art recipe owns its pitches so it can regenerate the JSON even when
// the runtime is being migrated to read it.
const P=Symbol('portrait')
export const plates = {
  terran: {
    pitch:0.715, dx:315, portraitSrc:[1020,1424], insert:[696,1064], commandsInsert:[1820,1928],
    bands:[
      [224,[873,-155,57],[1052,P,55],[1870,0,31]],
      [355,[500,210,23],[716,0,30],[875,-155,39],[1060,P,50],[2074,0,3,1,14]],
      [631,[867,P,42],[1828,0,52]],
    ],
  },
  protoss: {
    pitch:0.605, dx:304, portraitSrc:[930,1415], insert:[698,1032], commandsInsert:[1816,1906],
    bands:[
      [163,[850,1699,0,-1],[1002,P,0],[1872,0,53]],
      [337,[516,944,17,1,21],[717,0,28,1,23],[852,1703,0,-1],[1004,P,0],[1915,0,32,1,28]],
      [550,[521,991,16,1,14],[693,0,24,1,15],[906,1811,0,-1],[1058,P,0],[1922,0,18,1,26]],
      [635,[901,1801,0,-1],[1053,P,0],[1922,0,18,1,26]],
    ],
  },
  zerg: {
    pitch:0.615, dx:300, portraitSrc:[1008,1392], insert:[644,974], commandsInsert:[1700,1750],
    bands:[
      [158,[548,842,22],[813,2467,0,-1],[1017,P,25],[1715,0,19]],
      [347,[492,953,25],[764,2480,0,-1],[1056,P,31],[1939,0,57]],
      [640,[734,715,23],[857,2428,0,-1],[1041,P,26],[1774,0,45]],
    ],
  },
  wc_human: {
    pitch:0.603, dx:-684, portraitSrc:[1083,1465], insert:[857,1160], commandsInsert:[1717,1790],
    lintel:[4,1422,1651],
    // Pass behind the west battlement, then follow the blue shield's gold piping.
    shoulder:[[200,354],[382,354],[419,351],[439,362],[457,371],[476,386],[511,397],
      [623,396],[681,385],[701,373],[717,380],[738,381],[762,357],[781,347],[821,349]],
    bands:[
      [200,[500,P,0],[983,-379,3],[1258,-655,4],[1467,134,3],[1599,0,3]],
      [454,[500,P,0],[941,-230,24,1,17],[1141,2832,22,-1,28],[1366,-835,6,1,15],[1525,159,35],[1703,-166,5,1,14],[1877,0,10,1,15]],
      [772,[500,P,0],[916,-246,22],[1111,2737,22,-1],[1283,-609,13],[1510,135,24],[1673,0,17]],
    ],
  },
  wc_orc: {
    pitch:0.608, dx:-692, portraitSrc:[1080,1416], insert:[780,1080], commandsInsert:[1718,1792],
    lintel:[6,1413,1659],
    // Replace the second horn at the rope. Keep the wolf's dangling ivory
    // in front of the joint all the way down to its point.
    shoulder:[[200,347],[370,347],[389,330],[410,315],[424,303],[444,303],[458,323],
      [473,344],[498,356],[515,360],[529,386],[650,386],[694,379],[720,366],[743,340],[813,345]],
    bands:[
      [200,[500,P,0],[760,-102,9],[885,1667,0,-1],[1018,-346,10],[1138,306,10],[1367,-820,5],[1510,61,20],[1583,0,14]],
      [438,[500,P,0],[760,-102,9],[885,1667,0,-1],[1018,-346,10],[1138,306,10],[1367,-820,5],[1510,141,14],[1698,-87,5],[1850,0,6]],
      [457,[500,P,0],[792,-78,16],[942,1805,0,-1],[1146,368,18],[1343,-820,10],[1510,141,19],[1740,-143,16],[1880,0,22]],
      [758,[500,P,0],[920,-178,8],[1041,1903,0,-1],[1137,-720,9,1,21],[1250,-820,8],[1580,-1160,13],[1631,141,6],[1736,-1315,10,1,15],[1847,0,13,1,18]],
    ],
  },
  wc_undead: {
    pitch:0.61, dx:-694, portraitSrc:[1068,1416], insert:[855,1132], commandsInsert:[1726,1796],
    lintel:[13,1415,2172],
    shoulder:[[200,337],[368,337],[383,338],[415,350],[462,365],[532,365],
      [660,365],[689,368],[717,363],[727,356],[734,334],[743,303],[750,282],
      [760,254],[775,217],[791,185],[808,150],[815,135]],
    bands:[
      [200,[500,P,0],[993,2679,0,-1],[1170,360,8],[1337,3033,0,-1],[1517,0,0]],
      [460,[500,P,0],[982,2657,0,-1],[1202,-498,29],[1346,-845,8],[1528,154,26],[1755,-185,19],[1900,0,26]],
      [757,[500,P,0],[882,-213,22],[996,1778,0,-1],[1156,-586,15],[1294,1995,0,-1],[1548,0,10]],
    ],
  },
  wc_nightelf: {
    pitch:0.605, dx:-690, portraitSrc:[1089,1410], insert:[780,1072], commandsInsert:[1714,1805],
    lintel:[6,1420,1650],
    shoulder:[[200,328],[377,328],[409,337],[430,352],[465,376],[523,397],
      [620,394],[668,370],[707,356],[734,357],[756,338],[785,302],[818,303]],
    bands:[
      [200,[500,P,0],[965,2619,0,-1],[1157,304,15],[1350,-664,13],[1590,0,18]],
      [458,[500,P,0],[963,2615,0,-1],[1178,-473,22],[1347,-823,8],[1535,161,31],[1756,-178,24],[1890,0,21]],
      [760,[500,P,0],[941,-228,26],[1121,386,28],[1308,-756,23],[1560,-40,34],[1714,0,24]],
    ],
  },
}

const W=2172
const at=(x,cut)=>cut[1]+x*(cut[3]??1)
const base=[0,0,0]

// Radar posts sit on the fixed side of the first stretch cut. Rows are
// ping, terrain and team colours. Swatches are [rim, lining, inlay] on
// the composed plate, before installing the sockets.
const posts={
  terran:      {x:381, rows:[411,469,527], colors:[[337,308],[356,554],[490,329]]},
  protoss:     {x:383, rows:[411,475,539], colors:[[177,295],[298,273],[370,576]], widen:[380,12,330,644]},
  zerg:        {x:417, rows:[424,484,544], colors:[[394,325],[375,283],[330,308]], widen:[408,28,340,642]},
  wc_human:    {x:384, rows:[550,608,666], colors:[[474,339],[376,568],[406,453]]},
  wc_orc:      {x:387, rows:[550,605,660], colors:[[400,431],[390,428],[398,617]]},
  wc_nightelf: {x:387, rows:[535,595,655], colors:[[525,404],[370,628],[540,396]]},
  wc_undead:   {x:387, rows:[540,600,660], colors:[[351,433],[228,379],[622,601]]},
}

// Translate only the inspector's leading arch. A short reflected strip
// from the post fills the joint. The minimap and all other wells stay put.
function widenPost(data,[join,dx,top,bottom]) {
  const pixels=new Uint32Array(data.buffer,data.byteOffset,data.length/4)
  const shifted=pixels.slice()
  splice(data,shifted,top,bottom,[[join,2*join-1,0,-1],[join+dx/2,-dx,0],[548,0,16,1,14]])
  for(let y=top;y<bottom;y++) {
    const t=Math.min(1,(y-top)/10,(bottom-y)/10)
    for(let x=join;x<580;x++) {
      const p=y*W+x
      pixels[p]=t===1 ? shifted[p] : mixPixel(pixels[p],shifted[p],t)
    }
  }
}

// One outline per material. Coordinates run from -1 to +1 on the seat.
function bezel(race,u,v) {
  const a=Math.abs(u), b=Math.abs(v)
  switch(race) {
    case 'terran': return Math.max(a,b,(a+b)/1.72)
    case 'protoss': return Math.max(a*.94+.25*b*b,b*.92+.43*a)
    case 'zerg': return Math.hypot(u,v)+.042*Math.cos(5*Math.atan2(u,v))-.034
    case 'wc_human': return Math.max(a,b,(a-v)/1.73,v+.34*a*a)
    case 'wc_orc': return Math.max(a,b,(a+b)/1.45)
    case 'wc_nightelf': return Math.hypot(u,v)*.78+b*.18+a*.12
    case 'wc_undead': return Math.max(a,b,(a+v)/1.72,.58*a-v)
  }
}

// Sample native metal, bark, chitin or enamel. The bevel is lit from
// above-left. Keep the centre quiet and opaque for runtime glyphs.
export function mountRadarRail(race,data,relief) {
  const {x,rows,colors,widen}=posts[race]
  const pitch=plates[race].pitch
  const sample=([sx,sy])=>{
    const rgb=[0,0,0]
    for(let j=sy-2;j<=sy+2;j++) for(let i=sx-2;i<=sx+2;i++) {
      for(let c=0;c<3;c++) rgb[c]+=data[(j*W+i)*4+c]/25
    }
    return rgb
  }
  const [rim,lining,inlay]=colors.map(sample)
  if (widen) widenPost(data,widen)
  const half=Math.round(14/pitch), radius=half+2
  const slots={}
  const keys=['ping','terrain','allies']
  const stud=race==='terran' ? .74 : race==='wc_orc' ? .64 : 0
  for(const [index,y] of rows.entries()) {
    slots[keys[index]]=[x-half,y-half,x+half,y+half]
    for(let j=-radius-3;j<radius+3;j++) for(let i=-radius-3;i<radius+3;i++) {
      const u=(i+.5)/radius,v=(j+.5)/radius
      const d=radius*(1-bezel(race,u,v))
      if(d<=-3.5) continue
      const p=((y+j)*W+x+i)*4
      const light=-(u*.55+v*.83)
      const grain=(data[p]+data[p+1]+data[p+2])/765
      const edge=.79+light*.63+grain*.48
      if(d>=0 && (x+i)%4===2 && (y+j)%4===2) {
        const k=2*(Math.floor((y+j)/4)*(W/4)+Math.floor((x+i)/4))
        relief[k]=d<2 ? 128 : d<6 ? 194 : d<8 ? 118 : 83
      }
      // Subpixel bevel and cast shadow. Preserve the grain of the post
      // under the recess and keep a narrow highlight on the inner lip.
      const value=[0,0,0]
      for(let iy=0;iy<3;iy++) for(let ix=0;ix<3;ix++) {
        const sx=u+(ix-1)/(3*radius),sy=v+(iy-1)/(3*radius)
        const z=radius*(1-bezel(race,sx,sy))
        const bolt=stud && Math.hypot(Math.abs(sx)-stud,Math.abs(sy)-stud)*radius
        const glint=1.15+Math.cos(12*Math.atan2(sy,sx))*.21
        for(let c=0;c<3;c++) {
          const face=lining[c]*.35+rim[c]*(.075+grain*.062)
          const metal=rim[c]*edge
          value[c]+=stud && bolt<2.3 ? rim[c]*(bolt<1.6 ? 1.25-.5*sy : .23)
            : z<0 ? data[p+c]*Math.min(1,.22-.26*z)
            : z<1 ? metal*.24
            : z<2.4 ? metal*glint
            : z<4.4 ? metal*.75
            : z<5.7 ? rim[c]*(.39-light*.33)
            : z<6.8 ? inlay[c]*(.51-light*.36)
            : face*(.47+Math.min(1,(z-6.8)/6)*.53+v*.19)
        }
      }
      for(let c=0;c<3;c++) data[p+c]=value[c]/9
      data[p+3]=255
    }
  }
  return {asset:race.startsWith('wc_') ? race : race+'-radar',slots,iconSize:Math.round(17/pitch)}
}

// Trace a least-contrast cut through each overlap, favouring matching
// silhouettes over mismatched material. Limit lateral travel to one texel
// per row. Stone and chitin keep sharp edges. Soft light channels have
// extra overlap to match their highlights.
function trace(src,top,bottom,left,right) {
  const [center,,radius]=right
  const path=new Int32Array(bottom-top)
  if (!radius) return path.fill(center)
  const size=radius*2+1
  const back=new Int8Array(size*path.length)
  let prev=new Float64Array(size), next=prev.slice()
  for (let row=0;row<path.length;row++) {
    for (let k=0;k<size;k++) {
      const x=center+k-radius
      const a=((top+row)*W+at(x,left))*4, b=((top+row)*W+at(x,right))*4
      const value=(Math.abs(src[a]-src[b])+Math.abs(src[a+1]-src[b+1])+Math.abs(src[a+2]-src[b+2]))/3
      const alpha=Math.abs(src[a+3]-src[b+3])
      let dir=0, price=prev[k]
      if (k>0 && prev[k-1]+1.1<price) {dir=-1; price=prev[k-1]+1.1}
      if (k+1<size && prev[k+1]+1.1<price) {dir=1; price=prev[k+1]+1.1}
      next[k]=price+value+2*alpha+.17*((k-radius)/radius)**2
      back[row*size+k]=dir
    }
    ;[prev,next]=[next,prev]
  }
  let best=prev.indexOf(Math.min(...prev))
  for(let row=path.length-1;row>=0;row--) {
    path[row]=center+best-radius
    best+=back[row*size+best]
  }
  return path
}

function mixPixel(a,b,t) {
  const wa=(a>>>24)*(1-t),wb=(b>>>24)*t,alpha=wa+wb
  let px=Math.round(alpha)<<24
  if (alpha>0) for(let n=0;n<24;n+=8) px|=Math.round(((a>>>n&255)*wa+(b>>>n&255)*wb)/alpha)<<n
  return px
}

function splice(data,out,top,bottom,cuts) {
  const src=new Uint32Array(data.buffer,data.byteOffset,data.length/4)
  const paths=cuts.map((cut,i)=>trace(data,top,bottom,cuts[i-1]??base,cut))
  for (let y=top; y<bottom; y++) {
    const row=y*W
    for(let j=0;j<cuts.length;j++){
      const cut=cuts[j], x0=paths[j][y-top], x1=paths[j+1]?.[y-top]??x0
      for (let x=x0;x<x1;x++) out[row+x]=src[row+at(x,cut)]
      const feather=cut[4]??(cut[2] ? 2 : 0)
      if (!feather) continue
      const old=cuts[j-1]??base
      for(let x=x0-feather;x<x0+feather;x++) {
        const a=src[row+at(x,old)],b=src[row+at(x,cut)], t=(x-x0+feather+.5)/(2*feather)
        out[row+x]=mixPixel(a,b,t)
      }
    }
  }
}

// Move the lintel and both of its radiused corners as one piece. The
// undead chain takes a bite out of the lower right, so its command bay
// shares the lift. Close the join halfway through the straight posts.
function liftLintel(out,[dy,l,r]) {
  const data=new Uint8ClampedArray(out.buffer)
  const top=200, end=548, donor=[0,dy*W,0]
  const west=trace(data,top,end,base,[l,dy*W,6])
  const east=r<W ? trace(data,top,end,donor,[r,0,6]) : null
  for(let y=top;y<end;y++) {
    // Slope the exposed rib across the taller step, preserving a single
    // silhouette. Below it the split must remain inside the narrow post.
    const join=east ? 4 : Math.max(4,Math.min(34,472-y))
    const a=join>4 ? l : west[y-top], b=east ? east[y-top] : W+4
    for(let x=a-join;x<Math.min(W,b+4);x++) {
      const i=y*W+x
      const fade=Math.min(1,(x-a+join)/(join*2),(b+4-x)/8,(end-y)/40)
      if (east) {
        out[i]=fade===1 ? out[i+dy*W] : mixPixel(out[i],out[i+dy*W],fade)
        continue
      }
      const lift=dy*fade
      const row=Math.floor(lift), p=i+row*W
      out[i]=lift===row ? out[p] : mixPixel(out[p],out[p+W],lift-row)
    }
  }
}

export function compose(race,data) {
  const {bands,dx,shoulder}=plates[race]
  const src=new Uint32Array(data.buffer,data.byteOffset,data.length/4)
  const out=src.slice()
  for(let i=0;i<bands.length;i++) {
    const [top,...rails]=bands[i]
    const cuts=rails.map(([x,offset,...rest])=>[x,offset===P ? -dx : offset,...rest])
    splice(data,out,top,bands[i+1]?.[0]??data.length/4/W,cuts)
  }
  if (shoulder) {
    liftLintel(out,plates[race].lintel)
    // A vertical strip would amputate the minimap arch or the crest.
    // Follow the painted silhouette between the two rigid pieces.
    const portraitJoin=bands[0][1][0]
    let j=0
    for(let y=bands[0][0];y<data.length/4/W;y++) {
      while(j+1<shoulder.length && y>=shoulder[j+1][0]) j++
      const [y0,x0]=shoulder[j], [y1,x1]=shoulder[j+1]??[y+1,x0]
      const edge=x0+(x1-x0)*(y-y0)/(y1-y0)
      for(let x=Math.floor(edge)-2;x<portraitJoin;x++) {
        const p=y*W+x
        out[p]=x>=edge+2 ? src[p-dx] : mixPixel(src[p],src[p-dx],Math.min(1,Math.max(0,(x+.5-edge+2)/4)))
      }
    }
  }
  if (race==='wc_nightelf' || race==='wc_undead') {
    // The owl brow and the leading edge of the bat wing overlap the new
    // canopy. Lay their keyed tips back on top of the shifted decoration.
    const owl=race==='wc_nightelf'
    for(let y=292;y<(owl ? 397 : 358);y++) {
      for(let x=owl ? 326 : 335;x<388;x++) {
        const p=y*W+x, alpha=src[p]>>>24
        const fade=owl ? Math.min(1,(397-y)/20) : 1
        if(alpha) out[p]=alpha===255 && fade===1 ? src[p] : mixPixel(out[p],src[p],fade*alpha/255)
      }
    }
  }
  if (race==='wc_undead') {
    // Carry the fluted iron below the lantern up to the arch. Remove the
    // glass and its housing before deriving both relief and button seats.
    for(let y=510;y<650;y++) {
      const sy=676-Math.abs(26-(650-y)%52)
      for(let x=351;x<419;x++) {
        const p=y*W+x
        const weight=Math.min(1,(y-510)/16,(x-351)/3,(419-x)/8)
        // Match the original arch on the map side, the translated portrait
        // on the other. This also removes the blue spill on the inner rim.
        const donor=sy*W+x
        const joint=Math.min(1,Math.max(0,(x-363)/4))
        out[p]=mixPixel(out[p],mixPixel(src[donor],src[donor-dx],joint),weight)
      }
    }
    // The right finial touches the resource beam in the master. Complete
    // its very tip from the free-standing twin before the shoulders diverge.
    for(let y=246;y<281;y++) for(let x=1286;x<=1304;x++) {
      out[y*W+x+dx]=src[y*W+2406-x]
    }
  }
  if (race==='protoss') {
    // Follow the lower gold blade along its diagonal edge. The leading
    // tip overlays the blue channel, rather than ending in a square cut.
    for(let y=634;y<699;y++){
      const tip=Math.max(1813,1980-(y-634)*3.27)
      for(let x=1770;x<1989;x++) {
        const p=y*W+x
        const t=Math.max(0,Math.min(1,(x-tip+7)/14))
        out[p]=mixPixel(src[p-dx],src[p],t)
      }
    }
  }
  if (race==='zerg') {
    // Let the amber gland taper over the new lip, without keeping the
    // vertical spur that used to descend to the old orders panel.
    for(let x=1734;x<1840;x++) {
      const tip=348+17*Math.max(0,1-Math.abs(x-1788)/51)
      for(let y=347;y<tip;y++) {
        const p=y*W+x
        out[p]=mixPixel(out[p],src[p],Math.min(1,(tip-y)/4))
      }
    }
  }
  data.set(new Uint8ClampedArray(out.buffer))
}

// Largest rectangle of a well. Each row is a histogram of consecutive
// glass texels above it. Pop a run at its first shorter neighbour, when both
// its width and height are known. A rounded corner is never a grid cell.
function gridRect(tag,[l,t,r,b],pitch,minWidth) {
  const heights=new Int32Array(r-l+1), stack=[]
  let best, area=0
  for(let y=t;y<b;y++) {
    stack.length=0
    for(let i=0;i<=r-l;i++) {
      heights[i]=i<r-l && tag[y*W+l+i]===2 ? heights[i]+1 : 0
      while(stack.length && heights[stack.at(-1)]>heights[i]) {
        const h=heights[stack.pop()], start=(stack.at(-1)??-1)+1, w=i-start
        if (w*h>area) {
          best=[l+start,y+1-h,l+i,y+1]
          area=w*h
        }
      }
      stack.push(i)
    }
  }
  if (!best || (best[2]-best[0])*pitch<minWidth || (best[3]-best[1])*pitch<153) {
    throw Error('Maximal rectangle '+best+' fails '+minWidth+' × 153 CSS grid inside '+[l,t,r,b])
  }
  return best
}

// Match the runtime glass mask, then fill only fully enclosed noise. Do
// not apply a threshold to all of the dark ornament or to the radar rim.
export function cleanWells(race,rgba,sourceField,tag=new Uint8Array(rgba.length/4)) {
  const total=rgba.length/4, q=new Int32Array(total)
  const {pitch,dx,portraitSrc,insert,commandsInsert}=plates[race]
  const result={pitch,portraitShiftDx:dx,portraitSrc,insert,commandsInsert}
  for(let i=0,p=0;i<total;i++,p+=4) {
    if (rgba[p+3]>200 && Math.max(rgba[p],rgba[p+1],rgba[p+2])<16) tag[i]=1
  }
  const wells=race.startsWith('wc_')
    ? {radar:215,radio:1210+dx,inspector:960,inventory:1530,commands:1890}
    : {radar:215,inspector:850,radio:1210+dx,commands:1890}
  for (const [name,cx] of Object.entries(wells)) {
    let head=0,end=0,l=W,t=total/W,r=0,b=0
    const seed=Math.floor(total/W*.69)*W+cx
    function take(i) {
      if(tag[i]===1) {tag[i]=2;q[end++]=i}
    }
    take(seed)
    while(head<end) {
      const p=q[head++],x=p%W,y=Math.floor(p/W)
      l=Math.min(l,x);r=Math.max(r,x+1);t=Math.min(t,y);b=Math.max(b,y+1)
      take(p-W);take(p+W);take(p-1);take(p+1)
    }
    if(end<10000 || !l || !t || r>=W || b>=total/W) throw Error(race+' invalid '+name)
    result[name]=[l,t,r,b]
    // Flood the outside of the component within a padded bounding box.
    head=end=0
    function exterior(p) {
      if(tag[p]<2) {tag[p]=3;q[end++]=p}
    }
    exterior((t-1)*W+l-1)
    while(head<end) {
      const p=q[head++],x=p%W,y=Math.floor(p/W)
      if (x>l-1) exterior(p-1)
      if (x<r) exterior(p+1)
      if (y>t-1) exterior(p-W)
      if (y<b) exterior(p+W)
    }
    for(let y=t;y<b;y++) for(let x=l;x<r;x++) {
      const i=y*W+x
      if(tag[i]!==3) {
        const k=i*4
        rgba[k]=rgba[k+1]=rgba[k+2]=0
        rgba[k+3]=255
        tag[i]=2
      }
    }
  }
  if (result.inventory) {
    result.inventoryGrid=gridRect(tag,result.inventory,pitch,98)
    result.inventoryCover=result.inventory
    result.commandGrid=gridRect(tag,result.commands,pitch,200)
  }
  if (race==='wc_undead') {
    // Only the east portrait lamp travels with the skull. The west post
    // now holds the three minimap controls.
    result.lanternWicks=[[49.5,572],[1316+dx,582],[2121.7,575]]
    result.skullEyes=[[1184+dx,366],[1220+dx,366]]
  }
  // The gunmetal undercarriage contains long soot-black vents. Give the
  // recessed steel a cool bounce, separating it from the four glass masks.
  if(race==='terran') {
    for(let y=655;y<690;y++) for(let x=115;x<2000;x++) {
      // The black recess behind the grille is at z=0. Keep the metal
      // bars (including all nonzero relief) and moved portrait intact.
      if (x>=dx+portraitSrc[0] && x<dx+portraitSrc[1]) continue
      const p=(y*W+x)*4
      if (x<401 && (x>=280 || sourceField[2*((y>>2)*(W/4)+(x>>2))]!==0)) continue
      if (rgba[p+3]!==255) continue
      const bright=Math.max(rgba[p],rgba[p+1],rgba[p+2])
      if (bright>=16) continue
      const bounce=20-Math.min(bright,rgba[p+2])
      rgba[p]+=Math.round(.66*bounce)
      rgba[p+1]+=Math.round(.88*bounce)
      rgba[p+2]+=bounce
    }
  }
  return result
}
