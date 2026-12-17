// V19 casting dies and fixed gameplay projection. The key faces remain native buttons,
// so input, text layout and keyboard focus share their visible bounds.
import plateUrl from '../../../assets/hud/19/plate.png'
import {makeWallMaps} from './housing-maps.mjs'

const {min,max,round,floor,abs,hypot,sin}=Math
const clamp=(v,l,h)=>max(l,min(v,h))
const stroke='#474941'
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

function foundry(ctx,plate,H,open,walls) {
const box=(x,y,w,h,c)=>{ctx.fillStyle=c;ctx.fillRect(x,y,w,h)};
function grad(y,h,a,b){let g=ctx.createLinearGradient(0,y,0,y+h);g.addColorStop(0,a);g.addColorStop(1,b);return g}
function line(x,y,u,v,c=stroke,l=1){ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.strokeStyle=c;ctx.lineWidth=l;ctx.stroke()}
function poly(arr,c,b,l=1){ctx.beginPath();ctx.moveTo(arr[0],arr[1]);for(let i=2;i<arr.length;i+=2)ctx.lineTo(arr[i],arr[i+1]);ctx.closePath();if(c){ctx.fillStyle=c;ctx.fill()}if(b){ctx.lineWidth=l;ctx.strokeStyle=b;ctx.stroke()}}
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
// Orthographic castings. Each piece keeps its die corners while the center telescopes.
const dies=[[100,87,416,404],[99,87,414,409],[92,90,422,411],[85,78,426,425],[103,75,422,408],[62,56,452,454]];
const castCache=new Map();
function pressMould(id,x,y,w,h,bx,by=bx,surface=1) {
 const a=plate;
 if(!a?.width||w<=0||h<=0){box(x,y,w,h,'#242627');return}
 const xx=[0,dies[id][0]+4,dies[id][2]-4,512],yy=[0,dies[id][1]+4,dies[id][3]-4,512];
 const ox=id%3*512,oy=Math.floor(id/3)*512;
 const cw=Math.max(1,round(w*1.62)),ch=Math.max(1,round(h*1.62))
 const cacheKey=[id,cw,ch,round(bx*2),round(by*2),surface].join('/');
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
  if(surface<1){c.fillStyle='rgba(1,4,5,'+(1-surface)+')';c.fillRect(0,0,cw,ch)}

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
 box(x+.5,y+.6,w,h,'#727166');
 box(x,y,w-1,h-1,'#050605')
 const edge=Math.min(6,d+1)
 box(x+1,y+1,w-3,h-3,grad(y,h,'#181b19','#464643'))
 box(x+edge*.5,y+edge*.5,w-edge-1,h-edge-1,grad(y,h,'#040706','#0b0f0c'))
 line(x+3,y+2,x+w-3,y+2,'#020302',2)
}
function spine(x,y,h){
 box(x,y,12,h,'#090b0b')
 if(plate?.width)ctx.drawImage(plate,523,13,75,480,x,y,12,h);
 else mechPipe(x+12,y,h,12,true,true)
}
function hinges(x,y,len,s=1){
 const a=plate;if(!a?.width||len<17)return;
 ctx.save();ctx.translate(x,y);ctx.scale(1,s)
 box(0,0,len,15,'#070a09');
 let w=0;
 while(w<len-1){
   const d=min(len-w,128);
   ctx.drawImage(a,1084,7,397,60,w,0,d,15);w+=d
 }
 ctx.restore()
}
function baseFrame(y,w){
 const h=H-y,br=w-466,xc=open?br-15:br-141;
 ctx.save();ctx.shadowColor='#050706';ctx.shadowBlur=12;ctx.shadowOffsetY=-4;
 box(0,y+11,w,h-11,'#090b0b');ctx.restore();
 box(0,y+10,w,h-10,'#0e1111');
 metal(198,y+9,w-196,h-8,false)
 const rail=(x,r,step,amt)=>{
   let width=r-x;
   if(width<10)return;
   const a=y+step;
   ctx.save();ctx.beginPath();ctx.moveTo(x-4,y+24);ctx.lineTo(x+10,a);ctx.lineTo(r-11,a);ctx.lineTo(r+3,y+24);ctx.lineTo(r+3,H);ctx.lineTo(x-4,H);ctx.closePath();ctx.clip();
   pressMould(5,x-4,a,width+7,h-step,17,13,.85)
   line(x+9,a+1,r-12,a+1,'#9d9a8c',1);
   ctx.restore()
   const a0=plate;
   if(!a0?.width||width<65)return;
   const yy=a+3;
   if(width<148){
    if(step<0){
     ctx.drawImage(a0,536,913,471,80,x+7,yy,width-14,13);
     box(x+width*.5-20,yy+5,40,7,'#0d100f');
     for(let i=0;i<6;i++){
       const t=x+width*.5-18+i*6;
       const lit=i<4;
       box(t,yy+6,4,4,lit?'#8a9a65':'#34392a');
       box(t,yy+6,4,1,lit?'#c0b990':'#504c41')
     }
    }else hinges(x+12,a+3,width-24,amt)
   }else if(step<0){
    hinges(x+14,yy,79,.89);hinges(x+width-112,yy,94,.87)
    box(x+96,yy+1,width-212,11,'#0f0f0e');
    ctx.drawImage(a0,30,914,430,68,x+96,yy+1,width-212,10)
    if(width>280){
     caution(x+104,yy+2,53,7)
     for(let i=0;i<5;i++)ctx.drawImage(a0,945,543,58,41,x+168+i*27,yy+1,27,9)
    }
   }else {
    box(x+11,yy,width-22,7,'#0b0c0c')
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
 for(let j=y+4;j<y+h-3;j+=4) {
  box(x+3,j,w-6,1.7,'#404442');box(x+3,j,w-6,.6,'#93938b')
 }
}
function mechPipe(x,y,len,d,vertical=false,ribbed=false){
 ctx.save();ctx.translate(x,y);if(vertical)ctx.rotate(Math.PI/2);
 const g=ramp(0,0,0,d,[[0,'#090b0c'],[.19,'#4c4d49'],[.3,'#aea994'],[.45,'#757365'],[.67,'#393a37'],[.92,'#141716'],[1,'#080b0a']]);
 box(0,0,len,d,g)
 if(ribbed)for(let k=1;k<len;k+=4){box(k,0,1.5,d,'#0b0d0ebf');box(k+1.4,.6,.85,d-2,'#d5d2ba66')}
 for(let k of [3,len-11]){box(k-1,0,11,d,'#030504');box(k,-1,8,d+2,g);box(k+4,-1,1,d+2,'#191a1a')}
 ctx.restore()
}
function caution(x,y,w,h){
 ctx.save();ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();box(x,y,w,h,'#181811');
 for(let j=x-h;j<x+w;j+=13)poly([j,y+h,j+h,y,j+h+6,y,j+6,y+h],'#b1984c')
 grunge(x,y,w,h,.27);ctx.restore()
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
 // Each normal and its winding are computed in 3D; draw an exposed quad with
 // independent u (tangent) and v (depth) vectors. The rear layer is at z0.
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
      ctx.fillStyle='#262927';ctx.fillRect(-.12,-.25,Wt+.24,h+.5)
      for(let n=0;n<rep;n++)ctx.drawImage(m,n*Wt/rep-.09,-.18,Wt/rep+.18,h+.39);
      box(0,0,Wt,h,'rgba(3,6,8,'+clamp(.60-factor*.66,.02,.51)+')')
    }else{
      ctx.fillStyle=inner?grad(0,h,'#141611','#060707'):grad(0,h,factor>.55?'#555956':'#343536','#141516')
      ctx.fillRect(-.23,-.4,Wt+.46,h+.8)
    }
    if(!inner){
     box(0,0,Wt,min(h*.38,1.45),'#161718c5')
     box(0,h-1.2,Wt,1.2,'#0b0d10ad')
     if(h>5&&kind!=='base')box(0,h*.56,Wt,h*.12,'#7b807439')
    }
    ctx.restore()
   }
 }
 function bevel(loop,z,amount=1){
   ctx.save();plane(z);ctx.lineCap='round'
   for(let i=0;i<loop.length;i++){
    const a=loop[i],b=loop[(i+1)%loop.length],ux=b[0]-a[0],uy=b[1]-a[1],len=hypot(ux,uy)||1,
     normal=(ux*(.73-.44*sin(cam.P))-uy*(.56+.41*sin(cam.Y)))/len;
    const light=clamp(.44*normal+.12+cam.t*.03,-.52,.60);
    line(a[0],a[1],b[0],b[1],light>0?'rgba(228,217,189,'+light+')':'rgba(7,8,10,'+(-light+.29)+')',amount)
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

// All variable-width buttons use the same pressed metal as the cabinet.
function prepare(host,plate,walls) {
 const tile=offscreen(1)
 for(const [name,id,w,h,b] of [['key',3,118,34,7],['square',3,50,50,7],['bezel',2,68,68,8],['case',5,424,690,15]]){
   tile.width=w*2;tile.height=h*2
   const c=tile.getContext('2d')
   c.scale(2,2)
   const die=foundry(c,plate,h,false,walls)
   die.pressMould(id,0,0,w,h,b)
   if(name==='case')die.spine(0,0,h)
   host.style.setProperty('--'+name+'-cast','url('+(name==='case'?tile.toDataURL('image/webp',.9):tile.toDataURL())+')')
 }
}

export class Housing {
  plate = new Image()
  signature = ''
  constructor(host) {
    this.host=host
    this.canvas=host.querySelector('.housing')
    this.plate.onload=()=>{
      this.walls=makeWallMaps(this.plate)
      prepare(host,this.plate,this.walls)
    }
    this.plate.src=plateUrl
  }
  render(open,quick=false) {
    const scale=min(1.35,innerWidth/1130,innerHeight/800)
    const dpr=min(2,devicePixelRatio)
    const width=innerWidth/scale-(open&&!quick?424:0)
    const key=[width,innerHeight,scale,dpr,open,quick,!!this.walls].join()
    if(this.signature===key)return
    this.signature=key
    const style=this.host.style
    style.setProperty('--scale',scale)
    style.setProperty('--span',width+'px')
    style.setProperty('--panel-height',(innerHeight-48)/scale+'px')
    this.host.dataset.panel=open?'production':'combat'
    this.host.classList.toggle('quick',quick)
    this.host.classList.toggle('compact',width<(open?819:1220))
    if(!this.walls)return
    const canvas=this.canvas
    canvas.width=Math.round(width*scale*dpr)
    canvas.height=Math.round(234*scale*dpr)
    const ctx=canvas.getContext('2d')
    ctx.setTransform(canvas.width/width,0,0,canvas.height/234,0,0)
    foundry(ctx,this.plate,234,open,this.walls).deck(width)
  }
}
