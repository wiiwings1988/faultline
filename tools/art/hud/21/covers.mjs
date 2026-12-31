import {createCanvas,loadImage,Path2D} from '@napi-rs/canvas'
import {fileURLToPath} from 'node:url'
import {W,root,ease} from './artwork.mjs'

// Fit the emblem uniformly, taking any extra height out of the trim.
// The new fillets expose a few pixels outside the old rounded mask.
// Back them with the nearest opaque material from this same insert.
async function fantasyInsert(race,g,w,h,tag,l,t){
  const image=await loadImage(fileURLToPath(new URL('20/'+race+'-cover.webp',root)))
  const rim=46, inset=Math.round((h-(image.height-2*rim)*w/image.width)/2)
  for(const [sy,sh,y,dh] of [[0,rim,0,inset],[rim,image.height-2*rim,inset,h-2*inset],
    [image.height-rim,rim,h-inset,inset]]){
    g.drawImage(image,0,sy,image.width,sh,0,y,w,dh)
  }
  const rgba=g.getImageData(0,0,w,h).data
  const a=new Uint32Array(rgba.buffer)
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=y*w+x
    if(tag[(t+y)*W+l+x]!==1){a[i]=0;continue}
    if(a[i]>>>24===255)continue
    const step=(x<w/2?1:-1)+(y<h/2?w:-w)
    let j=i
    while((a[j]>>>24)<255 && Math.abs(j-i)<(w+1)*40)j+=step
    if((a[j]>>>24)<255)throw Error(race+' missing cover material')
    a[i]=a[j]
  }
  return rgba
}

export async function cover(src,d,tag){
  const [l,t,r,b]=d.inventory, w=r-l,h=b-t
  const plate=createCanvas(w,h),g=plate.getContext('2d')
  if(src.fantasy)return fantasyInsert(src.race,g,w,h,tag,l,t)
  const img=createCanvas(W,src.h),ctx=img.getContext('2d'),a=ctx.createImageData(W,src.h)
  a.data.set(new Uint8ClampedArray(src.v.buffer));ctx.putImageData(a,0,0)
  const cx=w/2,cy=h/2
  function ground(x,y,width,height){
    for(let i=0;i*width<w;i++)for(let j=0;j*height<h;j++){
      g.save()
      g.translate((i+i%2)*width,(j+j%2)*height)
      g.scale(i%2?-1:1,j%2?-1:1)
      g.drawImage(img,x,y,width,height,0,0,width,height)
      g.restore()
    }
    const base=g.getImageData(0,0,w,h)
    for(let k=0;k<base.data.length;k+=4){
      for(let c=0;c<3;c++)base.data[k+c]*=.58
    }
    g.putImageData(base,0,0)
  }
  function badge(path,x,y,scale,tx,ty){
    g.save();g.translate(tx,ty);g.scale(scale,scale);g.translate(-x,-y)
    g.clip(new Path2D(path));g.drawImage(img,0,0);g.restore()
  }
  // Rotate complete matching pairs around the plate centre.
  function pair(paint){
    g.save();paint();g.translate(w,h);g.rotate(Math.PI);paint();g.restore()
  }
  if(src.race==='terran'){
    ground(1462,651,108,26)
    pair(()=>{
      g.drawImage(img,727,62,109,22,0,16,w,23)
      g.drawImage(img,1440,403,22,175,10,37,19,h-74)
      badge('M145 288 H289 L283 324 H150 Z',217,306,.72,cx,62)
      badge('M77 317 Q94 286 121 306 L121 330 L92 344 L77 341 Z',98,320,.82,20,28)
    })
    badge('M1433 316 L1459 295 H1668 L1699 327 L1687 342 H1440 Z',1566,318,.57,cx,cy)
  }else if(src.race==='protoss'){
    ground(329,651,124,35)
    pair(()=>{
      badge('M27 32 Q125 70 202 69 Q153 124 62 143 Q123 98 27 32 Z',113,91,.68,cx,54)
      g.drawImage(img,1393,383,19,143,9,0,14,h)
    })
    badge('M1354 565 Q1446 624 1513 584 Q1581 626 1671 565 L1650 620 Q1553 667 1514 704 Q1476 652 1369 619 Z',1513,630,.58,cx,cy)
  }else{
    ground(264,270,98,45)
    pair(()=>{
      g.drawImage(img,1407,392,27,189,9,38,26,h-76)
      badge('M1435 266 L1501 228 H1549 L1574 261 L1622 298 L1531 331 L1446 301 Z',1524,279,.79,cx,45)
    })
    badge('M330 654 Q382 623 355 584 L419 600 Q479 608 544 646 L504 675 L427 694 L370 664 Z',433,642,.88,cx,cy)
  }
  const skin=g.getImageData(0,0,w,h).data
  // Exact four-corner coverage from the cleaned opening, with inset shadow.
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=(t+y)*W+l+x,k=(y*w+x)*4
    if(tag[i]!==1){skin[k+3]=0;continue}
    if(skin[k+3]<254)throw Error(src.race+' uncovered backing at '+[x,y])
    let z=1
    while(z<14 && tag[i-z]===1 && tag[i+z]===1 && tag[i-z*W]===1 && tag[i+z*W]===1)z++
    const brightness=.22+.78*ease(z/14)+.57*ease(1-Math.abs(z-7)/3)
    for(let c=0;c<3;c++)skin[k+c]*=brightness
    skin[k+3]=255
  }
  return skin
}
