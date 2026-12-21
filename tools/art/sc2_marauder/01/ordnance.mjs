import * as T from 'three'

// Offsets from the two bind-space measurements. The recoil axes of the two
// forearms are not parallel. Each bore starts exactly at its animated socket.
export const ports=[
  {side:-1,joint:'Object02',tip:[-.447291,.143331,-.039712],axis:[.051741,.286998,-.000248]},
  {side:1,joint:'BoneForeArmL',tip:[.438992,.141603,-.038895],axis:[-.035890,.289382,0]},
]
const v=(...a)=>new T.Vector3(...a)
function feeder(s,i,elbow){
  const back=i<0?'BoneBackPack02':'BoneBackPack01'
  const curve=new T.CatmullRomCurve3([
    v(i*.416,.864,-.328),v(i*.499,.810,-.325),v(i*.559,.700,-.288),
    v(i*.552,.603,-.189),v(i*.529,.561,-.086)
  ])
  // Smooth two-joint weighting over each corrugation, including both ends.
  const run=curve.getSpacedPoints(25)
  const geo=new T.TubeGeometry(curve,25,.033,7,false)
  const attr=geo.attributes.position
  for(let j=0;j<attr.count;j++){
    const row=Math.floor(j/8),p=v().fromBufferAttribute(attr,j)
    p.sub(run[row]).multiplyScalar(row%2?.856:1).add(run[row])
    attr.setXYZ(j,...p.toArray())
  }
  geo.computeVertexNormals()
  const blend=t=>[back,elbow,T.MathUtils.smoothstep(t,.07,.91)]
  s.add((p,j)=>blend(Math.floor(j/8)/25),'rubber',geo)
  for(const [part,start,end] of [['steel',0,3],['brass',3,4],['brass',20,21],['steel',21,25]])
    s.tube(()=>blend((start+end)/50),part,run[start].toArray(),run[end].toArray(),.041,.041,9)
}

function barrel(s,b,paint,profile,segments=16){
  const g=new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),segments)
  s.add(b,paint,g)
}

function launcher(s,port,externalLines){
  const {joint:b,side:i,tip,axis}=port
  const e=i<0?'BoneForeArmR':'BoneForeArmL',a=i<0?'BoneArmR':'BoneArmL'
  const pivot=i<0?[-.41267,.64606,.00765]:[.39845,.65946,.0045]
  const shoulder=i<0?[-.34667,.83168,.00928]:[.33971,.84173,.00928]
  s.tube(a,'joint',pivot,[shoulder[0],.740,.009],.088,.109,10)
  s.ball(e,'rubber',pivot,[.099,.091,.095])
  s.tube(e,'steel',[i*.477,pivot[1],.008],[i*.518,pivot[1],.008],.063,.056,10)
  s.tube(e,'bolt',[i*.518,pivot[1],.008],[i*.524,pivot[1],.008],.036,.033,9)
  // Tilt about local Z, then apply the minute pitch of the right barrel.
  const rot=[Math.atan2(axis[2],axis[1]),0,-Math.atan2(axis[0],Math.hypot(axis[1],axis[2]))]
  s.local(tip,rot,()=>{
    // The bore is open from the lip to the recessed breech. The return
    // face is blackened so the aperture survives the battlefield minifier.
    barrel(s,b,'edge',[[.095,.053],[.095,.013],[.089,0],[.071,0],[.067,.007]].reverse())
    barrel(s,b,'slot',[[.067,.007],[.065,.064],[.060,.061],[0,.062]].reverse())
    barrel(s,b,'steel',[[.095,.025],[.106,.034],[.106,.075],[.095,.091]],14)
    barrel(s,b,'joint',[[.104,.066],[.117,.076],[.117,.313],[.102,.337],[0,.338]],12)
    s.loft(e,'plate',[
      [.074,0,.009,.237,.238,.066],[.092,0,.010,.256,.258,.073],
      [.257,0,.012,.267,.275,.071],[.358,0,.007,.248,.263,.058],
      [.389,0,.002,.212,.217,.051]])
    // Isolated bearing and recoil ram along the dorsal centre line.
    s.tube(e,'rubber',[0,.064,.128],[0,.414,.128],.054,.051,12)
    s.tube(e,'edge',[0,.060,.128],[0,.391,.128],.044,.041,12)
    s.tube(e,'steel',[0,.049,.128],[0,.116,.128],.048,.048,12)
    s.tube(e,'brass',[0,.044,.128],[0,.052,.128],.031,.035,12)
    s.box(e,'steel',[0,.365,.133],[.090,.142,.094],.016)
    s.box(e,'plate',[0,.354,.178],[.066,.102,.023],.009)
    for(const d of [-1,1]){
      s.box(e,'light',[d*.127,.226,.005],[.047,.248,.145],.017,[0,0,-d*.022])
      s.box(e,'joint',[d*.149,.221,.015],[.008,.134,.056],.003)
      s.local([d*.100,.246,.132],[0,d*.48,0],()=>{
        s.box(e,'navy',[0,0,0],[.136,.286,.103],.017)
        s.box(e,'team',[0,-.008,.021],[.127,.283,.093],.017)
        s.box(e,'edge',[0,-.147,.043],[.097,.013,.031],.004)
        for(const y of [-.117,.100])s.tube(e,'bolt',[d*.038,y,.065],[d*.038,y,.071],.007,.007,6)
      })
      s.tube(e,'bolt',[d*.090,.069,.070],[d*.090,.080,.070],.011,.013,7)
    }
    s.box(e,'steel',[0,.137,.191],[.134,.057,.035],.010)
    s.box(e,'light',[0,.140,.210],[.103,.032,.008],.003)
    for(const x of [-.030,.006,.037])s.box(e,'stripe',[x,.14,.215],[.014,.033,.004],0,[0,0,-.45])
    s.box(e,'joint',[0,.320,-.112],[.165,.170,.057],.017)
    s.box(e,'plate',[0,.408,.019],[.210,.139,.212],.034)
    s.box(e,'steel',[0,.411,-.094],[.144,.095,.036],.012)
    s.box(e,'joint',[0,.401,-.113],[.096,.035,.009],.003)
    if(externalLines)s.tube(e,'joint',[i*.090,.408,-.036],[i*.151,.408,-.036],.055,.050,10)
  })
  if(externalLines)feeder(s,i,e)
}

// The old 01B2 comparison still needs both hose arcs, clamps and couplers.
export function weapons(s,externalLines=false){for(const port of ports)launcher(s,port,externalLines)}

export function pauldrons(s){
  for(const i of [-1,1]){
    const b=i<0?'BoneArmR':'BoneArmL'
    s.tube(b,'steel',[i*.380,.725,0],[i*.353,.839,.004],.110,.144)
    // Wide cast slope, undercut outer skirt and a narrow continuous team band.
    s.local([i*.373,.872,.008],[-.375,0,-i*.108],()=>{
      const stencil=[
        [-.128,0,-.008,.282,.325,.068],[-.095,0,-.006,.361,.403,.077],
        [.044,0,0,.359,.398,.075],[.102,0,-.019,.326,.328,.066],
        [.134,0,-.035,.260,.238,.053],[.141,0,-.035,.213,.198,.050]]
      s.loft(b,'joint',[[-.137,0,-.008,.258,.301,.066],[-.102,0,-.008,.344,.374,.071]])
      s.loft(b,'plate',stencil)
      const strip=stencil.map(([y,x,z,w,d])=>[y,i<0?.057:.018,z,.050,d+.004,.001])
      strip.at(-1)[0]+=.002
      s.loft(b,'team',strip)
      if(i<0)s.crest(b,[-.033,-.016,.200],.00263,[.022,0,0])
      for(const d of [-1,1]){
        s.tube(b,'bolt',[d*.087,.095,-.07],[d*.087,.142,-.07],.008,.007,7)
      }
      for(const d of [-1,1]){
        s.tube(b,'bolt',[d*.084,-.069,.193],[d*.084,-.069,.200],.007,.008,6)
      }
    })
  }
}
