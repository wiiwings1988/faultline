import {createCanvas} from '@napi-rs/canvas'
import {mkdir,writeFile} from 'node:fs/promises'
import {W,root,meta20,sources,assemble,dark,clamp,ease} from './artwork.mjs'
import {squareRadar} from './radar.mjs'
import {layout} from './layout.mjs'
import {cover} from './covers.mjs'
import {material,mount,railCut} from './materials.mjs'
import {fitSockets} from './sockets.mjs'

const destination=new URL('21/',root)
const decks={
  terran:[62,2126,252,690], protoss:[28,2142,171,702], zerg:[52,2125,162,697],
  wc_human:[27,2145,256,842],wc_orc:[35,2137,282,845],
  wc_undead:[37,2135,202,848],wc_nightelf:[29,2143,280,831],
}

// Flood the actual four-connected aperture, not the shadows surrounding it.
// Only enclosed islands are removed. All other texture remains in place.
function glass(a,tag,q,x,y,name){
  let start=0,end=0,l=W,r=0,t=999,b=0
  function push(i){if(!tag[i] && dark(a[i])){tag[i]=1;q[end++]=i}}
  push(y*W+x)
  while(start<end){
    const p=q[start++],u=p%W,v=Math.floor(p/W)
    l=Math.min(l,u);r=Math.max(r,u+1);t=Math.min(t,v);b=Math.max(b,v+1)
    push(p-W);push(p+W);push(p-1);push(p+1)
  }
  if(end<10000 || !l || r===W || t<240 || b>=a.length/W)throw Error('Invalid glass '+name+' '+[l,t,r,b])
  start=end=0
  function outside(i){if(!tag[i]){tag[i]=2;q[end++]=i}}
  outside((t-1)*W+l-1)
  while(start<end){
    const p=q[start++],u=p%W,v=Math.floor(p/W)
    if(u>=l)outside(p-1)
    if(u<r)outside(p+1)
    if(v>=t)outside(p-W)
    if(v<b)outside(p+W)
  }
  for(let j=t;j<b;j++)for(let i=l;i<r;i++){
    const p=j*W+i
    if(tag[p]!==2){a[p]=0xff000000;tag[p]=1}
  }
  return [l,t,r,b]
}

// Find a centred usable rectangle of the requested size within the mask.
// Evaluate all occupied columns, including overhanging clasps.
function grid(mask,[l,t,r,b],w,h,name,row){
  const width=Math.ceil(w-1e-7),height=Math.ceil(h-1e-7)
  let best,score=Infinity,room=0
  const heights=new Uint16Array(r-l)
  for(let j=t;j<b;j++){
    let run=0
    for(let i=l;i<r;i++){
      const column=heights[i-l]=mask[j*W+i]===1?heights[i-l]+1:0
      run=column>=height ? run+1:0
      room=Math.max(room,run)
      if(run<width)continue
      const x=i+1-width, y=j+1-height
      if(row!==undefined && y!==row)continue
      const d=(2*x+width-l-r)**2+(2*y+height-t-b)**2
      if(d<score) {
        score=d
        const left=x+(width-w)/2,top=y+(height-h)/2
        best=[left,top,left+w,top+h]
      }
    }
  }
  if(!best)throw Error(name+' aperture ['+[l,t,r,b]+'] needs '+width+'x'+height+' has '+room+'x'+height)
  for(let y=Math.floor(best[1]);y<Math.ceil(best[3]);y++) for(let x=Math.floor(best[0]);x<Math.ceil(best[2]);x++){
    if(mask[y*W+x]!==1)throw Error(name+' cell touches artwork at '+[x,y])
  }
  return best
}

function relief(src,out,d){
  const a=out.pixels,dist=new Float32Array(a.length)
  const h=src.h,w=out.width??W,fw=w/4,field=new Uint8Array(src.field??(w*h/8))
  for(let i=0;i<a.length;i++)if(a[i]>>>24>122 && !dark(a[i]))dist[i]=80
  for(const s of [1,-1]){
    for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){
      const i=s>0 ? y*w+x : (h-y-1)*w+w-x-1,p=i-s*w
      dist[i]=Math.min(dist[i],dist[i-s]+1,dist[p]+1,dist[p+1]+Math.SQRT2,dist[p-1]+Math.SQRT2)
    }
  }
  const rail=Object.values(d?.radarRail.slots??{})
  for(let y=src.floor&~3;y<h;y+=4)for(let x=0;x<w;x+=4){
    if(rail.some(([l,t,r,b])=>x+2>=l-3&&x+2<=r+3&&y+2>=t-3&&y+2<=b+3))continue
    let depth=0,light=0,soft=0
    for(let j=0;j<4;j++)for(let i=0;i<4;i++){
      const k=(y+j)*w+x+i,p=a[k]
      if((p>>>24)>122 && !dark(p)){
        depth+=dist[k]/16
        light+=((p&255)+(p>>>8&255)+(p>>>16&255))/(765*16)
        soft+=out.sacs[k]/(16*255)
      }
    }
    const f=2*((y/4)*fw+x/4)
    const profile=src.race==='terran' ? .54*ease(depth/7)+.18*ease((depth-12)/6)
      : .42*ease(depth/10)+.39*Math.sin(Math.min(1,depth/42)*Math.PI/2)
    field[f]=Math.round(255*clamp(profile+.20*light+.18*soft))
    field[f+1]=Math.round(255*soft)
  }
  return field
}

// Each swatch has its own distance field. Pad the sides with its own
// continuation so neighbours / empty atlas gutters cannot emboss seams.
function railField(mat){
  const field=new Uint8Array(mat.width*mat.height/8)
  const pad=48
  for(const band of mat.bands){
    const list=[band.base,...band.ornaments.flatMap(o=>o.frames)]
    for(const [left,top,size] of list){
      const padded=4*Math.ceil(size/4),w=padded+2*pad,h=band.h+8
      const pixels=new Uint32Array(w*h),sacs=new Uint8Array(w*h)
      for(let y=0;y<band.h;y++)for(let x=0;x<w;x++){
        const sx=left===0 ? ((x-pad)%size+size)%size : Math.max(0,Math.min(size-1,x-pad))
        const src=(top+y)*mat.width+left+sx,dst=(y+4)*w+x
        pixels[dst]=mat.pixels[src]
        sacs[dst]=mat.sacs[src]
      }
      const layer=relief({h,race:mat.race,floor:0},{pixels,sacs,width:w})
      for(let y=0;y<band.h;y+=4){
        const first=((y+4)*w/4+pad)/2
        field.set(layer.subarray(first,first+padded/2),((top+y)*mat.width/4+left)/2)
      }
    }
  }
  return field
}

async function writeImage(url,w,h,rgba){
  const canvas=createCanvas(w,h),ctx=canvas.getContext('2d'),im=ctx.createImageData(w,h)
  im.data.set(new Uint8ClampedArray(rgba.buffer,rgba.byteOffset,rgba.byteLength))
  ctx.putImageData(im,0,0)
  await writeFile(url,canvas.toBuffer('image/webp',100))
}

async function bake(src,rules,out,mat){
  const {race,die,h}=src,wc=rules==='warcraft',asset=rules+'/'+race
  const map=squareRadar(src,out)
  const [cx,cy]=[Math.floor((map.radar[0]+map.radar[2])/2),Math.floor((map.radar[1]+map.radar[3])/2)]
  const p=die.pitch
  const tag=new Uint8Array(W*h),q=new Uint32Array(W*h)
  const commands=glass(out.pixels,tag,q,1900,cy,asset+' command donor')
  const inventory=wc?glass(out.pixels,tag,q,1590,cy,asset+' inventory donor'):undefined
  const fit=fitSockets(src,out,commands,inventory,railCut(race,rules))
  tag.fill(0)
  const seam=wc && race==='zerg'?[1790,1892]:die.commandsInsert
  const d={asset,width:W,height:h,pitch:p,deck:decks[race],portraitShiftDx:out.dx,
    commandsInsert:seam.map(fit.commandX),...map,
    radarRail:{slots:die.radarRail.slots,iconSize:die.radarRail.iconSize}}
  mount(d,out,mat,rules,fit.gain)
  const seeds=wc ? {radar:cx,radio:535,inspector:995,inventory:inventory[0]+fit.gain+60,commands:1900}
                 : {radar:cx,inspector:995,radio:1505+fit.gain,commands:1900}
  let edge=0
  for(const [key,x] of Object.entries(seeds)){
    const rect=glass(out.pixels,tag,q,x,cy,asset+' '+key)
    if(key==='radar' && rect.join()!==map.radar.join())throw Error(asset+' map '+rect+' vs '+map.radar)
    if(rect[0]-edge<12)throw Error(asset+' insufficient separator before '+key)
    d[key]=rect;edge=rect[2]
  }
  if(d.commandsInsert[0]<d.commands[0]+16 || d.commandsInsert[1]>d.commands[2]-16)throw Error(asset+' invalid command seam')
  if(race==='wc_undead'){
    d.skullEyes=[[1184+out.dx,366],[1220+out.dx,366]]
    d.lanternWicks=wc?die.lanternWicks:[[49.5,572],[1085.4+out.dx,582],[1316+out.dx,582],[2121.7,575]]
  }
  d.commandCols=fit.cols
  d.cell=fit.cell
  if(wc){
    d.inventoryGrid=grid(tag,d.inventory,fit.bag.width,fit.height,asset+' inventory',fit.row)
    d.inventoryCover=d.inventory
    const [l,t,r,b]=d.inventory
    const panel=await cover(src,d,tag)
    await writeImage(new URL(asset+'-cover.webp',destination),r-l,b-t,panel)
  }
  d.commandGrid=grid(tag,d.commands,fit.card.width,fit.height,asset+' commands',fit.row)
  const [left,top,right,bottom]=d.radarPlot
  for(let y=top;y<bottom;y++)for(let x=left;x<right;x++){
    if(tag[y*W+x]!==1)throw Error(asset+' minimap blocked at '+[x,y])
  }
  const [a,b]=d.insert
  if(a<d.inspector[0]+16 || b>d.inspector[2]-16 || b-a<260)throw Error(asset+' invalid rail')
  const small=layout(d,1280,800).box(d.inspector)
  if(small[2]-small[0]<430)throw Error(asset+' inspector too narrow '+(small[2]-small[0]))
  await writeImage(new URL(asset+'.webp',destination),W,h,out.pixels)
  await writeFile(new URL(asset+'.bin',destination),relief(src,out,d))
  console.log(asset,d.radar.join(','),d.inspector.join(','),d.commands.join(','))
  return d
}

const bundle={starcraft:{},warcraft:{}}
for(const rules of Object.keys(bundle))await mkdir(new URL(rules+'/',destination),{recursive:true})
await mkdir(new URL('rails/',destination),{recursive:true})
for(const race of Object.keys(meta20)){
  const src=await sources(race)
  const donors={starcraft:assemble(src,'starcraft'),warcraft:assemble(src,'warcraft')}
  const mat=material(race,donors)
  await writeImage(new URL('rails/'+race+'.webp',destination),mat.width,mat.height,mat.pixels)
  await writeFile(new URL('rails/'+race+'.bin',destination),railField(mat))
  for(const rules of Object.keys(bundle))bundle[rules][race]=await bake(src,rules,donors[rules],mat)
}
await writeFile(new URL('plates.json',destination),
  JSON.stringify(bundle,(_,v)=>typeof v==='number'?Number(v.toFixed(6)):v,2)
    .replace(/\[\s+([\d.,\s]+?)\s+\]/g,(_,s)=>'['+s.replace(/\s+/g,' ')+']')+'\n')
