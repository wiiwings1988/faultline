// Hand-cut ashlar and ivy of the two exterior returns. All coordinates are
// relative to the threshold. Material keys are shared with the gate's kit.
import * as T from 'three'
import {box,mesh,path,randomStream} from './workshop.mjs'

const {PI,sin,cos,min}=Math

function surface(points,uv,colors) {
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  if(colors)geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geo.computeVertexNormals()
  return geo
}

// A stone has a broken octagonal arris and a second, inset face. The blocks
// are drawn against a recessed rubble core, so a chipped joint stays dark.
export function ashlar(parent,mat,rand,x,y,z,w,h,depth,wear=1) {
  const a=w*.5,b=h*.5
  const chip=()=>min(a,b)*(.08+rand()*.23)*wear
  const rim=[[-a+chip(),-b],[a-chip(),-b],[a,-b+chip()],[a,b-chip()],
    [a-chip(),b],[-a+chip(),b],[-a,b-chip()],[-a,-b+chip()]]
  const bevel=min(w*.09,h*.1,depth*.21)*wear
  const heel=[],edge=[],face=[]
  for(const [r,s] of rim){
    const px=r+bevel*(rand()-.5)*.54,py=s+bevel*(rand()-.5)*.54
    heel.push([r*.972,s*.984,-depth*.5])
    edge.push([px,py,depth*.5-bevel*(.71+rand()*.67)])
    face.push([px*(1-bevel/a),py*(1-bevel/b),depth*.5+bevel*rand()*.265])
  }
  const pos=[],uv=[],ox=rand(),oy=rand()
  const triangle=(p,q,r)=>{
    for(const [i,j,k] of [p,q,r]){
      pos.push(i,j,k)
      uv.push(ox+i*.71+k*.22,oy+j*.71+k*.31)
    }
  }
  const center=[0,0,depth*.5+bevel*.22],back=[0,0,-depth*.5]
  for(let i=0;i<8;i++){
    const j=(i+1)%8
    triangle(back,heel[j],heel[i])
    triangle(heel[i],heel[j],edge[j]);triangle(heel[i],edge[j],edge[i])
    triangle(edge[i],edge[j],face[j]);triangle(edge[i],face[j],face[i])
    triangle(center,face[i],face[j])
  }
  return mesh(parent,surface(pos,uv),mat,x,y,z)
}

function ivy(g,m,d,rand){
  // A single indexed-by-colour surface per wing. Fold the central rib up
  // from the margins and pitch the two halves independently into the light.
  const xyz=[],uv=[],rgb=[]
  const hues=[0x5d5921,0x807524,0xa78626,0x544c1d,0x393d1b,0x84752b].map(hex=>new T.Color(hex))
  function leaf(x,y,z,len,roll,lift,shade){
    const side=cos(roll),down=sin(roll),depth=.85+.22*rand()
    const hue=hues[Math.floor(rand()*hues.length)]
    const w=.347+.122*rand(),curl=rand()*.133
    function vertex(a,t,h,lum) {
      const u=a*w
      return [x+len*(side*u+down*t),y+len*(down*u-side*t+lift*t*(1-t)),
        z+len*(h+depth*t*.28-curl*t*t),lum*shade]
    }
    function tri(a,b,c){
      for(const [xx,yy,zz,light] of [a,b,c]){
        xyz.push(xx,yy,zz);uv.push(xx,yy)
        rgb.push(hue.r*light,hue.g*light,hue.b*light)
      }
    }
    const stem=vertex(0,0,0,.38),ridge=vertex(0,.426,.136,1.14),tip=vertex(0,1,-.107,1.36)
    for(const s of [-1,1]){
      const ear=vertex(.65*s,.136,.016,.72)
      const notch=vertex(.58*s,.277,.054,.95)
      const point=vertex(s,.489,-.047,.82)
      const knee=vertex(s*.49,.606,.018,1.03)
      // Double-sided cloth-like blades with genuinely different facet normals.
      tri(stem,ear,ridge);tri(ear,notch,ridge);tri(notch,point,ridge)
      tri(point,knee,ridge);tri(knee,tip,ridge)
      tri(vertex(.033*s,.16,.052,1.63),vertex(.044*s,.42,.137,1.39),tip)
    }
  }
  function crown(x,y,z,spread,n){
    for(let j=0;j<n;j++){
      const t=(j+.14*rand())*2*PI/n,r=Math.sqrt(rand())*spread
      leaf(x+cos(t)*r,y+.21*(1-r/spread)+rand()*.123,z+.41*sin(t),
        .25+.267*rand(),cos(t)*1.22,1.44+rand(),.8+rand()*.56)
    }
  }
  // The runners start behind the coping and turn down over its front lip.
  function run(x,y,z,depth,lean,n){
    const pts=[]
    for(let i=0;i<=n;i++){
      const t=i/n
      const xx=x+d*(lean*t+.092*sin(t*9.3+lean))
      const yy=y-depth*t
      const zz=z+.063*sin(t*7.1)+.085*(1-t)
      pts.push([xx,yy,zz])
      const size=(.375+.216*rand())*(1-.48*t)
      leaf(xx,yy,zz,size,(i%2?1:-1)*(.57+rand()*.54),.8,.87+rand()*.31)
      if(i%3===0)leaf(xx,yy,zz+.07,size*1.05,.4*rand()-.2,.59,1)
    }
    path(g,m.knot,pts,.022)
  }
  const x=8.666*d
  crown(x,5.422,1.685,.933,53)
  crown(9.354*d,5.284,1.712,.467,23)
  run(x,5.418,1.839,d<0?2.58:1.434,.17,13)
  run(9.396*d,5.345,1.792,d<0?1.743:2.245,.349,11)
  run(8.133*d,5.328,1.868,.89,-.226,5)
  crown(9.298*d,1.723,1.924,.695,14)
  run(9.622*d,1.672,2.237,1.286,-.274,7)
  const mat=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.86})
  mesh(g,surface(xyz,uv,rgb),mat)
}

export function rampart(g,m,d){
  const rand=randomStream(d<0?5379:2157)
  const stone=()=>m.granite[Math.floor(rand()*m.granite.length)]
  const brick=(x,y,z,w,h,l)=>ashlar(g,stone(),rand,d*x,y,z,w,h,l)
  // Return the face towards each corner. Its edges sit behind the hanging
  // standards, leaving the stonework on both sides clear of their silhouettes.
  box(g,m.ash,d*6.987,2.502,.156,4.61,5.08,.716)
  for(let j=0;j<9;j++){
    let start=4.793
    while(start<8.74){
      let end=start+.938+rand()*.615
      if(end>8.295)end=8.75
      const x=(start+end)*.5
      brick(x,.278+j*.569,.459+.031*(x-4.83)+.052*rand(),end-start-.022,.556,.349+rand()*.057)
      start=end
    }
  }
  for(const outer of [false,true]){
    const x=outer?8.88:4.785
    const w=outer?1.064:.692
    const z=outer?.904:.544
    box(g,m.ash,d*x,2.47,z-.194,w-.08,4.98,1.015)
    for(let i=0;i<8;i++){
      const dx=(rand()-.5)*.072
      const block=brick(x+dx,.314+i*.62,z,w+rand()*.072,.624,outer?1.219:1.004)
      block.rotation.y=d*(outer?.304:.123)+dx
    }
    for(const [y,span] of [[.195,1.33],[1.557,1.17],[4.612,1.12]]){
      const belt=box(g,m.iron,d*x,y,z,w*span,.217,outer?1.493:1.213,.042)
      belt.rotation.y=d*(outer?.304:.123)
      const lip=box(g,m.brass,d*x,y+.069,z,w*span+.033,.028,outer?1.519:1.231,.01)
      lip.rotation.y=belt.rotation.y
    }
    brick(x,4.974,z+.046,w*1.348,.594,outer?1.536:1.302).rotation.y=d*.187
    if(outer){
      brick(x,5.288,z+.148,1.774,.247,1.69).rotation.y=d*.188
      brick(9.065,.801,1.355,1.331,1.528,1.482).rotation.y=d*.317
      brick(9.042,1.552,1.375,1.433,.247,1.558).rotation.y=d*.308
    }
    m.k.shade(g,d*x,.008,z+.56,1.975,1.235,.66)
  }
  ivy(g,m,d,rand)
}

// Fitted vault covering the passage while the perspective camera is outside.
// Its outside contour stays behind the pediment. No cap crosses the portal.
export function innerVault(parent,m) {
  const g=new T.Group()
  parent.add(g)
  const bays=[[-.25,4.99,4.55],[-5.7,5.66,7.6],[-13,6.93,12.5],[-22,7.98,16.9],[-35.87,9.53,20.1]]
  const points=[],uv=[]
  for(let j=1;j<bays.length;j++){
    const [z0,y0,w0]=bays[j-1],[z1,y1,w1]=bays[j]
    for(let i=-6;i<6;i++){
      const section=(idx,y,w,z)=>[idx*w/6,y-.211*(idx/6)**2,z]
      const a=section(i,y0,w0,z0),b=section(i+1,y0,w0,z0)
      const c=section(i,y1,w1,z1),e=section(i+1,y1,w1,z1)
      for(const v of [a,c,b,c,e,b]){
        points.push(...v);uv.push(v[2]*.31,v[0]*.142)
      }
    }
  }
  mesh(g,surface(points,uv),m.knot)
  for(const [z,y,w] of bays.slice(1)){
    box(g,m.beam,0,y-.188,z,w*2,.33,.411)
    for(const d of [-1,1]){
      box(g,m.brass,w*.387*d,y-.256,z+.013,.181,.23,.451)
    }
  }
  // Keep the ceiling from darkening the existing cutaway room.
  m.k.batch(g)
  g.traverse(o=>{if(o.isMesh){o.castShadow=false;o.userData.dynamic=true}})
}
