// 07 • low-profile sealed pilot's helmet. Unit axes and finish palette in DESIGN.md.
import * as T from 'three'
import {group,mesh,loft,rod,ring,pipe,surface} from './geo.mjs'
const {PI,sin,cos,sqrt,abs,max}=Math

// Split every front and bevel triangle at fold lines before bending it. This
// keeps the covers flush around the corners instead of bridging across them.
function foldAt(geo,lines){
  const {position,uv}=geo.attributes
  let polys=[]
  for(let i=0;i<position.count;i+=3){
    polys.push([i,i+1,i+2].map(j=>[position.getX(j),position.getY(j),position.getZ(j),uv.getX(j),uv.getY(j)]))
  }
  for(const x of lines){
    const next=[]
    for(const poly of polys){
      const sides=[[],[]]
      for(let i=0;i<poly.length;i++){
        const a=poly[i],b=poly[(i+1)%poly.length]
        const side=t=>Math.abs(t-x)<1e-7?0:Math.sign(t-x)
        const sa=side(a[0]),sb=side(b[0])
        if(sa<=0)sides[0].push(a)
        if(sa>=0)sides[1].push(a)
        if(sa*sb<0){
          const t=(x-a[0])/(b[0]-a[0]), point=a.map((v,j)=>v+t*(b[j]-v))
          sides[0].push(point);sides[1].push(point)
        }
      }
      if(sides[0].length===sides[1].length && sides[0].every((a,i)=>a===sides[1][i]))next.push(poly)
      else for(const side of sides)if(side.length>=3)next.push(side)
    }
    polys=next
  }
  const points=[],texcoords=[]
  for(const poly of polys)for(let i=2;i<poly.length;i++)for(const [x,y,z,u,v] of [poly[0],poly[i-1],poly[i]]){
    points.push(x,y,z);texcoords.push(u,v)
  }
  geo.setAttribute('position',new T.Float32BufferAttribute(points,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(texcoords,2))
  geo.deleteAttribute('normal')
}

// A curved armour pressing. Thickness, bevel and pierced openings are modelled,
// not painted. A depth function wraps a blank around the head before export.
function pressing(parent,mat,name,outline,surface,thick,r=.0015,holes=[]){
  const path=(shape,points)=>{
    points.forEach(([x,y],i)=> i?shape.lineTo(x,y):shape.moveTo(x,y))
    shape.closePath()
    return shape
  }
  const shape=path(new T.Shape(),outline)
  for(const hole of holes)shape.holes.push(path(new T.Path(),hole))
  const geo=new T.ExtrudeGeometry(shape,{depth:thick,bevelEnabled:r>0,bevelSize:r,bevelThickness:r,bevelSegments:2,curveSegments:4})
  foldAt(geo,[-.18,-.117,0,.117,.18])
  geo.clearGroups()
  const pos=geo.attributes.position
  for(let i=0;i<pos.count;i++) pos.setZ(i,surface(pos.getX(i),pos.getY(i))+pos.getZ(i)-thick)
  geo.computeVertexNormals()
  return mesh(parent,geo,mat,name)
}

function patch(parent,mat,name,cols,rows,fn,flip=false){
  return mesh(parent,surface(cols,rows,fn,flip),mat,name)
}

// Low crown with a pointed overhang above the eyes, rolling down behind ears.
function cap(t,a,k=0){
  const c=cos(a),s=sin(a),x=sin(t),z=cos(t),f=max(0,z)
  const brim=.009 + .047*abs(x)*f + .014*x*x - .056*max(0,-z)
  return [(.209+k)*c*x,
    .008+(.198+k)*s+c*c*(brim-.008),
    -.009+(.211+k)*c*z+.033*c*c*c*f*f*(1-.55*abs(x))]
}
function crown(parent,m){
  const panels=64,steps=20
  patch(parent,m.dark,'Dished crown',panels,steps,(u,v)=>cap((u-.5)*PI*2,v*(PI/2-.0001)))
  patch(parent,m.badge,'Brim bevel',panels,2,(u,v)=>{
    const p=cap((u-.5)*PI*2,0,-.004*(1-v)*(1-v))
    p[1]-=.006*(1-v);return p
  })
  patch(parent,m.black,'Brow shade',panels,1,(u,v)=>{
    const p=cap((u-.5)*PI*2,0,-.004)
    return [p[0]*(.68+.32*v),p[1]-.006,p[2]*(.68+.32*v)]
  })
  // Reconstruct an arc running fore to aft, conforming to the crown at each
  // lateral sample. Its profile tapers downward toward a riveted forehead end.
  function crest(u,v){
    const base=.204+v*2.75, c=cos(base), w=.026+.014*sin(v*PI)**.7
    const x=(u*2-1)*w, r=sqrt(1-(x/.209)**2)
    const a=Math.asin(sin(base)*r), t=Math.atan2(x/.209,c*r)
    const k=.0035+.005*(1-abs(2*u-1)**1.25)
    return cap(t,a,k)
  }
  patch(parent,m.bronze,'Bronze visor spine',8,40,crest)
  for(const s of [0,1]){
    const inner=(u,v)=>{const p=crest(u,v);return [p[0]*.985,p[1]*.93,p[2]*.93]}
    patch(parent,m.bronze,'Spine flange',1,40,(u,v)=>u?crest(s,v):inner(s,v),!!s)
    patch(parent,m.bronze,'Spine end',8,1,(u,v)=>v?crest(u,s):inner(u,s),!s)
  }
  for(const x of [-.017,.017]){
    const p=crest(.5+x/.057,.023)
    stud(parent,m,p[0],p[1],p[2],.004)
  }
  for(const sign of [-1,1]){
    const t=sign*.31,a=.069,p=cap(t,a),q=cap(t,a,.005)
    rod(parent,m.badge,p,q,.0045,10);rod(parent,m.steel,q,cap(t,a,.006),.0028,6)
  }
  pipe(parent,m.black,[[0,.004,.233],[0,.021,.234],[0,.033,.233],[0,.052,.231]],.00092,6,5)
}

function stud(parent,m,x,y,z,r=.0037){
  rod(parent,m.black,[x,y,z-.003],[x,y,z+.00045],r,10)
  rod(parent,m.steel,[x,y,z-.0003],[x,y,z+.0014],r*.72,6)
}

function temple(parent,m,s){
  // A protected, stepped ear cup and its narrow locking bail.
  const disc=(mat,x,r,h,n=32)=>rod(parent,mat,[s*x,.001,-.025],[s*(x+h),.001,-.025],r,n)
  disc(m.black,.177,.096,.034)
  disc(m.dark,.201,.088,.024)
  disc(m.bronze,.221,.083,.006)
  disc(m.badge,.226,.079,.012)
  disc(m.tile,.236,.057,.004)
  disc(m.dark,.24,.052,.004)
  disc(m.black,.243,.021,.002,12)
  disc(m.steel,.244,.015,.002,8)
  ring(parent,m.black,[s*.236,.001,-.025],.061,.0025,32,6).rotateZ(PI/2)
  for(let q=0;q<6;q++){
    const y=.001+sin(q*PI/3)*.068,z=-.025+cos(q*PI/3)*.068
    rod(parent,m.black,[s*.236,y,z],[s*.239,y,z],.0045,10)
    rod(parent,m.steel,[s*.238,y,z],[s*.24,y,z],.003,6)
  }
}

function halfFace(parent,m,s){
  const panel=(mat,label,points,surf,d,b)=>pressing(parent,mat,label,points.map(([x,y])=>[x*s,y]),(x,y)=>surf(abs(x),y),d,b)
  const plane=x=>.212-.326*x
  // Dark recessed face behind the crown and a raised chamfer around the glass.
  panel(m.dark,'Visor socket',[
    [.009,.026],[.122,.041],[.144,.029],[.145,-.014],[.135,-.036],[.075,-.065],[.044,-.062],[.015,-.031]
  ],x=>plane(x)-.003,.046,.002)
  panel(m.black,'Visor recess',[
    [.016,.022],[.132,.036],[.134,.002],[.124,-.012],[.112,-.023],[.048,-.042],[.026,-.034]
  ],x=>plane(x),.009,.0018)
  panel(m.badge,'Lens bezel',[
    [.030,-.006],[.122,.027],[.12,.005],[.044,-.023],[.031,-.016]
  ],x=>plane(x)+.002,.005,.0014)
  panel(m.eyes,'Amber optical slit',[
    [.036,-.009],[.117,.020],[.116,.011],[.046,-.018]
  ],x=>plane(x)+.004,.004,.00085)
  panel(m.tile,'Temporal frame',[
    [.137,.028],[.181,.027],[.196,.022],[.201,-.026],[.176,-.033],[.144,-.054]
  ],x=>.149-1.38*(x-.137),.041,.002)
  for(let i=0;i<3;i++){
    const x=.161+.009*i
    panel(m.black,'Helmet hinge groove',[
      [x,.012],[x+.002,.012],[x+.003,-.009],[x+.001,-.009]
    ],x=>.151-1.38*(x-.137),.003,.00055)
  }
  // Sloping cheeks follow the contour of the mandible from the grille to the
  // outer ear. Three adjoining planes carry the bevel around the corner.
  const cheekProfile=x=>{
    if(x<.117)return .227-.36*x
    if(x<.18)return .18488-.80*(x-.117)
    return .13448-2*(x-.18)
  }
  const cheek=(x,y)=>cheekProfile(x)+.175*(y+.055)
  panel(m.black,'Jaw hinge gap',[
    [.065,-.059],[.117,-.045],[.18,-.021],[.205,-.012],[.211,-.097],[.18,-.146],[.117,-.172],[.07,-.177]
  ],(x,y)=>cheek(x,y)-.007,.043,.003)
  panel(m.ivory,'Ivory cheek shield',[
    [.082,-.066],[.117,-.052],[.18,-.031],[.202,-.019],[.211,-.086],[.18,-.123],[.117,-.155],[.086,-.159]
  ],cheek,.026,.0037)
  for(const [x,y] of [[.096,-.073],[.182,-.056],[.11,-.139]])stud(parent,m,x*s,y,cheek(x,y)+.004,.0033)
  panel(m.badge,'Temple seam',[
    [.175,-.031],[.179,-.029],[.19,-.107],[.186,-.111]
  ],(x,y)=>cheek(x,y)+.0039,.003,.0005)
  // Split sculpted bridge of the breathing mask.
  panel(m.dark,'Bridge plane',[
    [.012,.015],[.019,-.025],[.036,-.043],[.066,-.052],[.056,-.078],[.013,-.066]
  ],(x,y)=>.207-.47*y-.62*(x-.015),.032,.0015)
  stud(parent,m,.042*s,-.062,.2215,.003)
}
function jaw(parent,m){
  const face=(x,y)=>.247-.31*abs(x)+.116*(y+.065)
  const outline=[[0,-.064],[.054,-.067],[.064,-.078],[.060,-.164],[.043,-.179],[0,-.185],[-.043,-.179],[-.060,-.164],[-.064,-.078],[-.054,-.067]]
  const vents=[]
  for(let c=-1;c<=1;c++){
    const x=c*.033,top=-.094-.003*abs(c),base=-.157+.004*abs(c),points=[]
    for(let n=0;n<=8;n++)points.push([x+.009*cos(n*PI/8),top+.009*sin(n*PI/8)])
    for(let n=0;n<=8;n++)points.push([x-.009*cos(n*PI/8),base-.009*sin(n*PI/8)])
    vents.push(points)
  }
  pressing(parent,m.black,'Grille shadow',outline,(x,y)=>face(x,y)-.014,.040,.002)
  pressing(parent,m.dark,'Split chin guard',outline,face,.013,.0018,vents)
  pressing(parent,m.badge,'Nasal ridge',[[-.014,.017],[.014,.017],[.021,-.061],[0,-.066],[-.021,-.061]],
    (x,y)=>.221-.366*y-.28*abs(x),.042,.002)
  pipe(parent,m.black,[[-.061,-.127,face(.061,-.127)+.002],[-.043,-.129,face(.043,-.129)+.002]],.0014,3,5)
  pipe(parent,m.black,[[.061,-.127,face(.061,-.127)+.002],[.043,-.129,face(.043,-.129)+.002]],.0014,3,5)
}

export function buildHelmet(parent,m){
  const g=group(parent,'Helmet')
  loft(g,m.black,[[-.205,.129,.125,0,-.01],[-.167,.156,.139,0,-.016],[-.135,.18,.166,0,-.017],[-.047,.198,.182,0,-.019],[.006,.199,.187,0,-.018],[.059,.184,.175,0,-.015],[.076,.164,.157,0,-.017]],40)
  loft(g,m.tile,[[-.158,.148,.161,0,-.019],[-.150,.162,.17,0,-.017],[-.074,.187,.191,0,-.008],[-.038,.197,.196,0,-.008],[.002,.191,.183,0,-.01]],40)
  crown(g,m)
  for(const s of [-1,1]){
    temple(g,m,s)
    halfFace(g,m,s)
  }
  jaw(g,m)
  return g
}
