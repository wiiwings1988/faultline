import * as T from 'three'
import {box,cyl,group,loft,mesh,plate,rod,surface} from '../../../firebat/07/model/geo.mjs'

// All measurements are local metres. The plates overlap a recessed pressure
// suit. The shoulder blue is the casting itself, framed by a separate lip.
const paired=[-1,1]
function clasp(parent,m,high,p,w,h,d,metal=m.steel) {
  return box(parent,metal,p,[w,h,d],high?.008:0,1)
}
function rivet(parent,m,high,x,y,z,r=.012) {
  rod(parent,m.rubber,[x,y,z-.003],[x,y,z+.004],r,high?12:6)
  if(high)rod(parent,m.steel,[x,y,z+.003],[x,y,z+.006],r*.68,6)
}
function cuirass(parent,m,high) {
  const n=high?36:12
  loft(parent,m.rubber,[[1.09,.249,.178],[1.29,.29,.192],[1.47,.354,.228],[1.8,.4,.21]],n,3.1)
  // Segmented dark abdominal plates recede under the broad breastplate.
  for(let i=0;i<3;i++){
    const y=1.135+.119*i,w=.282+.024*i
    loft(parent,i===0?m.iron:m.steel,[[y,w-.026,.202],[y+.022,w,.223],
      [y+.101,w,.223],[y+.114,w-.012,.207]],n,3)
    plate(parent,m.iron,[[-.138,y+.025],[-.1,y+.096],[.1,y+.096],[.138,y+.025]],.218,.018,high?.004:0)
  }
  loft(parent,m.iron,[[1.407,.285,.221],[1.596,.412,.271],[1.827,.436,.24],[1.943,.333,.207]],n,2.8)
  breastplate(parent,m,high)
  seal(parent,m,high)
  floodlight(parent,m,high)
  stencil(parent,m)
}

// A folded sheet between explicit cross sections. Chamfers meet the face
// at a hard break, so even the field model catches light at grazing angles.
function fold(parent,mat,rows,flip=false) {
  const g=surface(rows[0].length-1,rows.length-1,(u,v,i,j)=>rows[j][i],flip).toNonIndexed()
  g.computeVertexNormals()
  mesh(parent,g,mat)
}

function chestDepth(x,y) {
  return .406-.267*Math.abs(x)-.145*(y-1.6)
}

function breastplate(parent,m,high){
  for(const s of paired){
    // The bottom seam dips to a point above each rib. It continues around
    // the side of the suit in a second, steeper fold under the deltoid.
    const field=[[.061,1.623,1.798],[.118,1.594,1.81],[.261,1.699,1.879],
      [.317,1.741,1.87],[.402,1.773,1.819]]
    const face=(x,y)=>chestDepth(x,y)-Math.max(0,x-.317)*.93
    const line=(t,offset,depth,flare=0)=>field.map(([x,b,h])=>{
      const y=b+(h-b)*t+offset
      return [s*(x+flare),y,face(x,y)+depth]
    })
    const cross=[
      [m.iron,line(0,-.115,-.18,.075)],
      [m.steel,line(0,-.147,-.118,.063)],
      [m.iron,line(0,-.133,-.092,.058)],
      [m.ivory,line(0,-.114,-.088,.057)],
      [m.ivory,line(0,-.01,-.004,.004)],
      [m.ivory,line(0,0,0)],
      [m.ivory,line(1,0,0)],
      [m.ivory,line(1,.01,-.009)],
      [m.steel,line(1,.016,-.061)],
      [m.iron,line(1,0,-.161)]
    ]
    for(let i=1;i<cross.length;i++)fold(parent,cross[i][0],[cross[i-1][1],cross[i][1]],s<0)
    // Recessed flanks under the centre buckle and the shoulder frame.
    const cut=i=>cross.map(([,row])=>row[i])
    for(const i of [0,field.length-1]){
      const side=cut(i)
      const ends=side.map(([x,y])=>[x,y,.173])
      fold(parent,m.iron,[side,ends],(i===0)===(s<0))
    }

    // Dark titanium flange visible under the enamel edge. Keep the
    // projecting corner of the flange clear of the moving elbow.
    const flank=group(parent,'',s*.282,1.563,.181)
    flank.rotation.y=s*.54
    plate(flank,m.iron,[[-.121,-.059],[-.081,-.094],[.081,-.094],[.121,-.059],
      [.113,.064],[.081,.092],[-.106,.092]],-.068,.111,high?.006:0)
    const lip=group(flank,'',0,-.034,.044)
    lip.rotation.z=s*.66
    clasp(lip,m,high,[0,0,0],.196,.051,.017)
    if(high){
      for(const [x,y] of [[.08,1.783],[.12,1.616],[.28,1.744],[.264,1.841]]){
        rivet(parent,m,high,s*x,y,face(x,y),.0065)
      }
      const hinge=group(parent,'',s*.307,1.785,.291)
      hinge.rotation.set(.1,.65*s,.08*s)
      clasp(hinge,m,high,[0,0,0],.048,.127,.04,m.iron)
      clasp(hinge,m,high,[0,0,.019],.029,.055,.02)
    }
  }

  // Separate keel panel and the recessed V below it. These join the two
  // folded wings without a vertical split down the centre of the chest.
  const sill=[
    [.118,1.476,.258],[.113,1.499,.298],[.066,1.564,.344],
    [.059,1.609,.38],[.058,1.621,.386],[.059,1.807,.361],
    [.061,1.818,.353],[.062,1.822,.276]
  ].map(([x,y,z])=>[[-x,y,z],[x,y,z]])
  for(let i=1;i<sill.length;i++){
    fold(parent,i<2?m.iron:i<3?m.steel:m.ivory,[sill[i-1],sill[i]])
  }
  plate(parent,m.iron,[[-.12,1.488],[-.118,1.785],[.118,1.785],[.12,1.488]],.201,.071,0)
  for(const x of [-.046,.046])for(const y of [1.632,1.783]){
    rivet(parent,m,high,x,y,.386-(y-1.621)*.134,.008)
  }
}

// Each sector of the collar is its own pressed part, with a returning top
// and a shadow gap that widens on the outer radius.
function seal(parent,m,high) {
  const n=high?24:16
  loft(parent,m.iron,[[1.805,.266,.251,0,.053],[1.833,.286,.277,0,.053],
    [1.93,.283,.275,0,.053],[1.971,.239,.235,0,.053]],n,2)
  const point=(a,r,y)=>[Math.sin(a)*r,y-.029*Math.cos(a),Math.cos(a)*r+.053]
  const arc=(t,r,y)=>point(t*2*Math.PI,r,y)
  function ring(mat,rows){
    mesh(parent,surface(n,rows.length-1,(u,v,i,j)=>arc(u,...rows[j]),false,true),mat)
  }
  ring(m.rubber,[[.258,1.93],[.238,1.986],[.204,1.986]])
  if(high){
    ring(m.brass,[[.279,1.941],[.27,1.952],[.26,1.955]])
    ring(m.steel,[[.291,1.868],[.295,1.872],[.291,1.878]])
  }
  const count=high?20:14
  const profile=[[.265,1.861],[.297,1.87],[.301,1.882],[.301,1.932],[.282,1.95],[.247,1.972]]
  for(let k=0;k<count;k++){
    const a=k*2*Math.PI/count,d=Math.PI/count-.008
    const rows=profile.map(([r,y])=>[point(a-d,r,y),point(a+d,r,y)])
    fold(parent,m.iron,rows.slice(0,4))
    fold(parent,m.steel,rows.slice(3))
    if(high) {
      for(const i of [0,1]){
        const edge=rows.map(row=>row[i])
        fold(parent,m.rubber,[edge,profile.map(([r,y])=>point(a+(i?d:-d),r-.026,y))],i===1)
      }
      const g=group(parent,'',0,1.909-.029*Math.cos(a),.053)
      g.rotation.y=a
      rivet(g,m,high,0,0,.298,.006)
    }
  }
  const tab=group(parent,'',0,1.854,.356)
  clasp(tab,m,high,[0,0,0],.098,.108,.04,m.iron)
  clasp(tab,m,high,[0,0,.024],.061,.067,.025,m.rubber)
  for(const x of [-.038,.038])clasp(tab,m,high,[x,0,.025],.014,.071,.028)
  for(const y of [-.036,.036]){
    rod(tab,m.steel,[-.042,y,.033],[.042,y,.033],.011,high?12:5)
  }
}

function floodlight(parent,m,high){
  const g=group(parent,'',.211,1.822,.318)
  g.rotation.set(.11,.295,0,'YXZ')
  const shape=[[-.077,-.031],[-.061,-.051],[.062,-.051],[.077,-.039],
    [.077,.035],[.063,.052],[-.064,.052],[-.077,.038]]
  plate(g,m.iron,shape,-.039,.068,high?.006:0)
  plate(g,m.brass,shape.map(([x,y])=>[x*.89,y*.81]),.028,.015,high?.004:0)
  clasp(g,m,high,[0,0,.046],.113,.059,.01,m.lamp)
  for(const y of [-.017,0,.017])box(g,m.brass,[0,y,.053],[.117,.003,.006],0)
  if(high)for(const x of [-.069,.069])for(const y of [-.029,.029])rivet(g,m,high,x,y,.03,.004)
}

// Sprayed identification numerals, cut from the same simple industrial stencil.
function stencil(parent,m) {
  const tag=group(parent,'',-.18,1.728,chestDepth(-.18,1.728)+.0015)
  tag.rotation.set(-.139,-.261,.008,'YXZ')
  const numeral=(x,contour,hole)=>{
    const outline=pts=>pts.map(([u,v])=>new T.Vector2((x+u+.16*v)*.001,v*.001))
    const ink=new T.Shape(outline(contour))
    if(hole)ink.holes.push(new T.Path(outline(hole)))
    mesh(tag,new T.ShapeGeometry(ink),m.ink)
  }
  numeral(-51,[[-20,22],[-11,32],[11,32],[20,23],[20,-22],[11,-32],[-11,-32],[-20,-22]],
    [[-7,18],[-7,-18],[-4,-21],[4,-21],[7,-18],[7,18],[4,21],[-4,21]])
  numeral(-2,[[0,32],[18,32],[18,-5],[24,-5],[24,-16],[18,-16],[18,-32],[5,-32],[5,-16],[-20,-16],[-20,-6]],
    [[5,18],[-7,-5],[5,-5]])
  numeral(50,[[-20,32],[19,32],[19,22],[-1,-32],[-16,-32],[5,20],[-20,20]])
}

// Chopped corners leave the side rails free of the moving pauldrons.
// Keep the angular silhouette in both meshes, round the edges up close.
function housing(g,mat,x,y,z,w,h,d,r,high) {
  const a=w*.5,b=h*.5
  const shape=[[-a,-b+r],[-a+r,-b],[a-r,-b],[a,-b+r],
    [a,b-r],[a-r,b],[-a+r,b],[-a,b-r]]
  const block=plate(g,mat,shape,z,d,high?Math.min(.006,r*.37):0)
  block.position.set(x,y,0)
}

function backpack(parent,m,high){
  const g=group(parent,'',0,1.641,-.307)
  g.rotation.y=Math.PI
  housing(g,m.rubber,0,.022,-.122,.58,.716,.15,.054,high)
  housing(g,m.iron,0,.024,.02,.548,.701,.158,.05,high)
  // Side brackets and the four independent lugs retain the cassette.
  for(const s of paired) {
    clasp(g,m,high,[s*.234,.018,.155],.069,.521,.121,m.steel)
    for(const y of [-.209,.231]){
      housing(g,m.iron,s*.233,y,.104,.104,.128,.137,.018,high)
      rivet(g,m,high,s*.233,y,.242,.014)
      if(high) {
        for(const j of [-1,1])clasp(g,m,high,[s*.233,y+.046*j,.244],.061,.009,.009)
        rod(g,m.brass,[s*.282,y,.177],[s*.293,y,.177],.018,8)
        rod(g,m.iron,[s*.291,y,.177],[s*.296,y,.177],.012,6)
      }
    }
    if(high) {
      housing(g,m.iron,s*.232,.032,.212,.052,.198,.019,.012,true)
      for(const y of [-.035,.097])rivet(g,m,true,s*.232,y,.232,.007)
      rod(g,m.rubber,[s*.239,.289,.025],[s*.239,.289,.149],.042,12)
      rod(g,m.brass,[s*.239,.289,.08],[s*.239,.289,.104],.044,12)
    }
  }
  // Split heat exchanger, deep casting under overhanging blades. It has
  // no thrust geometry or emissive face on this infantry suit.
  housing(g,m.steel,0,.075,.157,.399,.235,.069,.028,high)
  housing(g,m.iron,0,.075,.224,.368,.209,.015,.018,high)
  clasp(g,m,high,[0,.075,.238],.339,.173,.01,m.rubber)
  for(let j=0;j<5;j++){
    box(g,m.iron,[0,.001+j*.036,.25],[.335,.012,.039],high?.002:0,1).rotation.x=-.28
  }
  clasp(g,m,high,[0,.075,.255],.014,.183,.034,m.steel)
  housing(g,m.steel,0,-.16,.152,.368,.188,.059,.021,high)
  housing(g,m.iron,0,-.16,.21,.342,.166,.016,.014,high)
  for(let j=-1;j<=1;j++)box(g,m.ochre,[j*.064,-.193,.227],[.032,.086,.004],0).rotation.z=-.66
  if(high){
    for(const x of [-.144,.144])for(const y of [-.22,-.1])rivet(g,m,true,x,y,.227,.009)
    for(const x of [-.112,0,.112])clasp(g,m,high,[x,-.286,.18],.049,.042,.033)
  }
  // A team-painted service lid with chamfered corners visible from above.
  const lid=group(g,'',0,.328,.084)
  lid.rotation.x=-Math.PI/2
  housing(lid,m.steel,0,0,-.094,.448,.295,.118,.041,high)
  housing(lid,m.team,0,0,-.078,.312,.309,.126,.029,high)
  for(const s of paired){
    housing(lid,m.iron,s*.173,0,-.092,.034,.311,.139,.01,high)
    if(high)for(const y of [-.112,.112])rivet(lid,m,true,s*.173,y,.048,.007)
  }
}

export function core(torso,pelvis,m,high){
  const upper=group(torso,'',0,-1.065,0)
  cuirass(upper,m,high)
  backpack(upper,m,high)
  loft(pelvis,m.iron,[[-.168,.23,.146],[-.052,.34,.19],[.057,.327,.221],[.11,.265,.195]],high?24:10,3.2)
  loft(pelvis,m.rubber,[[.006,.34,.22],[.097,.337,.219]],high?24:10,3)
  plate(pelvis,m.steel,[[-.149,.061],[.149,.061],[.11,-.099],[.051,-.172],[-.051,-.172],[-.11,-.099]],.185,.052,high?.01:0)
  clasp(pelvis,m,high,[0,.04,.241],.18,.095,.042,m.iron)
  const lumbar=group(pelvis,'',0,.025,-.179)
  lumbar.rotation.y=Math.PI
  plate(lumbar,m.iron,[[-.24,.112],[.24,.112],[.274,.015],[.168,-.103],[-.168,-.103],[-.274,.015]],-.063,.099,high?.008:0)
  plate(lumbar,m.ivory,[[-.244,.091],[.244,.091],[.245,.012],[.166,-.08],[-.166,-.08],[-.245,.012]],.034,.032,high?.006:0)
  housing(lumbar,m.steel,0,.069,.056,.213,.102,.037,.018,high)
  if(high)for(const x of [-.181,.181])rivet(lumbar,m,true,x,-.011,.067,.01)
  for(const s of paired) {
    const hip=group(pelvis,'',s*.303,-.057,.03)
    hip.rotation.set(.19,s*1.04,s*.19)
    plate(hip,m.ivory,[[-.134,.112],[.111,.112],[.147,-.064],[.037,-.18],[-.101,-.143]],.045,.071,high?.012:0)
    clasp(hip,m,high,[0,.044,.132],.132,.071,.038,m.steel)
  }
}

export {mantle} from './shoulder.mjs'

export function arm(upper,forearm,m,high,s) {
  const n=high?20:8
  forearm.scale.set(1.10,1,1.10)
  upper.scale.set(1.07,1,1.07)
  // The rig solves both endpoints. Local -Y is longitudinal, unit length .5 m.
  loft(upper,m.rubber,[[-.543,.117,.117],[-.39,.149,.145],[-.12,.162,.156],[.075,.122,.132]],n)
  for(const [y,w,r,mat] of [[-.213,.123,.163,m.iron],[-.302,.026,.154,m.steel],[-.356,.062,.15,m.iron]])
    cyl(upper,mat,[0,y,0],r,w,n)
  cyl(upper,m.steel,[s*.095,-.484,0],.10,.107,n).rotation.z=Math.PI/2
  cyl(upper,m.iron,[s*.15,-.484,0],.076,.022,n).rotation.z=Math.PI/2
  loft(forearm,m.rubber,[[-.516,.103,.096],[-.421,.125,.117],[-.108,.15,.145],[.071,.117,.1]],n,2.55)
  loft(forearm,m.steel,[[-.445,.113,.112],[-.394,.148,.144],[-.129,.176,.157],[-.092,.151,.14]],n,3)
  loft(forearm,m.ivory,[[-.362,.155,.153],[-.331,.163,.16],[-.175,.18,.173],[-.154,.175,.167]],n,3)
  cyl(forearm,m.iron,[0,-.429,0],.13,.06,n)
  for(const x of [-.062,.062])rivet(forearm,m,high,x,-.232,.175)
  if(high){
    for(const y of [-.43,-.369,-.121])cyl(forearm,m.steel,[0,y,0],y===-.121?.159:.135,.014,n)
    for(const y of [-.375,-.129]){
      cyl(forearm,m.iron,[0,y,0],y===-.129?.174:.153,.023,n)
      cyl(forearm,m.steel,[0,y+.01,0],y===-.129?.176:.155,.007,n)
    }
    for(const y of [-.24,-.179])cyl(upper,m.steel,[0,y,0],.165,.011,n)
    rod(upper,m.brass,[s*.154,-.484,0],[s*.169,-.484,0],.056,14)
    rod(upper,m.rubber,[s*.169,-.484,0],[s*.173,-.484,0],.035,6)
  }
}
