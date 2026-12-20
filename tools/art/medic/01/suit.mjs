// Medic 01C fitting shell. Each plate belongs to a single rig segment.
// Local +Z is forward. The torso and the belt overlap at the waist joint.
import * as T from 'three'
import {group,mesh,loft,box,rod,spow,surface} from '../../firebat/07/model/geo.mjs'

const sides=[-1,1]

// A pressed face with clipped corners. The unrolled perimeter gives each
// fold its own normal so the edges still read at tactical camera distance.
function panel(parent,mat,outline,z,depth,bevel=.006){
  const r=Math.min(bevel,depth*.4)
  const shape=new T.Shape(outline.map(([x,y])=>new T.Vector2(x,y)))
  shape.closePath()
  const geo=new T.ExtrudeGeometry(shape,{
    depth:depth-2*r,steps:1,bevelEnabled:r>0,bevelSize:r,bevelThickness:r,bevelSegments:1
  })
  geo.translate(0,0,z+r)
  return mesh(parent,geo,mat)
}

// Each horizontal ring can change section and rise locally. The cut of
// the armholes, centre notch and boot opening survives the pose change.
function shell(parent,mat,rows,n,warp){
  const geo=surface(n,rows.length-1,(_u,_v,i,j)=>{
    const [y,rx,rz,z=0,power=2.45]=rows[j]
    const a=i*2*Math.PI/n,s=Math.sin(a),c=Math.cos(a)
    const x=rx*spow(s,2/power),v=z+rz*spow(c,2/power)
    return [x,y+warp(rows[j],s,c),v]
  },false,true)
  return mesh(parent,geo,mat)
}

function collar(chest,m){
  // Flexible liner continues inside the helmet. The front of the gorget
  // is lowered to leave a clear arc for the pilot's chin and microphone.
  loft(chest,m.black,[
    [.342,.173,.147],[.401,.156,.131],[.467,.122,.113,0,.008],
    [.552,.119,.113,0,.018],[.587,.105,.1,0,.02]
  ],14)
  for(const y of [.448,.483])loft(chest,m.dark,[
    [y,.13,.117,0,.012],[y+.012,.133,.119,0,.012]
  ],14)
  shell(chest,m.ivory,[
    [.362,.202,.165,0,2.5,.046],[.369,.234,.183,0,2.5,.047],
    [.445,.241,.191,0,2.55,.077],[.459,.234,.182,0,2.6,.079],
    [.454,.191,.149,0,2.4,.073],[.382,.171,.138,0,2.4,.049]
  ],18,([,,,,,dip],s,c)=>-dip*Math.max(0,c)**4)
  panel(chest,m.tile,[[-.063,.389],[-.054,.362],[.054,.362],[.063,.389]],.168,.023,.003)
}

function cuirass(chest,m){
  loft(chest,m.black,[
    [-.069,.235,.154,0,-.011],[.018,.246,.158,0,-.008],
    [.118,.285,.17],[.226,.321,.19],[.303,.317,.18],
    [.388,.226,.143,0,-.009]
  ],16,2.45)
  // A single curved chest cap with a shallow bottom cut over the abdomen.
  // Rows use forward-centre bias to form a raised lower centre and low sides.
  const front=(c)=>Math.max(0,c)**5
  const shape=([,,,,,lift],s,c)=>front(c)*lift
  shell(chest,m.cast,[
    [.065,.26,.174,.006,2.4,.046],[.084,.299,.188,.011,2.65,.044],
    [.177,.333,.203,.014,2.6,.024],[.249,.339,.189,.017,2.5,.02],
    [.354,.253,.157,.001,2.4,0],[.363,.206,.127,.003,2.3,0]
  ],20,shape)
  shell(chest,m.ivory,[
    [.089,.276,.188,.019,2.5,.046],[.098,.305,.197,.019,2.65,.047],
    [.150,.351,.23,.025,2.8,.035],[.207,.359,.238,.025,2.7,.020],
    [.273,.343,.22,.022,2.6,.013],[.341,.285,.176,.012,2.5,.004],
    [.363,.223,.153,.004,2.45,.002],[.346,.202,.138,0,2.3,.002]
  ],20,shape)

  // Recessed trapezoidal medical status light seated on the sloping breastplate.
  const lamp=group(chest,'Triage lamp',0,.289,.245)
  lamp.rotation.x=-.44
  const aperture=[[-.135,.024],[-.124,.045],[.124,.045],[.135,.024],
    [.081,-.04],[-.081,-.04]]
  const inset=(scale)=>aperture.map(([x,y])=>[x*scale,y*scale])
  panel(lamp,m.steel,aperture,-.035,.04)
  panel(lamp,m.recess,inset(.93),.004,.009,.002)
  panel(lamp,m.teal,inset(.80),.012,.006,.001)
  panel(lamp,m.aqua,inset(.66),.017,.006,.001)
  for(const s of sides){
    const loop=group(chest,'Clavicle coupling',s*.218,.327,.176)
    loop.rotation.set(-.63,s*.45,-s*.19,'YXZ')
    panel(loop,m.dark,[[-.033,-.052],[.033,-.052],[.037,.094],[-.037,.094]],-.037,.05)
    panel(loop,m.bronze,[[-.027,-.048],[.027,-.048],[.027,.02],[-.027,.02]],.009,.021)
    box(loop,m.black,[0,-.012,.031],[.034,.035,.006],0)
    box(loop,m.brass,[0,-.017,.035],[.045,.011,.006],0)
    const bolt=group(chest,'Lower latch',s*.23,.121,.157)
    bolt.rotation.set(-.14,s*.5,s*.6,'YXZ')
    box(bolt,m.bronze,[0,0,.012],[.063,.049,.04],0)
    box(bolt,m.black,[0,0,.03],[.04,.022,.014],0)
  }
  collar(chest,m)
}

function waist(pelvis,m){
  // The transverse ribbing under the sliding plates stays visible at the
  // waist's smallest section and when the torso leans forward to heal.
  loft(pelvis,m.black,[
    [-.153,.143,.116],[-.118,.207,.167],[-.064,.292,.188],
    [.04,.335,.197],[.087,.311,.181],[.153,.264,.167],
    [.223,.241,.159],[.309,.256,.17],[.391,.296,.183]
  ],16,2.55)
  for(const [y,w] of [[.142,.271],[.188,.251],[.234,.243],[.28,.251],[.326,.267]]){
    loft(pelvis,m.dark,[
      [y-.014,w,.162],[y,w+.009,.175],[y+.014,w,.166]
    ],14,2.42)
  }
  for(const [j,y] of [.122,.193,.264,.335,.406].entries()){
    const w=[.139,.107,.096,.123,.193][j]
    const z=j===4?.196:.181
    const piece=group(pelvis,'Sliding abdominal plate',0,y,z)
    piece.rotation.x=j===4?-.14:0
    panel(piece,m.ivory,[[-w,.021],[-.85*w,.043],[.85*w,.043],[w,.021],
      [.65*w,-.031],[-.65*w,-.031]],-.036,.049,.005)
  }
  for(const y of [.132,.215,.298]){
    panel(pelvis,m.tile,[[-.093,y+.032],[.093,y+.032],[.078,y-.021],[-.078,y-.021]],-.19,.042)
  }
  // Belt, flat quick-release clasp and separate hip deflectors.
  loft(pelvis,m.recess,[[.025,.321,.199],[.038,.343,.205],[.1,.327,.197],[.109,.306,.189]],16,2.6)
  panel(pelvis,m.cast,[[-.094,.061],[.094,.061],[.13,-.036],[.052,-.134],
    [-.052,-.134],[-.13,-.036]],.122,.072,.009)
  panel(pelvis,m.ivory,[[-.086,.044],[.086,.044],[.109,-.03],[.043,-.115],
    [-.043,-.115],[-.109,-.03]],.176,.035,.008)
  panel(pelvis,m.ivory,[[-.123,.093],[-.08,.121],[.08,.121],[.123,.093],
    [.08,.005],[-.08,.005]],.181,.04)
  box(pelvis,m.cast,[0,.093,.221],[.133,.031,.022],0)
  box(pelvis,m.recess,[0,.087,.235],[.085,.011,.007],0)
  for(const s of sides){
    const buckle=group(pelvis,'Harness loop',s*.155,.065,.194)
    buckle.rotation.y=s*.4
    box(buckle,m.brass,[0,0,0],[.057,.065,.035],0)
    box(buckle,m.dark,[0,0,.019],[.033,.042,.014],0)
    const side=group(pelvis,'Hip plate',s*.292,.018,.051)
    side.rotation.y=s*1.11
    side.rotation.x=.21
    const outline=[[-.101,.05],[-.065,.082],[.081,.056],[.118,-.026],[.111,-.084],[-.076,-.052]]
    panel(side,m.ivory,outline,-.039,.083,.009)
    panel(side,m.badge,[[-.063,.036],[.002,.055],[.067,.041],[.047,-.039],[-.056,-.022]],.046,.019)
  }
}

function pouch(thigh,m,s){
  // Place the medic bag high on the outward/front quadrant, so it neither
  // bridges the hip nor follows the knee during a long step.
  const bag=group(thigh,'First aid case',s*.141,-.177,.082)
  bag.rotation.y=s*.92
  const shell=[[-.086,.086],[-.061,.108],[.062,.108],[.086,.086],
    [.086,-.076],[.064,-.102],[-.059,-.102],[-.086,-.075]]
  panel(bag,m.dark,shell,-.049,.065,.009)
  panel(bag,m.ivory,shell,.013,.067,.008)
  panel(bag,m.pale,[[-.081,.085],[-.067,.101],[.067,.101],[.081,.085],
    [.081,.003],[.055,-.02],[-.055,-.02],[-.081,.003]],.077,.025)
  box(bag,m.bronze,[0,-.043,.092],[.057,.054,.029],0)
  box(bag,m.recess,[0,-.041,.108],[.031,.03,.007],0)
  if(s<0){
    // Fixed rescue colour independent of player paint.
    panel(bag,m.teal,[[-.018,.089],[.018,.089],[.018,.059],[.052,.059],
      [.052,.023],[.018,.023],[.018,-.007],[-.018,-.007],[-.018,.023],
      [-.052,.023],[-.052,.059],[-.018,.059]],.101,.006,0)
  }else{
    box(bag,m.cast,[0,.05,.103],[.031,.108,.009],0)
    box(bag,m.badge,[0,.058,.11],[.05,.037,.008],0)
  }
}

function upperLeg(thigh,m,s){
  loft(thigh,m.black,[
    [-.44,.103,.102],[-.358,.12,.119],[-.196,.136,.144],
    [-.091,.154,.16],[-.024,.148,.136],[.052,.114,.097]
  ],12)
  // The two lips incline into the hip. The thigh's inner edge is relieved
  // and the raised outer plate sits behind the downward-facing belt guard.
  shell(thigh,m.ivory,[
    [-.36,.113,.12,.009,2.45,.019],[-.353,.126,.133,.009,2.45,.018],
    [-.292,.136,.153,.008,2.45,.016],[-.207,.153,.174,.006,2.45,.012],
    [-.107,.17,.179,.004,2.45,.052],[-.087,.165,.171,.002,2.45,.063],
    [-.082,.128,.133,.003,2.45,.047]
  ],14,([,,,,,slope],u,v)=>s*u*slope+.025*Math.min(0,v))
  // Long central armour face and the dark loading strap.
  panel(thigh,m.ivory,[[-.082,-.24],[.082,-.24],[.074,-.317],
    [.049,-.36],[-.049,-.36],[-.074,-.317]],.115,.044,.007)
  shell(thigh,m.dark,[
    [-.245,.151,.173,.007],[-.238,.157,.18,.007],
    [-.197,.167,.188,.007],[-.192,.159,.181,.007]
  ],14,(_,u)=>s*u*.021)
  const latch=group(thigh,'Case fastening',s*.043,-.211,.179)
  latch.rotation.y=s*.18
  box(latch,m.bronze,[0,0,0],[.048,.059,.018],0)
  box(latch,m.black,[0,0,.011],[.03,.044,.009],0)
  pouch(thigh,m,s)
}

// Recessed hubs use short cylindrical bearings. Keep the outer flanges
// clear of the neighbouring knee or ankle, especially at neutral stance.
function hinge(parent,m,s,y,z,r,outer){
  const a=outer-r*.28
  rod(parent,m.black,[s*(a-r*.48),y,z],[s*a,y,z],r,12)
  rod(parent,m.bronze,[s*a,y,z],[s*(outer-.008),y,z],r*.83,12)
  rod(parent,m.cast,[s*(outer-.008),y,z],[s*outer,y,z],r*.58,10)
}

function knee(shin,m,s){
  loft(shin,m.black,[
    [-.125,.111,.111],[-.054,.131,.139],[-.011,.136,.142],
    [.04,.12,.131],[.085,.086,.113]
  ],12)
  hinge(shin,m,s,.002,.028,.075,.151)
  const frame=[[-.125,-.004],[-.075,.078],[.075,.078],[.125,-.004],
    [.079,-.095],[.045,-.111],[-.045,-.111],[-.079,-.095]]
  panel(shin,m.cast,frame,.078,.056,.008)
  panel(shin,m.ivory,frame.map(([x,y])=>[x*.93,y*.92]),.124,.042,.01)
  panel(shin,m.pale,[[-.078,.013],[-.042,.083],[.042,.083],[.078,.013],
    [.047,-.072],[-.047,-.072]],.157,.033,.008)
  box(shin,m.tile,[0,.063,.191],[.069,.01,.005],0)
}

function greave(shin,m,s){
  loft(shin,m.black,[
    [-.401,.102,.095],[-.354,.114,.112],[-.209,.118,.138,0,-.012],
    [-.125,.139,.146,0,-.015],[-.061,.12,.11]
  ],12)
  // Full calf at the rear, a hollow below the kneecap, and a raised lip
  // over the front of the boot so the instep can roll during heel-strike.
  shell(shin,m.ivory,[
    [-.357,.111,.116,.004,2.55,.036],[-.348,.128,.129,.001,2.55,.035],
    [-.317,.127,.126,.001,2.55,.027],[-.268,.117,.126,-.006,2.55,.01],
    [-.188,.134,.156,-.016,2.55,.006],[-.107,.155,.177,-.013,2.55,-.04],
    [-.073,.153,.171,-.009,2.55,-.059],[-.065,.143,.159,-.011,2.55,-.059],
    [-.073,.115,.118,-.013,2.55,-.042]
  ],14,([,,,,,dy],x,z)=>dy*Math.max(z,0)**4)
  panel(shin,m.ivory,[[-.088,-.133],[-.046,-.162],[.046,-.162],[.088,-.133],
    [.053,-.228],[.038,-.286],[-.038,-.286],[-.053,-.228]],.108,.041,.006)
  // Rear reinforcement and external calf latch.
  const spine=group(shin,'Calf reinforcement',0,-.17,-.147)
  spine.rotation.y=Math.PI
  panel(spine,m.tile,[[-.063,.054],[.063,.054],[.046,-.026],
    [.022,-.088],[-.022,-.088],[-.046,-.026]],-.026,.052,.005)
  const side=group(shin,'Calf fastener',s*.13,-.141,.003)
  side.rotation.y=s*Math.PI/2
  panel(side,m.cast,[[-.061,.031],[-.017,.063],[.032,.053],
    [.056,-.036],[.005,-.073],[-.048,-.042]],-.031,.049,.004)
  rod(side,m.bronze,[0,.004,.009],[0,.004,.029],.034,10)
  rod(side,m.recess,[0,.004,.028],[0,.004,.034],.019,8)
  box(shin,m.recess,[0,-.284,.15],[.057,.017,.004],0)
}

function gravityBoot(boot,m,s){
  // Full tread support from heel to toe. The carrier rotates at the ankle
  // with its authored sole fixed 182 mm below the axle.
  for(let i=0;i<7;i++){
    const z=-.10+i*.054
    const w=[.218,.269,.263,.239,.267,.279,.253][i]
    box(boot,m.black,[0,-.166,z],[w,.032,.042],0)
  }
  loft(boot,m.dark,[
    [-.163,.127,.18,0,.062],[-.148,.148,.19,0,.062],
    [-.117,.15,.191,0,.063],[-.108,.146,.188,0,.063]
  ],16,3.22)
  loft(boot,m.black,[
    [-.118,.141,.185,0,.064],[-.087,.136,.171,0,.056],
    [-.036,.119,.132,0,.032],[.051,.11,.112],[.083,.101,.092]
  ],12,2.75)
  loft(boot,m.ivory,[
    [-.116,.137,.123,0,.128],[-.106,.144,.126,0,.129],
    [-.072,.139,.119,0,.126],[-.046,.119,.097,0,.118],
    [-.028,.104,.075,0,.096]
  ],14,3.1)
  // Heel cup, angled metatarsal shield and contrasting medical tile.
  loft(boot,m.ivory,[
    [-.112,.129,.064,0,-.06],[-.097,.137,.063,0,-.061],
    [-.051,.13,.059,0,-.06],[-.038,.107,.058,0,-.055]
  ],12,2.9)
  const foot=group(boot,'Instep plate',0,.005,.107)
  foot.rotation.x=-.98
  panel(foot,m.ivory,[[-.112,.043],[-.082,.072],[.082,.072],[.112,.043],
    [.105,-.061],[.059,-.072],[-.059,-.072],[-.105,-.061]],-.025,.055,.006)
  box(foot,m.teal,[0,0,.032],[.079,.037,.009],0)
  hinge(boot,m,s,0,0,.068,.152)
}

export function buildSuit({pelvis,chest,legs},m){
  waist(pelvis,m)
  cuirass(chest,m)
  for(const {s,thigh,shin,boot} of legs){
    upperLeg(thigh,m,s)
    knee(shin,m,s)
    greave(shin,m,s)
    gravityBoot(boot,m,s)
  }
}
