// Small cast pictograms. Distances in a 100-unit square define bevelled profiles.
// The metal, surface wear and directional glints are baked once per casting.
// Adapted from the project’s Command v19 orderrelief.js. Only the offline studio uses these dies.
const {abs,max,min,pow,cos,sin,sqrt,round}=Math
const alloy=[[63,65,57],[167,174,166],[197,170,119],[184,108,74],[151,181,145],[103,124,129],[205,190,152],[96,76,57],[129,92,73],[92,184,201],[147,209,222]]
const clamp=t=>max(0,min(1,t))
export function castOrder(id){
  const n=104,count=n*n,step=100/n,depth=new Float32Array(count),mat=new Uint8Array(count),brightness=new Float32Array(count)
  const tile=document.createElement('canvas')
  tile.width=tile.height=n
  const c=tile.getContext('2d'),im=c.createImageData(n,n),rgba=im.data
  let seed=30957
  function rand(){seed=(seed*16807)%2147483647;return seed/2147483647}
  let z,m,v
  function cast(d,h,b,color,value=1){
    if(d<0)return
    const q=clamp(d/b)
    z=max(.5,h-b*(1-q)*(1-.43*q));m=color;v=value
  }
  function pin(dx,dy,r=3.6){
    const d=r-sqrt(dx*dx+dy*dy);if(d<0)return
    const a=z
    cast(d,a-1,.8,0,.48)
    cast(d-1.25,a+.8,2.1,1,1.22)
  }
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const x=(i+.5)*step-50,y=(j+.5)*step-50,u=abs(x),w=abs(y),r=sqrt(x*x+y*y),a=max(u,w),b=min(u,w),k=j*n+i
    z=0;m=0;v=0
    if(id==='move'){
      // A folded arrowhead and a grooved guiding fin.
      const p=(x-y)*.7071,t=(x+y)*.7071
      const tail=min(11-abs(t),p+48,16-p)
      const head=min(2.5+p,(55-p-1.30*abs(t))*.61)
      const d=max(tail,head)
      cast(d,7.2,3.6,4,t<0?1.14:.83)
      if(d>3)z+=.162*(14-abs(t))
      if(p< -28){const cut=min(tail-1.5,1.9-abs(p+36));cast(cut,3.4,1,0,.7)}
      if(head>.6&&p<1.3)cast(min(head,1.3-p),8,1.2,1,.91)
    }else if(id==='stop'){
      const d=min(40-a,(56.6-u-w)*.707)
      cast(d,6.7,3.9,1)
      cast(d-9.5,3.5,2,0,.57)
      cast(d-12.3,4.9,2,5,.68)
      cast(min(21.8-u,7.6-w),9.3,3.3,6,1.12)
    }else if(id==='advance'){
      const edge=6-abs(r-31.6)
      cast(edge,6,3,3,1.2)
      cast(min(4.6-b,a-15,46-a),9.2,2.7,6,1)
      cast(8.3-r,7.5,4,3,1.34)
    }else if(id==='hold'){
      const d=min(37-u,y+45-u*.24,44-y-.46*u,(73-y-1.46*u)*.57)
      cast(d,6.4,3.4,2,1.03)
      cast(d-7.9,3.4,1.8,0,.58)
      cast(d-10,4.6,2,5,x<0?.72:.5)
      const rib=min(5.5-abs(u-10.2),y+21,25-y-u*.46)
      cast(rib,9,2.8,6,1.09)
    }else if(id==='center'){
      const corner=min(40-a,a-30,b-16)
      cast(corner,6.5,3.2,5,1.32)
      cast(min(23-a,5.1-b),7.3,3.8,1,1.08)
      pin(x,y,4.5)
    }else if(id==='captain'){
      // Five machined facets, the bisector of each arm is a raised ridge.
      let angle=Math.atan2(x,-y)
      angle-=round(angle/1.25663706144)*1.25663706144
      const p=r*cos(angle),t=r*sin(angle)
      const d=(46-p-2.66*abs(t))*.351
      cast(d,6.9,2.8,2,t<0?1.22:.93)
      if(d>=1.9)z+=d*.32
      pin(x,y,6)
    }else if(id==='army'){
      // A larger forward bust overlaps a pair of recessed figures.
      const a=u-30.5,b=y+11.6
      let head=11.9-sqrt(a*a+b*b*.83)
      let coat=min(16.4-abs(a),y-1-abs(a)*.41,23-y)
      cast(coat,4.3,3.4,5,1.1)
      cast(head,5.8,6.2,1,.86-a*.018)
      const neck=y+17
      head=15.6-sqrt(x*x+neck*neck*.8)
      coat=min(24.8-u,y-3.5-u*.46,34-y,(54-y-u)*.707)
      cast(max(head,coat)+3.2,3.45,1,0,.55)
      cast(coat,8,4,4,.99-x*.008)
      cast(head,10.6,8,6,1.04-x*.01)
      if(coat>3&&u<1.65&&y<29){z-=1.8;v*=.75}
    }else if(id==='rally'){
      // A brass mast with a notched two-tone pennant.
      cast(min(34-u,5-abs(y-35)),5,2.7,5,1.23)
      cast(min(5.6-abs(x+21),41-w),7.2,3,6)
      cast(7.8-Math.hypot(x+21,y+38),9.3,3.8,2,1.15)
      const fold=y+13, flag=min(x+15,21-abs(fold),26+abs(fold)*.62-x)
      cast(flag,6,2.4,4,fold<0?1.13:.84)
      if(flag>2)z+=.105*(21-abs(fold))
    }else if(id==='harvest'){
      // The same cut facets as the ore vein, inlaid in blue enamel.
      for(const side of [-1,1,0]){
        const p=(x-side*25)*.93+side*y*.38
        const t=y+(side?-5:7),h=side?30:39
        const d=min(14-abs(p),h-abs(t)-abs(p)*1.08)
        cast(d,side?5:9,2.6,side?9:10,p<0?1.02:.74)
        if(d>2)z+=.25*(14-abs(p))
      }
      cast(min(33-u,4.5-abs(y-40)),6.5,2.6,2)
    }else if(id==='cancel'){
      const d=min(11.2-(a-b)*.707,45-(a+b)*.707,38-a)
      cast(d,6.2,3.6,8,1.2)
      cast(d-3.4,8.4,2.2,3,.98-y*.006)
      if(d>5)z+=min(1.5,(d-5)*.22)
    }
    depth[k]=z;mat[k]=m;brightness[k]=v
  }
  // Pair of key lights and a small bounce off the lower lip, shared with the skill keys.
  for(let j=1;j<n-1;j++)for(let i=1;i<n-1;i++){
    const k=i+j*n,h=depth[k]
    const back=max(depth[k-2*n-1]||0,depth[k-4*n-3]||0)*.095
    if(!h){rgba[k*4+3]=min(154,round(202*back));continue}
    const grit=rand()-.5,dx=(depth[k-1]-depth[k+1])*.5/step+grit*.13,dy=(depth[k-n]-depth[k+n])*.5/step+(rand()-.5)*.096
    const dz=1/sqrt(1+dx*dx+dy*dy),nx=dx*dz,ny=dy*dz
    const light=max(0,-.50*nx-.64*ny+.586*dz)
    const bounce=max(0,.67*nx+.70*ny+.245*dz)
    const edge=pow(max(0,.52*nx+.52*ny+.676*dz),15)
    const gloss=pow(max(0,-.28*nx-.36*ny+.89*dz),18)
    const occlusion=1-.42*clamp((back-h*.095)*2.1)
    const tone=(.25+.95*light+.30*bounce)*brightness[k]*occlusion
    const mark=(157*gloss+99*edge)*occlusion+grit*30+(rand()<.016?44:0)
    const rgb=alloy[mat[k]]
    rgba[k*4]=rgb[0]*tone+mark*1.04
    rgba[k*4+1]=rgb[1]*tone+mark
    rgba[k*4+2]=rgb[2]*tone+mark*.91
    rgba[k*4+3]=255
  }
  c.putImageData(im,0,0);return tile
}
