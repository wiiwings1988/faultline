// 04A field mesh. Each piece is authored at the socket or bind axis that
// actually carries it in the idle, walking, aiming and casualty poses.
import * as T from 'three'
import {arms,legs,guide,beam} from './body-layout.mjs'

const chest='BoneBack02',belt='BoneWaist',instrument='Guide'
const sides=[-1,1]
const V=(...p)=>new T.Vector3(...p)
const yAxis=V(0,1,0)

// Work from A toward B in local +Y. Preserve the section bevel and the
// seam down the front of the greave/forearm even on a sloped axis.
function between(s,A,B,build){
  const axis=V(...B).sub(V(...A)),length=axis.length()
  const q=new T.Quaternion().setFromUnitVectors(yAxis,axis.normalize())
  const angles=new T.Euler().setFromQuaternion(q)
  s.local(A,[angles.x,angles.y,angles.z],()=>build(length))
}
function glass(s,b,geo,shade){
  const rgb=[]
  for(let i=0;i<geo.attributes.position.count;i++)rgb.push(...shade(geo.attributes.position,i))
  geo.setAttribute('tint',new T.Float32BufferAttribute(rgb,3))
  s.add(b,'glass',geo)
}
// Uncapped metal bezels around a separate, slightly recessed lens. +Z
// points towards the target. The solid housing behind it closes the cup.
function optic(s,b,p,r,color,segments=10){
  s.local(p,[0,0,0],()=>{
    const bevel=new T.LatheGeometry([[1,-.56],[1,-.05],[.86,.015],[.74,-.04],[.72,-.17]].map(
      ([radius,z])=>new T.Vector2(r*radius,r*z)),segments)
    bevel.rotateX(Math.PI/2)
    s.add(b,'steel',bevel)
    const lens=new T.CircleGeometry(.76*r,segments).translate(0,0,-.11*r)
    glass(s,b,lens,(a,i)=>{
      const l=Math.min(1,Math.max(0,.6+.75*(a.getY(i)-a.getX(i)*.35)/r))
      return color.map(c=>c*(.28+l))
    })
  })
}

function helmet(s){
  const b='SightHelmet'
  s.tube(chest,'rubber',[0,.907,.009],[0,1.029,.018],.107,.085,12)
  s.tube(chest,'joint',[0,.955,.009],[0,.989,.013],.116,.109,12)
  // Brow seam and smoked recess wrap around the temples. A loose
  // four-lens rack sits above the independently readable amber strip.
  s.loft(b,'joint',[
    [.979,0,.026,.133,.159,.047],
    [1.010,0,.027,.174,.209,.044],
    [1.069,0,.027,.214,.233,.050],
    [1.124,0,.021,.217,.237,.052],
    [1.160,0,.019,.201,.205,.047],
  ])
  s.loft(b,'light',[
    [1.106,0,.023,.224,.251,.054],
    [1.124,0,.020,.225,.256,.055],
    [1.164,0,.018,.218,.242,.058],
    [1.201,0,.008,.178,.190,.050],
    [1.215,0,.009,.138,.141,.042],
  ])
  s.loft(b,'steel',[
    [1.172,0,.020,.072,.226,.011],
    [1.209,0,.010,.066,.181,.011],
    [1.220,0,.007,.063,.145,.012],
  ])
  s.loft(b,'plate',[
    [.988,0,.082,.112,.133,.028],
    [1.027,0,.066,.174,.189,.044],
    [1.062,0,.046,.209,.200,.045],
    [1.069,0,.045,.204,.187,.047],
  ])
  s.box(b,'joint',[0,1.017,.153],[.073,.048,.030],.009,[-.18,0,0])
  for(const y of [1.009,1.022])s.box(b,'slot',[0,y,.170],[.043,.006,.006],0)
  s.loft(b,'smoke',[
    [1.051,0,.080,.144,.123,.037],
    [1.070,0,.077,.194,.138,.040],
    [1.109,0,.076,.209,.138,.041],
  ])
  // The horizontally tapered visor is a two-row folded strip. A hot
  // amber centre and darker outer edges survive the tactical mip level.
  const coords=[],idx=[]
  const profile=[[-.092,.123,.013],[-.060,.151,.010],[0,.154,0],[.060,.151,.010],[.092,.123,.013]]
  for(const [i,[x,z,rise]] of profile.entries()){
    const j=i*2
    coords.push(x,1.067+rise,z,x,1.104-.35*rise,z-.002)
    if(i>0)idx.push(j-2,j,j-1,j,j+1,j-1)
  }
  const visor=new T.BufferGeometry().setIndex(idx)
  visor.setAttribute('position',new T.Float32BufferAttribute(coords,3))
  visor.computeVertexNormals()
  glass(s,b,visor,(attr,i)=>{
    const l=1-Math.abs(attr.getX(i))/.106
    return [.65+.35*l,.165+.49*l,i%2?.033:.067*l]
  })
  for(const d of sides){
    const pod=(finish,x0,x1,r)=>s.tube(b,finish,[d*x0,1.084,.022],[d*x1,1.084,.022],r,r,10)
    pod('slot',.091,.112,.061)
    pod('plate',.111,.129,.055)
    pod('steel',.128,.136,.036)
    s.box(b,'bolt',[d*.084,1.046,.108],[.032,.036,.032],0,[0,d*.58,0])
  }
  s.box(b,'joint',[0,1.162,.149],[.115,.092,.061],.013,[-.16,0,0])
  for(const d of sides)for(const j of [0,1]){
    optic(s,b,[d*.026,1.141+j*.042,.190-j*.006],.021,
      j===1||d===-1?[.64,.174,.014]:[.044,.07,.090],8)
  }
}

function torso(s){
  // Flexible abdominal rings cover the separation of back and pelvic
  // anchors while the legs run. Narrow ribs expose both elbow channels.
  const b='BoneBack01'
  s.loft(b,'rubber',[
    [.522,0,0,.273,.190,.049],[.593,0,.003,.28,.195,.057],
    [.699,0,.015,.315,.228,.062],[.807,0,.014,.355,.248,.058]
  ])
  for(let i=0;i<4;i++){
    const y=.601+.038*i,w=.293+.018*i,d=.216+.012*i
    s.loft(b,'joint',[
      [y,0,.010,w-.014,d-.011,.044],[y+.012,0,.012,w,d,.052],
      [y+.030,0,.013,w,d,.052],[y+.034,0,.010,w-.012,d-.018,.044],
    ])
  }
  s.box(b,'rubber',[0,.684,.137],[.033,.154,.027],.007,[-.123,0,0])
  for(const d of sides){
    s.box(b,'joint',[d*.085,.705,.129],[.024,.151,.018],0,[-.178,0,-d*.163])
  }
  s.loft(chest,'joint',[
    [.702,0,.012,.287,.216,.063],[.789,0,.013,.384,.277,.074],
    [.890,0,.009,.431,.265,.070],[.95,0,.007,.358,.229,.042],
  ])
  // Behind the shoulder pins is a flat docking face under the pack crossbar.
  s.box(chest,'steel',[0,.866,-.105],[.341,.169,.050],.018)
  s.loft(chest,'plate',[
    [.742,0,.075,.315,.172,.038],[.783,0,.055,.396,.225,.061],
    [.848,0,.048,.422,.262,.053],[.890,0,.041,.409,.262,.059],
    [.936,0,.028,.342,.233,.051],
  ])
  s.box(chest,'steel',[0,.908,.150],[.112,.058,.048],.010,[-.4,0,0])
  s.box(chest,'light',[0,.925,.155],[.087,.037,.043],.006,[-.38,0,0])
  s.box(chest,'joint',[0,.873,.174],[.095,.030,.021],.006)
  s.box(chest,'steel',[0,.797,.159],[.213,.033,.040],.010,[.05,0,0])
  for(const d of sides){
    s.box(chest,'light',[d*.121,.894,.066],[.067,.142,.166],.021,[-.26,0,-d*.236])
    s.box(chest,'joint',[d*.141,.933,.124],[.053,.071,.051],.009,[-.36,0,-d*.236])
    s.box(chest,'bolt',[d*.147,.938,.149],[.031,.026,.012],0,[-.32,0,-d*.23])
    for(const y of [.811,.834]){
      s.box(chest,'stripe',[d*.151,y,.161],[.063,.012,.014],0,[0,d*.58,d*.39])
    }
    s.box(chest,'plate',[d*.169,.791,.096],[.048,.096,.116],.018,[.04,d*.3,-d*.44])
  }
  s.crest(chest,[0,.844,.182],.00148)
}

function girdle(s){
  s.loft(belt,'rubber',[
    [.464,0,0,.180,.141,.049],[.5,0,0,.293,.19,.047],
    [.578,0,.01,.304,.218,.057],
  ])
  s.loft(belt,'joint',[
    [.552,0,.002,.320,.226,.049],[.566,0,.002,.357,.254,.057],
    [.606,0,.002,.349,.249,.056],[.615,0,.002,.314,.218,.047],
  ])
  s.box(belt,'steel',[0,.58,.130],[.102,.058,.023],.008)
  s.box(belt,'joint',[0,.58,.144],[.067,.033,.013],0)
  s.loft(belt,'slot',[
    [.443,0,.085,.080,.081,.025],[.500,0,.073,.139,.116,.030],
    [.550,0,.075,.153,.114,.030],
  ])
  for(const d of sides){
    s.box(belt,'mirror',[d*.165,.563,.004],[.107,.100,.172],.018,[0,d*.125,d*.203])
    s.box(belt,'steel',[d*.169,.572,.084],[.074,.075,.039],.012,[0,d*.125,d*.203])
    s.box(belt,'bolt',[d*.17,.574,.099],[.026,.017,.027],0)
  }
}

function thigh(s,{side:d,id,hip,knee}){
  const b='BoneLeg'+id
  between(s,knee,hip,L=>{
    s.loft(b,'rubber',[
      [-.022,0,0,.118,.123,.034],[.034,0,0,.140,.133,.042],
      [.119,0,-.008,.157,.166,.060],[L,0,0,.161,.146,.053]
    ])
    s.loft(b,'plate',[
      [.037,0,.018,.131,.120,.039],[.061,0,.014,.151,.147,.040],
      [.160,0,.009,.179,.175,.045],[L-.046,0,.006,.180,.179,.038],
      [L-.030,0,0,.155,.159,.037],
    ])
    s.loft(b,'light',[
      [.039,0,.026,.131,.129,.040],[.048,0,.020,.146,.143,.044],
      [.072,0,.024,.153,.145,.044]
    ])
    // 04A has black spare tools clipped to either outer thigh.
    s.box(b,'slot',[d*.095,.151,-.020],[.040,.145,.135],.010)
    for(const z of [-.050,.010]){
      s.box(b,'joint',[d*.124,.145,z],[.048,.136,.057],.009)
      s.box(b,'steel',[d*.149,.176,z],[.009,.031,.045],0)
    }
    s.box(b,'stripe',[d*.147,.141,.011],[.009,.011,.039],0)
  })
}

function greave(s,{side:d,id,knee,ankle}){
  const b='BoneCalf'+id,[x,y,z]=knee
  between(s,ankle,knee,L=>{
    s.loft(b,'joint',[
      [-.015,0,0,.116,.118,.039],[.115,0,-.013,.108,.118,.034],
      [L-.046,0,-.006,.139,.132,.042],[L,0,0,.110,.111,.037],
    ])
    s.loft(b,'mirror',[
      [-.017,0,.029,.143,.157,.029],[.005,0,.025,.160,.173,.030],
      [.073,0,.025,.133,.152,.036],[.167,0,.012,.170,.194,.047],
      [.211,0,.013,.171,.204,.043],[.225,0,.019,.148,.181,.043],
    ])
    s.loft(b,'light',[
      [.172,0,.021,.173,.188,.046],[.210,0,.015,.177,.203,.042],
      [.222,0,.012,.156,.184,.043],
    ])
    s.box(b,'plate',[0,.112,.096],[.083,.143,.044],.013,[.08,0,0])
    for(const y of [.124,.151]){
      s.box(b,'stripe',[d*.044,y,.121],[.066,.014,.008],0,[0,d*.33,-d*.51])
    }
    s.box(b,'steel',[d*.076,.113,.023],[.024,.118,.035],.007)
    s.box(b,'rubber',[0,.131,-.060],[.086,.105,.038],.009)
    for(const y of [.11,.136,.162])s.box(b,'bolt',[0,y,-.082],[.077,.011,.015],0)
  })
  for(const [mat,u,v,r] of [['slot',-.070,.077,.061],['steel',.069,.09,.039],['bolt',.086,.094,.024]]){
    s.tube(b,mat,[x+d*u,y,z],[x+d*v,y,z],r,r,10)
  }
  // Distinct faceted team kneepad floats over the transverse pivot.
  s.loft(b,'steel',[
    [y-.096,x,z+.035,.105,.093,.021],[y-.019,x,z+.057,.156,.122,.032],
    [y+.048,x,z+.057,.143,.108,.026],
  ])
  s.loft(b,'team',[
    [y-.080,x,z+.073,.095,.064,.018],[y-.024,x,z+.083,.144,.091,.031],
    [y+.024,x,z+.079,.135,.087,.024],[y+.058,x,z+.056,.088,.057,.021],
  ])
}

function boot(s,{side:d,id,ankle,toeZ}){
  const b='BoneFoot'+id,t='BoneToe'+id,[x,y,z]=ankle
  const front=toeZ-.024,back=z-.119,mid=(back+front)/2,depth=front-back
  s.loft(b,'slot',[
    [0,x,mid,.169,depth-.012,.027],[.012,x,mid,.180,depth,.026],
    [.028,x,mid,.177,depth,.029],
  ])
  s.loft(b,'steel',[
    [.025,x,mid,.173,depth-.005,.026],[.068,x,mid,.170,depth-.011,.020],
    [.107,x,mid-.013,.137,depth-.050,.023],[.136,x,z-.022,.118,.112,.037],
  ])
  s.box(b,'plate',[x,.073,back+.010],[.162,.077,.054],.012)
  s.box(b,'joint',[x,.094,z+.052],[.133,.074,.115],.011,[.44,0,0])
  for(let i=0;i<2;i++)s.box(b,'edge',[x,.132-i*.022,z+.045+i*.047],[.129,.018,.044],.004,[.48,0,0])
  s.tube(b,'joint',[x-.077,y,z],[x+.077,y,z],.042,.042,9)
  s.tube(b,'steel',[x+.073*d,y,z],[x+.087*d,y,z],.033,.031,9)
  const tip=toeZ+.032
  s.loft(t,'slot',[
    [0,x,tip,.167,.096,.017],[.011,x,tip,.18,.116,.021],
    [.025,x,tip,.18,.112,.023],
  ])
  s.loft(t,'steel',[
    [.022,x,tip,.174,.107,.023],[.058,x,tip,.172,.104,.022],
    [.082,x,tip-.008,.144,.084,.021],
  ])
  s.box(t,'plate',[x,.073,tip],[.151,.026,.057],.008,[.10,0,0])
  for(const dx of [-.049,0,.049])s.box(t,'bolt',[x+dx,.014,tip+.059],[.018,.019,.006],0)
}

function shoulderArmor(s,d){
  const x=d*.292
  // Blue cap recedes to the inner anchor. The horizontal shoulder lip
  // remains mechanically separate from the arm and the launcher hinge.
  s.loft(chest,'rubber',[
    [.844,x,.013,.151,.156,.041],[.882,x,.010,.185,.214,.053],
    [.929,x,.010,.155,.190,.047],
  ])
  s.loft(chest,'wing',[
    [.874,x,.012,.179,.205,.053],[.891,x,.011,.196,.223,.048],
    [.928,x-d*.010,.011,.174,.216,.043],[.957,x-d*.026,.011,.144,.181,.041],
  ])
  s.loft(chest,'team',[
    [.920,x,.011,.194,.221,.048],[.952,x-d*.012,.010,.157,.213,.041],
    [.986,x-d*.029,.008,.118,.172,.038],[.998,x-d*.037,.007,.096,.122,.024],
  ])
  s.box(chest,'navy',[x-d*.066,.979,.01],[.016,.036,.145],.005,[0,0,d*.08])
  s.crest(chest,[x-d*.015,.954,.119],.00163,[-.39,0,d*.02])
}

// 04A compatible receiver bank. These mechanical tabs belong only to the
// unmodified suit. At conversion the contiguous shoulder lip is exposed.
export function receivers(s){
  for(const d of sides){
    const x=d*.290
    s.box(chest,'joint',[x,.906,.123],[.099,.032,.021],.005)
    s.box(chest,'liquid',[x,.913,.129],[.072,.020,.019],.004)
    for(const u of [-.041,.041])
      s.box(chest,'brass',[x+u,.911,.134],[.012,.025,.013],0)
  }
}

function sleeve(s,{side:d,id,shoulder,elbow,wrist}){
  const upper='BoneArm'+id,fore='BoneForeArm'+id
  between(s,elbow,shoulder,L=>{
    s.tube(upper,'rubber',[0,0,0],[0,L,0],.060,.078,10)
    s.loft(upper,'plate',[
      [.037,0,.003,.103,.121,.032],[.053,0,.003,.122,.143,.035],
      [L-.067,0,.002,.134,.158,.040],[L-.043,0,.002,.114,.135,.039],
    ])
    s.box(upper,'steel',[d*.059,.126,.001],[.021,.119,.079],.009)
    s.box(upper,'edge',[d*.072,.122,.007],[.012,.096,.055],.005)
    s.box(upper,'bolt',[d*.079,.089,.013],[.006,.013,.019],0)
    s.box(upper,'joint',[0,.158,.081],[.062,.018,.010],0)
  })
  const [x,y,z]=elbow
  for(const [m,start,end,r] of [['joint',-.062,.072,.069],['edge',.068,.080,.046],['bolt',.079,.086,.034]])
    s.tube(fore,m,[x+d*start,y,z],[x+d*end,y,z],r,r,10)
  between(s,wrist,elbow,L=>{
    s.tube(fore,'rubber',[0,0,0],[0,L,0],.050,.054,10)
    s.loft(fore,'plate',[
      [.034,0,0,.109,.107,.031],[.043,0,0,.124,.123,.033],
      [.135,0,0,.157,.147,.040],[.168,0,0,.151,.139,.039],
      [.190,0,0,.130,.118,.035],
    ])
    s.loft(fore,'light',[
      [.029,0,0,.105,.103,.030],[.037,0,0,.129,.128,.035],[.070,0,0,.136,.133,.036],
    ])
    s.tube(fore,'steel',[0,.016,0],[0,.032,0],.061,.062,9)
    s.box(fore,'steel',[d*.073,.134,.001],[.018,.077,.049],.005)
    s.box(fore,'bolt',[d*.084,.132,.001],[.006,.016,.022],0)
  })
}

function binoculars(s){
  const b=instrument
  s.local(guide,[0,0,0],()=>{
    s.box(b,'joint',[0,0,0],[.249,.106,.123],.017)
    s.box(b,'slot',[0,0,.048],[.223,.092,.036],.008)
    for(const d of sides){
      const x=d*.055
      s.tube(b,'bolt',[x,0,.041],[x,0,.078],.053,.051,12)
      optic(s,b,[x,0,.087],.044,[.172,.105,.238],12)
      s.tube(b,'rubber',[x,0,-.050],[x,0,-.078],.034,.039,9)
    }
    s.box(b,'steel',[0,.053,.011],[.069,.044,.136],.009)
    s.tube(b,'joint',[0,.057,.058],[0,.057,.091],.029,.028,10)
    const laser=V(...beam).sub(V(...guide))
    optic(s,b,[laser.x,laser.y,laser.z],.023,[.78,.016,.008],10)
    s.box(b,'bolt',[0,-.036,.069],[.020,.021,.008],0)
  })
  for(const {side:d,grip,id} of arms){
    const hand='Glove'+id
    s.local(grip,[0,0,0],()=>{
      s.box(b,'steel',[0,0,0],[.043,.093,.075],.007)
      s.box(hand,'rubber',[d*.030,-.007,-.023],[.073,.110,.103],.023)
      s.box(hand,'joint',[d*.061,-.005,-.014],[.019,.079,.069],.007)
      // Four fingers curl from the outboard gauntlet to the knurled face.
      for(let n=0;n<4;n++){
        const y=.029-n*.023,z=.035-.0015*n
        s.box(hand,'joint',[d*.029,y,z],[.067-.004*n,.022,.044],.005,[0,d*.15,-d*.02])
        s.box(hand,'steel',[d*.039,y,z+.022],[.024,.014,.008],0,[0,d*.15,0])
      }
      // Thumb closes on top of the handpiece behind the forward optics.
      s.box(hand,'rubber',[d*.002,.045,-.019],[.074,.038,.043],.009,[.18,d*.16,-d*.31])
      s.box(hand,'bolt',[-d*.006,.066,-.015],[.034,.011,.029],0,[0,d*.16,-d*.31])
    })
  }
}

export function body(s){
  helmet(s)
  torso(s)
  girdle(s)
  for(const mount of legs){
    thigh(s,mount)
    greave(s,mount)
    boot(s,mount)
  }
  for(const arm of arms){
    shoulderArmor(s,arm.side)
    sleeve(s,arm)
  }
  binoculars(s)
}
