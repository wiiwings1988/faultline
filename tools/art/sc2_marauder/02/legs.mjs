// Wearable 02D. All dimensions use the suit's bind space (+Y up, +Z forward).
// Keep the two slightly different leg chains, including the forefoot hinge.
import {LatheGeometry,Vector2} from 'three'

const mounts=[
  {id:'R',side:-1,hip:[-.12374,.56570,-.00175],knee:[-.12505,.34980,.12179],
    ankle:[-.12349,.11658,-.00152],toeZ:.14129},
  {id:'L',side: 1,hip:[ .12586,.56570,-.00175],knee:[ .12605,.34914,.12063],
    ankle:[ .12625,.11647,-.00402],toeZ:.13882},
]

function harness(s){
  const w='BoneWaist',buckle='DickProtector'
  // One continuous padded belt tucked under the abdominal lamellae. The
  // flanking shells leave an open arch for the thigh to swing up under.
  s.loft(w,'rubber',[
    [.479,0,.005,.207,.178,.035],
    [.526,0,.009,.351,.224,.057],
    [.587,0,.009,.364,.242,.053],
    [.602,0,.009,.327,.217,.051],
  ])
  s.loft(w,'steel',[
    [.518,0,.014,.344,.229,.053],
    [.533,0,.014,.387,.249,.061],
    [.565,0,.012,.393,.244,.059],
  ])
  s.loft(buckle,'joint',[
    [.437,0,.133,.062,.089,.015],
    [.477,0,.141,.112,.110,.023],
    [.546,0,.137,.136,.097,.019],
  ])
  s.loft(buckle,'team',[
    [.467,0,.182,.077,.036,.008],
    [.483,0,.183,.107,.036,.009],
    [.534,0,.177,.129,.046,.011],
    [.546,0,.168,.110,.031,.008],
  ])
  s.box(buckle,'bolt',[0,.525,.201],[.046,.009,.004],0)
  for(const side of [-1,1]){
    s.box(w,'team',[side*.101,.550,.138],[.072,.036,.028],.007,[0,side*.15,0])
    s.box(w,'bolt',[side*.079,.516,.153],[.023,.054,.032],.006)
    s.box(w,'brass',[side*.079,.522,.170],[.012,.019,.006],0)
    s.loft(w,'mirror',[
      [.493,side*.195,.004,.115,.182,.039],
      [.514,side*.192,.007,.155,.239,.043],
      [.563,side*.188,.009,.156,.231,.044],
      [.587,side*.179,.009,.127,.199,.037],
    ])
    s.box(w,'navy',[side*.261,.538,-.005],[.030,.070,.098],.011)
    s.box(w,'steel',[side*.274,.543,.015],[.012,.029,.057],.005)
  }
}

function thigh(s,{id,side,hip,knee}){
  const leg='BoneLeg'+id
  const tilt=Math.atan2(hip[2]-knee[2],hip[1]-knee[1])
  s.local(hip,[tilt,0,0],()=>{
    // The wearer runs through the whole assembly. A pleated dark pressure
    // garment remains visible between the lateral rail and the front plate.
    const profile=[
      [.060,-.245],[.075,-.215],[.071,-.209],[.082,-.190],[.078,-.184],
      [.089,-.162],[.084,-.155],[.094,-.131],[.089,-.123],[.100,-.087],
      [.096,-.078],[.102,-.042],[.085,-.012],[.062,.009],
    ]
    s.add(leg,'rubber',new LatheGeometry(profile.map(([r,h])=>new Vector2(r,h)),10))
    s.box(leg,'joint',[side*.094,-.122,.005],[.052,.197,.090],.014)
    s.box(leg,'steel',[side*.113,-.129,.006],[.033,.138,.061],.009)
    s.box(leg,'edge',[side*.13,-.132,.013],[.006,.100,.020],0)
    s.box(leg,'joint',[0,-.144,.082],[.121,.158,.045],.015)
    s.box(leg,'edge',[0,-.144,.101],[.101,.136,.021],.008)
    s.box(leg,'mirror',[0,-.144,.111],[.086,.120,.014],.005)
    // Continue the rear load rail from the hip socket to the knee bearings.
    s.box(leg,'joint',[side*.004,-.118,-.079],[.090,.175,.047],.013)
    s.box(leg,'steel',[side*.004,-.12,-.102],[.044,.118,.012],0)
  })
}

function kneeBearing(s,{id,side,knee}){
  const b='BoneCalf'+id,[x,y,z]=knee
  const disc=(finish,start,end,r,n=10)=>{
    s.tube(b,finish,[x+side*start,y,z],[x+side*end,y,z],r,r,n)
  }
  disc('rubber',-.083,.098,.061,12)
  disc('steel',-.092,.111,.050,12)
  disc('joint',.110,.121,.039)
  disc('edge',.119,.124,.025)
  disc('bolt',.123,.127,.014,8)
  // The rear of the knee shows two exposed pivot collars.
  for(const d of [-1,1])disc('bolt',d*.049-.009,d*.049+.009,.065)
  s.box(b,'steel',[x,y-.013,z+.043],[.117,.112,.093],.018,[.25,0,0])
  s.loft(b,'mirrorLight',[
    [y-.066,x,z+.055,.102,.065,.014],
    [y-.051,x,z+.063,.127,.083,.018],
    [y+.023,x,z+.060,.117,.085,.023],
    [y+.044,x,z+.049,.086,.059,.014],
  ])
  s.box(b,'bolt',[x,y-.009,z+.104],[.071,.027,.005],0)
}

function shin(s,{id,side,knee,ankle}){
  const b='BoneCalf'+id,[ax,,az]=ankle
  const x=ax+side*.030
  s.tube(b,'joint',ankle,knee,.082,.066,10)
  // A deep black recess carries the transverse ankle drum. The foot shell
  // turns independently below the drum, clear of the rear of the casting.
  s.tube(b,'rubber',[x-.095,.145,az-.020],[x+.095,.145,az-.020],.061,.061,10)
  s.tube(b,'steel',[x-.105,.145,az-.020],[x+.105,.145,az-.020],.046,.046,10)
  s.loft(b,'joint',[
    [.122,x,.058,.195,.150,.035],
    [.161,x,.050,.212,.197,.040],
    [.274,x,.079,.187,.167,.033],
    [.315,x,.105,.143,.131,.028],
  ])
  // Separate asymmetric cheeks. The outer shell rises toward the exposed
  // knee axle. The short inner plate leaves the opposite shin room to pass.
  s.loft(b,'mirror',[
    [.138,x+side*.069,.047,.087,.136,.022],
    [.166,x+side*.072,.047,.111,.215,.034],
    [.230,x+side*.069,.056,.109,.212,.041],
    [.285,x+side*.058,.075,.087,.141,.030],
    [.321,x+side*.050,.087,.055,.077,.021],
  ])
  s.loft(b,'mirror',[
    [.132,x-side*.078,.046,.046,.124,.015],
    [.165,x-side*.077,.052,.064,.164,.019],
    [.245,x-side*.071,.067,.060,.140,.018],
    [.275,x-side*.065,.085,.044,.092,.013],
  ])
  const boss=t=>[x+side*t,.247,.035]
  s.tube(b,'steel',boss(.098),boss(.127),.026,.025,9)
  s.tube(b,'bolt',boss(.127),boss(.132),.011,.011,6)
  // The polished skirt wraps horizontally under the blue shin insert.
  s.loft(b,'mirrorLight',[
    [.116,x,.109,.217,.113,.030],
    [.129,x,.113,.246,.162,.047],
    [.165,x,.115,.246,.179,.054],
    [.189,x,.109,.218,.144,.042],
  ])
  for(const d of [-1,1]){
    s.tube(b,'bolt',[x+d*.056,.149,.197],[x+d*.056,.149,.205],.006,.006,6)
  }
  s.local([x,.215,.175],[-.36,0,0],()=>{
    s.box(b,'navy',[0,0,0],[.121,.132,.067],.015)
    s.box(b,'team',[0,.007,.016],[.115,.129,.053],.011)
    // Ivory double slash wraps over the top edge for the 40-degree view.
    for(const u of [-.019,.018]){
      s.box(b,'decal',[u,.041,.043],[.014,.046,.003],0,[0,0,.24])
      s.box(b,'decal',[u-.005,.071,.021],[.014,.003,.025],0)
    }
  })
}

function splitBoot(s,{id,side,ankle,toeZ}){
  const foot='BoneFoot'+id,toe='BoneToe'+id
  const [ax,ay,az]=ankle,x=ax+side*.043
  const back=az-.154
  // Heel and midsole remain on the ankle. Two independent pads with a
  // through slot occupy the forefoot. Both turn about the real toe joint.
  const breakZ=toeZ-.023
  const mid=(back+breakZ)/2,depth=breakZ-back
  s.loft(foot,'rubber',[
    [0,x,mid,.233,depth-.005,.029],
    [.017,x,mid,.248,depth,.031],
    [.029,x,mid,.246,depth,.032],
  ])
  s.loft(foot,'steel',[
    [.026,x,mid,.241,depth,.032],
    [.051,x,mid,.252,depth-.003,.034],
    [.097,x,mid-.003,.215,depth-.045,.036],
    [.111,x,mid-.002,.173,depth-.100,.033],
  ])
  s.box(foot,'plate',[x,.065,back+.022],[.176,.081,.061],.014)
  s.box(foot,'bolt',[x,.065,back-.008],[.102,.031,.009],.004)
  s.box(foot,'joint',[x,.087,az+.081],[.157,.069,.113],.014,[-.12,0,0])
  s.tube(foot,'bolt',[x-.115,ay,az],[x+.115,ay,az],.048,.048,10)
  s.tube(foot,'steel',[x+side*.114,ay,az],[x+side*.126,ay,az],.031,.030,9)
  for(const d of [-1,1]){
    const cx=x+d*.075
    s.loft(toe,'rubber',[
      [0,cx,toeZ+.039,.112,.162,.018],
      [.019,cx,toeZ+.039,.128,.168,.020],
      [.027,cx,toeZ+.039,.126,.165,.019],
    ])
    s.loft(toe,'steel',[
      [.024,cx,toeZ+.039,.121,.163,.017],
      [.047,cx,toeZ+.040,.125,.159,.017],
      [.083,cx,toeZ+.007,.109,.123,.017],
      [.096,cx,toeZ-.008,.080,.085,.013],
    ])
    s.box(toe,'edge',[cx,.069,toeZ+.091],[.062,.010,.056],.004,[.614,0,0])
    s.box(toe,'joint',[cx,.038,toeZ+.120],[.052,.012,.004],0)
  }
  s.box(foot,'joint',[x,.054,toeZ-.008],[.045,.075,.084],.011)
}

export function legs(s){
  harness(s)
  for(const mount of mounts){
    thigh(s,mount)
    kneeBearing(s,mount)
    shin(s,mount)
    splitBoot(s,mount)
  }
}
