import {loft,mesh,rod,surface} from '../../../firebat/07/model/geo.mjs'

const {sin,cos,PI,abs,max}=Math
const mix=(a,b,t)=>a+(b-a)*t

// Sections from the collar to the outside of the elbow, in millimetres.
//        X    front Z, cut, lip    rear depth, cut, lip    crest Y, Z
// The front apron dips into a point below the pads. The rear rolls up in
// one sweep behind the pack. Neither edge is a horizontal cylinder.
const mould=[
  [-357, 139, -19,-103,  147, -52,-141, 113, 12],
  [-285, 277, -35,-118,  262, -73,-159, 235, 24],
  [-216, 354, -84,-158,  331, -84,-184, 302, 39],
  [-137, 392,-145,-197,  382, -93,-200, 344, 44],
  [ -57, 408,-151,-205,  401, -99,-208, 359, 35],
  [  46, 401,-169,-217,  406,-106,-223, 352, 20],
  [ 120, 386,-215,-266,  393,-123,-242, 327,  4],
  [ 166, 366,-241,-299,  375,-140,-259, 296, -6],
  [ 223, 336,-164,-274,  341,-149,-265, 248,-15],
  [ 290, 277,-154,-261,  284,-156,-262, 178,-20],
  [ 338, 213,-144,-249,  216,-153,-253,  81,-16],
  [ 374, 132,-144,-243,  144,-149,-248, -14, -9],
  [ 384,  65,-142,-240,   91,-148,-243, -83,-11]
]
function section(x){
  const i=mould.findIndex(row=>row[0]>=x)
  if(i<0)return mould.at(-1)
  if(!i)return mould[0]
  const a=mould[i-1],b=mould[i],t=(x-a[0])/(b[0]-a[0])
  return a.map((v,j)=>mix(v,b[j],t))
}

// t goes from the rear flange (-100) to the front (+100). The broader
// rear arch turns under the backpack. The face has a shorter, flatter ramp.
function cast(s,x,t,r=0){
  const [,front,fy,,back,by,,peak,z]=section(x)
  const a=abs(t)*PI/200,c=cos(a),d=sin(a)
  const rise=t>0?c*(1-.14*d*d):c*(1+.085*d*d)
  const depth=t>0?d*(1-.084*c*c):d
  return [s*x*(.001+r/330),mix(t>0?fy:by,peak,rise)*.001+r*c,
    mix(z,t>0?front:-back,depth)*.001+r*sin(t*PI/200)*(1-.45*(x/385)**2)]
}

// Break the collar seam over the front cheek. The outside split stops
// below the crown, leaving one broad blue plate over the shoulder.
function cutX(u,t){
  const inward=max(0,1-abs(u+130)/135)
  const outward=max(0,1-abs(u-218)/96)
  return u+inward*(23*max(0,1-abs(t-61)/29)-16*max(0,(-t-42)/58))
    +outward*max(0,1-abs(t-68)/32)*31
}
function groove(u,t){
  return u>=-137&&u<=-123 ||
    u>=209&&u<=223&&(t>=64||t<=-70) ||
    t>=64&&t<=67&&u<=-123 ||
    t>=-73&&t<=-70&&u<=223
}
function crown(parent,m,high,s,X,T){
  const n=X.length-1,h=T.length-1
  function vertex(u,t){
    const bend=max(0,1-abs(t-65)/35)*max(0,(-u-137)/220)
    return cast(s,cutX(u,t),t-8*bend,high&&groove(u,t)?-.009:0)
  }
  const g=surface(n,h,(p,q,i,j)=>vertex(X[i],T[j]),s>0)
  const panel=[],seam=[]
  for(let j=0;j<h;j++)for(let i=0;i<n;i++){
    const start=6*(j*n+i)
    const cut=groove((X[i]+X[i+1])/2,(T[j]+T[j+1])/2)
    const dest=cut?seam:panel
    dest.push(...g.index.array.subarray(start,start+6))
  }
  const grooveSkin=g.clone()
  g.setIndex(panel)
  grooveSkin.setIndex(seam)
  mesh(parent,g,m.team)
  mesh(parent,grooveSkin,m.ink)

  // Close both sawn ends of the arch. The last outside facet is narrow
  // enough to catch a hard reflection along the end of the steel return.
  for(const u of [X[0],X[n]]){
    const [,front,fy,,back,by]=section(u)
    const hub=[s*u*.001,(fy+by)*.0005,(front-back)*.0005]
    const face=surface(h,1,(p,q,i)=>q?hub:vertex(u,T[i]),u*s<0)
    face.setIndex(Array.from(face.index.array).filter((_,i)=>i%6<3))
    mesh(parent,face,u<0?m.iron:m.team)
  }
}

function skirt(parent,m,high,s,X){
  // The silver outer corner folds inwards onto the low point in front.
  // It is a narrow painted edge under the pads and deep at the outside.
  const layers=high?[[0,0],[.08,-.002],[.16,.009],[.83,.008],[1,-.006],[1,-.034],[.56,-.147]]:
    [[0,0],[.13,.008],[.84,.008],[1,-.013],[.56,-.147]]
  function edge(u,direction,k){
    const [f,r]=layers[k],t=direction*100
    const x=cutX(u,t),profile=section(x)
    const p=cast(s,x,t,!k&&high&&groove(u,t)?-.009:r)
    p[1]=mix(p[1],profile[direction>0?3:6]*.001,f)
    if(direction>0)p[0]-=s*f*.054*max(0,1-abs(x-223)/92)
    return p
  }
  const split=X.indexOf(223)
  for(let k=1;k<layers.length;k++){
    const lip=k===layers.length-1,bevel=high&&k===1
    for(const [direction,section,silver] of [[-1,X,true],[1,X.slice(0,split+1),false],[1,X.slice(split),true]]){
      const mat=lip?m.iron:bevel?m.navy:silver?m.steel:m.team
      mesh(parent,surface(section.length-1,1,(p,q,i)=>edge(section[i],direction,k-1+q),s*direction>0),mat)
    }
    for(const u of [X[0],X.at(-1)]){
      mesh(parent,surface(1,1,(p,q)=>edge(u,p?1:-1,k-1+q),s*u<0),
        lip||u<0?m.iron:m.steel)
    }
  }
  if(high){
    for(const u of [-255,-71,99,252,333]){
      const [x,y,z]=edge(u,-1,3)
      rod(parent,m.iron,[x,y+.041,z+.006],[x+.006*s*u/345,y+.041,z-.005],.009,8)
    }
  }
}

// Short curved shoes on thick dark backing. The top shoe sits a little
// further outboard. Each fastener follows the local angle of its seat.
function shoe(parent,m,high,centre,level,width){
  const n=high?8:4,h=high?3:1
  const point=(u,v,r)=>cast(-1,centre+u,level-v+.012*u,r)
  function outline(i,v,inset,r){
    const half=width-inset
    const x=i===0?-half:i===n?half:mix(-half+31,half-31,(i-1)/(n-2))
    return point(x,v*((i===0||i===n?5.2:9.4)-inset*.127),r)
  }
  const layers=[[3,-.014],[2,.011],[0,.018],[0,.043],[8,.052]]
  if(!high)layers.splice(1,1)
  for(let k=1;k<layers.length;k++){
    const mat=k===1?m.ink:high&&k===2?m.iron:m.ivory
    for(const sign of [-1,1]){
      mesh(parent,surface(n,1,(u,v,i)=>outline(i,sign,...layers[k-1+v]),sign<0),mat)
      mesh(parent,surface(1,1,(u,v)=>outline(sign<0?0:n,2*u-1,...layers[k-1+v]),sign>0),mat)
    }
  }
  mesh(parent,surface(n,h,(u,v,i)=>outline(i,2*v-1,...layers.at(-1)),true),m.ivory)
  const bolt=(u,v,r,detail)=>{
    const fasten=(mat,base,top,radius,count,tip=radius)=>{
      rod(parent,mat,point(u,v,base),point(u,v,top),radius,count,tip)
    }
    fasten(m.iron,.042,.056,r,detail?16:8)
    fasten(m.steel,.056,.063,r*.78,detail?16:6,r*.69)
    if(detail)fasten(m.ink,.062,.064,r*.49,6)
  }
  bolt(-width+71,0,.036,high)
  if(high)for(const v of [-4.1,4.1])bolt(width-45,v,.009,false)
}

export function mantle(parent,m,high,s){
  const X=high?[-357,-328,-285,-251,-216,-179,-148,-137,-123,-112,-85,-57,-12,
    46,82,120,146,166,198,209,223,234,261,290,318,338,358,374,384]:
    [-357,-285,-216,-137,-123,-57,46,120,166,209,223,290,338,384]
  const T=high?[-100,-94,-88,-81,-75,-73,-70,-68,-58,-50,-42,-34,-26,-18,-10,0,
    10,17,24,31,38,45,52,59,62,64,67,69,76,83,90,96,100]:
    [-100,-86,-73,-70,-50,-27,0,24,46,64,67,83,100]
  crown(parent,m,high,s,X,T)
  skirt(parent,m,high,s,X)
  // Wide floating liner fills the gap to the deltoid and rolls under the
  // lip. The shoulder housing pivots independently of the silver sleeve.
  loft(parent,m.iron,[[-.295,.17,.181],[-.24,.236,.243],[-.185,.273,.281],
    [-.059,.263,.285]],high?20:8,2.35)
  if(s<0){
    shoe(parent,m,high,66,55,141)
    shoe(parent,m,high,31,80,129)
  }
}

// The main casting wraps past the back of the elbow. Cut the inner edge
// short so that the forearm still nests against the upper arm at full flex.
function bracer(parent,m,high,s){
  const stations=high?[-.78,-.724,-.54,-.32,0,.32,.54,.724,.78]:[-.765,0,.765]
  const rows=[[-.337,.15,.145,0],[-.314,.171,.167,0],[-.274,.178,.176,0],
    [-.132,.183,.182,.044],[-.099,.184,.18,.151],[-.072,.159,.162,.184],[-.063,.122,.12,.197]]
  if(!high)rows.splice(2,1)
  for(let k=0;k<4;k++){
    const plate=surface(stations.length-1,rows.length-1,(u,v,i,j)=>{
      const [y,rx,rz,wrap]=rows[j],t=stations[i],a=t+k*PI/2
      const x=sin(a),z=cos(a)
      const radius=(abs(x)**3.15+abs(z)**3.15)**(-1/3.15)
      const bevel=high&&abs(t)>.75?.012:0
      const corner=max(0,abs(t)-.54)
      return [s*(rx-bevel)*x*radius,y+wrap*(1-z)*.5+(.12-.14*v)*corner,(rz-bevel)*z*radius]
    },s<0)
    mesh(parent,plate,m.steel)
  }
}

export function arm(upper,forearm,m,high,s){
  const n=high?16:8
  // The sleeve and elbow collar cover the flex mesh on either side of the
  // bend. Keep each hard surface on exactly one joint.
  loft(upper,m.iron,[[-.501,.141,.143],[-.333,.162,.161],[-.029,.157,.158]],n,2.5)
  loft(upper,m.steel,[[-.41,.156,.159],[-.385,.18,.176],[-.186,.189,.184],
    [-.104,.174,.17],[-.066,.157,.16]],n,2.85)
  loft(upper,m.steel,[[-.496,.15,.144],[-.461,.17,.165],[-.424,.17,.172],[-.415,.155,.156]],n,2.5)
  loft(forearm,m.iron,[[-.553,.116,.124],[-.411,.137,.134],[-.304,.156,.16],
    [-.075,.165,.158],[.036,.139,.12]],n,2.65)
  bracer(forearm,m,high,s)
  loft(forearm,m.steel,[[-.433,.143,.141],[-.418,.157,.153],
    [-.359,.164,.164],[-.34,.149,.152]],n,3.1)
  loft(forearm,m.steel,[[-.568,.123,.127],[-.551,.15,.147],[-.462,.156,.157],
    [-.445,.143,.139]],n,3)
  if(high){
    for(const [y,r] of [[-.545,.152],[-.463,.158],[-.35,.163]]){
      loft(forearm,m.steel,[[y-.008,r-.004,r-.007],[y-.004,r+.001,r],
        [y+.004,r+.001,r],[y+.008,r-.004,r-.007]],16,3.05)
    }
    for(const z of [-.075,.075]){
      rod(forearm,m.iron,[s*.159,-.238,z],[s*.184,-.238,z],.014,10)
      rod(forearm,m.steel,[s*.183,-.238,z],[s*.187,-.238,z],.011,8,.009)
      rod(forearm,m.ink,[s*.186,-.238,z],[s*.188,-.238,z],.006,6)
    }
  }
}
