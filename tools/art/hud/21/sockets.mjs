import {W,dark,ease,mix} from './artwork.mjs'

// Design units at 1280×800. The hit area, empty tiles and icons share
// the same square. Allow a narrow lip around each bank of three rows.
const side=49, gap=4, lip=5.5

function socket(box,cols,pitch){
  const [l,,r]=box
  const width=(cols*side+(cols-1)*gap)/pitch
  const trim=Math.max(0,r-l-Math.ceil(width+2*lip/pitch))
  return {box,width,trim}
}

// Test the actual silhouette of both banks at a shared row. A chain,
// tusk or raised portrait foot can project farther in than the lip.
function fitRow(sockets,pixels,height){
  const h=Math.ceil(height)
  const first=Math.max(...sockets.map(s=>s.box[1]))
  const last=Math.min(...sockets.map(s=>s.box[3]))-h
  let best,score=Infinity
  for(let y=first;y<=last;y++){
    const trims=sockets.map(({box:[l,,r],width,trim})=>{
      const mid=(l+r)>>1
      let left=l,right=r
      for(let j=y;j<y+h;j++){
        const i=j*W
        for(let x=mid;x>=left;x--)if(!dark(pixels[i+x])){left=x+1;break}
        for(let x=mid;x<right;x++)if(!dark(pixels[i+x])){right=x;break}
      }
      return Math.min(trim,right-left-Math.ceil(width)-2)
    })
    if(trims.some(n=>n<0))continue
    const loss=trims.reduce((sum,n,i)=>sum+sockets[i].trim-n,0)
    const cost=loss+((first+last)/2-y)**2
    if(cost<score){score=cost;best={y,trims}}
  }
  if(!best)throw Error('No common row for command and item sockets')
  sockets.forEach((s,i)=>{s.trim=best.trims[i]})
  return best.y
}

// Set the flared portrait foot back into the divider. Protect the crest,
// portrait glass and the straight part of the post above the flare.
function portraitFoot(out,[l,t,,b],race){
  const depth={protoss:21,wc_nightelf:17,wc_human:7}[race]
  if(!depth)return
  for(let y=t+100;y<b+30;y++){
    const shift=depth*ease((y-t-100)/85)*ease((b+30-y)/35)
    for(let x=l-32;x<l+70;x++){
      const offset=shift*ease((x-l+32)/46)*ease((l+70-x)/40)
      const i=y*W+x,j=i+Math.floor(offset)
      out.pixels[i]=mix(out.pixels[j],out.pixels[j+1],offset%1)
    }
  }
}

// Register the inner fillets on a tighter curve. Fade the tangential
// shift over the bevel so each side joins the original rim smoothly.
function fillets(out,[l,t,r,b],pitch){
  const size=Math.ceil(42/pitch)
  const pixels=out.pixels.slice(),weights=out.sacs.slice()
  for(const sx of [1,-1])for(const sy of [1,-1]){
    const x0=sx>0?l:r-1,y0=sy>0?t:b-1
    for(let v=-8;v<size;v++)for(let u=-8;u<size;u++){
      const x=x0+sx*u,y=y0+sy*v,i=y*W+x
      const amount=ease(1-Math.max(u,v)/size)
      const dx=sx*Math.max(0,Math.min(u+.5,12/pitch))*amount*ease((v+8)/14)
      const dy=sy*Math.max(0,Math.min(v+.5,12/pitch))*amount*ease((u+8)/14)
      const ix=Math.floor(dx),iy=Math.floor(dy),k=i+iy*W+ix
      out.pixels[i]=mix(mix(pixels[k],pixels[k+1],dx-ix),
        mix(pixels[k+W],pixels[k+W+1],dx-ix),dy-iy)
      out.sacs[i]=weights[i+Math.round(dy)*W+Math.round(dx)]
    }
  }
}

// Reduce only the middle of each recess. Keep the outer edge anchored
// and move the dividers, portrait and crest as rigid pieces. Mount the
// continuous inspector rail in the released space after this pass.
export function fitSockets(src,out,commands,inventory,cut){
  const p=src.die.pitch,cols=inventory?4:5
  const card=socket(commands,cols,p)
  const bag=inventory && socket(inventory,2,p)
  const sockets=bag?[bag,card]:[card]
  if(!inventory)portraitFoot(out,commands,src.race)
  for(const {box} of sockets)fillets(out,box,p)
  const height=(3*side+2*gap)/p
  const row=fitRow(sockets,out.pixels,height)
  const gain=card.trim+(bag?.trim??0)
  const guard=Math.round(30/p)
  if(!inventory)out.dx+=gain
  if(gain){
    // The cut starts inside the clear centre of the inspector, upstream
    // of the movable portrait. Each end of a recess keeps a rigid collar.
    const columns=[]
    let shift=gain
    for(const {box:[l,,r],trim} of sockets){
      const start=l+guard+shift, end=r-guard+shift-trim
      for(let x=columns.length;x<end;x++){
        const u=x-shift+trim*Math.max(0,(x-start)/(end-start))
        columns.push([Math.floor(u),u-Math.floor(u)])
      }
      shift-=trim
    }
    for(let y=src.floor;y<src.h;y++){
      const row=y*W
      for(let x=columns.length-1;x>=cut+gain;x--){
        const [u,a]=columns[x],k=row+u
        out.pixels[row+x]=mix(out.pixels[k],out.pixels[k+1],a)
        out.sacs[row+x]=out.sacs[k]*(1-a)+out.sacs[k+1]*a
      }
    }
  }
  const [l,,r]=commands
  const commandX=x=>x+Math.round(card.trim*Math.min(1,Math.max(0,(r-guard-x)/(r-l-2*guard))))
  return {gain,card,bag,cols,height,row,commandX,cell:{side:side/p,gapX:gap/p,gapY:gap/p}}
}
