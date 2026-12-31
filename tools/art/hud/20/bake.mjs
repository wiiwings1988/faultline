// Bake the keyed, unlettered masters into an albedo/coverage texture and a
// 4-pixel lattice of elevation + brood-sac weights. No UI data here.
import {createCanvas, loadImage, Path2D} from '@napi-rs/canvas'
import {mkdir, writeFile} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {gap} from '../../../../src/presentation/hud/relief/fantasy.mjs'
import {cleanWells,compose,mountRadarRail,plates} from './recompose.mjs'

const out = new URL('../../../../assets/hud/20/', import.meta.url)
const stride = 4
const clamp = (v) => Math.min(1, Math.max(0, v))
const ease = v => { const s = clamp(v); return s * s * (3 - 2 * s) }

// Local soft lobes under the fixed chitin ridges. The plate, portrait and
// button recesses are rigid. Coordinates refer to the reassembled deck.
const zdx=plates.zerg.dx
const sacs = [
  [58,466,18,36,-.32],[187,308,17,13,0],[205,300,14,12,0],[314,293,69,31,-.1],
  [639,325,27,17,.2],
  [746+zdx,330,23,17,-.52],[773+zdx,343,12,10,0],[862+zdx,326,80,30,.09],
  [1081+zdx,349,38,17,.19],[1122+zdx,502,11,26,-.14],[1323+zdx,498,12,27,.12],
  [1889,303,23,21,0],[1935,325,17,16,0],
  [2014,304,69,39,0],[2117,459,15,32,.22],
  [222,666,26,12,-.3],[298,662,32,15,-.55],[651,662,57,24,-.10],
  [856,662,65,23,0],[1369+zdx,661,33,24,0],[1829,662,29,17,-.45],[1916,666,54,23,0],
].map(([cx,cy,a,b,angle]) => [cx,cy,a,b,Math.cos(angle),Math.sin(angle)])
function sacWeight(x,y) {
  let weight = 0
  for (const [cx,cy,a,b,c,s] of sacs) {
    const u = ((x-cx)*c+(y-cy)*s)/a
    const v = ((y-cy)*c-(x-cx)*s)/b
    weight = Math.max(weight, ease(1-u*u-v*v))
  }
  return weight
}

// Distance to either the exterior or an inset. Diagonals keep the shape of
// the rounded crowns instead of putting stair steps along their ridges.
function distanceToEdge(d, w, h) {
  const diagonal = Math.SQRT2
  for (const dir of [1, -1]) {
    for (let j = 1; j < h - 1; j++) {
      const row = (dir === 1 ? j : h - j - 1) * w
      for (let i = 1; i < w - 1; i++) {
        const k = row + (dir === 1 ? i : w - i - 1)
        const above = k - dir*w
        d[k] = Math.min(d[k], d[k-dir]+1, d[above]+1,
          d[above-1]+diagonal, d[above+1]+diagonal)
      }
    }
  }
}

// Cut in the green space between each crown and the menu above it.
function rowBoundary(race,x) {
  if (race==='wc_undead') {
    if ((x>=116 && x<370) || (x>=2020 && x<2092)) return 159
    if (x<960 || x>1410) return 172
    if (x<1150) return 113
    if (x<=1210) return 74
    if (x<1230) return 99
    if (x<1260) return 116
    if (x>=1293 && x<=1298) return 129 + Math.floor((x-1293)/3)
    if (x<=1305) return 139
    return 165
  }
  if (race==='wc_human') {
    if (x>2115) return 154
    if (x<1130 || x>1320) return 166
    if (x<1214) return 116
    if (x<1238) return 131
    if (x<1260) return 144
    return 150
  }
  if (race==='wc_orc') return x>=1100 && x<1304 ? 152 : 155
  return 151
}

async function bake(race) {
  const master = race === 'zerg' ? 'zerg-brood' : race
  const img = await loadImage(fileURLToPath(new URL('masters/' + master + '.png', import.meta.url)))
  const w=img.width, fantasy=race.startsWith('wc_')
  if (w!==2172 || img.height!==724) throw new Error('Unexpected HUD master size: '+race)
  const h=fantasy ? img.height+gap : img.height
  const canvas = createCanvas(w,h)
  const ctx = canvas.getContext('2d')
  if (fantasy) {
    for (let x=0;x<w;) {
      const cut=rowBoundary(race,x)
      let end=x+1
      while(end<w && cut===rowBoundary(race,end)) end++
      ctx.drawImage(img,x,0,end-x,cut,x,0,end-x,cut)
      ctx.drawImage(img,x,cut,end-x,img.height-cut,x,cut+gap,end-x,img.height-cut)
      x=end
    }
  } else ctx.drawImage(img, 0, 0)
  const pixels = ctx.getImageData(0, 0, w,h)
  const rgb = pixels.data
  const edge = new Float32Array(w*h)
  for (let p = 0; p < edge.length; p++) {
    const i = p * 4
    const r = rgb[i], g = rgb[i+1], b = rgb[i+2]
    const spill = g - Math.max(r,b)
    const cover = rgb[i+3]/255 * (1 - ease((spill - 8) / 202))
    rgb[i+1] = Math.min(g, Math.max(r,b)+4)
    rgb[i+3] = 255 * cover
    if (!fantasy && cover > .48 && Math.max(r,rgb[i+1],b) > 15) edge[p] = 80
  }
  if (fantasy) {
    // Composite straight from the keyed PNG. A lossy intermediate changes
    // the owl pupils and the bevels of the small inset gemstones.
    ctx.putImageData(pixels,0,0)
    compose(race,rgb)
    const tag=new Uint8Array(w*h)
    const coordinates=cleanWells(race,rgb,undefined,tag)
    const cover=blindPlate(race,canvas,coordinates.inventoryCover,tag)
    for (let i=0,p=0;i<edge.length;i++,p+=4) {
      edge[i]=rgb[p+3]>122 && Math.max(rgb[p],rgb[p+1],rgb[p+2])>15 ? 80 : 0
    }
    const field=heightField(race,w,h,rgb,edge)
    coordinates.radarRail=mountRadarRail(race,rgb,field)
    ctx.putImageData(pixels,0,0)
    await writeFile(new URL(race+'-cover.webp',out),cover.toBuffer('image/webp',100))
    await writeFile(new URL(race+'.webp',out),canvas.toBuffer('image/webp',100))
    await writeFile(new URL(race+'.bin',out),field)
    return coordinates
  }
  // Preserve the original four-window colour and height recipe separately.
  ctx.putImageData(pixels,0,0)
  const keyed=await loadImage(canvas.toBuffer('image/webp',96))
  ctx.clearRect(0,0,w,h)
  ctx.drawImage(keyed,0,0)
  const colour=ctx.getImageData(0,0,w,h)
  compose(race,colour.data)
  const original=heightField(race,w,h,rgb,edge)
  const coordinates=cleanWells(race,colour.data.slice(),original)
  const sockets=new Uint8Array(original.length)
  const radarRail=mountRadarRail(race,colour.data,sockets)
  const variant=cleanWells(race,colour.data,original)
  coordinates.radarRail={...radarRail,inspector:variant.inspector}
  // Keep original, uncompressed heights outside the join area. Resample the
  // changed plate from the same relief recipe with the cleaned holes masked.
  const start=plates[race].bands[0][0]
  const leftAt=y=>race==='protoss' && y>=328 && y<644 ? 380 : 400
  const right=2100
  const a=colour.data
  for(let y=start;y<h;y++)for(let x=leftAt(y);x<right;x++) {
    const i=y*w+x, p=i*4
    const r=rgb[p]=a[p], g=rgb[p+1]=a[p+1], b=rgb[p+2]=a[p+2]
    edge[i]=a[p+3]>122 && Math.max(r,g,b)>15 ? 80 : 0
  }
  const field=heightField(race,w,h,rgb,edge)
  const fw=w/stride*2, startY=Math.floor(start/stride)
  for(let y=0;y<h/stride;y++) {
    field.set(original.subarray(y*fw,y*fw+(y<startY ? fw : leftAt(y*stride)/stride*2)),y*fw)
    field.set(original.subarray(y*fw+right/stride*2,(y+1)*fw),y*fw+right/stride*2)
  }
  for(let k=0;k<sockets.length;k+=2) if(sockets[k]) field[k]=sockets[k]
  ctx.putImageData(colour,0,0)
  await writeFile(new URL(radarRail.asset+'.webp',out),canvas.toBuffer('image/webp',100))
  await writeFile(new URL(radarRail.asset+'.bin',out),field)
  return coordinates
}

// Every layer is sampled from this race's separated, keyed master. The
// uncompressed source canvas is still intact while the new wells are cut.
function blindPlate(race,master,[l,t,r,b],tag) {
  const w=r-l, h=b-t, cx=w/2, cy=h/2
  const plate=createCanvas(w,h), ctx=plate.getContext('2d')
  // Lay down continuous strips. Return alternate runs at the same edge,
  // so the grain and the stitching meet without stretching the texture.
  function panel(x,y,sw,sh,vertical=false,staves) {
    ctx.save()
    if(vertical) {ctx.translate(w,0);ctx.rotate(Math.PI/2)}
    const width=vertical?h:w, height=vertical?w:h
    for(let j=0;j*sh<height;j++) {
      const [sx,sy,len,depth]=staves?.[j]??[x,y,sw,sh]
      for(let i=0;i*len<width;i++) {
        ctx.save()
        ctx.translate((i+i%2)*len,(j+j%2)*sh)
        ctx.scale(i%2?-1:1,j%2?-1:1)
        ctx.drawImage(master,sx,sy,len,depth,0,0,len,sh)
        ctx.restore()
      }
    }
    ctx.restore()
    const backing=ctx.getImageData(0,0,w,h)
    for(let p=0;p<backing.data.length;p+=4) {
      for(let c=0;c<3;c++) backing.data[p+c]*=.65
    }
    ctx.putImageData(backing,0,0)
  }
  // Silhouettes are in master texels, including the row gap. Keep each
  // piece's aspect, with a short cast shadow underneath its raised edge.
  function inlay(path,x,y,scale,tx=cx,ty=cy) {
    const piece=createCanvas(w,h), layer=piece.getContext('2d')
    layer.translate(tx,ty)
    layer.scale(scale,scale)
    layer.translate(-x,-y)
    layer.clip(new Path2D(path))
    layer.drawImage(master,0,0)
    ctx.save()
    ctx.shadowColor='rgba(0,0,0,.92)'
    ctx.shadowBlur=6
    ctx.shadowOffsetY=4
    ctx.drawImage(piece,0,0)
    ctx.restore()
  }
  function trim(x,y,len,depth,margin) {
    for(const side of [0,1]) {
      ctx.save()
      if(side) {ctx.translate(w,h);ctx.rotate(Math.PI)}
      ctx.drawImage(master,x,y,len,depth,0,margin,w,depth)
      ctx.restore()
    }
  }
  if (race==='wc_human') {
    // Quilted leather, bullion rails and the winged lion on its blue field.
    panel(688,777,254,36)
    trim(677,753,258,20,9)
    inlay('M1047 319 L1204 257 L1260 293 L1302 279 L1295 311 L1355 319 L1341 395 Q1337 419 1303 455 Q1211 414 1109 455 Q1070 425 1067 398 Z',1203,358,.56,cx,cy-19)
    inlay('M1055 705 Q1106 743 1179 750 L1204 715 L1231 749 Q1293 744 1358 705 L1343 737 L1363 761 L1333 785 Q1276 779 1249 818 L1220 823 L1204 839 L1188 823 L1161 819 Q1143 781 1075 785 L1048 762 L1069 741 Z',1204,774,.54,cx,cy+61)
  } else if (race==='wc_orc') {
    // Oak staves, hammered iron straps, studs and the two tied tusk pairs.
    panel(358,773,202,44,true,[
      [366,773,174,39],[747,766,147,41],[1482,768,129,36],
      [1832,778,106,38],[357,773,195,37],
    ])
    trim(696,749,188,15,29)
    for (const x of [31,w-31]) for (const y of [35,h-35]) {
      inlay('M1799 435 L1825 454 L1801 485 L1775 459 Z',1800,458,.76,x,y)
    }
    inlay('M1054 750 Q1078 733 1070 690 L1106 686 Q1147 745 1167 744 L1202 704 L1238 743 L1291 693 L1327 690 L1348 755 L1354 819 L1297 831 L1284 758 L1255 779 L1202 842 L1147 782 L1106 761 L1103 826 L1046 818 Z',1202,765,.61)
  } else if (race==='wc_nightelf') {
    // Dark twisted heartwood, silver vines, hanging leaf and lunar canopy.
    panel(709,768,296,39,true)
    for(const side of [0,1]) {
      ctx.save()
      if(side) {ctx.translate(w,0);ctx.scale(-1,1)}
      ctx.drawImage(master,356,467,38,261,4,0,38,h)
      ctx.restore()
    }
    inlay('M1059 703 Q1126 745 1172 745 L1206 711 L1234 745 Q1284 739 1351 702 L1338 736 L1375 756 L1330 766 L1338 791 L1265 789 L1206 829 L1141 788 L1075 792 L1082 765 L1032 759 L1072 740 Z',1206,760,.49,cx,cy+70)
    inlay('M1030 348 L1094 299 L1142 273 L1262 277 L1325 319 L1386 370 Q1364 399 1330 395 L1329 430 L1289 411 Q1200 458 1133 404 L1099 418 L1102 385 L1050 396 L1066 373 Z',1206,364,.49,cx,cy-21)
  } else if (race==='wc_undead') {
    // Cold stone, inset Gothic tracery and the winged reliquary.
    panel(208,357,37,43)
    trim(634,746,246,14,11)
    for(const side of [0,1]) {
      ctx.save()
      if(side) {ctx.translate(w,0);ctx.scale(-1,1)}
      ctx.drawImage(master,567,492,13,228,12,20,13,h-40)
      inlay('M1377 347 Q1418 393 1493 378 L1552 387 L1540 433 L1513 434 L1499 460 L1484 435 L1450 432 L1440 458 L1426 427 Z',1451,413,.54,24,29)
      ctx.restore()
    }
    inlay('M1092 433 L1105 323 Q1184 275 1203 208 Q1221 272 1302 324 L1312 435 Q1245 398 1221 410 L1202 435 L1184 410 Q1145 400 1092 433 Z',1202,335,.7,cx,cy-18)
    inlay('M1010 742 Q1100 710 1151 742 L1162 724 L1170 737 L1202 695 L1235 737 L1247 724 L1253 742 Q1310 711 1396 742 L1373 817 Q1310 794 1244 827 L1202 845 L1159 827 Q1098 794 1030 818 Z',1202,772,.46,cx,cy+68)
  }
  // The shadow and polished lip follow the actual opening, including its
  // round corners. Transparent texels leave the surrounding pillars intact.
  const stride=w+2, distance=new Float32Array(stride*(h+2))
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
    if(tag[(t+y)*master.width+l+x]===2) distance[(y+1)*stride+x+1]=32
  }
  distanceToEdge(distance,stride,h+2)
  const pixels=ctx.getImageData(0,0,w,h), data=pixels.data
  for(let y=0;y<h;y++) for(let x=0;x<w;x++) {
    const p=(y*w+x)*4, i=(y+1)*stride+x+1, d=distance[i]
    if(!d) {data[p+3]=0;continue}
    if(data[p+3]!==255) throw Error(race+' incomplete backing at '+[x,y])
    const slope=(distance[i+stride]-distance[i-stride]+.45*(distance[i+1]-distance[i-1]))/2
    const light=.26+.74*ease(d/14)+(.48+.42*slope)*ease(1-Math.abs(d-7)/3)
    for(let c=0;c<3;c++) data[p+c]*=light
  }
  ctx.putImageData(pixels,0,0)
  return plate
}

function heightField(race,w,h,rgb,edges) {
  const edge=edges.slice()
  distanceToEdge(edge, w, h)
  const field = new Uint8Array((w/stride) * (h/stride) * 2)
  let k=0
  for (let y=0; y<h; y+=stride) for (let x=0; x<w; x+=stride) {
    let ridge=0, luminance=0
    for(let dy=0; dy<stride; dy++) for(let dx=0; dx<stride; dx++){
      const p = (y+dy)*w+x+dx
      ridge += edge[p]
      luminance += (rgb[p*4]+rgb[p*4+1]+rgb[p*4+2])/765
    }
    const d = ridge / (stride*stride)
    const l = luminance / (stride*stride)
    const activation = race === 'zerg' ? sacWeight(x+2,y+2) * ease(d/8) : 0
    // Planar milled steps for steel, compound rolled edges for the two alien materials.
    const profile = race === 'terran'
      ? .54 * ease(d/7) + .18 * ease((d-12)/6)
      : .42 * ease(d/10) + .39 * Math.sin(Math.min(1,d/42)*Math.PI/2)
    field[k++] = Math.round(255 * clamp(profile + .20*l + .18*activation))
    field[k++] = Math.round(255 * activation)
  }
  return field
}

await mkdir(out,{recursive:true})
// Keep the original SC texture pair and four-well coordinates available.
// Only the alternate pair uses radarRail.inspector.
const metadata=new URL('four-holes.json',import.meta.url)
const windows={}
for (const race of Object.keys(plates)) windows[race]=await bake(race)
await writeFile(metadata,
  JSON.stringify(windows,null,2).replace(/\[\s+([0-9.,\s]+?)\s+\]/g,(_,list)=>'['+list.replace(/\s+/g,' ')+']')+'\n')
