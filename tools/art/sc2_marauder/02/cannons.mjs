import * as T from 'three'

// The 02D housings are straight: the leading face lies in the XZ plane.
// The inboard shoulder trunnion, elbow and pivot of the sleeve must match
// the runtime pin coordinates, including when the arm cocks upwards.
export const ports=[-1,1].map(side=>({
  side,joint:side<0?'Object02':'BoneForeArmL',
  tip:[side*.465,.306,.006],axis:[0,1,0],
}))

function journal(s,b,x,y,z,sign,r){
  function axle(a,d,r1,r2,paint,n=12){
    s.tube(b,paint,[x+sign*a,y,z],[x+sign*d,y,z],r1,r2,n)
  }
  axle(-.068,.068,r,r,'joint')
  axle(.062,.078,.92*r,.90*r,'steel')
  axle(.078,.083,.69*r,.68*r,'brass')
  axle(.083,.088,.52*r,.46*r,'bolt',9)
  axle(-.074,-.066,.69*r,.71*r,'steel',9)
}

function sleeve(s,b,paint,profile){
  const g=new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),16,Math.PI/16)
  s.add(b,paint,g)
}
function receiver(s,e,b){
  // Bore, black recessed wall, thick replaceable liner, pressure collar.
  sleeve(s,b,'bore',[[0,.052],[.061,.051],[.063,.009]])
  sleeve(s,b,'edge',[[.063,.010],[.066,0],[.076,0],[.081,.006],[.081,.027]])
  sleeve(s,b,'steel',[[.081,.016],[.086,.022],[.086,.066],[.074,.081]])
  sleeve(s,b,'rubber',[[.086,.052],[.093,.057],[.094,.096]])
  s.loft(e,'light',[
    [.066,0,0,.176,.174,.046],[.079,0,0,.199,.188,.049],
    [.129,0,.002,.197,.188,.049],[.144,0,0,.178,.168,.044],
  ])
  s.loft(e,'joint',[
    [.117,0,.002,.177,.171,.049],[.158,0,.002,.184,.177,.049],
    [.344,0,.001,.167,.168,.046],[.366,0,.003,.138,.143,.034],
  ])
  for(const [y1,y2,paint,delta] of [
    [.130,.202,'team',0],[.202,.233,'navy',-.002],
    [.233,.308,'team',0],[.308,.330,'navy',-.006],
  ]){
    const w=.202+delta,d=.185+delta
    s.loft(e,paint,[
      [y1,0,0,w-.007,d-.008,.048],[y1+.005,0,0,w,d,.048],
      [y2-.004,0,0,w,d,.048],[y2,0,0,w-.003,d-.003,.048],
    ])
  }
  s.box(e,'steel',[0,.148,.086],[.122,.143,.065],.021)
  s.box(e,'team',[0,.228,.108],[.092,.105,.050],.010)
  s.tube(e,'joint',[0,.128,.108],[0,.128,.127],.052,.050,12)
  s.tube(e,'brass',[0,.128,.126],[0,.128,.139],.046,.044,12)
  s.tube(e,'brass',[0,.128,.139],[0,.128,.145],.038,.033,12)
  s.box(e,'steel',[0,.355,0],[.142,.053,.131],.014)
  s.box(e,'rubber',[0,.382,0],[.104,.008,.070],.003)
  for(const dir of [-1,1]){
    s.box(e,'bolt',[dir*.095,.114,.007],[.012,.016,.066],0)
    s.tube(e,'bolt',[dir*.098,.271,.002],[dir*.103,.271,.002],.008,.008,7)
  }
}
export function weapons(s){
  for(const {side:i,joint:b,tip} of ports){
    const x=tip[0],suffix=i<0?'R':'L',a='BoneArm'+suffix,e='BoneForeArm'+suffix
    journal(s,a,x,.817,.009,i,.057)
    journal(s,e,x,.650,.006,i,.069)
    // Short steel fork with an unobstructed gap visible beside the waist.
    for(const d of [-1,1]){
      s.box(a,'joint',[x+d*.036,.733,.006],[.040,.139,.065],.009)
      s.box(a,'steel',[x+d*.052,.736,.006],[.019,.110,.050],.006)
    }
    s.box(a,'bolt',[x,.730,-.019],[.052,.070,.021],.006)
    s.local(tip,[0,0,0],()=>receiver(s,e,b))
  }
}
