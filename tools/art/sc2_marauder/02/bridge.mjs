import {span,grille} from './shell.mjs'
const back='BoneBack02'

// A broad, shallow cast shell instead of two limb-driven pauldrons.
// Each section follows the rolled change from the top plane to the brow.
function wingSection(x,top,bottom,front,rear){
  return {x,yz:[
    [bottom+.023,front-.012],[bottom+.049,front],[top-.055,front],
    [top-.025,front-.026],[top-.007,front-.061],[top,front-.104],
    [top+.003,-.039],[top-.003,rear+.079],[top-.020,rear+.040],
    [top-.052,rear],[bottom+.044,rear],[bottom+.012,rear+.040],
    [bottom,rear+.113],[bottom,front-.062],
  ]}
}
function bulkhead(s,side){
  const b=back
  const inner=[
    [.107,1.020,.778,.152,-.237],[.185,1.038,.804,.203,-.255],
    [.256,1.033,.814,.214,-.242],[.334,1.028,.817,.206,-.226],
    [.428,1.018,.803,.192,-.210],[.494,1.000,.811,.182,-.194],
    [.548,.976,.830,.153,-.158],
  ]
  span(s,b,'wing',side,inner.map(args=>wingSection(...args)),true)
  span(s,b,'team',side,[
    [.524,.989,.820,.170,-.177],[.588,.953,.830,.140,-.148],
    [.633,.901,.853,.111,-.120],
  ].map(args=>wingSection(...args)),true)
  s.box(b,'joint',[side*.365,.825,-.011],[.399,.072,.286],.025)
  s.box(b,'steel',[side*.461,.823,.001],[.173,.082,.203],.018)
  grille(s,b,[side*.465,.906,.189],[-.14,side*.095,0],.122,.145,4)
  // Team identifier on the outer blue wingtip. The graphic lies on the
  // same front slope as the clipped end of the bridge.
  s.local([side*.574,.890,.154],[0,side*.49,0],()=>{
    if(side<0)s.crest(b,[0,0,0],.00161)
    else{
      const ink=(x,y,w,h)=>s.box(b,'decal',[x,y,.001],[w,h,.0016],0)
      for(const x of [-.019,.019]){
        for(const dy of [-.022,.022])ink(x,dy,.026,.006)
      }
      for(const x of [-.030,-.008])ink(x,0,.005,.044)
      ink(.019,0,.026,.006); ink(.030,.011,.005,.021);ink(.008,-.011,.005,.021)
    }
  })
  // Low air scoop. Its rear ramp terminates at the heat exchanger.
  s.local([side*.339,1.022,-.091],[0,side*.086,0],()=>{
    span(s,b,'steel',1,[-.073,.073].map(x=>({x,yz:[
      [-.012,.097],[.030,.091],[.116,-.018],[.114,-.059],
      [.085,-.090],[-.046,-.125],[-.046,.081],
    ]})))
    grille(s,b,[0,.067,.032],[-.83,0,0],.158,.183,5,'plate')
    s.box(b,'steel',[0,-.002,.102],[.108,.020,.013],0)
  })
  grille(s,b,[side*.222,.894,-.246],[.02,Math.PI-side*.115,0],.199,.159,5,'plate')
  s.box(b,'joint',[side*.160,.768,-.137],[.114,.114,.122],.023,[0,side*.17,0])
}

export function bridge(s){
  for(const side of [-1,1])bulkhead(s,side)
  s.box(back,'joint',[0,.875,-.123],[.414,.236,.204],.048)
  s.box(back,'plate',[0,.919,-.186],[.227,.201,.161],.026)
  s.box(back,'navy',[0,.921,-.268],[.141,.150,.027],.012)
  s.box(back,'team',[0,.921,-.281],[.120,.127,.018],.008)
  s.box(back,'steel',[0,.862,-.291],[.062,.011,.008],.003)
  for(const i of [-1,1])for(const j of [-1,1])
    s.tube(back,'bolt',[i*.050,.921+j*.05,-.288],[i*.050,.921+j*.05,-.294],.005,.005,6)
}

// Final index range only on the ordinary suit. The upgraded mirror surface
// continues underneath the control jaws without changing the outline.
export function receivers(s){
  for(const side of [-1,1]){
    s.local([side*.323,.916,.211],[-.035,side*.072,0],()=>{
      s.box(back,'steel',[0,0,-.001],[.158,.095,.022],.009)
      s.box(back,'slot',[0,0,.012],[.147,.080,.019],.007)
      for(const dir of [-1,1]){
        s.box(back,'brass',[dir*.063,.001,.028],[.019,.049,.030],0)
        s.box(back,'bolt',[dir*.068,0,.042],[.006,.020,.003],0)
      }
      s.ball(back,'liquid',[0,0,.026],[.057,.021,.024],10)
    })
    s.box(back,'slot',[side*.343,1.021,.122],[.139,.009,.010],.003,[.09,side*.057,-.126*side])
    for(const i of [-1,1])
      s.tube(back,'bolt',[side*(.345+.071*i),1.008,.081],[side*(.345+.071*i),1.036-.009*i,.081],.005,.005,6)
  }
}
