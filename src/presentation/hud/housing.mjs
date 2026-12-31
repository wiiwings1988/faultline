// V19 photorealistic casting dies and fixed gameplay projection across Terran, Zerg, and Protoss.
// All three races share the exact V19 photorealistic plate-stamping & micro-patina pipeline — zero flat vector shapes.
import {terranPlateUrl} from '../ui/shared/terran-plate.ts'
import zergPlateUrl from '../../../assets/hud/19/plate-zerg.webp'
import protossPlateUrl from '../../../assets/hud/19/plate-protoss.webp'
import zergNestLeftUrl from '../../../assets/hud/19/zerg-nest-left.webp'
import zergCradleCenterUrl from '../../../assets/hud/19/zerg-cradle-center.webp'
import zergCocoonAdvisorUrl from '../../../assets/hud/19/zerg-cocoon-advisor.webp'
import zergHoodRightUrl from '../../../assets/hud/19/zerg-hood-right.webp'
import zergKitUrl from '../../../assets/hud/19/zerg-kit.webp'
import {makeWallMaps} from './housing-maps.mjs'
import {Relief} from './relief/index.mjs'
import {fantasyFrames} from './relief/fantasy.mjs'
import {hudScale} from './relief/projection.mjs'

const ZERG_OVER = 68

const {min,max,round,floor,abs,hypot,sin}=Math
const clamp=(v,l,h)=>max(l,min(v,h))
const stroke='#474941'

const PLATE_URLS = {
  terran: terranPlateUrl,
  zerg: zergPlateUrl,
  protoss: protossPlateUrl,
}

const DIES_BY_RACE = {
  terran:  [[100,87,416,404],[99,87,414,409],[92,90,422,411],[85,78,426,425],[103,75,422,408],[62,56,452,454]],
  zerg:    [[104,88,411,404],[99,87,414,408],[92,90,421,410],[85,78,426,425],[103,75,422,408],[64,58,450,452]],
  protoss: [[98,100,413,412],[111,95,403,417],[92,92,419,420],[86,82,426,428],[111,92,419,420],[66,62,446,450]],
}

function offscreen(size){
 const c=document.createElement('canvas');c.width=size;c.height=size;return c
}
// The matte surfaces are built once. Their working resolution is independent of monitor DPI.
const wornStock=offscreen(256);
{
 const c=wornStock.getContext('2d'),p=c.createImageData(256,256);
 let seed=239;const dice=()=>((seed=seed*16807%2147483647)/2147483647)
 for(let j=0;j<256;j++)for(let k=0;k<256;k++){
  let i=4*(256*j+k),cloud=Math.cos(k*.17+j*.12)*Math.cos(j*.10)+Math.sin(j*.04+k*.02);
  const speck=(dice()+dice()+dice()-1.5)*41+cloud*9,oil=dice()>.986;
  const l=oil?15:73+speck;
  p.data[i]=l*.93+3;p.data[i+1]=l*.99+2;p.data[i+2]=l+2;p.data[i+3]=255
 }
 c.putImageData(p,0,0)
 for(let i=0;i<540;i++){
  const x=dice()*256,y=dice()*256,l=1+dice()**4*22;
  c.lineWidth=.4+dice()*.85;c.strokeStyle=dice()>.67?'#fff6cd43':'#09090ae0';
  c.globalAlpha=.25+dice()*.45;c.beginPath();c.moveTo(x,y);c.lineTo(x+l,y+l*(dice()-.5));c.stroke()
 }
}

const castCache=new Map();

function foundry(ctx,plate,H,open,walls,race='terran') {
const isZerg = race === 'zerg'
const isProtoss = race === 'protoss'
const dies = DIES_BY_RACE[race] || DIES_BY_RACE.terran

const box=(x,y,w,h,c)=>{ctx.fillStyle=c;ctx.fillRect(x,y,w,h)};
function grad(y,h,a,b){let g=ctx.createLinearGradient(0,y,0,y+h);g.addColorStop(0,a);g.addColorStop(1,b);return g}
function line(x,y,u,v,c=stroke,l=1){ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.strokeStyle=c;ctx.lineWidth=l;ctx.stroke()}
function poly(arr,c,b,l=1){ctx.beginPath();ctx.moveTo(arr[0],arr[1]);for(let i=2;i<arr.length;i+=2)ctx.lineTo(arr[i],arr[i+1]);ctx.closePath();if(c){ctx.fillStyle=c;fill()}function fill(){ctx.fill()}if(b){ctx.lineWidth=l;ctx.strokeStyle=b;ctx.stroke()}}
function ramp(x,y,xx,yy,tones){
 const g=ctx.createLinearGradient(x,y,xx,yy);
 tones.forEach(([pos,c])=>g.addColorStop(pos,c));return g
}
function grunge(x,y,w,h,amount=.58){
 ctx.save();ctx.globalAlpha=amount;
 for(let a=0;a<w;a+=256)for(let b=0;b<h;b+=256){
  const tw=min(256,w-a),th=min(256,h-b);
  ctx.drawImage(wornStock,0,0,tw,th,x+a,y+b,tw,th)
 }
 ctx.restore()
}

function pressMould(id,x,y,w,h,bx,by=bx,surface=1) {
 const a=plate;
 if(!a?.width||w<=0||h<=0){box(x,y,w,h,isZerg?'#1c1316':isProtoss?'#141b26':'#242627');return}
 const xx=[0,dies[id][0]+4,dies[id][2]-4,512],yy=[0,dies[id][1]+4,dies[id][3]-4,512];
 const ox=id%3*512,oy=Math.floor(id/3)*512;
 const cw=Math.max(1,round(w*1.62)),ch=Math.max(1,round(h*1.62))
 const cacheKey=[race,id,cw,ch,round(bx*2),round(by*2),surface].join('/');
 let tile=castCache.get(cacheKey)
 if(!tile){
  const xxB=min(round(bx*1.62),floor(cw/2)),yyB=min(round(by*1.62),floor(ch/2)),dx=[0,xxB,cw-xxB,cw],dy=[0,yyB,ch-yyB,ch]
  tile=offscreen(cw);tile.height=ch;
  const c=tile.getContext('2d');c.imageSmoothingEnabled=true;c.imageSmoothingQuality='high';
  c.fillStyle='#050606';c.fillRect(0,0,cw,ch);
  for(let i=0;i<3;i++)for(let j=0;j<3;j++){
    if(dx[i+1]<=dx[i]||dy[j+1]<=dy[j])continue;
    c.drawImage(a,ox+xx[i],oy+yy[j],xx[i+1]-xx[i],yy[j+1]-yy[j],dx[i],dy[j],dx[i+1]-dx[i],dy[j+1]-dy[j]);
  }
  if(surface<1){c.fillStyle='rgba(2,4,6,'+(1-surface)+')';c.fillRect(0,0,cw,ch)}
  castCache.set(cacheKey,tile)
 }
 ctx.drawImage(tile,x,y,w,h)
}

function metal(x,y,w,h,edge=true){
 if(w<1||h<1)return;
 const inset=min(12,min(w,h)*.2);
 pressMould(5,x,y,w,h,inset,inset,edge?.84:.64)
}

function recess(x,y,w,h,d=4){
 box(x+.5,y+.6,w,h,isProtoss?'#a68b52':isZerg?'#7d6356':'#727166');
 box(x,y,w-1,h-1,'#050605')
 const edge=Math.min(6,d+1)
 box(x+1,y+1,w-3,h-3,grad(y,h,isZerg?'#1c1215':isProtoss?'#131a26':'#181b19',isZerg?'#463033':isProtoss?'#3a4658':'#464643'))
 box(x+edge*.5,y+edge*.5,w-edge-1,h-edge-1,grad(y,h,'#040608','#0b0d10'))
 line(x+3,y+2,x+w-3,y+2,'#020302',2)
}

// Photorealistic vertical spine stamped straight from Die 1 left column `(523, 13, 75, 480)` across ALL 3 races!
function spine(x,y,h){
 box(x,y,12,h,'#070809')
 if(plate?.width)ctx.drawImage(plate,523,13,75,480,x,y,12,h);
 else mechPipe(x+12,y,h,12,true,true)
}

// Photorealistic top rail clasps stamped straight from Die 2 top bar `(1084, 7, 397, 60)` across ALL 3 races!
function hinges(x,y,len,s=1){
 const a=plate;if(!a?.width||len<17)return;
 ctx.save();ctx.translate(x,y);ctx.scale(1,s)
 box(0,0,len,15,'#060708');
 let w=0;
 while(w<len-1){
   const d=min(len-w,128);
   ctx.drawImage(a,1084,7,397,60,w,0,d,15);w+=d
 }
 ctx.restore()
}

function mechPipe(x,y,len,d,vertical=false,ribbed=false){
 if((isZerg || isProtoss) && plate?.width && len > 8){
  // Stamp actual photorealistic crimson sinew / Khaydarin crystal conduit directly from Die 1 `(943, 98, 71, 302)`
  ctx.save()
  if(vertical){
   ctx.drawImage(plate,943,98,71,302,x-d,y,d,len)
  }else{
   ctx.translate(x,y+d);ctx.rotate(-Math.PI/2)
   let pos=0
   while(pos<len-1){
    const seg=min(len-pos,160)
    ctx.drawImage(plate,943,98,71,302,0,pos,d,seg)
    pos+=seg
   }
  }
  ctx.restore()
  return
 }
 ctx.save();ctx.translate(x,y);if(vertical)ctx.rotate(Math.PI/2);
 const g=ramp(0,0,0,d,[[0,'#090b0c'],[.19,'#4c4d49'],[.3,'#aea994'],[.45,'#757365'],[.67,'#393a37'],[.92,'#141716'],[1,'#080b0a']]);
 box(0,0,len,d,g)
 if(ribbed)for(let k=1;k<len;k+=4){box(k,0,1.5,d,'#0b0d0ebf');box(k+1.4,.6,.85,d-2,'#d5d2ba66')}
 for(let k of [3,len-11]){box(k-1,0,11,d,'#030504');box(k,-1,8,d+2,g);box(k+4,-1,1,d+2,'#191a1a')}
 ctx.restore()
}

function caution(x,y,w,h){
 if((isZerg || isProtoss) && plate?.width){
  // Photorealistic recessed conduit channel stamped from Die 1 & wornStock micro-grime (zero flat vector stripes)
  recess(x,y,w,h,1)
  ctx.save();ctx.beginPath();ctx.rect(x+1,y+1,max(1,w-2),max(1,h-2));ctx.clip()
  mechPipe(x+1,y+1,max(2,w-2),max(2,h-2),false,true)
  grunge(x,y,w,h,.22)
  ctx.restore()
  return
 }
 ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();box(x,y,w,h,'#181811');
 for(let j=x-h;j<x+w;j+=13)poly([j,y+h,j+h,y,j+h+6,y,j+6,y+h],'#b1984c')
 grunge(x,y,w,h,.27);ctx.restore()
}

function baseFrame(y,w){
 const h=H-y,br=w-466,xc=open?br-15:br-141;
 ctx.save();ctx.shadowColor='#050706';ctx.shadowBlur=12;ctx.shadowOffsetY=-4;
 box(0,y+11,w,h-11,'#090a0b');ctx.restore();
 box(0,y+10,w,h-10,isZerg?'#110c0e':isProtoss?'#0c111a':'#0e1111');
 metal(198,y+9,w-196,h-8,false)
 const rail=(x,r,step,amt)=>{
   let width=r-x;
   if(width<10)return;
   const a=y+step;
   ctx.save();ctx.beginPath();ctx.moveTo(x-4,y+24);ctx.lineTo(x+10,a);ctx.lineTo(r-11,a);ctx.lineTo(r+3,y+24);ctx.lineTo(r+3,H);ctx.lineTo(x-4,H);ctx.closePath();ctx.clip();
   pressMould(5,x-4,a,width+7,h-step,17,13,.85)
   line(x+9,a+1,r-12,a+1,isProtoss?'#d5b774':isZerg?'#a88e7a':'#9d9a8c',1);
   ctx.restore()
   const a0=plate;
   if(!a0?.width||width<65)return;
   const yy=a+3;
   if(width<148){
    if(step<0){
     ctx.drawImage(a0,536,913,471,80,x+7,yy,width-14,13);
     box(x+width*.5-20,yy+5,40,7,'#0a0b0c');
     const ledOn  = isProtoss ? '#70cbe6' : isZerg ? '#c98849' : '#8a9a65'
     const ledCap = isProtoss ? '#c8f0ff' : isZerg ? '#ebd0a7' : '#c0b990'
     const ledOff = isProtoss ? '#1c2f3f' : isZerg ? '#36231d' : '#34392a'
     for(let i=0;i<6;i++){
       const t=x+width*.5-18+i*6;
       const lit=i<4;
       box(t,yy+6,4,4,lit?ledOn:ledOff);
       box(t,yy+6,4,1,lit?ledCap:'#504c41')
     }
    }else hinges(x+12,a+3,width-24,amt)
   }else if(step<0){
    hinges(x+14,yy,79,.89);hinges(x+width-112,yy,94,.87)
    box(x+96,yy+1,width-212,11,'#0c0c0e');
    ctx.drawImage(a0,30,914,430,68,x+96,yy+1,width-212,10)
    if(width>280){
     caution(x+104,yy+2,53,7)
     for(let i=0;i<5;i++)ctx.drawImage(a0,945,543,58,41,x+168+i*27,yy+1,27,9)
    }
   }else {
    box(x+11,yy,width-22,7,'#090a0c')
    mechPipe(x+12,yy,width-24,7,false,true);
    const plates=1+Math.floor((width-78)/219)
    for(let a1=0;a1<plates;a1++){
      const xx=x+width/plates*(a1+.5)
      ctx.drawImage(a0,147,3,216,66,xx-29,yy-2,58,11)
    }
   }
 };
 rail(207,min(343,br),0,.84)
 rail(344,xc,8,.57)
 if(!open)rail(xc,br,-7,1.1)
 rail(br,w,-2,.91)
 for(let x of [208,br-4,w-14])spine(x,y+19,h-25)
 const a=plate;
 if(a?.width){
   for(const [start,end] of [[211,br-1],[br-1,w]]){
    const size=end-start;
    if(size<=2)continue;
    const slices=Math.ceil(size/273);
    for(let i=0;i<slices;i++){
      const x=start+i*size/slices,dx=size/slices
      ctx.drawImage(a,1026,948,504,74,x,H-16,dx,16)
      if(dx<80)continue;
      if(i%2===0)ctx.drawImage(a,561,918,398,84,x+13,H-16,dx-26,15)
      else {
        box(x+18,H-13,dx-36,9,'#050606');
        mechPipe(x+20,H-12,dx-40,7,false,false)
        ctx.drawImage(a,147,3,216,66,x+dx*.5-29,H-16,58,13)
      }
    }
   }
 }
}

function vent(x,y,w,h){
 recess(x,y,w,h,2);
 const barCol = isProtoss ? '#7c622e' : isZerg ? '#4a3133' : '#404442'
 const rimCol = isProtoss ? '#dec07b' : isZerg ? '#a98c78' : '#93938b'
 for(let j=y+4;j<y+h-3;j+=4) {
  box(x+3,j,w-6,1.7,barCol);box(x+3,j,w-6,.6,rimCol)
 }
}

function deckCover(x,y,w,h){
 metal(x,y,w,h);
 vent(x+9,y+14,w-18,h*.28);
 mechPipe(x+21,y+h*.4,h*.46,11,true,true);
 mechPipe(x+w-9,y+h*.4,h*.46,11,true,false);
 if(w>59)vent(x+25,y+h*.41,w-49,h*.44);
 caution(x+10,y+h-15,w-20,7)
}

 // Fixed orthographic camera used in gameplay. One die unit always spans one HUD unit.
 const pitch=.232, lift=sin(pitch)
 const proj=(x,y,z=0)=>({x,y:y-lift*z})
 const cam={P:pitch,Y:0,vx:0,vy:lift,t:0}
 function plane(z){ctx.translate(0,-lift*z)}
 function clipped(x,y,w,h,c) {
   return [[x+c,y],[x+w-c,y],[x+w,y+c],[x+w,y+h-c],[x+w-c,y+h],[x+c,y+h],[x,y+h-c],[x,y+c]]
 }
 function polygon(a){
   ctx.moveTo(a[0][0],a[0][1]);for(let i=1;i<a.length;i++)ctx.lineTo(a[i][0],a[i][1]);ctx.closePath()
 }
 function path(a){
   ctx.beginPath();polygon(a)
 }
 function sides(loop,z0,z1,kind='riser',inner=false){
   const len=loop.length
   for(let i=0;i<len;i++){
    const [x,y]=loop[i],[tx,ty]=loop[(i+1)%len],wx=tx-x,wy=ty-y,Wt=hypot(wx,wy);
    if(Wt<.05)continue;
    let nx=wy/Wt,ny=-wx/Wt,v=nx*cam.vx+ny*cam.vy;
    if(inner?v>=-.001:v<=.001)continue;
    let reverse=wx<-.01||(wy>0&&abs(wx)<.01);
    const a=proj(reverse?tx:x,reverse?ty:y,z1),b=proj(reverse?x:tx,reverse?y:ty,z1),
      d=proj(reverse?tx:x,reverse?ty:y,z0)
    const h=z1-z0,m=inner?null:kind==='base'?(Wt<60?null:Wt>245?walls?.long:walls?.side):Wt>17?walls?.riser:null
    ctx.save()
    ctx.transform((b.x-a.x)/Wt,(b.y-a.y)/Wt,(d.x-a.x)/h,(d.y-a.y)/h,a.x,a.y)
    const factor=.55-.27*nx-.21*ny+.12*Math.cos(cam.Y+1.6)
    if(m){
      const rep=kind==='base'?Math.max(1,Math.round(Wt/(Wt>245?485:200))):Math.max(1,Math.round(Wt/150));
      ctx.fillStyle=isZerg?'#23181a':isProtoss?'#171d28':'#262927';ctx.fillRect(-.12,-.25,Wt+.24,h+.5)
      for(let n=0;n<rep;n++)ctx.drawImage(m,n*Wt/rep-.09,-.18,Wt/rep+.18,h+.39);
      box(0,0,Wt,h,'rgba(3,6,8,'+clamp(.60-factor*.66,.02,.51)+')')
    }else{
      const hiCol=isProtoss?(factor>.55?'#856d3b':'#343f50'):isZerg?(factor>.55?'#563e3f':'#332325'):(factor>.55?'#555956':'#343536')
      const loCol=isProtoss?'#0c1018':isZerg?'#140d0f':'#141516'
      ctx.fillStyle=inner?grad(0,h,'#141611','#060707'):grad(0,h,hiCol,loCol)
      ctx.fillRect(-.23,-.4,Wt+.46,h+.8)
    }
    if(!inner){
     box(0,0,Wt,min(h*.38,1.45),'#161718c5')
     box(0,h-1.2,Wt,1.2,'#0b0d10ad')
     if(h>5&&kind!=='base')box(0,h*.56,Wt,h*.12,isProtoss?'#dec07a38':isZerg?'#a6887233':'#7b807439')
    }
    ctx.restore()
   }
 }
 function bevel(loop,z,amount=1){
   ctx.save();plane(z);ctx.lineCap='round'
   const hiRgb = isProtoss ? '238,210,144' : isZerg ? '214,190,166' : '228,217,189'
   for(let i=0;i<loop.length;i++){
    const a=loop[i],b=loop[(i+1)%loop.length],ux=b[0]-a[0],uy=b[1]-a[1],len=hypot(ux,uy)||1,
     normal=(ux*(.73-.44*sin(cam.P))-uy*(.56+.41*sin(cam.Y)))/len;
    const light=clamp(.44*normal+.12+cam.t*.03,-.52,.60);
    line(a[0],a[1],b[0],b[1],light>0?'rgba('+hiRgb+','+light+')':'rgba(7,8,10,'+(-light+.29)+')',amount)
   }
   ctx.restore()
 }

 function raised(id,x,y,w,h,z,border) {
   const loop=clipped(x,y,w,h,8)
   ctx.save()
   ctx.shadowColor='#000'
   ctx.shadowOffsetY=5
   ctx.shadowOffsetX=4
   ctx.shadowBlur=11
   path(loop)
   ctx.fillStyle='#060707'
   ctx.fill()
   ctx.restore()
   sides(loop,0,z)
   ctx.save()
   plane(z)
   path(loop)
   ctx.clip()
   pressMould(id,x,y,w,h,border)
   ctx.restore()
   bevel(loop,z,1.25)
 }
 function deck(w) {
   const y=H-183, x=w-461
   ctx.save()
   ctx.translate(0,-12)
   sides(clipped(1,H-192,w-2,192,11),-52,-47,'foot')
   sides(clipped(0,H-193,w,193,10),-47,0,'base')
   baseFrame(H-202,w)
   metal(221,y,x-234,168)
   metal(x,y,442,168)
   raised(0,0,H-214,214,214,28,25)
   if (open) {
     const slot=w>=819?125:0
     if (slot) raised(1,221,y+6,slot,140,19,11)
     if (x-237-slot>28) deckCover(224+slot,y+2,x-237-slot,158)
   } else {
     raised(1,227,y+38,113,125,21,11)
     raised(2,x-139,y+2,120,120,31,11)
     pressMould(5,x+5,y+5,260,158,8,9,.86)
     pressMould(5,x+268,y+4,169,160,8,10,.95)
     spine(x+262,y+12,143)
   }
   ctx.restore()
 }
 return {deck,pressMould,spine}
}

/** Bake hollow 512x512 modal frame & seamless 256x256 backing tile from the racial mother plate. */
function bakeRacialModalVars(plate, race) {
  const out = {}
  {
    const size = 256, half = 128
    const sc = offscreen(size), sctx = sc.getContext('2d')
    sctx.drawImage(plate, 1024 + 128, 512 + 128, size, size, 0, 0, size, size)
    const src = sctx.getImageData(0, 0, size, size).data
    const dc = offscreen(size), dctx = dc.getContext('2d')
    const img = dctx.createImageData(size, size), dst = img.data
    const w = new Float32Array(size)
    for (let i = 0; i < size; i++) { const s = Math.sin(Math.PI * i / size); w[i] = s * s }
    for (let y = 0; y < size; y++) {
      const wy = w[y], iwy = 1 - wy, ys = (y + half) & 255
      for (let x = 0; x < size; x++) {
        const wx = w[x], iwx = 1 - wx, xs = (x + half) & 255
        const i00 = (y * size + x) * 4, i10 = (y * size + xs) * 4, i01 = (ys * size + x) * 4, i11 = (ys * size + xs) * 4
        const w00 = wx * wy, w10 = iwx * wy, w01 = wx * iwy, w11 = iwx * iwy
        dst[i00]     = min(255, round((src[i00]*w00 + src[i10]*w10 + src[i01]*w01 + src[i11]*w11) * 0.36 + 4))
        dst[i00 + 1] = min(255, round((src[i00+1]*w00 + src[i10+1]*w10 + src[i01+1]*w01 + src[i11+1]*w11) * 0.36 + 4))
        dst[i00 + 2] = min(255, round((src[i00+2]*w00 + src[i10+2]*w10 + src[i01+2]*w01 + src[i11+2]*w11) * 0.36 + 6))
        dst[i00 + 3] = 255
      }
    }
    dctx.putImageData(img, 0, 0)
    out['--hud-modal-tile'] = 'url(' + dc.toDataURL('image/webp', 0.9) + ')'
  }
  {
    // Symmetric Die-2 racial carapace/gold-crystal outer frame (`1024..1536, 0..512`):
    // smooths out center buckles along all 4 rails and cross-blends `slice = 136` seams
    // so `border-image-repeat: round` has zero left plumbing pipes, zero clamps, and zero seams.
    const c = offscreen(512), ctx = c.getContext('2d')
    ctx.drawImage(plate, 1024, 0, 512, 512, 0, 0, 512, 512)
    const img = ctx.getImageData(0, 0, 512, 512), fd = img.data
    const orig = new Uint8ClampedArray(fd)
    const wSpan = 120
    for (let d = 0; d < wSpan; d++) {
      const t = 0.5 - 0.5 * Math.cos(Math.PI * (d + 0.5) / wSpan)
      const it = 1 - t
      const sA = 142 + (d % 60), sB = 310 + (d % 60)
      for (const [y0, y1] of [[0, 108], [396, 512]]) {
        for (let y = y0; y < y1; y++) {
          const dstI = (y * 512 + (196 + d)) * 4
          const iA = (y * 512 + sA) * 4, iB = (y * 512 + sB) * 4
          fd[dstI]     = round(orig[iA] * it + orig[iB] * t)
          fd[dstI + 1] = round(orig[iA + 1] * it + orig[iB + 1] * t)
          fd[dstI + 2] = round(orig[iA + 2] * it + orig[iB + 2] * t)
        }
      }
      for (const [x0, x1] of [[0, 108], [396, 512]]) {
        for (let x = x0; x < x1; x++) {
          const dstI = ((196 + d) * 512 + x) * 4
          const iA = (sA * 512 + x) * 4, iB = (sB * 512 + x) * 4
          fd[dstI]     = round(orig[iA] * it + orig[iB] * t)
          fd[dstI + 1] = round(orig[iA + 1] * it + orig[iB + 1] * t)
          fd[dstI + 2] = round(orig[iA + 2] * it + orig[iB + 2] * t)
        }
      }
    }

    const vis = new Uint8Array(512 * 512), q = new Int32Array(512 * 512)
    let head = 0, tail = 0
    vis[256 * 512 + 256] = 1; q[tail++] = 256 * 512 + 256
    while (head < tail) {
      const idx = q[head++], p = idx * 4
      fd[p + 3] = 0
      const x = idx & 511, y = idx >> 9
      for (const n of [x > 0 ? idx - 1 : -1, x < 511 ? idx + 1 : -1, y > 0 ? idx - 512 : -1, y < 511 ? idx + 512 : -1]) {
        if (n >= 0 && !vis[n] && fd[n * 4] + fd[n * 4 + 1] + fd[n * 4 + 2] <= 26) { vis[n] = 1; q[tail++] = n }
      }
    }

    const sl = 136, blend = 16
    for (const [y0, y1] of [[0, sl], [512 - sl, 512]]) {
      for (let y = y0; y < y1; y++) {
        for (let k = 0; k < blend; k++) {
          const wb = 0.5 * (1 - k / blend)
          const iL = (y * 512 + (sl + k)) * 4, iR = (y * 512 + (511 - sl - k)) * 4
          for (let ch = 0; ch < 4; ch++) {
            const vL = fd[iL + ch], vR = fd[iR + ch]
            fd[iL + ch] = round(vL * (1 - wb) + vR * wb)
            fd[iR + ch] = round(vR * (1 - wb) + vL * wb)
          }
        }
      }
    }
    for (const [x0, x1] of [[0, sl], [512 - sl, 512]]) {
      for (let x = x0; x < x1; x++) {
        for (let k = 0; k < blend; k++) {
          const wb = 0.5 * (1 - k / blend)
          const iT = ((sl + k) * 512 + x) * 4, iB = ((511 - sl - k) * 512 + x) * 4
          for (let ch = 0; ch < 4; ch++) {
            const vT = fd[iT + ch], vB = fd[iB + ch]
            fd[iT + ch] = round(vT * (1 - wb) + vB * wb)
            fd[iB + ch] = round(vB * (1 - wb) + vT * wb)
          }
        }
      }
    }
    ctx.putImageData(img, 0, 0)
    out['--hud-modal-frame'] = 'url(' + c.toDataURL('image/webp', 0.92) + ')'
  }
  {
    // Boltless Die-3 carved chitin / forged obsidian-gold titleplate (`0..512, 512..1024`)
    const c = offscreen(512), ctx = c.getContext('2d')
    ctx.drawImage(plate, 0, 512, 512, 512, 0, 0, 512, 512)
    const img = ctx.getImageData(0, 0, 512, 512), fd = img.data
    for (let y = 74; y < 438; y++) {
      for (let x = 76; x < 436; x++) {
        const edge = min(x - 75, 436 - x, y - 73, 438 - y)
        fd[(y * 512 + x) * 4 + 3] = edge >= 4 ? 0 : round(255 * (4 - edge) / 4)
      }
    }
    ctx.putImageData(img, 0, 0)
    out['--hud-modal-plate'] = 'url(' + c.toDataURL('image/webp', 0.9) + ')'
  }
  {
    const dies = DIES_BY_RACE[race]
    const xx = [0, dies[3][0] + 4, dies[3][2] - 4, 512], yy = [0, dies[3][1] + 4, dies[3][3] - 4, 512]
    const cw = 260, ch = 96, bx = 28, by = 24
    const dx = [0, bx, cw - bx, cw], dy = [0, by, ch - by, ch]
    for (const accent of [false, true]) {
      const c = offscreen(cw); c.height = ch
      const ctx = c.getContext('2d'); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high'
      ctx.fillStyle = '#050508'; ctx.fillRect(0, 0, cw, ch)
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
        ctx.drawImage(plate, xx[i], 512 + yy[j], xx[i+1]-xx[i], yy[j+1]-yy[j], dx[i], dy[j], dx[i+1]-dx[i], dy[j+1]-dy[j])
      }
      if (accent) {
        ctx.save()
        ctx.globalCompositeOperation = 'overlay'
        const g = ctx.createLinearGradient(0, 6, 0, ch - 6)
        if (race === 'zerg') {
          g.addColorStop(0, '#dba05e'); g.addColorStop(0.55, '#8e401d'); g.addColorStop(1, '#3b150d')
        } else {
          g.addColorStop(0, '#ecd088'); g.addColorStop(0.55, '#8f6e30'); g.addColorStop(1, '#382910')
        }
        ctx.fillStyle = g; ctx.fillRect(6, 6, cw - 12, ch - 12)
        ctx.restore()
        ctx.strokeStyle = race === 'zerg' ? 'rgba(226,174,112,0.52)' : 'rgba(242,216,148,0.56)'
        ctx.lineWidth = 1.4; ctx.strokeRect(10.5, 10.5, cw - 21, ch - 21)
      }
      out[accent ? '--hud-key-accent' : '--hud-key-base'] = 'url(' + c.toDataURL('image/webp', 0.92) + ')'
    }
  }
  return out
}

function bakeCastVars(plate, walls, race) {
 const vars = {}
 const tile = offscreen(1)
 for(const [name,id,w,h,b] of [['key',3,118,34,7],['square',3,50,50,7],['bezel',2,68,68,8],['case',5,424,690,15]]){
   tile.width=w*2;tile.height=h*2
   const c=tile.getContext('2d')
   c.scale(2,2)
   const die=foundry(c,plate,h,false,walls,race)
   die.pressMould(id,0,0,w,h,b)
   if(name==='case')die.spine(0,0,h)
   vars['--'+name+'-cast']='url('+(name==='case'?tile.toDataURL('image/webp',.9):tile.toDataURL())+')'
 }
 if (race !== 'terran') {
   Object.assign(vars, bakeRacialModalVars(plate, race))
 }
 return vars
}

function sliceSpriteUrl(img, sx, sy, sw, sh, mime = 'image/webp') {
  const c = offscreen(sw)
  c.height = sh
  const ctx = c.getContext('2d')
  ctx.clearRect(0, 0, sw, sh)
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh)
  return 'url(' + c.toDataURL(mime, 0.92) + ')'
}

function bakeZergKitVars(kitImg, modalFrameImg, advisorRingImg) {
  return {
    '--zerg-pod-cast': sliceSpriteUrl(kitImg, 0, 0, 192, 192),
    '--zerg-btn-slice': sliceSpriteUrl(kitImg, 192, 0, 192, 80),
    '--zerg-btn-amber': sliceSpriteUrl(kitImg, 192, 88, 192, 80),
    '--zerg-top-trim': sliceSpriteUrl(kitImg, 0, 280, 512, 36),
    '--zerg-top-tile': sliceSpriteUrl(kitImg, 0, 328, 128, 128),
    '--zerg-rib-edge': sliceSpriteUrl(kitImg, 448, 0, 64, 256),
    '--zerg-modal-frame': sliceSpriteUrl(modalFrameImg, 0, 0, modalFrameImg.width, modalFrameImg.height),
    '--zerg-advisor-ring': sliceSpriteUrl(advisorRingImg, 0, 0, advisorRingImg.width, advisorRingImg.height),
  }
}

function drawBroodChamber(ctx, x, y, w, h, alpha = 0.72) {
  if (w < 16 || h < 16) return
  const r = min(14, w * 0.2, h * 0.2)
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
  const g = ctx.createLinearGradient(0, y, 0, y + h)
  g.addColorStop(0, `rgba(6, 2, 4, ${min(0.92, alpha + 0.12)})`)
  g.addColorStop(0.5, `rgba(9, 4, 6, ${alpha})`)
  g.addColorStop(1, `rgba(13, 5, 8, ${min(0.9, alpha + 0.06)})`)
  ctx.fillStyle = g
  ctx.fill()
  ctx.lineWidth = 1.2
  ctx.strokeStyle = 'rgba(116, 74, 62, 0.42)'
  ctx.stroke()
  ctx.restore()
}

/**
 * Disciplined, mostly-level, 1:1 non-stretching StarCraft II Zerg brood console renderer.
 * - Preserves the approved Left Horned Leviathan Minimap Nest (`zerg-nest-left.webp`).
 * - Tiles `zerg-cradle-center.webp` (`512x216`) horizontally at 1:1 native pixel scale across
 *   `y = 18..234` (`0%` stretching at any aspect ratio, `100%` opaque above `#arena`'s `y = 36`
 *   cutoff so `#202731` grey blocks can never appear, and enclosing all command icons cleanly).
 * - Frames `.radio .glass` (`100x100` `1:1` square) with a level `134x134` chitin ocular ring
 *   that neither distorts Izsha's portrait nor clips `"虫群意志"`.
 */
function renderZergOrganicDeck(bgCtx, fgCtx, sprites, width, H, open) {
  const {nestLeft, cradleCenter, cocoonAdvisor, kit} = sprites

  // 1. Solid dark safety backing strictly below y = 28 (`8px` above `#arena`'s `y = 36` cutoff)
  bgCtx.fillStyle = '#0c0507'
  bgCtx.fillRect(16, 28, max(1, width - 16), H - 28)

  // 2. 1:1 native-scale horizontally tiled flat-topped Zerg console body (`512x216` at `y = 18..234`)
  //    Zero horizontal stretching across 1280px..3840px monitors!
  const tileW = cradleCenter.width || 512
  const tileH = cradleCenter.height || 216
  for (let x = 184; x < width; x += tileW) {
    const sw = min(tileW, Math.ceil(width - x))
    bgCtx.drawImage(cradleCenter, 0, 0, sw, tileH, x, 18, sw, 216)
  }

  // 3. Recessed brood chambers enclosing every functional zone with clean organic margins
  if (open) {
    const slot = width >= 819 ? 116 : 0
    if (slot) drawBroodChamber(bgCtx, 224, 44, slot, 128, 0.68)
    const midX = 224 + (slot ? slot + 8 : 0)
    const midW = width - 478 - midX
    if (midW > 28) drawBroodChamber(bgCtx, midX, 37, midW, 170, 0.64)
    drawBroodChamber(bgCtx, width - 458, 35, 437, 174, 0.74)
  } else {
    drawBroodChamber(bgCtx, 221, 36, max(40, width - 605 - 221), 170, 0.62)
    drawBroodChamber(bgCtx, width - 458, 34, 261, 174, 0.76)
    drawBroodChamber(bgCtx, width - 184, 34, 163, 174, 0.76)
  }

  // 4. Pure biological calcified bone-rib & sinew septums (zero pipes or metal clamps!)
  if (kit?.width) {
    bgCtx.drawImage(kit, 392, 0, 44, 190, width - 479, 31, 22, 178)
    if (!open) bgCtx.drawImage(kit, 392, 0, 44, 190, width - 201, 31, 20, 178)
  }

  // 5. Level 1:1 Izsha advisor chitin ring (`134x134` centered on `100x100` `.radio .glass` `(width - 540, 94)`)
  if (!open) {
    bgCtx.drawImage(cocoonAdvisor, 0, 0, cocoonAdvisor.width, cocoonAdvisor.height, width - 607, 27, 134, 134)
  }

  // 6. Producer-approved Left Horned Leviathan Minimap Brood-Nest around `.radar` (`(107, 109)`)
  bgCtx.drawImage(nestLeft, 0, 0, nestLeft.width, nestLeft.height, -21, -84, 310, 320)

  // 7. Foreground bone-fang rim (`z-index: 4`, `pointer-events: none`)
  //    Strictly clipped above `.radio .readout` (`y <= 158 < 168`) so `"虫群意志"` is never clipped!
  if (fgCtx) {
    fgCtx.save()
    fgCtx.beginPath()
    fgCtx.rect(8, 10, 198, 198)
    if (!open) {
      fgCtx.rect(width - 602, 29, 124, 129)
    }
    fgCtx.clip()
    fgCtx.drawImage(nestLeft, 0, 0, nestLeft.width, nestLeft.height, -21, -84, 310, 320)
    if (!open) {
      fgCtx.drawImage(cocoonAdvisor, 0, 0, cocoonAdvisor.width, cocoonAdvisor.height, width - 607, 27, 134, 134)
    }
    fgCtx.restore()
  }
}

export class Housing {
  themes = new Map()
  zergOrganic = null
  race = 'terran'
  appliedRace = ''
  signature = ''

  constructor(host) {
    this.host = host
    this.relief = new Relief(host)
    this.canvas = host.querySelector('.housing')
    this.fgCanvas = host.querySelector('.housing-fg')
    this.#ensureTheme('terran')
  }

  #ensureZergOrganic() {
    if (this.zergOrganic) return this.zergOrganic
    const state = {
      nestLeft: new Image(),
      cradleCenter: new Image(),
      cocoonAdvisor: new Image(),
      hoodRight: new Image(),
      kit: new Image(),
      kitVars: null,
      ready: false,
    }
    this.zergOrganic = state
    let loaded = 0
    let resolveReady
    const readyPromise = new Promise(r => { resolveReady = r })
    state.readyPromise = readyPromise
    const onPart = () => {
      loaded++
      if (loaded < 5) return
      state.kitVars = bakeZergKitVars(state.kit, state.hoodRight, state.cocoonAdvisor)
      state.ready = true
      const zergTheme = this.themes.get('zerg')
      if (zergTheme?.vars) Object.assign(zergTheme.vars, state.kitVars)
      if (this.race === 'zerg') {
        this.appliedRace = ''
        if (zergTheme?.vars) this.#applyVars('zerg', zergTheme.vars)
        else this.#applyVars('zerg-kit', state.kitVars)
        this.signature = ''
        if (this.lastArgs) this.render(...this.lastArgs)
      }
      resolveReady()
    }
    const onFail = () => {
      loaded++
      if (loaded >= 5) resolveReady()
    }
    state.nestLeft.onload = onPart
    state.cradleCenter.onload = onPart
    state.cocoonAdvisor.onload = onPart
    state.hoodRight.onload = onPart
    state.kit.onload = onPart
    state.nestLeft.onerror = onFail
    state.cradleCenter.onerror = onFail
    state.cocoonAdvisor.onerror = onFail
    state.hoodRight.onerror = onFail
    state.kit.onerror = onFail
    state.nestLeft.src = zergNestLeftUrl
    state.cradleCenter.src = zergCradleCenterUrl
    state.cocoonAdvisor.src = zergCocoonAdvisorUrl
    state.hoodRight.src = zergHoodRightUrl
    state.kit.src = zergKitUrl
    return state
  }

  #ensureTheme(race) {
    let entry = this.themes.get(race)
    if (race === 'zerg') this.#ensureZergOrganic()
    if (entry) return entry
    const img = new Image()
    let resolveReady
    const readyPromise = new Promise(r => { resolveReady = r })
    entry = {plate: img, walls: null, vars: null, ready: false, readyPromise}
    this.themes.set(race, entry)
    img.onload = () => {
      entry.walls = makeWallMaps(img, race)
      entry.vars = bakeCastVars(img, entry.walls, race)
      if (race === 'zerg' && this.zergOrganic?.kitVars) {
        Object.assign(entry.vars, this.zergOrganic.kitVars)
      }
      entry.ready = true
      if (this.race === race) {
        this.appliedRace = ''
        this.#applyVars(race, entry.vars)
        this.signature = ''
        if (this.lastArgs) this.render(...this.lastArgs)
      }
      resolveReady()
    }
    img.onerror = () => resolveReady()
    img.src = PLATE_URLS[race] || PLATE_URLS.terran
    return entry
  }

  async prepareRace(race = 'terran', rules = 'starcraft') {
    // Only the V19 fallback and its stock button casts are limited to three dies.
    const normRace = race === 'zerg' || race === 'protoss' ? race : 'terran'
    const faction = Object.hasOwn(fantasyFrames,race) ? race : normRace
    const theme = this.#ensureTheme(normRace)
    const jobs = [theme.ready ? Promise.resolve() : theme.readyPromise, this.relief.prepare(faction,rules)]
    if (normRace === 'zerg') {
      const zergOrg = this.#ensureZergOrganic()
      if (!zergOrg.ready) jobs.push(zergOrg.readyPromise)
    }
    await Promise.all(jobs)
  }

  #applyVars(race, vars) {
    if (!vars || this.appliedRace === race) return
    this.appliedRace = race
    for (const [k, v] of Object.entries(vars)) {
      this.host.style.setProperty(k, v)
    }
  }

  render(open, quick = false, race = 'terran', seconds = 0, pulse = 0, rules = 'starcraft') {
    if(!innerWidth || !innerHeight)return
    // Only the V19 fallback and its stock button casts are limited to three dies.
    const normRace = race === 'zerg' || race === 'protoss' ? race : 'terran'
    const faction = Object.hasOwn(fantasyFrames,race) ? race : normRace
    this.lastArgs = [open, quick, faction, seconds, pulse, rules]
    if (this.race !== normRace) {
      this.race = normRace
      this.signature = ''
    }
    if (this.host.dataset.race !== faction) {
      this.host.dataset.race = faction
    }

    const theme = this.#ensureTheme(normRace)
    const zergOrg = normRace === 'zerg' ? this.#ensureZergOrganic() : null
    const useZergOrg = normRace === 'zerg' && !!zergOrg?.ready
    const activeTheme = theme.ready ? theme : this.themes.get('terran')
    if (theme.ready) this.#applyVars(normRace, theme.vars)
    else if (useZergOrg && zergOrg.kitVars) this.#applyVars('zerg-kit', zergOrg.kitVars)

    const scale=hudScale(innerWidth,innerHeight)
    const dpr=min(2,devicePixelRatio)
    const width=innerWidth/scale-(open&&!quick?424:0)
    this.relief.render(faction,width,scale,open,seconds,pulse,rules)
    const key=[faction,rules,theme.ready,useZergOrg,width,innerHeight,scale,dpr,open,quick,!!activeTheme?.walls].join()
    if(this.signature===key)return
    this.signature=key
    const style=this.host.style
    style.setProperty('--scale',scale)
    style.setProperty('--span',width+'px')
    style.setProperty('--panel-height',(innerHeight-48)/scale+'px')
    this.host.dataset.panel=open?'production':'combat'
    this.host.classList.toggle('quick',quick)
    this.host.classList.toggle('compact',width<(open?960:1320))

    const canvas=this.canvas
    const fgCanvas=this.fgCanvas
    if (useZergOrg) {
      const totalH = 234 + ZERG_OVER
      const cw = Math.round(width * scale * dpr)
      const ch = Math.round(totalH * scale * dpr)
      canvas.width = cw
      canvas.height = ch
      const ctx = canvas.getContext('2d')
      ctx.setTransform(cw / width, 0, 0, ch / totalH, 0, 0)
      ctx.imageSmoothingEnabled = true
      ctx.imageSmoothingQuality = 'high'
      ctx.clearRect(0, 0, width, totalH)

      let fgCtx = null
      if (fgCanvas) {
        fgCanvas.width = cw
        fgCanvas.height = ch
        fgCtx = fgCanvas.getContext('2d')
        fgCtx.setTransform(cw / width, 0, 0, ch / totalH, 0, 0)
        fgCtx.imageSmoothingEnabled = true
        fgCtx.imageSmoothingQuality = 'high'
        fgCtx.clearRect(0, 0, width, totalH)
        fgCtx.save()
        fgCtx.translate(0, ZERG_OVER)
      }
      ctx.save()
      ctx.translate(0, ZERG_OVER)
      renderZergOrganicDeck(ctx, fgCtx, zergOrg, width, 234, open)
      ctx.restore()
      if (fgCtx) fgCtx.restore()
      return
    }

    if (fgCanvas && fgCanvas.width) {
      fgCanvas.width = 0
      fgCanvas.height = 0
    }
    if(!activeTheme?.walls)return
    canvas.width=Math.round(width*scale*dpr)
    canvas.height=Math.round(234*scale*dpr)
    const ctx=canvas.getContext('2d')
    ctx.setTransform(canvas.width/width,0,0,canvas.height/234,0,0)
    foundry(ctx,activeTheme.plate,234,open,activeTheme.walls,theme.ready?normRace:'terran').deck(width)
  }

  dispose() {
    for (const tile of castCache.values()) {
      if (tile) { tile.width = 0; tile.height = 0 }
    }
    castCache.clear()
    for (const entry of this.themes.values()) {
      if (entry?.plate) entry.plate.src = ''
      entry.walls = null
      entry.vars = null
    }
    this.themes.clear()
    if (this.zergOrganic) {
      this.zergOrganic.nestLeft.src = ''
      this.zergOrganic.cradleCenter.src = ''
      this.zergOrganic.cocoonAdvisor.src = ''
      this.zergOrganic.hoodRight.src = ''
      this.zergOrganic.kit.src = ''
      this.zergOrganic.kitVars = null
      this.zergOrganic = null
    }
    this.relief?.dispose?.()
    if (this.canvas) {
      this.canvas.width = 0
      this.canvas.height = 0
    }
    if (this.fgCanvas) {
      this.fgCanvas.width = 0
      this.fgCanvas.height = 0
    }
    this.lastArgs = null
  }
}
