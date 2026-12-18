// Canvas2D fallback for machines without WebGL2. Samples the same rigid
// animation and rasterizes the lightweight mesh with an orthographic z-buffer.
import {newPose} from './model.mjs'
import {actor,shot,spacing,sampleActor} from './scene.mjs'

export function makeSoftware(canvas,models){
 const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true})
 const model=models[0],pose=newPose(model),v=model.vertices,idx=model.indices
 const out=new Float32Array(6*v.length/13),m=new Float32Array(19*12)
 let w=0,h=0,zbuf
 function project(view,bones,scale,ox,oy,flare){
   // Collapse each articulated transform into camera space before skinning.
   for(let n=0;n<19;n++)for(let j=0;j<4;j++){
     const i=16*n+4*j,o=12*n+3*j,x=bones[i],y=bones[i+1],z=bones[i+2]
     const {right:r,up:u,eye:e}=view
     m[o]=x*r[0]+y*r[1]+z*r[2]
     m[o+1]=x*u[0]+y*u[1]+z*u[2]
     m[o+2]=x*e[0]+y*e[1]+z*e[2]
   }
   for(let i=0,j=0;i<v.length;i+=13,j+=6){
     const k=v[i+11]*12,x=v[i],y=v[i+1],z=v[i+2],mat=v[i+12]
     out[j]=ox+scale*(m[k]*x+m[k+3]*y+m[k+6]*z+m[k+9])
     out[j+1]=oy-scale*(m[k+1]*x+m[k+4]*y+m[k+7]*z+m[k+10])
     out[j+2]=m[k+2]*x+m[k+5]*y+m[k+8]*z+m[k+11]
     const a=v[i+3],b=v[i+4],c=v[i+5]
     const X=m[k]*a+m[k+3]*b+m[k+6]*c,Y=m[k+1]*a+m[k+4]*b+m[k+7]*c,Z=m[k+2]*a+m[k+5]*b+m[k+8]*c
     if(mat===3){
       out[j+3]=62+132*Math.max(0,Z);out[j+4]=215+70*Math.max(0,Z);out[j+5]=255
       continue
     }
     const key=Math.max(0,-.46*X+.71*Y+.52*Z)
     const l=.425+.113*Y+.65*key+.062*Math.max(0,Z)
     const f=Math.max(0,-.26*X+.41*Y+.87*Z),f2=f*f,f8=f2*f2*f2*f2,f32=f8*f8*f8*f8
     const gloss=mat===1?.28:mat===2?1.1:.8
     const white=(18*f8+146*f32*f32)*gloss
     const ice=Math.max(0,-.86*X+.27*Y-.46*Z),amber=Math.max(0,.78*X+.41*Y-.47*Z)
     const cool=179*ice*ice*gloss,hot=178*amber*amber*gloss
     const steel=mat===2?Math.max(0,Y*Z*2)*41:0
     const charge=(v[i+11]===5||v[i+11]===6)?flare*63:0
     out[j+3]=v[i+6]*l*251+white*.90+hot+.33*cool+steel*.62+charge*.21
     out[j+4]=v[i+7]*l*256+white+.56*hot+.73*cool+steel*.89+charge*.87
     out[j+5]=v[i+8]*l*265+white+.26*hot+cool+steel+charge
     if(mat===5){
       const ry=(2*Z*Y)*view.up[1]+(2*Z*Z-1)*view.eye[1], sky=Math.max(0,Math.min(1,.80-2*Math.abs(ry-.13)))
       out[j+3]=9+sky*60+white+hot*.43
       out[j+4]=29+sky*111+white+cool*.56
       out[j+5]=54+sky*139+white+cool*.57
     }
   }
 }
 function drawTriangles(data){
   for(let i=0;i<idx.length;i+=3){
     const a=idx[i]*6,b=idx[i+1]*6,c=idx[i+2]*6
     const x=out[a],y=out[a+1],bx=out[b],by=out[b+1],cx=out[c],cy=out[c+1]
     const det=(bx-x)*(cy-y)-(by-y)*(cx-x)
     if(det>=-1e-7)continue
     const left=Math.max(0,Math.ceil(Math.min(x,bx,cx))),right=Math.min(w-1,Math.floor(Math.max(x,bx,cx)))
     const top=Math.max(0,Math.ceil(Math.min(y,by,cy))),bottom=Math.min(h-1,Math.floor(Math.max(y,by,cy)))
     if(left>right||top>bottom)continue
     const ux=(cy-y)/det,uy=(x-cx)/det,vx=(y-by)/det,vy=(bx-x)/det
     for(let row=top;row<=bottom;row++){
       let u=ux*(left-x)+uy*(row-y),v=vx*(left-x)+vy*(row-y)
       for(let col=left,p=row*w+left;col<=right;col++,p++,u+=ux,v+=vx){
         const t=1-u-v
         if(t<0||u<0||v<0)continue
         const z=out[a+2]*t+out[b+2]*u+out[c+2]*v
         if(z<=zbuf[p])continue
         zbuf[p]=z
         data[p*4]=out[a+3]*t+out[b+3]*u+out[c+3]*v
         data[p*4+1]=out[a+4]*t+out[b+4]*u+out[c+4]*v
         data[p*4+2]=out[a+5]*t+out[b+5]*u+out[c+5]*v
       }
     }
   }
 }
 return options=>{
   const {angle,elevation,zoom,field,clip,phase,compact,stride=0}=options
   if(canvas.width!==w||canvas.height!==h){
     w=canvas.width;h=canvas.height;zbuf=new Float32Array(w*h)
   }
   const view=shot(options,w,h),height=view.height
   const s=h/height,ox=(1+view.matrix[12])*w*.5,oy=(1-view.matrix[13])*h*.5
   const count=field?12:1
   const floor=ctx.createRadialGradient(ox,oy,0,ox,oy,Math.max(w,h)*.65)
   floor.addColorStop(0,'#263545');floor.addColorStop(.5,'#101a27');floor.addColorStop(1,'#03070b')
   ctx.fillStyle=floor;ctx.fillRect(0,0,w,h)
   ctx.save()
   ctx.transform(s*view.right[0],-s*view.up[0],s*view.right[2],-s*view.up[2],ox,oy)
   if(!field){
     ctx.lineWidth=.023
     for(const r of [3.61,3.93,4.02,4.14]){
       ctx.strokeStyle=r===4.02?'#32b8ba':'#3e555d'
       ctx.beginPath();ctx.arc(0,0,r,0,2*Math.PI);ctx.stroke()
     }
     ctx.beginPath()
     for(let j=0;j<128;j++){
       const a=j*Math.PI/64,t=j%8?3.75:3.59
       ctx.moveTo(t*Math.cos(a),t*Math.sin(a));ctx.lineTo(3.86*Math.cos(a),3.86*Math.sin(a))
     }
     ctx.strokeStyle='#779fa3';ctx.stroke()
     ctx.strokeStyle='#b3803f';ctx.lineWidth=.11;ctx.beginPath()
     for(let i=0;i<16;i++){
       const a=i*Math.PI/8
       ctx.arc(0,0,3.65,a-.024,a+.024);ctx.moveTo(Math.cos(a+.369)*3.65,Math.sin(a+.369)*3.65)
     }
     ctx.stroke()
     ctx.lineWidth=.042;ctx.strokeStyle='#7ab6c522';ctx.beginPath()
     ctx.arc(0,0,3.56,0,Math.PI*2);ctx.clip();ctx.beginPath()
     for(let j=-5;j<=5;j++){
       ctx.moveTo(j-stride%1,-4);ctx.lineTo(j-stride%1,4)
       ctx.moveTo(-4,j);ctx.lineTo(4,j)
     }
     ctx.stroke()
   }else{
     ctx.lineWidth=.038;ctx.strokeStyle='#b7d2ff19';ctx.beginPath()
     for(let j=-80;j<=80;j+=5){
       ctx.moveTo(j-stride%5,-80);ctx.lineTo(j-stride%5,80)
       ctx.moveTo(-80,j);ctx.lineTo(80,j)
     }
     ctx.stroke()
   }
   for(let i=0;i<count;i++){
     ctx.save()
     ctx.translate(field?(i%4-1.5)*spacing[0]:0,field?(Math.floor(i/4)-1)*spacing[1]:0)
     ctx.scale(1.32,.92)
     const shade=ctx.createRadialGradient(0,0,.5,0,0,2.8)
     shade.addColorStop(0,'#01030ae8');shade.addColorStop(1,'#01030a00')
     ctx.fillStyle=shade;ctx.fillRect(-3,-3,6,6);ctx.restore()
   }
   ctx.restore()
   const image=ctx.getImageData(0,0,w,h)
   zbuf.fill(-Infinity)
   for(let i=0;i<count;i++){
     const a=actor(options,i)
     const e=options.effects&&a.clip===2?Math.max(0,Math.min((a.t-.19)/.18,1,(.63-a.t)/.11)):0
     project(view,sampleActor(model,pose,options,i),s,ox,oy,e*e)
     drawTriangles(image.data)
   }
   ctx.putImageData(image,0,0)
   return view
 }
}
