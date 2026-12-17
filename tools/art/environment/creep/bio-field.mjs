// Bake a world-space volume of growth times and surface morphology. One texel
// per half world unit, independent of the camera, projection or display size.
// R=arrival time, G=height, B=feeding strands, A=clear vesicles. No image assets.
export function bioField(wave,lip,wall){
 const {sqrt,max,min,abs,sin,cos,round,floor,ceil}=Math
 const W=1024,H=896,ox=640,oz=-240,scale=2,n=W*H
 const pixels=new Uint8Array(n*4),tubes=new Float32Array(n),diam=new Float32Array(n),buds=new Float32Array(n),under=new Float32Array(n)
 const sat=x=>max(0,min(1,x)), sq=x=>x*x
 let seed=954033
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296
 // A soft pen sweeps both tapered vessels and the tiny satellite bodies that
 // form along them. Each tube has a collar where it adheres to the membrane.
 function dab(x,z,r,seedBody=false){
    const u=(x-ox)*scale,v=(z-oz)*scale,rad=r*scale,extent=2.3*rad
    const left=max(0,floor(u-extent)),right=min(W-1,ceil(u+extent))
    for(let y=max(0,floor(v-extent));y<=min(H-1,ceil(v+extent));y++){
      const a=sq(y-v)
      for(let j=left;j<=right;j++){
        const i=y*W+j,d=(sq(j-u)+a)/(rad*rad)
        if(d>5.29)continue
        const mound=max(0,1-d)
        if(seedBody){
          buds[i]=max(buds[i],sqrt(mound))
        }else{
          const rounded=mound*(1.52-.52*mound)
          if(rounded>tubes[i]){tubes[i]=rounded;diam[i]=r}
        }
        under[i]=max(under[i],(seedBody?.72:1)*sq(1-d/5.29))
      }
    }
 }
 function vesicles(x,z,r){
    dab(x,z,r,true)
    for(let k=0;k<7;k++){
       const a=rand()*6.283,d=r*(1.12+rand()*1.25)
       dab(x+cos(a)*d,z+sin(a)*d,max(.68,r*(.15+.36*rand())),true)
    }
 }
 function vessel(x,z,bearing,length,r,gen){
    let a=bearing,tx=x,tz=z,lean=0
    let split=(.1+.084*rand())*length,bleb=(.04+.27*rand())*length
    const wobble=rand()*5,wiggle=rand()*6
    const step=.48
    let hand=rand()>.5?1:-1
    for(let d=0;d<length;d+=step){
      const u=d/length
      const turn=.29*sin(wobble+d*.083)+.17*cos(wiggle+d*.153)+.28*lean
      const rr=(.53+(r-.53)*(1-u))*(.91+.11*cos(.39*d+wobble)+.08*sin(d*.15))
      a+=(bearing+turn-a)*.134
      lean=.924*lean+rand()*.264-.132
      tx+=cos(a)*step;tz+=sin(a)*step
      if(tx<642||tx>1150||tz>205||tz< -236)break
      dab(tx,tz,rr)
      if(rr>1.38&&d>bleb){
         if(rand()>.37)vesicles(tx+sin(a)*rr*hand,tz-cos(a)*rr*hand,.92+rand()*min(3.5,rr*1.1))
         bleb+=22+48*rand()
      }
      if(gen>0&&d>split){
         vessel(tx,tz,a+hand*(.34+rand()*.93),min((1.18-u)*length*(.22+.37*rand()),gen===2?100:28),max(.64,rr*(.528+.29*rand())),gen-1)
         hand=-hand
         split+=gen===2?19+rand()*28:10+rand()*17
      }
    }
 }
 // The leading tendrils point towards three uneven corridors. No tiling.
 const cx=1045,cz=-7
 for(let j=0;j<22;j++){
   const a=((j+.38*rand())/22)*Math.PI*2
   const long=cos(a)<0?365:210
   const reach=1/sqrt(sq(cos(a)/long)+sq(sin(a)/254))
   vessel(cx,cz,a,reach*(.91+rand()*.18),2.8+rand()*3.1,2)
 }
 vesicles(cx,cz,7.8)
 for(let j=0;j<124;j++){
   const x=690+455*rand(),z=-223+419*rand()
   vesicles(x,z,1+rand()*3.1)
 }
 // A drifting cellular net lies between the major vessels. A separate
 // distortion field keeps the tissue irregular without breaking continuity.
 const cell=(x,z)=>{
   let a=99,b=99
   const ix=floor(x),iz=floor(z)
   for(let j=iz-1;j<=iz+1;j++)for(let i=ix-1;i<=ix+1;i++){
      const d=sq(x-i-.11-.78*wave(69,i,j))+sq(z-j-.11-.78*wave(127,i,j))
      if(d<a){b=a;a=d}else if(d<b)b=d
   }
   return sqrt(b)-sqrt(a)
 }
 for(let i=0;i<W;i++){
   const x=ox+i/scale
   const shore=lip(x)-16,edge=wall(x)+23
   for(let j=0;j<H;j++){
     const z=oz+j/scale,q=j*W+i,k=q*4
     const bank=min(x-641,1147-x,shore-z,z-edge,z+230,204-z)
     pixels[k]=255
     if(bank<=0)continue
     const a=wave(157,x*.018,z*.021)-.5,b=wave(15,x*.064,z*.058)-.5
     const c=wave(81,x*.218,z*.174)-.5,s=wave(623,x*.71,z*.53)-.5
     const warp=wave(781,x*.032,z*.032)-.5
     const dx=x-cx+31*a+8*b,dz=z-cz-18*warp+6*c
     const d=sqrt(sq(dx)+sq(1.25*dz))
     const wake=d - 29*cos(dz*.028+dx*.007+1.3*a) - 36*warp - 20*b - 7*c - 3*s
     if(wake>399)continue
     const vessel=tubes[q],bed=under[q],bud=buds[q]
     const delta=cell(.052*(x+9*warp+3*b+c),.064*(z+8*a-4*b+1.31*c))
     const fine=sq(sat(1-delta/.158)),pad=sat(delta/.46)
     const margin=sat((bank-4)/27)
     const leading=bed*17+vessel*21+fine*11+bud*8
     const shoreBud=bank+16*a+9*b+3*c+6*warp+leading*.32
     const delay=max(wake-leading+49*(1-margin),20+292*(1-sat(bank/14)),370-6*shoreBud)
     if(delay>309||bank<3)continue
     const rib=sq(sat(1-abs(delta-.21)/.22))
     const height=.208+.21*a+.155*b+.117*c+.069*s+.067*pad+.072*fine
                   +.071*bed+.065*rib+vessel*(.124+.054*min(4,diam[q]))+.41*bud
     pixels[k]=round(255*max(.03,delay/322))
     pixels[k+1]=round(255*sat(height))
     pixels[k+2]=round(255*sat(.213*bed+.78*vessel+.35*fine))
     pixels[k+3]=round(255*sat(bud))
   }
 }
 return {pixels,W,H}
}
