// SCV 01. Measurements are in metres from the centre of the slew ring.
// Both LODs have the same cage bends, window edges and mounting datums.
import * as T from 'three'
import {ball,box,cyl,group,loft,mesh,pipe,plate,ring,rod} from '../../firebat/07/model/geo.mjs'

const sides=[-1,1], V=T.Vector3, pi=Math.PI
const norm=(a,b)=>new V().subVectors(a,b).normalize()
const pos=(x,y,z)=>new V(x,y,z)

// Flat-shaded plates. Build a single layer for each pane of safety glass.
function panels(base,mat,faces){
  const xyz=[]
  for(const f of faces){
    for(let i=2;i<f.length;i++)xyz.push(...f[0],...f[i-1],...f[i])
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  g.computeVertexNormals()
  return mesh(base,g,mat)
}

function chamfer(x,z,c){
  return [[-x+c,z],[x-c,z],[x,z-c],[x,-z+c],[x-c,-z],[-x+c,-z],[-x,-z+c],[-x,z-c]]
}

// Pressed or cast rectangular housing with clipped corners. Successive
// stations describe its full outline, rather than scaling a rounded box.
function pressing(base,mat,rows,depthAxis=false){
  const rings=rows.map(([h,w,z0,z1,c])=>chamfer(w,(z1-z0)/2,c).map(([x,z])=>
    depthAxis?[x,(z0+z1)/2-z,h]:[x,h,(z0+z1)/2+z]))
  const faces=[rings[0].slice().reverse(),rings.at(-1)]
  for(let j=1;j<rings.length;j++)for(let i=0;i<8;i++){
    const a=rings[j-1],b=rings[j],k=(i+1)%8
    faces.push([a[i],a[k],b[k],b[i]])
  }
  return panels(base,mat,faces)
}

function block(parent,mat,p,d,r=0){
  return box(parent,mat,p,d,r,1)
}

// Faceted armour visible from the vehicle's side. Input pairs are (Z,Y).
function flank(parent,mat,side,outline,x,width,bevel=0){
  const part=plate(parent,mat,outline.map(([z,y])=>[-side*z,y]),x,width,bevel)
  part.rotation.y=side*pi/2
  return part
}

// A swept tubular rail with mitred joints. Keep the bore circular in the
// plane normal to the incoming pipe at every elbow.
function tube(parent,mat,way,r,n){
  const path=way.map(a=>pos(...a)),P=[],I=[]
  let tangent=norm(path[1],path[0])
  const radial=(Math.abs(tangent.x)<.8?pos(1,0,0):pos(0,0,1)).projectOnPlane(tangent).normalize()
  for(let j=0;j<path.length;j++){
    const p=path[j],next=j+1<path.length?norm(path[j+1],p):tangent
    const cut=tangent.clone().add(next).normalize()
    const vertical=new V().crossVectors(tangent,radial)
    for(let i=0;i<n;i++){
      const angle=2*pi*i/n
      const offset=radial.clone().multiplyScalar(r*Math.cos(angle)).addScaledVector(vertical,r*Math.sin(angle))
      offset.addScaledVector(tangent,-offset.dot(cut)/tangent.dot(cut)).add(p)
      P.push(offset.x,offset.y,offset.z)
      if(j){
        const a=(j-1)*n+i,b=(j-1)*n+(i+1)%n
        I.push(a,b,b+n,a,b+n,a+n)
      }
    }
    radial.applyQuaternion(new T.Quaternion().setFromUnitVectors(tangent,next))
    tangent=next
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(P,3))
  g.setIndex(I)
  g.computeVertexNormals()
  return mesh(parent,g,mat)
}

function deck(root,m,high){
  const n=high?44:14
  cyl(root,m.dark,[0,.053,0],.365,.146,n)
  cyl(root,m.edge,[0,.063,0],.369,.022,n)
  cyl(root,m.black,[0,.113,0],.385,.052,n)
  pressing(root,m.cast,[[.112,.36,-.41,.37,.11],[.172,.49,-.475,.52,.118],[.27,.493,-.46,.58,.127]])
  pressing(root,m.dark,[[.213,.488,-.47,.58,.08],[.298,.525,-.47,.64,.095]])
  pressing(root,m.black,[[.282,.46,-.365,.52,.10],[.458,.46,-.378,.532,.10]])
  // Rear firewall, with the shoulder trunnions passing through it.
  pressing(root,m.tile,[[.322,.49,-.42,.05,.06],[1.178,.483,-.423,.074,.073],[1.398,.41,-.39,.046,.071]])
  pressing(root,m.recess,[[.338,.425,-.14,.063,.046],[1.372,.405,-.174,.10,.057]])
  for(const s of sides){
    const shaft=(mat,x,z,r,h,n)=>rod(root,mat,[s*x,1.02,z],[s*(x+h),1.02,z],r,n)
    shaft(m.dark,.416,0,.183,.204,high?32:12)
    shaft(m.steel,.512,0,.185,.033,high?32:12)
    shaft(m.cast,.58,0,.169,.039,high?32:12)
    if(high){
      shaft(m.black,.55,0,.184,.014,32)
      shaft(m.bronze,.595,0,.173,.005,32)
      for(let i=0;i<10;i++){
        const a=i*pi/5
        rod(root,m.badge,[s*.617,1.02+.153*Math.cos(a),.153*Math.sin(a)],
          [s*.628,1.02+.153*Math.cos(a),.153*Math.sin(a)],.009,6)
      }
    }
    flank(root,m.ivory,s,[[-.407,.283],[.078,.253],[.27,.242],[.68,.099],[.79,.238],
      [.64,.351],[.366,.466],[.24,.475],[.18,.406],[-.41,.449]],.369,.107,high?.009:0)
    flank(root,m.recess,s,[[.044,.305],[.443,.207],[.548,.24],[.23,.375],[.075,.375]],.477,.006)
    for(let i=0;i<3;i++){
      block(root,m.cast,[s*.485,.349-i*.018,.123+i*.06],[.016,.05,.022]).rotation.x=-.24
    }
    flank(root,m.cast,s,[[-.315,.359],[.014,.378],[.06,.849],[-.034,.942],[-.325,.877]],
      .417,.075,high?.012:0)
    if(high){
      for(const [z,y] of [[-.302,.383],[.24,.421],[.41,.37],[.642,.175]]){
        rod(root,m.black,[s*.469,y,z],[s*.48,y,z],.02,14)
        rod(root,m.edge,[s*.478,y,z],[s*.49,y,z],.012,6)
      }
      pipe(root,m.black,[[s*.25,.12,-.13],[s*.503,.161,-.149],[s*.528,.39,-.207],[s*.53,.751,-.182]],.036,19,10)
    }
  }
  if(high)for(let i=0;i<24;i++){
    const a=pi*i/12
    block(root,i%3===0?m.bronze:m.tile,[Math.sin(a)*.383,.138,Math.cos(a)*.383],[.067,.058,.045],.005).rotation.y=a
  }
  // Front bash plate, the black diagonals are proud of the safety yellow.
  pressing(root,m.ivory,[[.084,.327,.502,.663,.045],[.211,.38,.536,.756,.047],[.258,.374,.565,.775,.037]])
  const bumper=group(root,'',0,.154,.717)
  bumper.rotation.x=.63
  block(bumper,m.recess,[0,0,0],[.432,.117,.033],high?.009:0)
  for(let i=-1;i<=1;i++){
    const x=i*.128
    plate(bumper,m.yellow,[[x-.066,-.051],[x+.001,-.051],[x+.066,.051],[x-.001,.051]],.017,.003,0)
  }
  if(high)for(const s of sides)for(const y of [-.024,.036]){
    rod(bumper,m.steel,[s*.27,y,-.046],[s*.27,y,.008],.014,6)
  }
}

function pilot(parent,m,high){
  // The pilot has his own seat frame, belt webs, gloves and control grips.
  // Keep the helmet well forward of the firewall for an overhead sightline.
  const root=group(parent,'',0,0,.087)
  const n=high?22:8, head=group(root,'',0,.905,.346)
  head.scale.setScalar(1.10)
  head.rotation.x=-.084
  pressing(root,m.recess,[[.335,.275,-.087,.34,.03],[.48,.266,-.077,.43,.05]])
  block(root,m.black,[0,.775,.094],[.452,.625,.126],high?.045:0).rotation.x=.12
  loft(root,m.tile,[[.45,.176,.111,0,.239],[.733,.235,.136,0,.268],
    [.797,.189,.112,0,.266],[.832,.105,.088,0,.265]],n,3)
  loft(head,m.pale,[[-.126,.093,.116],[-.085,.134,.132],[.064,.146,.153],[.111,.115,.125],
    [.146,.055,.056]],n,2.6)
  loft(head,m.yellow,[[.039,.156,.175,0,.018],[.066,.15,.168,0,.015],[.121,.106,.124],
    [.147,.054,.057]],n,2.5)
  loft(head,m.pale,[[.033,.16,.186,0,.024],[.05,.156,.182,0,.021]],n,2.6)
  block(head,m.ivory,[0,.09,.142],[.063,.052,.034],high?.006:0).rotation.x=-.51
  // The visor is convex and wraps onto both temples.
  loft(head,m.recess,[[-.083,.113,.057,0,.107],[-.063,.14,.076,0,.107],
    [.035,.143,.084,0,.097]],n,2.5)
  loft(head,m.visor,[[-.061,.105,.064,0,.125],[-.037,.123,.076,0,.122],
    [.019,.124,.081,0,.114]],n,2.5)
  block(head,m.cast,[0,-.09,.145],[.091,.048,.07],high?.012:0)
  block(head,m.black,[0,-.087,.181],[.061,.024,.01],high?.004:0)
  rod(head,m.pale,[-.074,.003,.189],[-.038,.007,.196],.004,5)
  if(high)for(let i=-1;i<2;i++)block(head,m.steel,[i*.015,-.087,.186],[.005,.023,.004])
  for(const s of sides){
    rod(head,m.black,[s*.113,-.023,0],[s*.153,-.023,0],.068,n)
    rod(head,m.cast,[s*.146,-.023,0],[s*.163,-.023,0],.046,n)
    block(root,m.yellow,[s*.118,.669,.391],[.062,.298,.023]).rotation.z=s*-.155
    block(root,m.pale,[s*.115,.656,.41],[.065,.043,.024],high?.005:0)
    rod(root,m.ivory,[s*.19,.744,.27],[s*.261,.579,.368],.073,n,.06)
    rod(root,m.ivory,[s*.259,.579,.365],[s*.182,.631,.547],.065,n,.049)
    rod(root,m.black,[s*.181,.604,.544],[s*.18,.673,.554],.051,n)
    rod(root,m.cast,[s*.18,.47,.588],[s*.18,.696,.55],.022,n)
    if(high){
      rod(head,m.brass,[s*.16,-.023,0],[s*.17,-.023,0],.021,12)
      block(head,m.black,[s*.036,-.086,.164],[.012,.016,.013],.002)
      ball(root,m.pale,[s*.2,.743,.27],[.089,.072,.086],12)
      ball(root,m.dark,[s*.261,.579,.368],[.067,.074,.068],12)
      for(let i=0;i<4;i++)block(root,m.tile,[s*.171,.61+i*.014,.583],[.045,.012,.025],.004)
      for(let i=0;i<3;i++)block(head,m.cast,[s*.083,-.083+i*.009,.127],[.031,.003,.014],.001)
      pipe(root,m.black,[[s*.12,.68,.16],[s*.24,.816,.205],[s*.13,.857,.317]],.009,12,6)
    }
  }
  // Angled console, displays facing the operator.
  const desk=group(root,'',0,.508,.577)
  desk.rotation.x=-.36
  block(desk,m.dark,[0,0,0],[.596,.123,.155],high?.019:0)
  block(desk,m.black,[0,.068,.001],[.228,.039,.126],high?.008:0)
  block(desk,m.visor,[0,.092,0],[.159,.012,.071])
  for(const s of sides){
    block(desk,m.glow,[s*.039,.101,.01],[.041,.009,.031])
    block(desk,m.tile,[s*.218,.063,.032],[.126,.029,.057],high?.006:0)
  }
  if(high)for(const s of sides)for(let i=0;i<3;i++){
    block(desk,i===0?m.glow:m.bronze,[s*(.131+i*.029),.071,.037],[.018,.022,.021],.002)
    block(desk,m.tile,[s*(.11+i*.047),-.004,.082],[.022,.055,.018],.004)
  }
}

// Y, front half-width / depth, side-post width / depth, rear jamb depth.
// The clear shell and all the dark glazing seals use these same stations.
const panes=[
  [.227,.283,.704,.411,.534,.065],
  [.506,.298,.793,.454,.657,.032],
  [.603,.319,.809,.461,.652,.027],
  [1.167,.301,.593,.463,.452,.031],
  [1.362,.263,.395,.423,.249,.008]
]
function canopy(root,m,high){
  const rows=panes.map(([y,x,z,w,corner,back])=>[
    [-w,y,back],[-w,y,corner],[-x,y,z],[x,y,z],[w,y,corner],[w,y,back]
  ])
  const faces=[]
  for(let j=1;j<rows.length;j++)for(let i=1;i<rows[0].length;i++){
    const a=rows[j-1],b=rows[j]
    faces.push([a[i-1],a[i],b[i],b[i-1]])
  }
  // The transparent batch skips the alloy bake. Keep its vertex format
  // compatible with the other 07-derived packed streams.
  const glass=panels(root,m.amber,faces).geometry
  const {position}=glass.attributes
  const uv=new T.BufferAttribute(new Float32Array(position.count*2),2)
  for(let i=0;i<position.count;i++)uv.setXY(i,.5+position.getX(i),(position.getY(i)-.2)/1.2)
  glass.setAttribute('uv',uv)
  glass.setAttribute('color',new T.Float32BufferAttribute(new Float32Array(position.count*3).fill(1),3))
  glass.setIndex(Array.from({length:position.count},(_,i)=>i))
  // Edge gaskets and the continuous screen beneath the roll cage.
  const seal=(pts,r=.014)=>tube(root,m.black,pts,r,high?10:5)
  for(const i of [0,1,2,3,4,5])seal(rows.map(r=>r[i]),i===0||i===5?.031:.019)
  for(const i of [0,1,3,4])seal(rows[i],i===0?.037:.02)
  // Matte glare shield just inside the screen; fasteners sit above the rail.
  block(root,m.recess,[0,.546,.779],[.575,.067,.037],high?.007:0).rotation.x=.16
  block(root,m.black,[0,1.322,.425],[.572,.038,.062],high?.006:0).rotation.x=-.6
  for(const s of sides){
    block(root,m.tile,[s*.222,.558,.791],[.07,.036,.026],high?.004:0)
    rod(root,m.edge,[s*.222,.558,.8],[s*.222,.558,.814],.009,6)
  }
  if(high){
    rod(root,m.recess,[.232,.561,.808],[.217,.602,.82],.008,8)
    rod(root,m.dark,[.217,.602,.82],[-.104,.616,.817],.008,8)
    rod(root,m.black,[.147,.618,.812],[-.243,.618,.812],.011,8)
  }
  for(const s of sides){
    const col=s<0?1:4,edge=s<0?2:3
    seal([rows[2][col],rows[3][edge]],.014)
    seal([[s*.452,.54,.262],[s*.468,1.174,.19],[s*.426,1.362,.148]],.022)
  }

  const rail=(pts,r=.037)=>tube(root,m.ivory,pts,r,high?14:7)
  const upper=[.314,.51,.832],lower=[.301,.226,.76]
  rail([[-upper[0],upper[1],upper[2]],upper],.038)
  rail([[-lower[0],lower[1],lower[2]],lower],.035)
  for(const s of sides){
    const q=(x,y,z)=>[s*x,y,z]
    const post=[q(.512,1.182,-.14),q(.524,1.352,-.015),q(.526,1.343,.317),
      q(.505,1.245,.506),q(.516,.786,.715),q(.517,.449,.723),q(...lower)]
    rail(post,.039)
    rail([q(.527,1.34,.283),q(.525,1.063,.143),q(.527,.936,.322),
      q(.517,.69,.417),q(.516,.786,.715)],.031)
    rail([q(.515,.672,.375),q(.512,.602,.656),q(...upper),q(...lower)],.032)
    rod(root,m.ivory,q(.487,1.176,-.128),q(.487,1.257,-.060),.068,high?12:6)
    rod(root,m.cast,q(.475,.717,.384),q(.538,.717,.384),.053,high?16:6)
    // Wrapped joints add just enough mass at the two exposed front corners.
    for(const P of [q(...lower),q(...upper)]){
      if(high)ball(root,m.pale,P,[.049,.048,.047],12)
      else rod(root,m.pale,[P[0]-.036,P[1],P[2]],[P[0]+.036,P[1],P[2]],.043,7)
    }
    if(high){
      for(let i=1;i<post.length-1;i++){
        for(const j of [-1,1]){
          const corner=pos(...post[i]),towards=pos(...post[i+j])
          const d=norm(towards,corner)
          const end=corner.clone().addScaledVector(d,.055)
          rod(root,m.badge,end.toArray(),end.addScaledVector(d,.008).toArray(),.040,14)
        }
      }
      for(const y of [.226,.51]){
        const z=y>.3?.834:.76
        rod(root,m.steel,q(.206,y,z),q(.216,y,z),y>.3?.039:.036,14)
      }
      for(const x of [.108,.24])rod(root,m.steel,q(x,.50,.790),q(x,.51,.813),.008,6)
      rod(root,m.black,q(.531,.717,.384),q(.548,.717,.384),.032,10)
      rod(root,m.steel,q(.535,.717,.384),q(.552,.717,.384),.018,6)
    }
  }
}

function roof(root,m,high){
  // The raised hatch sits between two folded armour brows. The cheek pieces
  // step down over each side window leaving the centre glass unobstructed.
  const backing=[[-.391,1.092],[-.373,1.34],[-.21,1.49],[.176,1.502],
    [.44,1.377],[.417,1.323],[.217,1.345],[.035,1.331],[-.037,1.095]]
  const wing=[[-.372,1.215],[-.36,1.358],[-.2,1.504],[.195,1.522],
    [.478,1.379],[.47,1.311],[.424,1.29],[.32,1.345],[.232,1.404],[-.099,1.396],[-.258,1.206]]
  const shell=[[-.263,1.402],[-.163,1.515],[.175,1.523],[.458,1.395],
    [.438,1.335],[.17,1.421],[-.112,1.413]]
  flank(root,m.black,1,backing,-.421,.842)
  for(const s of sides){
    flank(root,m.team,s,wing,.285,.171,high?.009:0)
    flank(root,m.ivory,s,shell,.002,.269,high?.008:0)
    flank(root,m.tile,s,[[-.382,1.302],[-.365,1.356],[-.212,1.499],[-.173,1.491],
      [-.168,1.456],[-.305,1.31]],.444,.029,high?.004:0)
    flank(root,m.cast,s,[[-.362,.909],[-.341,1.162],[-.045,1.313],[.042,1.277],
      [.024,1.072],[-.229,.842]],.452,.057,high?.01:0)
    const grip=[[-.363,1.401],[-.203,1.532],[-.079,1.559],[.16,1.55],
      [.211,1.526],[.153,1.51],[-.175,1.505],[-.346,1.349]]
    flank(root,m.team,s,grip,.306,.101,high?.005:0)
    if(high){
      // Eave wear strips, countersunk fixings and the windscreen clamps.
      for(const [z,y] of [[.421,1.345],[.26,1.418],[.097,1.478],[-.135,1.445],[-.29,1.298]]){
        rod(root,m.recess,[s*.45,y,z],[s*.468,y,z],.017,10)
        rod(root,m.edge,[s*.467,y,z],[s*.473,y,z],.01,6)
      }
      for(const z of [.011,.14,.314,.409]){
        const u=z>.17?1.528-(z-.175)*.455:1.529
        const a=z>.17?.455:0
        rod(root,m.black,[s*.239,u-.012,z],[s*.239,u+.008,z+.02*a],.015,12)
        rod(root,m.steel,[s*.239,u+.004,z+.016*a],[s*.239,u+.012,z+.024*a],.01,6)
      }
      rod(root,m.dark,[s*.293,1.382,.459],[s*.322,1.382,.459],.032,14)
      block(root,m.edge,[s*.212,1.343,.433],[.067,.013,.019],.003)
    }
  }
  pressing(root,m.dark,[[1.519,.24,-.216,.16,.036],[1.543,.247,-.211,.156,.038]])
  pressing(root,m.cast,[[1.542,.24,-.21,.149,.038],[1.573,.204,-.186,.132,.04]])
  for(const s of sides){
    block(root,m.steel,[s*.175,1.556,.075],[.044,.027,.095],high?.006:0)
    rod(root,m.cast,[s*.096,1.541,-.168],[s*.188,1.541,-.168],.023,high?14:6)
  }
  tube(root,m.ivory,[[-.133,1.56,-.072],[-.117,1.615,-.072],[.117,1.615,-.072],[.133,1.56,-.072]],.019,high?12:6)
  if(high){
    for(const s of sides){
      block(root,m.tile,[s*.138,1.572,-.069],[.060,.018,.056],.005)
      for(const z of [-.124,.108])cyl(root,m.steel,[s*.139,1.575,z],.009,.02,6)
    }
    for(let i=-2;i<=2;i++){
      block(root,m.cast,[i*.046,1.578,.051],[.023,.012,.085],.004)
    }
  }
}

function compressor(parent,m,high,bones){
  // Driver's left (+X) carries the cooling fan. The lower tool box is
  // independently removable, clear of both the grille and the trunnions.
  const root=group(parent,'ServicePack',0,1.137,-.52)
  bones.push(root)
  const n=high?32:12
  pressing(root,m.dark,[[-.288,.435,-.101,.26,.04],[-.22,.506,-.138,.211,.047],
    [.185,.502,-.135,.195,.06],[.27,.39,-.091,.14,.034]])
  pressing(root,m.ivory,[[-.19,.468,-.169,.14,.04],[.167,.467,-.183,.14,.051],[.225,.408,-.116,.102,.04]])
  for(const s of sides){
    block(root,m.cast,[s*.462,-.032,-.013],[.099,.492,.26],high?.026:0)
    const h=[[s*.316,-.234,-.144],[s*.457,-.235,-.14],[s*.553,-.118,-.124],
      [s*.554,.109,-.099],[s*.504,.202,-.081],[s*.337,.211,-.083]]
    if(high)pipe(root,m.black,h,.039,26,12)
    else tube(root,m.black,h,.041,6)
    rod(root,m.bronze,[s*.548,-.042,-.118],[s*.548,.017,-.109],.054,high?18:7)
    if(high){
      const points=h.map(p=>pos(...p)),curve=new T.CatmullRomCurve3(points)
      for(let i=1;i<24;i++){
        const u=i/25,centre=curve.getPointAt(u),axis=curve.getTangentAt(u)
        rod(root,m.black,centre.toArray(),centre.addScaledVector(axis,.011).toArray(),.042,12)
      }
      pipe(root,m.steel,[[s*.12,-.23,.095],[s*.165,-.272,-.144],[s*.388,-.28,-.152],
        [s*.409,-.244,-.152],[s*.401,-.131,-.137]],.019,17,10)
      for(let i=0;i<4;i++){
        block(root,m.black,[s*.515,-.165+i*.104,.033],[.015,.04,.103],.003)
      }
    }
  }
  const radiator=group(root,'',-.201,.016,-.148)
  block(radiator,m.recess,[0,0,-.032],[.3,.251,.023],high?.017:0)
  for(let i=0;i<4;i++){
    block(radiator,m.tile,[0,-.095+i*.064,-.059],[.271,.027,.052],high?.005:0).rotation.x=-.35
  }
  if(high){
    for(const s of sides){
      block(radiator,m.badge,[s*.158,0,-.042],[.019,.296,.012],.002)
      for(const t of sides)rod(radiator,m.bronze,[s*.158,t*.126,-.046],[s*.158,t*.126,-.056],.009,6)
    }
    block(radiator,m.cast,[0,-.171,-.05],[.222,.043,.014],.006)
    for(let i=0;i<4;i++)block(radiator,m.ivory,[-.083+i*.039,-.171,-.059],[.022,.018,.008],.001)
  }

  const fan=group(root,'',.228,.065,-.138)
  const disk=(mat,a,b,r,k=n)=>rod(fan,mat,[0,0,-a],[0,0,-b],r,k)
  pressing(fan,m.ivory,[[-.093,.212,-.216,.216,.028],[-.072,.221,-.227,.227,.033],
    [.162,.224,-.231,.229,.039]],true)
  // Bridge the fan housing to the compressor head. Retaining straps wrap
  // the top down onto the side walls, leaving the outlet grille exposed.
  block(fan,m.tile,[0,.194,.141],[.379,.057,.142],high?.009:0)
  for(const s of sides){
    block(fan,m.cast,[s*.156,.228,.029],[.033,.027,.245],high?.005:0)
    block(fan,m.cast,[s*.156,.205,-.09],[.033,.059,.019],high?.004:0)
    if(high)for(const z of [-.057,.113])cyl(fan,m.edge,[s*.156,.243,z],.009,.009,6)
  }
  for(let i=-1;i<=1;i++){
    block(fan,m.recess,[0,.228,.036+i*.051],[.213,.009,.029])
    block(fan,m.tile,[0,.235,.047+i*.051],[.21,.012,.015]).rotation.x=.22
  }
  disk(m.cast,.084,.107,.195)
  disk(m.recess,.107,.116,.175)
  if(high){
    for(let i=0;i<9;i++){
      const arm=group(fan)
      arm.rotation.z=i*2*pi/9
      const blade=plate(arm,m.tile,[[-.012,.026],[.01,.036],[.039,.123],[.013,.163],
        [-.047,.151],[-.013,.117]],-.125,.013,.001)
      blade.rotation.y=.23
    }
    for(const r of [.059,.102,.142,.18]){
      ring(fan,r===.18?m.edge:m.steel,[0,0,-.147],r,.004,36,6).rotation.x=pi/2
    }
  }else{
    for(let i=0;i<6;i++){
      const a=i*pi/3
      rod(fan,m.tile,[.028*Math.cos(a),.028*Math.sin(a),-.117],
        [.133*Math.cos(a+.21),.133*Math.sin(a+.21),-.117],.026,4,.04)
    }
    ring(fan,m.steel,[0,0,-.147],.115,.007,12,4).rotation.x=pi/2
  }
  for(let i=0;i<4;i++){
    const x=.177*Math.cos(i*pi/4),y=.177*Math.sin(i*pi/4)
    rod(fan,m.edge,[-x,-y,-.147],[x,y,-.147],high?.004:.007,high?8:4)
  }
  disk(m.cast,.112,.155,.044)
  disk(m.steel,.155,.163,.029,high?16:8)
  if(high)disk(m.black,.163,.168,.012,6)
  for(const s of sides)for(const t of sides){
    const x=s*.179,y=t*.184
    rod(fan,m.dark,[x,y,-.087],[x,y,-.102],.017,high?16:6)
    if(high)rod(fan,m.edge,[x,y,-.101],[x,y,-.112],.01,6)
  }

  const light=group(root,'',-.204,.224,-.021)
  cyl(light,m.tile,[0,.043,0],.069,.146,n)
  cyl(light,m.bronze,[0,.092,0],.083,.037,n)
  cyl(light,m.black,[0,.147,0],.113,.05,n)
  loft(light,m.beacon,[[.164,.098,.098],[.274,.087,.087],[.304,.075,.075],[.31,.039,.039]],n)
  cyl(light,m.edge,[0,.172,0],.102,.01,n)
  if(high){
    for(let i=0;i<3;i++)ring(light,m.brass,[0,.194+i*.024,0],.097-i*.003,.003,n,5)
    for(const s of sides){
      rod(light,m.black,[s*.111,.122,0],[s*.113,.154,0],.011,6)
      rod(light,m.badge,[s*.113,.153,0],[s*.115,.161,0],.008,6)
    }
    tube(light,m.cast,[[-.114,.142,0],[-.093,.304,0],[-.073,.318,0],[.072,.318,0],
      [.094,.304,0],[.114,.142,0]],.005,7)
    pipe(light,m.black,[[0,.044,.045],[.061,.049,.124],[.163,.026,.141],[.161,-.038,.116]],.012,15,6)
  }
}

function chest(parent,m,high,bones){
  const root=group(parent,'ToolChest',0,.595,-.607)
  bones.push(root)
  const n=high?14:6
  pressing(root,m.cast,[[-.219,.4,-.15,.29,.033],[-.152,.463,-.179,.33,.038]])
  pressing(root,m.ivory,[[-.182,.459,-.163,.174,.041],[-.153,.491,-.198,.203,.05],
    [.069,.496,-.201,.207,.048]])
  pressing(root,m.black,[[.069,.5,-.212,.207,.045],[.097,.5,-.212,.207,.045]])
  pressing(root,m.pale,[[.097,.509,-.213,.215,.042],[.121,.506,-.212,.215,.042],
    [.171,.464,-.178,.171,.036]])
  // Wide top ribs and a folding grip read in the rear field view.
  for(const s of sides){
    block(root,m.ivory,[s*.294,.182,.011],[.133,.023,.284],high?.009:0)
    const x=s*.276
    block(root,m.oxidised,[x,.039,-.217],[.089,.173,.028],high?.007:0)
    block(root,m.yellow,[x,.051,-.234],[.064,.149,.018],high?.006:0)
    rod(root,m.brass,[x-.041,.073,-.237],[x+.041,.073,-.237],.015,n)
    block(root,m.dark,[x,.001,-.245],[.034,.028,.008],high?.004:0)
    block(root,m.cast,[s*.501,-.029,.015],[.023,.112,.203],high?.008:0)
    block(root,m.recess,[s*.513,-.02,.015],[.013,.064,.142],high?.008:0)
    if(high){
      for(const y of [-.124,.04]){
        rod(root,m.steel,[s*.417,y,-.192],[s*.417,y,-.211],.012,6)
      }
      for(let i=0;i<3;i++)block(root,m.dark,[s*.369,-.208,-.112+i*.118],[.019,.083,.067],.005)
      block(root,m.badge,[s*.107,.177,.002],[.047,.014,.083],.003)
      for(const t of sides)rod(root,m.steel,[s*.112,.175,t*.029],[s*.112,.189,t*.029],.007,6)
    }
  }
  block(root,m.tile,[0,.172,0],[.223,.01,.105],high?.005:0)
  tube(root,m.steel,[[-.099,.176,0],[-.087,.208,0],[.087,.208,0],[.099,.176,0]],.011,high?10:5)
}

export function buildCab(parent,m,high,bones){
  deck(parent,m,high)
  pilot(parent,m,high)
  canopy(parent,m,high)
  roof(parent,m,high)
  compressor(parent,m,high,bones)
  chest(parent,m,high,bones)
}
