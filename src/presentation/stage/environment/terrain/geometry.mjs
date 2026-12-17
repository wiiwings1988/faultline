import * as T from 'three'
import {boundaryHeight,seeded,wave} from './surface.ts'

class Strata {
  positions=[];colors=[]
  face(points,color){
    const c=new T.Color(color)
    for(let i=1;i<points.length-1;i++)for(const p of [points[0],points[i],points[i+1]]){
      this.positions.push(...p);this.colors.push(c.r,c.g,c.b)
    }
  }
  build(){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(this.positions,3))
    g.setAttribute('color',new T.Float32BufferAttribute(this.colors,3))
    g.computeVertexNormals();g.computeBoundingSphere();return g
  }
}
export function groundGeometry(width,height,step=16){
 const nx=Math.ceil(width/step),nz=Math.ceil(height/step),p=[],uv=[],ix=[]
 for(let j=0;j<=nz;j++)for(let i=0;i<=nx;i++){p.push(i/nx*width,0,j/nz*height);uv.push(i/nx,j/nz)}
 for(let j=0;j<nz;j++)for(let i=0;i<nx;i++){const a=j*(nx+1)+i,b=a+nx+1;ix.push(a,b,a+1,a+1,b,b+1)}
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.setIndex(ix);g.computeVertexNormals();return g
}
function basalt(builder,random,x,y,z,r,h){
 const n=5+Math.floor(random()*3),band=random()*6.28,dx=(random()-.5)*r*.5,dz=(random()-.5)*r*.5,a=[],v=[],p=[]
 const palette=['#858886','#727b86','#85808a','#6e7c8a','#99958c'],color=palette[Math.floor(random()*palette.length)]
 for(let j=0;j<n;j++){
  const q=band+j*2*Math.PI/n,u=Math.cos(q)*r*(.72+random()*.24),k=Math.sin(q)*r*(.72+random()*.24)
  a.push([x+u,y,z+k]);v.push([x+u*.84+dx*.8,y+h*(.38+.26*random()),z+k*.88+dz]);p.push([x+u*(.64+.10*random())+dx,y+h*(.87+.13*random()),z+k*(.64+.10*random())+dz])
 }
 for(let j=0;j<n;j++){
  const k=(j+1)%n;builder.face([a[j],v[j],v[k],a[k]],color);
  const bandA=v[j].map((n,i)=>n+(p[j][i]-n)*.22),bandB=v[k].map((n,i)=>n+(p[k][i]-n)*.22)
  builder.face([v[j],bandA,bandB,v[k]],new T.Color(color).multiplyScalar(.68));builder.face([bandA,p[j],p[k],bandB],color)
 }
 builder.face([...p].reverse(),color)
}
export function shelfGeometry(width,height){
 const b=new Strata(),r=seeded(734),xs=[],zs=[]
 // Dense stepped banks and a broad outer apron. No raised vertices cross the
 // map boundary: all paths and input still meet the same simulation plane.
 for(let x=-520;x<=width+520;x+=x< -80||x>width+80?36:14)xs.push(x)
 for(let z=-520;z<=height+520;z+=z< -80||z>height+80?36:14)zs.push(z)
 const y=(x,z)=>boundaryHeight(x,z,width,height)
 for(let j=1;j<zs.length;j++)for(let i=1;i<xs.length;i++){
  const x0=xs[i-1],x=xs[i],z0=zs[j-1],z=zs[j]
  if(x0>=0&&x<=width&&z0>=0&&z<=height)continue
  const c=new T.Color().setRGB(.25+.10*wave(1,x/42,z/39),.29+.09*wave(3,x/43,z/26),.33+.08*wave(5,x/24,z/60))
  b.face([[x0,y(x0,z0),z0],[x0,y(x0,z),z],[x,y(x,z),z],[x,y(x,z0),z0]],c)
 }
 for(let i=0;i<520;i++){
  const x=-160+r()*(width+320),z=i%2?-20-r()*235:height+14+r()*90,size=5+Math.pow(r(),1.5)*36,h=size*(1.1+r()*.9)
  basalt(b,r,x,y(x,z)-5,z,size,h)
 }
 return b.build()
}
// Broad tilted plates follow the existing blocking circles. Every vertex is
// clipped to its public circle, so visual erosion never creates a new blocker.
function ridgePlate(builder,random,rock,x,z,r,h,yaw,aspect=.62,baseY=-.6){
 const n=6+Math.floor(random()*3),rings=[],lean=.18*h,ca=Math.cos(yaw),sa=Math.sin(yaw)
 const color=new T.Color(['#87918f','#7e8994','#8d8890','#97958d'][Math.floor(random()*4)])
 const radiusJitter=Array.from({length:n},()=>.78+.20*random())
 for(let band=0;band<4;band++){
  const level=[0,.29,.72,1][band],spread=[1,.98,.86,.73][band],ring=[]
  for(let j=0;j<n;j++){
   const a=j*Math.PI*2/n+.08*Math.sin(j*2.7),u=Math.cos(a)*r*spread*radiusJitter[j],v=Math.sin(a)*r*aspect*spread*radiusJitter[j]
   let px=x+u*ca-v*sa+lean*level*ca,pz=z+u*sa+v*ca+lean*level*sa
   const dx=px-rock.x,dz=pz-rock.y,dist=Math.hypot(dx,dz),limit=rock.r*.982
   if(dist>limit){px=rock.x+dx/dist*limit;pz=rock.y+dz/dist*limit}
   const cut=band===0?0:(.10*Math.cos(a+.7)+.055*Math.sin(j*4.1))*level
   ring.push([px,baseY+h*(level+cut),pz])
  }
  rings.push(ring)
 }
 for(let band=0;band<3;band++)for(let j=0;j<n;j++){
  const k=(j+1)%n,c=color.clone().multiplyScalar((band===1?.82:1)*(.88+.15*random()))
  builder.face([rings[band][j],rings[band+1][j],rings[band+1][k],rings[band][k]],c)
 }
 builder.face([...rings[3]].reverse(),color.clone().multiplyScalar(1.08))
}
export function obstacleGeometry(rocks){
 const b=new Strata(),r=seeded(9683)
 rocks.forEach((rock,index)=>{
  const {x,y:z,r:radius}=rock,yaw=r()*Math.PI,ca=Math.cos(yaw),sa=Math.sin(yaw)
  ridgePlate(b,r,rock,x,z,radius*.94,radius*.15,yaw,.85,-1.5)
  ridgePlate(b,r,rock,x-radius*.12*ca,z-radius*.12*sa,radius*.78,radius*(.40+r()*.20),yaw,.50)
  for(let j=0;j<4;j++){
   const along=(j%2?1:-1)*radius*(.24+r()*.18),cross=(j<2?1:-1)*radius*(.21+r()*.09)
   const h=radius*(index%6===0&&j===0?.75:.25+r()*.24)
   ridgePlate(b,r,rock,x+ca*along-sa*cross,z+sa*along+ca*cross,radius*(.30+r()*.12),h,yaw+(r()-.5)*.65,.60+r()*.14)
  }
  for(let j=0;j<7;j++){
   const a=j*Math.PI*2/7+r()*.4,offset=radius*(.69+r()*.08)
   ridgePlate(b,r,rock,x+Math.cos(a)*offset,z+Math.sin(a)*offset,radius*(.14+r()*.10),radius*(.09+r()*.12),yaw+r(),.7)
  }
 })
 return b.build()
}
export function gravelGeometry(width,height,rocks){
 const b=new Strata(),r=seeded(5231)
 for(let i=0;i<3100;i++){
  const x=r()*width,z=r()*height
  if(rocks.some(rock=>Math.hypot(x-rock.x,z-rock.y)<rock.r))continue
  const size=.5+Math.pow(r(),3)*2.6
  basalt(b,r,x,-.1,z,size,size*(.25+r()*.35))
 }
 return b.build()
}
