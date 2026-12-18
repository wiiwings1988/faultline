import * as T from 'three'
import {mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js'
import {box,group,loft,mesh,rod,surface} from '../../../firebat/07/model/geo.mjs'

// 09 bodywork. Distances in metres; the face of a front plate is +Z.
// The moving parts meet at rubber bellows, not a bridge of shared vertices.
const {sin,cos,PI}=Math
const sides=[-1,1]

function bevelled(x,y,w,h,c){
  const a=w/2,b=h/2
  return [[-a,-b+c],[-a+c,-b],[a-c,-b],[a,-b+c],[a,b-c],[a-c,b],[-a+c,b],[-a,b-c]]
    .map(([u,v])=>[x+u,y+v])
}

// Stamp the return of each panel and the inside edges of any apertures.
function stamp(p,mat,outline,z,depth,r,holes=[]){
  function loop(points,clockwise){
    const a=points.map(([x,y])=>new T.Vector2(x,y))
    return T.ShapeUtils.isClockWise(a)===clockwise?a:a.reverse()
  }
  const shape=new T.Shape(loop(outline,true))
  for(const hole of holes)shape.holes.push(new T.Path(loop(hole,false)))
  const g=new T.ExtrudeGeometry(shape,{depth:depth-2*r,bevelEnabled:r>0,
    bevelSize:r,bevelThickness:r,bevelSegments:1,steps:1,curveSegments:1})
  g.translate(0,0,z+r)
  const result=mesh(p,mergeVertices(g,.000001),mat)
  g.dispose()
  return result
}

function stud(p,m,x,y,z,r=.009){
  rod(p,m.ink,[x,y,z-.003],[x,y,z+.003],r,8)
  rod(p,m.steel,[x,y,z+.002],[x,y,z+.006],r*.72,6)
}

// Turn a radial profile around +Z. Ring sections run from rear to front.
function bezel(p,mat,rows,n){
  mesh(p,surface(n,rows.length-1,(u,v,i,j)=>{
    const [z,r]=rows[j],a=u*PI*2
    return [r*cos(a),r*sin(a),z]
  },false,true),mat)
}

function waist(pelvis,m,high){
  const n=high?28:8
  // The taper leaves room for both thigh pivots when the knees spread.
  loft(pelvis,m.rubber,[[-.193,.156,.136],[-.059,.30,.19],[.115,.284,.173]],n,2.8)
  loft(pelvis,m.iron,[[-.09,.224,.176],[-.059,.29,.207],[.061,.31,.222],[.109,.274,.196]],n,3.3)
  stamp(pelvis,m.iron,[[-.166,.066],[.166,.066],[.14,-.078],[.066,-.197],
    [-.066,-.197],[-.14,-.078]],.158,.078,high?.008:0)
  stamp(pelvis,m.navy,[[-.123,.034],[.123,.034],[.096,-.055],[.044,-.144],
    [-.044,-.144],[-.096,-.055]],.229,.018,high?.005:0)
  const rear=group(pelvis,'',0,.007,-.17)
  rear.rotation.y=PI
  stamp(rear,m.steel,bevelled(0,0,.536,.208,.044),-.025,.138,high?.01:0)
  stamp(rear,m.iron,bevelled(0,0,.389,.147,.024),.104,.019,high?.005:0)
  for(const s of sides){
    const keeper=group(rear,'',s*.217,.006,.113)
    keeper.rotation.z=-s*.11
    stamp(keeper,m.steel,bevelled(0,0,.065,.21,.014),-.03,.069,high?.006:0)
    if(high)for(const y of [-.065,.065])stud(keeper,m,0,y,.039)
  }
}

function undercoat(torso,m,high){
  const n=high?32:12
  loft(torso,m.rubber,[[-.069,.229,.165],[.135,.269,.2],[.365,.324,.203],[.59,.386,.218]],n,3)
  for(let i=0;i<3;i++){
    const y=.058+i*.113,w=.303+i*.026
    loft(torso,i===2?m.iron:m.ink,[[y,w-.041,.192],[y+.023,w,.23],
      [y+.081,w+.012,.232],[y+.108,w-.009,.221]],n,3)
    stamp(torso,m.iron,[[-.189,y+.028],[-.148,y+.095],[.148,y+.095],[.189,y+.028]],
      .208,.032,high?.005:0)
    if(high)for(const s of sides){
      const rib=group(torso,'',s*(w-.067),y+.054,-.17)
      rib.rotation.y=PI-s*.685
      stamp(rib,m.iron,bevelled(0,0,.149,.075,.014),-.039,.06,.005)
    }
  }
  // The arm sockets sit outboard of this shell. They remain separate even
  // at the widest point of the rib cage, under the floating shoulder bells.
  loft(torso,m.iron,[[.36,.313,.229],[.427,.411,.268],[.575,.453,.29],
    [.787,.465,.304],[.887,.427,.288],[.951,.337,.246]],n,2.9)
}

function lockdown(p,m,high,x,y,angle){
  const boss=group(p,'',x,y,.024)
  boss.rotation.z=angle
  const n=high?28:8
  // Recessed quick-release sockets. Only the rolled rim catches the key.
  boss.scale.set(.89,.78,.83)
  rod(boss,m.iron,[0,0,-.011],[0,0,.023],.077,n)
  bezel(boss,m.steel,high?
    [[.011,.073],[.016,.076],[.029,.071],[.034,.067],[.034,.06],[.027,.055],[.019,.055]]:
    [[.011,.073],[.032,.069],[.032,.056],[.019,.056]],n)
  stamp(boss,m.ink,[[-.05,-.013],[-.045,.018],[.047,.015],[.046,-.006],[.022,-.026]],
    .022,.005,high?.001:0)
  if(high){
    stamp(boss,m.steel,[[-.052,.016],[.047,.014],[.041,.021],[-.044,.027]],.023,.007,.001)
    for(const s of sides)box(boss,m.iron,[0,s*.064,.034],[.009,.013,.003],0)
  }
}

function chest(torso,m,high){
  // One continuous curved bib curls back under both shoulder bells.
  // The breast rises higher at the sides, cradling the pressure seal.
  const stations=[[.325,.27,.443],[.402,.34,.494],[.445,.365,.676],
    [.448,.398,.829],[.419,.407,.892],[.371,.381,.928]]
  mesh(torso,surface(high?32:10,stations.length-1,(u,v,i,j)=>{
    const [rx,rz,y]=stations[j],a=(u-.5)*PI,side=sin(a)
    return [rx*side,y+(.082*v+.022)*side*side,rz*cos(a)]
  }),m.navy)
  for(const s of sides){
    const cheek=group(torso,'',s*.243,.645,.302)
    cheek.rotation.set(.133,s*.61,0,'YXZ')
    const reflect=path=>path.map(([x,y])=>[s*x,y])
    stamp(cheek,m.iron,reflect([[-.144,-.14],[-.091,-.214],[.105,-.177],
      [.18,-.06],[.168,.117],[.073,.227],[-.105,.211],[-.152,.126]]),
    -.118,.147,high?.009:0)
    stamp(cheek,m.navy,reflect([[-.133,.013],[.127,.071],[.152,.166],
      [.106,.228],[.016,.269],[-.133,.229]]),-.049,.09,high?.006:0)
    stamp(cheek,m.iron,reflect([[-.124,-.12],[-.098,-.182],[.07,-.155],
      [.115,-.112],[.103,-.102],[.057,-.129],[-.079,-.143]]),.019,.024,high?.004:0)
    lockdown(cheek,m,high,s*.01,.112,s*.49)
    lockdown(cheek,m,high,-s*.015,-.056,s*.68)
    if(high)for(const x of [-.092,.093])stud(cheek,m,x,-.102,.03,.008)
  }
  const center=group(torso,'',0,.669,.354)
  center.scale.set(.875,.9,1)
  center.rotation.x=.136
  const throat=[[-.136,.121],[-.102,.149],[.102,.149],[.136,.121],
    [.105,-.079],[.063,-.115],[-.063,-.115],[-.105,-.079]]
  stamp(center,m.ink,throat,-.064,.11,0)
  stamp(center,m.navy,[[-.2,.168],[-.164,.213],[.164,.213],[.2,.168],[.155,-.132],
    [.097,-.183],[-.097,-.183],[-.155,-.132]],-.105,.173,high?.007:0,[throat])
  // Deep central intake; daylight reaches each upper blade independently.
  for(const [y,w] of [[.103,.224],[.034,.202]]){
    const lip=group(center,'',0,y,.049)
    lip.rotation.x=-.36
    stamp(lip,m.iron,bevelled(0,0,w,.043,.009),-.018,.041,high?.004:0)
    if(high)box(lip,m.steel,[0,-.014,.024],[w-.022,.004,.007],0)
  }
  for(const s of sides){
    const brace=group(center,'',s*.054,-.067,.057)
    brace.rotation.z=-s*.915
    stamp(brace,m.navy,bevelled(0,0,.024,.114,.006),-.022,.037,high?.003:0)
    if(high)stud(center,m,s*.153,.138,.068,.008)
  }
  stamp(center,m.iron,[[-.146,-.133],[-.089,-.188],[.089,-.188],[.146,-.133],
    [.095,-.146],[-.095,-.146]],.039,.038,high?.004:0)
}

function collar(torso,m,high){
  // The opening climbs from the breast to the rear crown. Only the flexible
  // inner lining overlaps the independently rotating pressure helmet.
  const n=high?48:16
  function sweep(mat,rows){
    mesh(torso,surface(n,rows.length-1,(u,v,i,j)=>{
      const [rx,rz,h]=rows[j],a=2*PI*u
      return [sin(a)*rx,h-.092*cos(a),.095+rz*cos(a)]
    },false,true),mat)
  }
  sweep(m.rubber,[[.302,.285,.84],[.296,.303,1.015],[.223,.246,1.017],[.205,.213,.85]])
  sweep(m.navy,[[.365,.321,.855],[.405,.358,.949],[.38,.364,1.008],
    [.352,.356,1.032],[.321,.342,1.041],[.294,.322,1.023],[.292,.312,.941]])
  sweep(m.steel,[[.367,.363,1.021],[.354,.359,1.034],[.345,.356,1.036]])
  if(high)for(const s of sides)for(const a of [.45,1.08,2.54]){
    rod(torso,m.ink,[s*.334*sin(a),1.024-.092*cos(a),.095+.348*cos(a)],
      [s*.334*sin(a),1.043-.092*cos(a),.095+.348*cos(a)],.006,8)
  }
}

function heatPack(torso,m,high){
  const p=group(torso,'',0,.709,-.263)
  p.rotation.y=PI
  const b=high?.007:0
  stamp(p,m.rubber,bevelled(0,-.023,.725,.475,.054),-.113,.187,b)
  stamp(p,m.iron,bevelled(0,0,.815,.461,.065),.006,.236,b)
  const sockets=sides.map(s=>bevelled(s*.18,.009,.281,.273,.041))
  stamp(p,m.steel,bevelled(0,0,.814,.458,.067),.215,.12,b,sockets)
  // Each grille has a dark well behind five bronze radiator fins. The
  // perimeter walls are cut through the outer casting, including at low LOD.
  for(const s of sides){
    const x=s*.18
    stamp(p,m.ink,bevelled(x,.009,.284,.276,.041),.221,.038,0)
    for(let j=-2;j<=2;j++){
      const y=.009+.046*j,w=Math.abs(j)===2?.229:.267
      const blade=group(p,'',x,y,.28)
      blade.rotation.x=-.32
      box(blade,m.brass,[0,0,0],[w,.019,.055],0)
      if(high)box(blade,m.iron,[0,.008,.022],[w,.009,.017],0)
    }
    const cheek=group(p,'',s*.317,.22,.037)
    cheek.rotation.y=-s*PI/2
    // A single folded carry arch spans each exchanger and the side of the
    // neck ring. The high rear crest stays readable above the pauldrons.
    const bridge=[[-.284,.038],[-.237,.197],[-.149,.296],[-.04,.317],
      [.111,.264],[.226,.09],[.217,-.025],[.112,.002],[.042,.127],
      [-.052,.166],[-.114,.143],[-.175,.024]]
    stamp(cheek,m.steel,bridge.map(([u,v])=>[s*u,v]),-.111,.204,high?.012:0)
    const lid=group(p,'',s*.317,.309,-.057)
    lid.rotation.x=-PI/2-.19
    stamp(lid,m.team,bevelled(0,0,.178,.129,.024),-.029,.044,high?.006:0)
    if(high){
      stamp(cheek,m.iron,[[-.214,.049],[-.165,.169],[-.104,.22],[-.009,.232],
        [.101,.173],[.158,.056],[.13,.055],[.082,.146],[-.015,.193],[-.093,.179],
        [-.143,.145],[-.188,.049]].map(([u,v])=>[s*u,v]),-.116,.011,.002)
      const anchor=group(p,'',s*.317,.172,-.191)
      anchor.rotation.x=PI+.66
      for(const dx of [-.062,.062])stud(anchor,m,dx,0,.017,.01)
      for(const y of [-.18,.184])for(const dx of [.06,.282])stud(p,m,s*dx,y,.335,.011)
      for(const y of [-.092,.092])stud(p,m,s*.362,y,.335,.011)
      for(const dx of [-.061,.061])stud(lid,m,dx,0,.016,.008)
      const side=group(p,'',s*.398,-.016,.108)
      side.rotation.y=s*PI/2
      stamp(side,m.iron,bevelled(0,0,.133,.26,.019),-.022,.056,.005)
      for(const y of [-.087,.087])stud(side,m,0,y,.034)
    }
    stamp(p,m.iron,bevelled(s*.263,-.238,.078,.135,.013),.058,.119,b)
  }
  stamp(p,m.iron,bevelled(0,.164,.076,.117,.018),.323,.029,high?.004:0)
  if(high)stud(p,m,0,.166,.352,.012)
}

export function core(torso,pelvis,m,high){
  waist(pelvis,m,high)
  undercoat(torso,m,high)
  chest(torso,m,high)
  collar(torso,m,high)
  heatPack(torso,m,high)
}

export function helmet(head,m,high){
  // A sealed, convex gold faceplate, resting inside a turned pressure seal.
  // Segment rings follow the lens perimeter to preserve moving highlights.
  const n=high?48:16
  const glass=new T.SphereGeometry(1,n,high?15:6,0,PI*2,0,1.32)
  glass.rotateX(PI/2).scale(.239,.187,.212).translate(0,.005,.046)
  mesh(head,glass,m.gold)
  const seal=group(head,'',0,.005,0)
  seal.scale.y=.79
  bezel(seal,m.rubber,[[.015,.20],[.083,.242],[.105,.237],[.112,.224],[.09,.22]],n)
  bezel(seal,m.steel,[[.059,.25],[.102,.254],[.117,.238],[.108,.23]],n)
  const under=new T.SphereGeometry(1,high?32:12,high?10:5,0,PI*2,1.17,PI-1.17)
  under.rotateX(PI/2).scale(.252,.222,.268)
  mesh(head,under,m.ink)
  // The overhanging stamped brow rolls from the crown above the gold
  // lens to a dark inner reveal. It belongs to the head, not the collar.
  const brow=[[.254,.224,.063],[.269,.226,.11],[.261,.212,.151],[.23,.179,.158],[.22,.17,.117]]
  mesh(head,surface(high?32:12,brow.length-1,(u,v,i,j)=>{
    const a=(u-.5)*PI,[w,h,z]=brow[j]
    return [w*sin(a),.005+h*cos(a),z-.044*sin(a)**2]
  },true),m.navy)
  for(const [start,end,paint] of [[-1.91,-.78,m.navy],[-.76,.76,m.team],[.78,1.91,m.navy]]){
    mesh(head,surface(high?14:6,high?15:5,(u,v)=>{
      const a=start+(end-start)*u,t=1.12+v*1.725
      const r=u===0||u===1||v===0||v===1?.248:.266
      return [r*sin(a)*sin(t),.008+(r-.028)*cos(a)*sin(t),.282*cos(t)]
    }),paint)
  }
  for(const s of sides){
    const hub=group(head,'',s*.242,-.014,.042)
    hub.rotation.y=s*PI/2
    rod(hub,m.iron,[0,0,-.042],[0,0,.029],.049,high?20:8)
    rod(hub,m.navy,[0,0,.024],[0,0,.032],.032,high?16:6)
    if(high){
      for(const a of [.54,1.25]){
        const x=s*sin(a),y=cos(a)
        const z=.148-.044*x*x
        rod(head,m.ink,[.244*x,.202*y,z-.016],[.245*x,.203*y,z+.01],.006,8)
      }
      stud(hub,m,0,0,.032,.012)
    }
  }
}
