import * as T from 'three'
import {box,group,loft,mesh,rod} from '../../../firebat/07/model/geo.mjs'

// Profiles are drawn in metres. On the rifle the drawing plane is (forward,
// up) with thickness along X. On the shield it is the frontal (X,Y) plane.
const rect=(x,y,w,h)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]]
function path(points,clockwise){
  const v=points.map(([x,y])=>new T.Vector2(x,y))
  return T.ShapeUtils.isClockWise(v)===clockwise?v:v.reverse()
}
function plate(p,mat,outline,z,depth,bevel=0,holes=[]){
  const shape=new T.Shape(path(outline,true))
  shape.holes=holes.map(points=>new T.Path(path(points,false)))
  const g=new T.ExtrudeGeometry(shape,{
    depth:depth-2*bevel,bevelEnabled:bevel>0,bevelSegments:1,
    bevelThickness:bevel,bevelSize:bevel,curveSegments:1,steps:1
  })
  g.translate(0,0,z+bevel)
  g.setIndex(Array.from({length:g.attributes.position.count},(_,i)=>i))
  return mesh(p,g,mat)
}
function side(p,mat,profile,x,width,b=0,holes=[]){
  const part=plate(p,mat,profile,-x-width/2,width,b,holes)
  part.geometry.rotateY(-Math.PI/2)
  return part
}
function pin(p,m,high,x,y,z,r){
  rod(p,m.steel,[x,y,z-.004],[x,y,z+.006],r,high?10:6,r*.82)
  if(high)rod(p,m.iron,[x,y,z+.003],[x,y,z+.0068],r*.54,6)
}

// The shield is carried by the forearm, independent of both hands on the gun.
// A single milled opening passes through the whole cast rim above the stripe.
export function shield(parent,m,high){
  const contour=[
    [-.216,-.143],[-.205,.091],[-.133,.136],[-.057,.158],
    [.022,.296],[.158,.296],[.217,.223],[.217,.016],
    [.171,-.168],[.062,-.294],[-.114,-.294]
  ]
  const slot=[[-.007,.192],[.04,.247],[.138,.247],[.171,.211],[.171,.185],[.003,.172]]
  plate(parent,m.ivory,contour,-.038,.072,.011,[slot])
  // Two integral kicker blocks project beyond the armoured forearm. They
  // catch the rim light even when most of the shield is hidden in profile.
  for(const y of [.037,-.112]){
    plate(parent,m.ivory,[[-.235,y-.034],[-.226,y+.021],[-.186,y+.058],
      [-.162,y+.043],[-.181,y-.021]],-.066,.107,high?.006:0)
    if(high)pin(parent,m,true,-.201,y+.014,.041,.008)
  }
  // A return flange inside the aperture leaves the centre open. Keep all
  // paint clear of the sloping sill so the upper edge reads at grazing angles.
  if(high){
    const gasket=slot.map(([x,y])=>[.085+(x-.085)*.93,.209+(y-.209)*.87])
    plate(parent,m.iron,slot,-.028,.059,.0015,[gasket])
    const crown=[[-.051,.162],[.025,.289],[.155,.289],[.207,.22],[.207,.158],[.005,.145]]
    plate(parent,m.ivory,crown,.029,.019,.004,[slot])
  }
  plate(parent,m.team,[
    [-.2,-.125],[-.196,.019],[-.09,.129],[.207,.149],
    [.214,.047],[-.061,.013]
  ],.033,.01,high?.0015:0)
  plate(parent,m.ivory,[
    [-.184,-.137],[-.078,.01],[.199,.041],[.17,-.072],
    [.003,-.091],[-.102,-.26],[-.124,-.239]
  ],.031,.025,.007)
  plate(parent,m.steel,[
    [-.132,-.284],[-.009,-.103],[.186,-.084],[.161,-.17],
    [.052,-.284]
  ],.029,.027,high?.006:0)
  plate(parent,m.iron,[
    [-.106,-.273],[.001,-.119],[.16,-.103],[.147,-.16],[.048,-.273]
  ],.053,.015,high?.004:0)
  for(const [x,y,z] of [[-.133,.101,.034],[-.064,-.02,.056],[.012,-.149,.068],[.12,-.134,.068]]){
    pin(parent,m,high,x,y,z,.014)
  }
  // Clamp, rubber stand-off and two attachment lugs seen from behind.
  plate(parent,m.iron,[[-.177,-.117],[-.128,.063],[.085,.114],[.148,-.086],[.049,-.2],[-.121,-.2]],-.053,.022,high?.006:0)
  box(parent,m.rubber,[0,-.054,-.077],[.19,.179,.071],0)
  for(const s of [-1,1])box(parent,m.steel,[s*.102,-.054,-.084],[.03,.216,.076],0)
  if(!high)return
  for(const [x,y,z] of [[-.05,.147,.034],[.012,.244,.048],[.19,.217,.048],
    [.162,.016,.056],[-.152,-.146,.056],[-.004,-.073,.056],[.151,-.059,.056]]){
    pin(parent,m,true,x,y,z,.007)
  }
  for(const s of [-1,1]){
    for(const y of [-.139,.032])rod(parent,m.iron,[s*.102,y,-.118],[s*.102,y,-.129],.009,6)
  }
  plate(parent,m.iron,[[.217,.212],[.223,.177],[.223,-.003],[.211,.038],[.21,.169]],-.052,.078,.003)
  plate(parent,m.steel,[[.193,-.066],[.179,-.168],[.114,-.24],[.15,-.179]],-.054,.082,.003)

}

function receiver(p,m,high){
  // Stepped armoured stock, telescoping slide and exposed charging shoe.
  side(p,m.iron,[[-.322,.092],[-.315,.208],[-.062,.205],[.035,.15],[.032,.084],[-.08,.084],[-.126,.113],[-.231,.109],[-.264,.047],[-.315,.047]],0,.126,.008)
  side(p,m.steel,[[-.304,.17],[-.292,.221],[-.095,.221],[-.083,.17]],0,.134,high?.005:0)
  box(p,m.rubber,[0,.128,-.32],[.139,.183,.022],0)
  side(p,m.iron,[[-.091,.076],[-.068,.179],[.191,.188],[.236,.212],[.352,.213],[.389,.136],[.338,.012],[.081,.012],[.05,.064]],0,.156,.006)
  side(p,m.rubber,[[-.044,-.139],[-.017,.081],[.046,.078],[.016,-.142]],0,.075)
  side(p,m.steel,[[.024,-.057],[.1,-.037],[.126,.045],[.113,.048],[.09,-.023],[.026,-.044]],0,.036)
  side(p,m.iron,[[-.014,.178],[-.003,.233],[.173,.233],[.201,.215],[.195,.187]],0,.113,.006)
  rod(p,m.rubber,[0,.198,-.108],[0,.198,.026],.037,high?16:8)
  for(const s of [-1,1]){
    side(p,m.steel,[[-.142,.112],[-.123,.158],[.185,.158],[.211,.087],[-.076,.087]],s*.078,.019,high?.003:0)
    side(p,m.iron,rect(.035,.105,.159,.037),s*.087,.007)
    side(p,m.iron,[[.079,.087],[.092,.159],[.152,.159],[.144,.087]],s*.089,.024,high?.003:0)
    side(p,m.rubber,rect(.04,.194,.136,.022),s*.057,.006)
    if(high){
      for(const z of [-.266,-.177,-.092,-.023,.118,.179,.29]){
        const y=z<-.13?.183:z<.25?.122:.067
        const x=z<-.13?.067:z===.118?.101:z===.29?.079:.088
        rod(p,m.brass,[s*(x-.004),y,z],[s*(x+.002),y,z],.0055,6)
      }
      side(p,m.steel,rect(.054,.196,.064,.009),s*.061,.005)
      side(p,m.steel,[[.004,.185],[.016,.233],[.054,.233],[.046,.185]],s*.056,.012,.003)
      for(const z of [-.22,-.141]){
        side(p,m.iron,[[z,.118],[z+.006,.215],[z+.021,.215],[z+.018,.118]],s*.067,.011,.002)
      }
    }
  }
  // Box magazine with a lower bumper, inset sidewalls and two warning bars.
  side(p,m.iron,[[.084,-.211],[.123,.042],[.334,.042],[.308,-.213],[.286,-.236],[.108,-.231]],0,.146,.008)
  box(p,m.rubber,[0,-.226,.197],[.172,.032,.211],0)
  for(const s of [-1,1]){
    side(p,m.steel,[[.104,-.21],[.133,.009],[.313,.009],[.282,-.21]],s*.077,.012,high?.003:0)
    side(p,m.iron,[[.117,-.199],[.145,-.004],[.302,-.004],[.271,-.199]],s*.082,.011)
    for(const z of [.132,.181]){
      side(p,m.ochre,[[z,-.193],[z+.035,-.157],[z+.062,-.157],[z+.027,-.193]],s*.088,.004)
    }
    if(high){
      for(const z of [.174,.224,.274])side(p,m.rubber,[[z,-.01],[z-.017,-.146],[z-.011,-.146],[z+.006,-.01]],s*.087,.005)
      for(const [z,y] of [[.147,-.015],[.284,-.015],[.125,-.187],[.26,-.187]]){
        rod(p,m.brass,[s*.084,y,z],[s*.091,y,z],.0045,6)
      }
    }
  }
}

function shroud(p,m,high){
  // The long vent cover sits across the dark inner sleeve, not over the
  // solid side panels. The top slots and muzzle ports are real cut-throughs.
  box(p,m.rubber,[0,.104,.625],[.129,.19,.534],0)
  side(p,m.iron,[[.317,.047],[.33,.173],[.387,.194],[.838,.194],[.906,.168],[.906,.012],[.36,.012]],0,.125,.005)
  const top=rect(.328,-.074,.556,.148)
  const vents=Array.from({length:8},(_,i)=>{
    const x=.35+i*.066
    return [[x,-.045],[x+.041,-.045],[x+.049,.045],[x+.008,.045]]
  })
  const rail=plate(p,m.steel,top,.195,.022,high?.002:0,vents)
  rail.geometry.rotateY(-Math.PI/2).rotateZ(-Math.PI/2)
  for(const s of [-1,1]){
    const cuts=[[[.386,.105],[.4,.147],[.667,.147],[.671,.113],[.657,.098],[.397,.098]]]
    for(let i=0;i<5;i++){
      const z=.707+i*.031
      cuts.push([[z,.078],[z+.017,.078],[z+.027,.144],[z+.01,.144]])
    }
    side(p,m.iron,[[.303,.041],[.322,.186],[.856,.186],[.91,.15],[.91,.046],[.839,.013],[.386,.013]],s*.079,.032,high?.003:0,cuts)
    side(p,m.brass,[[.39,.102],[.403,.144],[.667,.144],[.668,.105]],s*.069,.012)
    side(p,m.lamp,[[.406,.114],[.412,.132],[.655,.132],[.649,.114]],s*.076,.008)
    side(p,m.steel,[[.249,.161],[.26,.196],[.658,.196],[.687,.163]],s*.078,.038,high?.003:0)
    side(p,m.steel,rect(.325,.026,.447,.034),s*.093,.02,high?.002:0)
    side(p,m.iron,[[.268,.145],[.281,.199],[.332,.199],[.336,.145]],s*.092,.018,high?.003:0)
    if(high){
      for(const z of [.352,.438,.59,.75,.851]){
        for(const y of [.044,.168]){
          const x=y<.05&&z<.8?.103:.097
          rod(p,m.brass,[s*(x-.006),y,z],[s*(x+.002),y,z],.005,6)
        }
      }
      for(const z of [.471,.58,.678]){
        side(p,m.iron,rect(z,.16,.013,.042),s*.089,.023,.002)
      }
    }
  }
  side(p,m.steel,[[.857,.023],[.884,.183],[.924,.176],[.926,.023]],0,.196,high?.005:0)
}

// Ring-shaped muzzle with four open side ports. The barrel wall continues
// into the bore instead of closing it with a bright front cap.
function muzzle(p,m,high){
  const count=high?32:12,extension=.103
  const section=[[.045,.807],[.054,.833],[.054,.865],[.061,.873],[.061,.889],[.061,.939],[.061,.96],[.052,.97],[.041,.97],[.038,.962],[.038,.939],[.038,.889],[.038,.81]]
  const geometry=new T.LatheGeometry(section.map(a=>new T.Vector2(...a)),count)
  const index=[],step=section.length
  const quarter=count/4,start=high?2:1,end=high?6:2
  // Use separate vertices here. The bore's radial normals would otherwise
  // turn the flat cut faces glossy and round over the port in shadow.
  const walls=new T.BufferGeometry(),vertices=[],triangles=[],uv=[]
  function cut(...corners){
    const v=vertices.length/3,attr=geometry.attributes.position
    for(const id of corners)vertices.push(attr.getX(id),attr.getY(id),attr.getZ(id))
    triangles.push(v,v+1,v+2,v+2,v+3,v)
    uv.push(0,0,1,0,1,1,0,1)
  }
  for(let i=0;i<count;i++){
    const n=i%quarter
    for(let j=0;j<step-1;j++){
      if((j===4||j===10)&&n>=start&&n<end)continue
      const a=i*step+j,b=a+step
      index.push(a,b,a+1,b,b+1,a+1)
    }
    if(n>=start&&n<end){
      const a=i*step,b=a+step
      cut(a+4,b+4,b+11,a+11)
      cut(a+5,a+10,b+10,b+5)
    }
    if(n===start||n===end){
      const a=i*step,wall=[a+4,a+11,a+10,a+5]
      cut(...(n===start?wall:wall.reverse()))
    }
  }
  geometry.setIndex(index)
  walls.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  walls.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  walls.setIndex(triangles)
  walls.computeVertexNormals()
  walls.rotateX(Math.PI/2).translate(0,.1,extension)
  mesh(p,walls,m.iron)
  geometry.rotateX(Math.PI/2).translate(0,.1,extension)
  mesh(p,geometry,m.steel)
  rod(p,m.rubber,[0,.1,.853+extension],[0,.1,.885+extension],.048,count)
  // The band is hollow. Do not cap the bore or parent the effect socket
  // under it, as the sleeve is batched into the receiver during export.
  const band=high?[[.055,.82],[.066,.824],[.067,.836],[.065,.84],[.056,.842],
    [.056,.855],[.059,.856],[.059,.863],[.053,.866]]:[[.063,.822],[.063,.84],[.054,.844]]
  const collar=new T.LatheGeometry(band.map(([x,z])=>new T.Vector2(x,z)),high?28:10)
  mesh(p,collar.rotateX(Math.PI/2).translate(0,.1,extension),m.iron)
  const point=group(p,'Muzzle',0,.1,.97+extension)
  point.userData.fxDirection=[0,0,1]
}

function gloves(p,m,high){
  const n=high?12:6
  // Right gauntlet enters from -X. Each knuckle closes around the grip,
  // with the extended index finger a little higher at the trigger guard.
  side(p,m.rubber,[[-.079,-.099],[-.088,.041],[-.012,.068],[.034,.031],[.021,-.099]],-.064,.091,high?.011:0)
  side(p,m.ivory,[[-.096,-.086],[-.09,.036],[-.065,.057],[-.005,.052],[.005,-.083],[-.023,-.113],[-.07,-.111]],-.116,.048,.009)
  for(let i=0;i<4;i++){
    const y=.031-i*.043
    const z=i===0?.029:-i*.005
    const finger=loft(p,m.iron,[
      [-.045,.02,.017,-.078],[-.032,.026,.021,-.078],
      [-.001,.024,.021,-.074],[.032,.024,.02,-.067],
      [.057,.022,.018,-.047],[.065,.016,.015,-.024]
    ],n,2.6)
    finger.geometry.rotateX(Math.PI/2).translate(0,y,z)
    if(high){
      rod(p,m.rubber,[-.073,y,z+.007],[-.073,y,z+.013],.025,10)
      rod(p,m.steel,[-.073,y,z+.013],[-.073,y,z+.016],.024,10)
      side(p,m.iron,[[z+.016,y-.013],[z+.021,y+.013],[z+.037,y+.012],
        [z+.041,y-.01]],-.089,.013,.002)
    }
  }
  rod(p,m.iron,[-.052,.006,-.045],[.049,.025,-.029],.029,n)
  // Left palm under the barrel. Rounded armoured fingertips are visible
  // along the camera-side wall, even with the forearm shield fitted.
  side(p,m.rubber,[[.375,-.072],[.389,-.006],[.556,-.006],[.57,-.076],[.534,-.103],[.411,-.097]],.026,.16,high?.012:0)
  rod(p,m.iron,[.077,-.04,.42],[.094,.043,.4],.03,n)
  for(let i=0;i<4;i++){
    const z=.406+i*.047
    const height=[.036,.043,.039,.024][i]
    loft(p,m.iron,[
      [-.097,.021,.019,-.024,z],[-.08,.028,.022,-.055,z],
      [-.04,.028,.022,-.083,z],[-.001,.025,.022,-.097,z],
      [height-.008,.022,.021,-.105,z],[height,.014,.013,-.101,z]
    ],n,2.6)
    if(high){
      rod(p,m.steel,[-.095,-.014,z],[-.095,-.01,z],.026,10)
      rod(p,m.rubber,[-.096,-.01,z],[-.096,-.006,z],.026,10)
      side(p,m.steel,[[z-.012,.001],[z-.013,height-.01],[z-.007,height-.005],
        [z+.008,height-.005],[z+.013,height-.011],[z+.013,.001]],-.125,.008,.002)
    }
  }
  for(const y of [-.081,.024]){
    for(const z of high?[-.069,-.018]:[-.048]){
      rod(p,m.brass,[-.137,y,z],[-.146,y,z],.009,n)
      if(high)rod(p,m.iron,[-.144,y,z],[-.147,y,z],.004,6)
    }
  }
}

export function weapon(parent,m,high){
  receiver(parent,m,high)
  shroud(parent,m,high)
  muzzle(parent,m,high)
  gloves(parent,m,high)
}
