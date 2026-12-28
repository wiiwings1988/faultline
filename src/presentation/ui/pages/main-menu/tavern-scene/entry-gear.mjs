// Full-size, freestanding entry props. X is across the door, Y is up, +Z is
// towards the stairs. Each side is batched in world space after placement.
import * as T from 'three'
import {box,disk,mesh,path,rod,lightPaint,randomStream} from './workshop.mjs'
import {group} from './hall.mjs'

const {PI,cos,sin,abs,pow}=Math
const sides=[-1,1]
const pileScale=.837
const point=(x,y,z)=>new T.Vector3(x,y,z)

function finishes(k){
  // Narrow, hot bevels are separate from the worn broad armour faces.
  const edge=k.metal(0xd9def1).clone()
  edge.roughness=.295
  edge.emissive.setHex(0x3b465b)
  const gilt=k.metal(0xf7cc83).clone()
  gilt.roughness=.321
  gilt.emissive.setHex(0x573018)
  const cloth=color=>{
    const fabric=k.leather(color).clone()
    fabric.roughness=.86
    fabric.side=T.DoubleSide
    return fabric
  }
  return {
    edge,gilt,
    iron:k.metal(0x353142),dark:k.metal(0x181723),steel:k.metal(0x747283),smoke:k.metal(0x534b59),
    bronze:k.metal(0xbe7330),copper:k.metal(0x864325),gold:k.metal(0xe7a957),
    peacock:k.metal(0x1f6661),jade:k.metal(0x60b68b),silver:k.metal(0x9cabc9),
    wood:k.wood(0x763d23),oak:k.wood(0xa25c31),hide:k.leather(0x60311d),
    trim:k.leather(0xa86132),sole:cloth(0x271717),
    wine:cloth(0x7e1721),red:cloth(0xa52928),velvet:cloth(0x1c2a56),
    pelt:cloth(0xd6a46d),thread:cloth(0xe6a552),
    frost:lightPaint(0x186df9,1.69),arc:lightPaint(0x54bcff,2.51),
    tide:lightPaint(0x8ef5a3,1.21),amber:lightPaint(0xff953c,2.12),
  }
}

function stamp(g,m,outline,z,depth,lip=.011){
  const s=new T.Shape(outline.map(([x,y])=>new T.Vector2(x,y)))
  s.closePath()
  const geo=new T.ExtrudeGeometry(s,{depth,bevelEnabled:lip>0,bevelSegments:2,bevelThickness:lip,bevelSize:lip})
  return mesh(g,geo,m,0,0,z-depth*.5)
}
function round(g,m,x,y,z,a,b,c){
  const o=mesh(g,new T.SphereGeometry(1,28,18),m,x,y,z)
  o.scale.set(a,b,c)
  return o
}
function shaft(g,m,x,y,z,r,length,sides=16){
  return disk(g,m,x,y,z,r,length,r,sides).rotateZ(PI/2)
}
function stud(g,m,x,y,z,r=.028,d=.033){
  return disk(g,m,x,y,z,r,d,r*.79,8).rotateX(PI/2)
}
function gem(g,m,x,y,z,w,h,d){
  const o=mesh(g,new T.OctahedronGeometry(1),m,x,y,z)
  o.scale.set(w,h,d)
  return o
}

// Build a two-parameter surface with continuous normals and UVs. It is used
// both for woven folds and for the vaulted, pointed shoulder plates.
function surface(g,m,cols,rows,at){
  const positions=[],uv=[],indices=[]
  for(let i=0;i<=rows;i++)for(let j=0;j<=cols;j++){
    const u=j/cols,v=i/rows
    positions.push(...at(u,v))
    uv.push(u,v)
    if(i===rows||j===cols)continue
    const k=i*(cols+1)+j
    indices.push(k,k+cols+1,k+1,k+1,k+cols+1,k+cols+2)
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return mesh(g,geo,m)
}
function line(g,m,at,r,n=17){
  return path(g,m,Array.from({length:n},(_,i)=>at(i/(n-1))),r)
}
function locate(g,x,y,z,rx=0,ry=0,rz=0,scale=1){
  const o=group(g,x,y,z)
  o.rotation.set(rx,ry,rz,'YXZ')
  o.scale.setScalar(scale)
  return o
}

function stair(z){
  return -.16/pileScale*Math.max(0,Math.min(5,Math.ceil((z-17.4)/.634)))
}
// A blade can span two courses. Rest it on the highest actual contact, not
// an axis-aligned bounding box whose low corner may be over empty air.
function settle(o,support){
  o.updateWorldMatrix(true,true)
  const v=point(0,0,0)
  let gap=Infinity
  o.traverse(node=>{
    if(!node.isMesh||node.material.transparent)return
    const p=node.geometry.attributes.position
    for(let i=0;i<p.count;i++){
      v.fromBufferAttribute(p,i).applyMatrix4(node.matrixWorld)
      gap=Math.min(gap,v.y-support(v.x,v.z))
    }
  })
  if(Number.isFinite(gap))o.position.y+=.009-gap
}
function casework(g,m,w,h,d){
  box(g,m.wood,0,h/2,0,w,h,d,.053)
  const count=Math.round(w/.242)
  for(let i=0;i<count;i++){
    const x=((i+.5)/count-.5)*w
    box(g,i%2?m.wood:m.oak,x,h*.5,d/2,w/count-.015,h-.155,.057,.013)
  }
  for(const side of sides){
    const x=(w*.5-.137)*side
    box(g,m.copper,x,h/2,0,.132,h+.013,d+.094,.023)
    for(const y of [.142,h-.133])stud(g,m.gold,x,y,d/2+.062,.034)
  }
  for(const y of [.064,h-.064]){
    box(g,m.trim,0,y,0,w+.059,.128,d+.112,.024)
    box(g,m.bronze,0,y+.04,0,w+.066,.027,d+.124,.008)
  }
}
function pack(g,m,w,h,d){
  box(g,m.sole,0,h*.47,0,w,h*.93,d,.159)
  box(g,m.hide,0,h*.55,.065,w-.072,h*.899,d,.147)
  box(g,m.trim,0,h*.758,.186,w+.015,h*.52,d*.737,.097)
  box(g,m.hide,0,h*.772,.212,w-.027,h*.435,d*.71,.081)
  const z=.211+d*.364
  for(const side of sides){
    const x=side*w*.283
    box(g,m.sole,x,.548*h,z,.112,h*.893,.061,.019)
    for(const dy of [-.068,.068])box(g,m.gold,x,h*.62+dy,z+.046,.188,.029,.041,.009)
    for(const dx of [-.084,.084])box(g,m.gold,x+dx,h*.62,z+.046,.028,.153,.041,.009)
    stud(g,m.bronze,x,h*.259,z+.042)
  }
  path(g,m.trim,[[-w*.26,h,0],[-w*.195,h+.113,-.014],[w*.174,h+.108,0],[w*.26,h,0]],.039)
}

// The coat pools on the landing and drops over the actual stone courses.
// Uneven lengths, rolled ridges, contrasting piping and bound corners are
// modelled in depth. Foreground objects can sample the same support surface.
function cloak(kit,g,m,side){
  const left=side<0,x0=left?-6.61:6.09,width=left?2.61:2.04
  const tail=left?18.93:18.99
  const twist=left?.39:-.14
  const base=(x,z)=>{
    const across=(x-x0)/width+.5
    const under=Math.max(0,1-abs(across-.5)*1.72)
    const ridges=.53+.27*sin(across*31+z*1.91)+.2*cos(across*48-z*2.19)
    const lump=left?.572*under/(1+pow((z-15.805)/1.121,6)):.387*under/(1+pow((z-15.868)/1.012,6))
    let drop=0
    for(let i=0;i<4;i++){
      const nose=17.4+.634*i
      drop+=.16/pileScale*T.MathUtils.smoothstep(z,nose+.012,nose+.21)
    }
    return .026+lump+(.062+.076*under)*ridges-drop
  }
  const at=(u,v)=>{
    const end=tail+.22*cos(u*5)+.16*sin(u*13)+.049*sin(u*41)
    const z=T.MathUtils.lerp(14.553,end,v)
    const span=width*(1-.21*v+.089*sin(v*5.3))
    const x=x0+(u-.5)*span+twist*v+.081*sin(6.11*v+.83)+.071*cos(v*9+u*3)
    return [x,base(x,z),z]
  }
  surface(g,left?m.wine:m.velvet,53,92,at)
  for(const u of [.027,.938]){
    surface(g,left?m.red:m.thread,3,84,(i,j)=>{
      const [x,y,z]=at(u+i*.029,j)
      return [x,y+.011,z]
    })
    line(g,left?m.red:m.thread,t=>{const [x,y,z]=at(u+.044,t);return [x,y+.021,z]},.009,48)
  }
  surface(g,left?m.red:m.thread,49,3,(u,v)=>{
    const [x,y,z]=at(u,.957+.017*v);return [x,y+.012,z]
  })
  if(left){
    // A folded hide beneath the helm, with its tufts following the rolled hem.
    const fringe=group(g,-7.227,0,16.431)
    const lineAt=u=>[-.938+1.907*u,.552+.181*sin(2.8*u),.27+.143*sin(3.8*u)]
    surface(fringe,m.pelt,34,27,(u,v)=>{
      const [x,y,z]=lineAt(u)
      const fold=.03*cos(18*u+3*v)+.027*sin(29*u-4*v)
      const depth=T.MathUtils.lerp(-1.072,z,v)
      return [x+.121*(1-v),y+.119*sin(PI*v)+fold,depth]
    })
    // The skin turns under itself instead of ending in a suspended rim.
    surface(fringe,m.sole,34,12,(u,v)=>{
      const [x,y,z]=lineAt(u)
      return [x+.043*sin(v*2.3),.012+(y-.012)*v,z-.346*(1-v)]
    })
    line(fringe,m.pelt,lineAt,.159)
    const rand=randomStream(3227)
    for(let n=0;n<38;n++){
      const [x,y,z]=lineAt(n/37),drift=.13*(rand()-.3)
      const tuft=mesh(fringe,new T.ConeGeometry(.058+rand()*.038,.165+rand()*.224,5),n%3?m.pelt:m.trim,x,y-.078,z+.11)
      tuft.rotation.set(2.751+rand()*.23,0,drift*2.31-.102)
    }
    kit.shade(g,-7.17,.014,16.69,2.56,1.559,.72)
  }
  return base
}

function saber(g,m){
  const cross=[[-.241,.088],[-.12,.185],[-.248,.584],[-.023,.413],[.106,.193],[.242,.154],[.451,.231],[.416,.083],[.313,0]]
  const symmetric=pts=>pts.concat(pts.slice(0,-1).reverse().map(([x,y])=>[x,-y]))
  // Thick tang, solid crossguard, leather and brass rings on the grip.
  shaft(g,m.sole,-.653,0,0,.113,1.12)
  for(let i=0;i<=10;i++){
    const ring=shaft(g,i%5?m.hide:m.gold,-.208-.095*i,0,0,i%5?.121:.151,.084)
    if(i%5)ring.rotation.y=.175
  }
  gem(g,m.bronze,-1.29,0,0,.273,.192,.183)
  stud(g,m.gilt,-1.274,0,.136,.071)
  stamp(g,m.bronze,symmetric(cross),0,.247,.025)
  stamp(g,m.gilt,symmetric(cross.map(([x,y])=>[x*.817,y*.801])),.131,.041)
  // Polished bevels narrow continuously to a single point. The contrasting
  // central fuller and its raised runes remain visible along the whole blade.
  const outline=[[.173,.144],[.42,.186],[.53,.238],[.827,.222],[2.49,.145],[2.914,.084],[3.283,0]]
  stamp(g,m.edge,symmetric(outline),0,.072,.021)
  stamp(g,m.steel,symmetric(outline.map(([x,y])=>[x*.976,y*.786])),.046,.047,.01)
  const groove=[[.324,.091],[.607,.134],[2.491,.076],[3.033,0]]
  stamp(g,m.iron,symmetric(groove),.074,.026,.005)
  for(const d of sides){
    path(g,m.gilt,[[.301,.153*d,.113],[.51,.191*d,.103],[.703,.163*d,.097],[1.035,.144*d,.093]],.018)
    path(g,m.frost,[[.326,.051*d,.097],[.792,.071*d,.098],[1.71,.051*d,.099],[2.331,.041*d,.1],[2.695,0,.097]],.012)
  }
  for(const [i,x] of [.637,.925,1.216,1.466,1.756,2.018,2.271,2.497].entries()){
    const r=.083-i*.005,sign=i%2?1:-1
    rod(g,m.arc,[x-r,sign*r*.71,.113],[x,-sign*r*.72,.113],.014)
    rod(g,m.arc,[x,-sign*r*.72,.113],[x+r,sign*r*.71,.113],.014)
    if(i%3!==1)rod(g,m.frost,[x,-sign*r*.72,.113],[x-r*.55,-sign*r*.81,.113],.013)
  }
  for(const d of [-1,1]){
    rod(g,m.gold,[.09,0,.178],[.211,.233*d,.126],.034)
    rod(g,m.gold,[-.147,.37*d,.139],[.024,.1*d,.172],.027)
  }
  gem(g,m.iron,.039,0,.171,.338,.316,.095)
  gem(g,m.gilt,.039,0,.178,.297,.266,.116)
  gem(g,m.frost,.039,0,.23,.229,.207,.126)
  gem(g,m.arc,.039,0,.285,.122,.099,.095)
}

function crescent(g,m){
  // Both cutting edges have long hooked tips, a ribbed spine and a hollow
  // space between the two swept blades. Each hook has a tapered section.
  shaft(g,m.sole,0,0,-.016,.106,1.622)
  for(let i=0;i<10;i++)shaft(g,i%3?m.trim:m.bronze,-.58+i*.125,0,-.014,.113,.047)
  for(const d of sides){
    const fan=group(g,0,0,0)
    if(d<0)fan.rotation.z=PI
    const blade=(a,b,z,t,material)=>{
      const rim=[]
      for(const [r,sign] of [[a,1],[b,-1]]){
        for(let i=-16;i<=16;i++){
          const u=i*sign/16,angle=1.196*u
          const radius=1.014+(r-1.014)*(.054+.946*cos(u*1.53))
          rim.push([.317+radius*cos(angle)-u*.173,.871*radius*sin(angle)])
        }
      }
      stamp(fan,material,rim,z,t,.005)
    }
    blade(.78,1.21,0,.124,m.gilt)
    blade(.821,1.162,.067,.045,m.jade)
    blade(.875,1.099,.095,.018,m.peacock)
    blade(1.071,1.128,.111,.018,m.tide)
    blade(.934,.973,.111,.017,m.jade)
    stamp(fan,m.bronze,[[.42,0],[.633,.286],[1.113,.139],[1.245,0],[.943,-.206],[.682,-.268]],.009,.216,.015)
    stamp(fan,m.gilt,[[.542,0],[.694,.205],[1.083,.101],[1.173,0],[.885,-.138],[.71,-.198]],.134,.044)
    stud(fan,m.iron,.865,0,.167,.121)
    gem(fan,m.tide,.865,0,.221,.089,.117,.081)
    shaft(fan,m.gold,.465,0,0,.156,.098)
  }
  const star=Array.from({length:8},(_,i)=>{
    const r=i%2?.239:.483
    return [r*cos(i*PI*.25),r*.848*sin(i*PI*.25)]
  })
  stamp(g,m.bronze,star,0,.262,.019)
  stamp(g,m.gilt,star.map(([x,y])=>[x*.824,y*.827]),.147,.049)
  gem(g,m.iron,0,0,.165,.224,.198,.077)
  gem(g,m.tide,0,0,.226,.154,.149,.12)
}

// The forged helm and sealed helmet share a padded interior. Distinct brows,
// cheek plates and jawlines give them different profiles even without light.
function helm(g,m,sealed){
  const alloy=sealed?m.iron:m.steel
  round(g,m.dark,0,.554,0,.566,.549,.585)
  const dome=(u,v)=>{
    const a=PI-2*PI*u,b=v*1.548
    const ridge=pow(Math.max(0,cos(a)),16)
    const r=(.612+.024*ridge)*cos(b)
    return [r*sin(a),.653+sin(b)*.603+.068*ridge*(1-v),r*cos(a)*1.08]
  }
  surface(g,alloy,48,19,dome)
  line(g,sealed?m.silver:m.gilt,u=>dome(u,0),.034,48)
  for(const d of sides){
    line(g,sealed?m.smoke:m.gold,t=>dome(.5+d*(sealed?.137:.026),t),sealed?.031:.023)
    const cheek=group(g,0,0,0,d*.53)
    const half=(pts)=>pts.map(([x,y])=>[d*x,y])
    stamp(cheek,m.dark,half([[.009,.624],[.29,.637],[.301,.416],[.031,.368]]),.517,.097)
    const plate=sealed?
      [[.021,.413],[.19,.457],[.319,.538],[.363,.234],[.238,.009],[.029,.074],[-.003,.267]]:
      [[.021,.461],[.239,.485],[.292,.57],[.379,.524],[.366,.067],[.211,.005],[.016,.067]]
    stamp(cheek,alloy,half(plate),.504,.127,.021)
    path(cheek,m.copper,[[d*.045,.077,.584],[d*.204,.029,.584],[d*.313,.087,.575]],.022)
    for(const [x,y] of [[.073,.356],[.26,.15]])stud(cheek,m.gold,d*x,y,.583,.022)
    if(sealed){
      stamp(cheek,m.silver,half([[.049,.371],[.236,.431],[.314,.491],[.253,.337],[.055,.231]]),.576,.047,.009)
      for(let j=0;j<3;j++)box(cheek,m.dark,d*(.11+j*.042),.17,.593,.019,.132,.031).rotation.z=-.219*d
    }else{
      line(cheek,m.gilt,t=>[d*(.037+.208*t),.443+.038*t,.583],.016)
      stamp(cheek,m.smoke,half([[.062,.387],[.265,.407],[.273,.188],[.133,.242]]),.579,.021)
    }
    const ear=group(g,d*.56,.453,-.041)
    for(const [r,w,x,metal] of [[.251,.164,.019,m.dark],[.216,.147,.081,m.bronze],[.158,.128,.124,m.iron],[.105,.067,.17,m.smoke]])shaft(ear,metal,x*d,0,0,r,w)
  }
  if(sealed){
    const stripe=(u,v)=>{
      const a=1.101-2.202*u
      const k=.591+.011*sin(v*PI)
      return [k*sin(a),.443+.153*v+.094*abs(sin(a)),k*cos(a)*1.097]
    }
    surface(g,m.frost,30,4,stripe)
    line(g,m.arc,u=>stripe(u,.76),.026)
    line(g,m.edge,u=>stripe(u,.031),.017)
    for(const d of sides){
      const respirator=group(g,.217*d,.184,.569,.39*d)
      for(const [z,r,metal] of [[0,.126,m.steel],[.047,.098,m.dark],[.084,.067,m.smoke]])stud(respirator,metal,0,0,z,r,.069)
    }
    stamp(g,m.steel,[[-.164,.295],[0,.382],[.164,.295],[.152,.028],[-.152,.028]],.551,.16,.027)
    for(let j=-2;j<=2;j++)box(g,m.dark,j*.049,.164,.636,.026,.21-.035*abs(j),.028,.007)
  }else{
    // T-shaped sight, hammered nose rail and flared central ridge.
    stamp(g,m.iron,[[-.116,.688],[-.053,.539],[-.064,.023],[.058,.023],[.053,.539],[.116,.688],[0,.831]],.561,.152,.017)
    stamp(g,m.gilt,[[-.063,.669],[-.018,.485],[-.029,.037],[.028,.037],[.02,.485],[.068,.669],[0,.762]],.658,.044)
    for(const d of sides){
      const fillet=group(g,0,0,0,d*.359)
      stamp(fillet,m.gold,[[d*-.24,.697],[d*.276,.653],[d*.253,.605],[d*-.171,.623]],.604,.042)
    }
    const comb=group(g,0,0,0,PI/2)
    stamp(comb,m.bronze,[[-.639,.731],[-.461,1.147],[.036,1.421],[.498,1.129],[.643,.724],[.31,.785],[-.307,.991]],0,.089,.019)
    path(comb,m.gilt,[[-.639,.731,0],[-.461,1.147,0],[.036,1.422,0],[.498,1.129,0],[.643,.724,0]],.024)
  }
}

// Convex overlapping vambraces. The outer point and inset gem project beyond
// the padding, with an actual hollow lower edge under each protective layer.
function pauldron(g,m){
  round(g,m.sole,0,.226,-.091,.936,.331,.435)
  for(let i=0;i<3;i++){
    const height=.138+.174*i
    const cap=(u,v)=>{
      const a=(u-.5)*2.57,b=(v-.5)*2.86
      const crest=cos(a)*cos(b)
      return [(1.08-.087*i)*sin(a)+.061*i,
        height+(.398+.074*i)*crest+.043*cos(3*a)-.14*sin(a),
        (.594+.13*i)*sin(b)*(.791+.203*cos(a))-.157*i]
    }
    surface(g,[m.iron,m.copper,m.gold][i],32,20,cap)
    line(g,i===2?m.gilt:m.bronze,t=>cap(t,.995),.046)
    line(g,i===2?m.edge:m.gold,t=>cap(.971,t),.021)
    line(g,m.bronze,t=>cap(.001,t),.035)
  }
  const crest=group(g,.011,.614,.546)
  const frame=[[0,-.584],[-.207,-.176],[-.621,.211],[-.789,.455],[-.331,.294],[0,.521],[.32,.297],[.779,.427],[.559,.052],[.216,-.151]]
  stamp(crest,m.gold,frame,0,.112,.027)
  stamp(crest,m.iron,frame.map(([x,y])=>[x*.88,y*.822]),.078,.052)
  for(const d of sides){
    path(crest,m.gilt,[[0,-.552,.075],[d*.199,-.122,.109],[d*.477,.092,.112],[d*.745,.411,.063]],.029)
    path(crest,m.bronze,[[d*.099,-.288,.131],[d*.39,.021,.155],[d*.631,.274,.124]],.037)
  }
  gem(crest,m.gilt,0,.058,.105,.241,.407,.139)
  gem(crest,m.peacock,0,.079,.148,.186,.331,.157)
  gem(crest,m.frost,0,.107,.221,.123,.254,.115)
  gem(crest,m.arc,-.023,.108,.288,.052,.154,.068)
}

function shield(g,m){
  const outline=[[-.963,.608],[-.654,.961],[0,1.239],[.654,.961],[.963,.608],[.839,-.268],[.483,-.875],[0,-1.221],[-.483,-.875],[-.839,-.268]]
  for(const [k,z,depth,metal] of [[1,0,.164,m.bronze],[.976,.094,.049,m.gilt],[.933,.126,.052,m.smoke],[.843,.157,.062,m.gold],[.806,.182,.045,m.hide]]){
    stamp(g,metal,outline.map(([x,y])=>[x*k,y*k]),z,depth,.019)
  }
  for(let i=0;i<outline.length;i++){
    const [x,y]=outline[i],[a,b]=outline[(i+1)%outline.length]
    stud(g,m.dark,x*.883,y*.883,.169,.052,.037)
    stud(g,m.gold,x*.883,y*.883,.188,.031,.041)
    stud(g,m.bronze,(a+x)*.437,(b+y)*.437,.171,.028,.027)
  }
  const cross=group(g,0,.099,.235)
  for(let i=0;i<8;i++){
    const needle=group(cross,0,0,0)
    needle.rotation.z=i*PI/4
    const height=i%2?.469:i%4?.68:.825
    stamp(needle,m.bronze,[[0,height],[.118,.141],[0,.057],[-.118,.141]],0,.076)
    stamp(needle,m.gilt,[[0,height],[.013,.14],[-.093,.146]],.054,.036)
    stamp(needle,m.gold,[[0,height],[.109,.146],[0,.131]],.05,.032)
  }
  stud(cross,m.copper,0,0,.072,.199,.132)
  stud(cross,m.gilt,0,0,.148,.153,.093)
  gem(cross,m.iron,0,0,.195,.096,.096,.058)
  gem(cross,m.amber,0,0,.226,.065,.069,.047)
}

// A short receiver propped on the chest and a full-length cannon lying
// across a travel roll. Separate rails, jacket, calibre and muzzle details.
function rifle(g,m,long){
  const stock=[[-1.569,.183],[-1.021,.209],[-.806,.134],[-.451,.15],[-.482,-.121],[-1.208,-.193],[-1.47,-.358],[-1.56,-.337]]
  stamp(g,m.dark,stock,0,.369,.027)
  stamp(g,m.steel,stock.map(([x,y])=>[x*.936,y*.726]),.19,.052)
  box(g,m.sole,-1.551,-.069,0,.134,.62,.409,.043)
  for(let i=0;i<4;i++)box(g,m.iron,-1.357+i*.103,-.009,.224,.052,.219,.041,.009).rotation.z=-.272
  const receiver=[[-.873,.038],[-.553,.245],[.578,.246],[.764,.157],[.703,-.186],[.281,-.22],[-.762,-.166]]
  stamp(g,m.iron,receiver,0,.487,.025)
  stamp(g,m.silver,receiver.map(([x,y])=>[x*.968,y*.883]),.248,.042)
  stamp(g,m.smoke,receiver.map(([x,y])=>[x*.905,y*.757]),.271,.035)
  box(g,m.dark,-.015,.032,.298,1.151,.184,.058,.034)
  box(g,m.frost,-.02,.034,.331,.894,.067,.013,.004)
  for(const x of [-.391,-.278,-.066,.323,.403])box(g,m.arc,x,.042,.339,.045,.045,.012,.004)
  for(const x of [-.67,.579])stud(g,m.gilt,x,-.054,.296,.032)
  box(g,m.iron,-.524,-.356,0,.183,.461,.244,.043).rotation.z=-.319
  for(let j=0;j<4;j++)box(g,m.trim,-.501-j*.019,-.287-j*.071,.125,.156,.034,.024,.007).rotation.z=-.301
  path(g,m.steel,[[-.47,-.202,.035],[-.406,-.397,.035],[-.211,-.386,.035],[-.165,-.187,.035]],.032)
  box(g,m.gold,-.261,-.284,.035,.043,.117,.045,.007).rotation.z=.217
  const mag=group(g,.117,-.367,0)
  mag.rotation.z=long?.458:-.17
  mag.scale.y=long?.611:1.07
  box(mag,m.iron,0,0,0,.347,.471,.302,.032)
  for(let j=-1;j<=1;j++)box(mag,m.steel,j*.084,0,.158,.039,.359,.031,.009)
  box(mag,m.bronze,0,-.237,0,.388,.076,.321,.012)
  box(g,m.dark,-.049,.269,0,1.066,.089,.22,.018)
  for(const x of [-.371,.051])box(g,m.copper,x,.346,0,.108,.155,.192,.02)
  shaft(g,m.iron,-.136,.43,0,.103,.701)
  for(const x of [-.48,-.379,.127])shaft(g,m.silver,x,.43,0,.133,.068)
  shaft(g,m.frost,.219,.43,0,.088,.016)
  const barrel=group(g,.708,.015,0)
  if(!long)barrel.scale.x=.52
  shaft(barrel,m.dark,.859,0,0,.158,1.811)
  shaft(barrel,m.frost,.621,0,0,.179,.963)
  for(let i=0;i<7;i++)shaft(barrel,i%5?m.iron:m.bronze,.148+.157*i,0,0,.223,.063)
  for(const d of sides)box(barrel,m.steel,.623,.189*d,.012,1.057,.094,.211,.02)
  for(const x of [.059,1.162,1.387,1.726])shaft(barrel,m.silver,x,0,0,.238,.081)
  shaft(barrel,m.iron,1.493,0,0,.204,.518)
  shaft(barrel,m.bronze,1.777,0,0,.181,.128)
  shaft(barrel,m.dark,1.851,0,0,.143,.035)
  mesh(barrel,new T.TorusGeometry(.165,.027,9,22),m.edge,1.858,0,0).rotateY(PI/2)
}

// The broad centre and the two rolled edges of the carrying strap run along
// a single curve, including the slack that hangs between the pack and deck.
function strap(g,m,points,width){
  const course=new T.CatmullRomCurve3(points.map(p=>point(...p)))
  const at=(u,v)=>{
    const p=course.getPoint(v),a=course.getTangent(v)
    const b=point(0,.313,1).cross(a).normalize().multiplyScalar((u-.5)*width)
    return [p.x+b.x,p.y+b.y,p.z+b.z+.017*sin(PI*u)]
  }
  surface(g,m.sole,4,42,at)
  for(const u of [.02,.98])line(g,m.trim,t=>at(u,t),.012,34)
}

function bedroll(g,m,color){
  const at=(u,v)=>{
    const a=u*2*PI,x=(v-.5)*1.896
    const r=.347+.036*cos(5*a+v*4.3)+.026*sin(21*v+sin(a*3))+.023*cos(3*a+v*8.2)
    return [x,.35+cos(a)*r,sin(a)*r*1.23]
  }
  surface(g,color,32,46,at)
  for(const d of sides){
    shaft(g,color,d*.936,.35,0,.347,.035)
    shaft(g,m.sole,d*.962,.35,0,.234,.021)
    shaft(g,color,d*.983,.35,0,.18,.023)
    const x=d*.58
    shaft(g,m.hide,x,.35,0,.402,.154).scale.x=1.113
    box(g,m.gold,x,.37,.441,.214,.154,.037,.019)
    box(g,m.sole,x,.375,.464,.137,.079,.019)
  }
}

function leftStack(kit,g,m){
  const fabric=cloak(kit,g,m,-1)
  const deck=(x,z)=>x< -5.54&&z<17.434?Math.max(stair(z),fabric(x,z)):stair(z)
  // Under the piled cloak a hide-bound saddle supports the closed helm.
  pack(locate(g,-6.58,.01,15.19,-.021,.18,-.028),m,1.71,1.028,1.06)
  bedroll(locate(g,-6.705,.538,15.105,-.14,.212,.061,1.13),m,m.wine)
  casework(locate(g,-4.737,.012,15.209,0,-.129,0),m,1.559,1.003,1.121)
  helm(locate(g,-6.399,1.084,15.296,.037,.594,-.099,1.023),m,false)
  pauldron(locate(g,-4.607,1.058,15.41,.092,.509,-.279,1.077),m)
  pack(locate(g,-3.58,.012,15.848,-.022,-.312,-.017),m,.934,.658,.661)
  // A folded scarf wraps the back of the helmet, narrowing to the buckle.
  const scarf=(u,v)=>{
    const t=-1.11+u*3.72
    const wave=.071*sin(14*v+3.4*u)+.037*sin(26*v+1.74*u)
    const r=.855+.352*(1-v)+wave
    return [-6.56+r*sin(t),1.151+.582*v-.31*cos(t)-.134*sin(2.34*t)+wave,15.224+r*cos(t)]
  }
  surface(g,m.red,58,22,scarf)
  line(g,m.wine,u=>scarf(u,.978),.061,48)
  line(g,m.trim,u=>scarf(u,.019),.026,48)
  const carbine=locate(g,-5.287,0,16.603,-.296,-.072,.208,.812)
  rifle(carbine,m,false)
  settle(carbine,deck)
  strap(g,m,[[-6.38,1.284,16.115],[-6.906,.902,16.39],[-6.559,.609,16.546],[-5.743,.377,16.574],[-5.23,.751,16.352]],.109)
  const blade=locate(g,-6.066,0,17.076,-.435,-.141,-.323,1.013)
  saber(blade,m)
  settle(blade,deck)
  kit.glow(g,-6.02,blade.position.y+.104,17.384,.654,0x308dff,.37)
  kit.shade(g,-5.53,.013,15.464,6.597,3.231,.88)
  kit.shade(g,-3.611,.019,15.857,1.792,1.457,.86)
  kit.shade(g,-4.576,.014,17.041,4.954,.622,.74)
  kit.shade(g,-3.612,stair(17.735)+.01,17.735,2.234,.473,.72)
}
function rightStack(kit,g,m){
  const fabric=cloak(kit,g,m,1)
  const deck=(x,z)=>x>5.251&&x<7.013&&z<17.452?Math.max(stair(z),fabric(x,z)):stair(z)
  casework(locate(g,4.432,.012,15.293,0,.198,0),m,1.579,.615,1.073)
  bedroll(locate(g,5.541,.014,15.059,.014,-.19,.059,1.222),m,m.velvet)
  // The shield leans back into the travel roll. Its long point sits directly
  // on a stone, leaving the wide shoulder to catch the eave light.
  const guard=locate(g,7.718,0,15.106,-.238,-.492,-.17,1.042)
  shield(guard,m)
  settle(guard,deck)
  kit.shade(g,7.345,.016,15.339,2.524,1.832,.86)
  pack(locate(g,6.55,.014,15.78,-.185,-.201,-.143),m,1.181,.939,.613)
  pauldron(locate(g,5.541,.85,15.376,-.094,-.251,.139,1.134),m)
  helm(locate(g,4.216,.643,15.664,.122,-.629,.108,1.009),m,true)
  kit.glow(g,3.821,1.177,16.196,.816,0x1eaaff,.247)
  const cannon=locate(g,5.836,0,16.652,-.147,-.194,-.248,.906)
  rifle(cannon,m,true)
  settle(cannon,deck)
  strap(g,m,[[6.75,.692,16.202],[7.291,.334,16.337],[8.001,.056,16.526],[8.30,.05,16.299],[8.127,.324,15.932],[7.209,.693,15.906]],.144)
  strap(g,m,[[4.672,.74,16.161],[3.839,.291,16.445],[3.372,.043,16.524],[3.016,.081,16.233],[3.263,.421,15.989],[3.816,.636,15.62]],.156)
  const edge=locate(g,4.192,0,17.242,-1.143,.193,-.33,.974)
  crescent(edge,m)
  settle(edge,deck)
  kit.glow(g,4.299,edge.position.y+.214,17.429,.463,0x77ffdb,.281)
  kit.shade(g,4.995,.016,15.731,5.041,3.303,.91)
  kit.shade(g,4.381,.015,17.013,3.722,.893,.87)
  kit.shade(g,4.679,stair(17.758)+.013,17.758,2.672,.477,.79)
}

export function buildEntryGear(kit,parent){
  const m=finishes(kit)
  const rack=group(parent,0,0,0)
  rack.name='Entry • weapons, cloaks and armour'
  // Pack toward the sides below the banners. Preserve the Z coordinates of
  // each contact point and the full vertical drop of the cloth on the stairs.
  for(const side of sides){
    const pile=group(rack,0,0,0)
    if(side<0)leftStack(kit,pile,m)
    else rightStack(kit,pile,m)
    pile.scale.set(pileScale,pileScale,1)
    pile.position.x=side*(side<0?.628:.427)
  }
  kit.batch(rack)
  // Warm reflections from the sill and a cooler return from the star field.
  // Keep falloff short so the door's main light still controls the entrance.
  for(const d of sides){
    const fill=new T.PointLight(d<0?0xffaf62:0xffc489,3.24,5.94,1.72)
    fill.position.set(5.36*d,2.57,18.45)
    rack.add(fill)
  }
}
