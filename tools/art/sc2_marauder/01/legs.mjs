// 01B2, suit bind space (+Y up, +Z forward). Keep the asymmetry of the
// knee and ankle centres from Marauder-01B-Dimensions.json. The toe breaks
// at the existing joint, not at the front edge of the shin.
const pivots = [
  {side:-1, name:'R', hip:[-.12374,.56570,-.00175], knee:[-.12505,.34980,.12179],
    ankle:[-.12349,.11658,-.00152], toeZ:.14129},
  {side: 1, name:'L', hip:[ .12586,.56570,-.00175], knee:[ .12605,.34914,.12063],
    ankle:[ .12625,.11647,-.00402], toeZ:.13882},
]

function thigh(s,{side,name,hip,knee}) {
  const leg='BoneLeg'+name
  const [x,y,z]=hip
  // A narrow inner lip clears the centre fauld. The thick outer skirt
  // overhangs the flexor and tapers up towards the belt.
  s.tube(leg,'joint',hip,knee,.080,.065,10)
  s.loft(leg,'steel',[
    [y-.153,x+side*.005,z+.085,.172,.177,.042],
    [y-.132,x+side*.006,z+.077,.195,.202,.046],
    [y-.096,x+side*.007,z+.054,.196,.194,.045],
  ])
  s.loft(leg,'plate',[
    [y-.136,x+side*.008,z+.077,.196,.205,.040],
    [y-.121,x+side*.009,z+.067,.217,.218,.047],
    [y-.052,x+side*.010,z+.026,.221,.229,.049],
    [y+.010,x+side*.014,z-.003,.175,.203,.039],
    [y+.021,x+side*.014,z-.008,.156,.186,.034],
  ])
  s.loft(leg,'light',[
    [y-.109,x+side*.043,z+.084,.114,.170,.029],
    [y-.095,x+side*.043,z+.079,.132,.184,.032],
    [y-.004,x+side*.039,z+.035,.105,.172,.025],
    [y+.006,x+side*.039,z+.030,.090,.152,.021],
  ])
  s.box(leg,'steel',[x,y-.145,z+.169],[.116,.034,.031],.006,[-.44,0,0])
}

function hinge(s,{name,knee,side}) {
  const calf='BoneCalf'+name
  const [x,y,z]=knee
  const pin=(paint,a,b,r,n)=>s.tube(calf,paint,[x+side*a,y,z],[x+side*b,y,z],r,r,n)
  pin('joint',-.083,.083,.074,12)
  pin('steel',-.093,.093,.059,12)
  pin('brass',-.098,.098,.036,10)
  pin('bolt',.098,.104,.023,8)
  pin('brass',.104,.106,.016,8)
  // Forward-projecting knee shield with a dark floating backing. Both
  // follow the lower leg so the thigh can swing clear of the upper edge.
  s.box(calf,'rubber',[x,y,z+.062],[.144,.136,.065],.014,[.24,0,0])
  s.loft(calf,'light',[
    [y-.056,x,z+.076,.096,.044,.011],
    [y-.045,x,z+.080,.117,.058,.013],
    [y+.042,x,z+.102,.124,.061,.014],
    [y+.061,x,z+.093,.105,.039,.010],
  ])
  for (const dx of [-.040,.040]) {
    s.tube(calf,'bolt',[x+dx,y+.027,z+.124],[x+dx,y+.027,z+.131],.005,.005,6)
  }
}

function shin(s,{side,name,knee,ankle}) {
  const calf='BoneCalf'+name
  const [ax,ay,az]=ankle
  const x=ax+side*.010
  // Recessed bellows and a wide, flared greave leave the hinge legible
  // from the battlefield camera without making the ankle a thin rod.
  s.tube(calf,'joint',ankle,knee,.081,.075,10)
  s.box(calf,'steel',[x,ay+.047,az+.055],[.143,.041,.117],.010,[.43,0,0])
  s.loft(calf,'steel',[
    [ay+.053,x,az+.019,.173,.179,.039],
    [ay+.072,x,az+.029,.207,.212,.045],
    [ay+.160,x,az+.080,.194,.207,.039],
    [ay+.185,x,az+.095,.164,.176,.037],
  ])
  s.loft(calf,'plate',[
    [ay+.059,x,az+.031,.193,.203,.040],
    [ay+.071,x,az+.034,.224,.223,.044],
    [ay+.125,x,az+.061,.232,.236,.048],
    [ay+.171,x,az+.082,.214,.224,.043],
    [ay+.181,x,az+.084,.185,.195,.039],
  ])
  s.loft(calf,'light',[
    [ay+.080,x,az+.134,.120,.046,.011],
    [ay+.089,x,az+.138,.144,.057,.014],
    [ay+.150,x,az+.164,.143,.061,.014],
    [ay+.157,x,az+.165,.129,.041,.010],
  ])

  // The exposed ram runs down the OUTSIDE of the boot. The lower pivot
  // is centred on the ankle axis; its bearing turns with the foot.
  const onRam=t=>[ax+side*(.106+.010*t),ay+.113*t,az+.036*t]
  s.tube(calf,'edge',onRam(0),onRam(.86),.019,.019,10)
  s.tube(calf,'joint',onRam(.71),onRam(1),.030,.032,10)
  s.tube(calf,'brass',onRam(.65),onRam(.73),.026,.026,10)
  s.tube(calf,'steel',onRam(0),onRam(.23),.029,.029,10)
  s.tube('BoneFoot'+name,'bolt',[ax+side*.073,ay,az],[ax+side*.132,ay,az],.025,.023,10)
}

function boot(s,{side,name,ankle,toeZ}) {
  const foot='BoneFoot'+name, toe='BoneToe'+name
  const [ax,ay,az]=ankle
  const x=ax+side*.011
  const heelZ=az-.121
  const frontZ=toeZ+.117
  // Cut the outsole into two pieces at the toe hinge. A small overlap
  // covers the gap during toe-off. Tread blocks reach the y=0 contact.
  for (const [bone,back,front,cut] of [
    [foot,heelZ,toeZ+.006,.026],
    [toe,toeZ-.009,frontZ,.031],
  ]) {
    const mid=(back+front)*.5, depth=front-back
    s.loft(bone,'rubber',[
      [.004,x,mid,.218,depth-.006,cut],
      [.031,x,mid,.228,depth,cut],
      [.043,x,mid,.220,depth-.005,cut],
    ])
    const count=bone===foot ? 4 : 2
    const pitch=(depth-2*cut)/count
    for (const edge of [-1,1]) {
      for (let k=0;k<count;k++) {
        s.box(bone,'joint',[x+edge*.101,.013,back+cut+(k+.5)*pitch],[.029,.026,pitch*.69],0)
      }
    }
    const end=bone===toe ? front-.009 : back+.009
    for (const dx of [-.055,0,.055]) {
      s.box(bone,'joint',[x+dx,.0125,end],[.038,.025,.025],0)
    }
  }
  // Recessed ankle, armoured heel, then the broad sloping instep. The
  // opening around the piston is carried by the rearward heel block.
  s.ball(foot,'joint',[ax,ay,az],[.091,.068,.089],10)
  s.loft(foot,'plate',[
    [.040,x,az+.011,.210,.255,.029],
    [.069,x,az+.009,.210,.250,.030],
    [.087,x,az+.009,.184,.225,.025],
  ])
  s.box(foot,'plate',[x,.094,az-.081],[.184,.073,.073],.013,[.18,0,0])
  s.loft(foot,'plate',[
    [.041,x,az+.107,.209,.171,.027],
    [.068,x,az+.109,.206,.165,.025],
    [.130,x,az+.109,.182,.112,.022],
    [.145,x,az+.106,.152,.089,.020],
  ])
  s.box(foot,'steel',[x,.148,az+.087],[.118,.033,.086],.009)
  s.loft(toe,'light',[
    [.041,x,toeZ+.048,.211,.130,.028],
    [.055,x,toeZ+.049,.211,.130,.028],
    [.090,x,toeZ+.040,.201,.114,.026],
    [.122,x,toeZ+.018,.155,.078,.020],
  ])
  s.box(toe,'slot',[x,.061,frontZ-.009],[.127,.034,.012],.004,[-.41,0,0])
  s.box(toe,'steel',[x,.059,frontZ-.006],[.114,.026,.013],.004,[-.41,0,0])
  for (const edge of [-1,1]) {
    const pinX=x+edge*.099
    s.tube(toe,'brass',[pinX-edge*.004,.069,toeZ+.038],
      [pinX+edge*.007,.069,toeZ+.038],.011,.010,8)
  }
}

export function legs(s) {
  for (const anchors of pivots) {
    thigh(s,anchors)
    hinge(s,anchors)
    shin(s,anchors)
    boot(s,anchors)
  }
}
