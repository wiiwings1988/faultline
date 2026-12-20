// The right-hand shield and emitter are independent of arm twist.
import * as T from 'three'
import {group,mesh,loft,box,ball,plate,rod,pipe,ring} from '../../firebat/07/model/geo.mjs'

const block=(a,m,pos,size)=>box(a,m,pos,size,0)
const circle=(a,m,x,y,z,r,h)=>
  rod(a,m,[x,y,z],[x,y,z+h],r,12)

function rescueMark(o,paint,z,span,depth){
  const a=span/2,b=a*.341
  plate(o,paint,[[-b,a],[b,a],[b,b],[a,b],[a,-b],[b,-b],[b,-a],[-b,-a],
    [-b,-b],[-a,-b],[-a,b],[-b,b]],z,depth,0)
}
function bars(a,m,width=.058,height=.089){
  for(const i of [-1,1]){
    const x=i*width*.72
    plate(a,m.team,[[x-width*.8,-height/2],[x+width*.21,-height/2],
      [x+width*.8,height/2],[x-width*.21,height/2]],0,.003,0)
  }
}

export function buildShield(o,m){
  // The centre grip is at the origin. Face and padded rim are forward of it.
  const face=([x,y],u=0)=>[x-Math.sign(x)*u,y-Math.sign(y)*u]
  const corners=[[-.166,.694],[.166,.694],[.337,.424],[.327,-.407],
    [.142,-.775],[-.142,-.775],[-.327,-.407],[-.337,.424]]
  const layer=(paint,inset,z,d,b)=>plate(o,paint,corners.map(c=>face(c,inset)),z,d,b)
  layer(m.dark,.008,.103,.067,.008)
  layer(m.ivory,0,.155,.075,.009)
  layer(m.black,.050,.225,.011,0)
  layer(m.teal,.058,.234,.009,0)
  const web=plate(o,m.medDark,[[-.018,.35],[.018,.35],[.019,-.644],[0,-.683],[-.019,-.644]],.242,.009,0)
  web.name='Keel'
  const badge=group(o,'Aid',0,-.022,.255)
  rescueMark(badge,m.pale,0,.372,.009)
  box(o,m.steel,[0,.452,.25],[.38,.098,.03],.007,1)
  block(o,m.recess,[0,.452,.268],[.346,.066,.012])
  block(o,m.visorDark,[0,.461,.275],[.328,.032,.004])
  block(o,m.edge,[0,.479,.276],[.326,.004,.004])
  bars(group(o,'Unit tabs',-.08,.668,.236),m,.034,.046)
  // A proper rear bridge with space around the knuckles.
  block(o,m.tile,[0,.452,.098],[.38,.093,.026])
  block(o,m.visorDark,[0,.452,.081],[.323,.05,.012])
  for(const s of [-1,1]){
    block(o,m.cast,[0,s*.237,.087],[.51,.033,.027])
    block(o,m.tile,[s*.228,-.027,.09],[.038,.672,.026])
    box(o,m.steel,[0,s*.153,.07],[.113,.072,.089],.008,1)
    rod(o,m.dark,[0,s*.153,.062],[0,s*.153,-.012],.033,10)
    for(const y of [-.33,.36])circle(o,m.cast,s*.298,y,.228,.011,.008)
  }
  rod(o,m.black,[0,-.171,0],[0,.171,0],.024,10)
  const palm=box(o,m.dark,[.022,.004,.004],[.135,.152,.095],.02,1)
  palm.rotation.z=.04
  for(let i=0;i<4;i++)box(o,m.tile,[-.018,-.061+.04*i,.05],[.077,.032,.042],.008,1)
}

export function buildShoulder(root,m,s){
  // Armor is mounted to the clavicle, not to the bending lower arm.
  loft(root,m.dark,[[-.106,.164,.157,.045*s,0],[.045,.205,.183,.044*s,0],[.114,.128,.115,.033*s,0]],12,3)
  loft(root,m.ivory,[[-.09,.172,.185,.066*s,.012],[-.060,.2,.194,.063*s,.01],[.05,.19,.192,.042*s,.007],
    [.124,.138,.142,.033*s,-.002],[.14,.093,.098,.032*s,0]],14,3.1)
  // Continuous curved team tabs across the front third and over the top.
  for(const x of [.032,.112]){
    const strip=[]
    for(const [y,z,dx] of [[-.042,.205,.062],[.051,.201,.042],[.125,.145,.034],[.142,.098,.032],[.142,-.025,.032]]){
      for(const edge of [-.024,.024]){
        const f=x+edge-.07
        strip.push((dx+f)*s,y+.003,z-.003)
      }
    }
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(strip,3))
    const ix=[]
    for(let i=0;i<8;i+=2)ix.push(i,i+1,i+2,i+1,i+3,i+2)
    g.setIndex(s<0?ix.reverse():ix);g.computeVertexNormals()
    mesh(root,g,m.team)
  }
  const cap=group(root,'Shoulder cap',s*.261,-.017,0);cap.rotation.y=s*Math.PI/2
  circle(cap,m.dark,0,0,-.017,.083,.025)
  circle(cap,m.teal,0,0,.009,.067,.01)
  rescueMark(cap,m.pale,.022,.082,.003)
}

export function armSleeve(root,m){
  loft(root,m.black,[[-.36,.087,.086],[-.26,.101,.114],[-.16,.119,.127],[-.04,.121,.122]],12,2.4)
  loft(root,m.ivory,[[-.263,.112,.12],[-.241,.122,.123],[-.156,.13,.138],[-.146,.12,.12]],12,3)
  for(const y of [-.316,-.286,-.128])loft(root,m.tile,[[y,.107,.113],[y+.013,.107,.113]],10,2.3)
  ball(root,m.dark,[0,-.338,0],[.101,.101,.103],10)
}

export function forearm(g,m,s){
  for(const [paint,a,b,r,q] of [
    [m.black,-.055,.17,.1,.122],[m.cast,.036,.078,.136,.135],
    [m.ivory,.078,.249,.129,.124],[m.tile,.241,.283,.126,.125],
    [m.black,.283,.36,.10,.078]]){
    rod(g,paint,[0,0,a],[0,0,b],r,12,q)
  }
  rod(g,m.dark,[s*.09,0,0],[s*.118,0,0],.064,12)
  rod(g,m.badge,[s*.118,0,0],[s*.128,0,0],.042,10)
  if(s<0)return
  // Split ceramic aperture and a translucent serum cartridge.
  circle(g,m.cast,0,0,.222,.158,.112)
  circle(g,m.teal,0,0,.332,.149,.028)
  circle(g,m.ivory,0,0,.358,.160,.061)
  circle(g,m.recess,0,0,.419,.108,.016)
  circle(g,m.aqua,0,0,.436,.079,.013)
  ring(g,m.pale,[0,0,.450],.061,.008,16,5).rotation.x=Math.PI/2
  circle(g,m.light,0,0,.449,.032,.011)
  for(const k of [-1,1]){
    const tine=group(g,'Fork',k*.115,-.045,.399)
    tine.rotation.x=.39;tine.rotation.y=k*.09
    box(tine,m.ivory,[0,0,.068],[.066,.099,.179],.014,1)
    block(tine,m.cast,[0,-.002,.153],[.062,.083,.027])
    circle(tine,m.teal,0,0,.168,.016,.006)
  }
  rod(g,m.vial,[0,.14,.061],[0,.177,.281],.055,12)
  for(const z of [.074,.27])circle(g,m.bronze,0,z*.16+.126,z,.065,.035)
  circle(g,m.dark,0,.168,.296,.032,.046)
  block(g,m.aqua,[0,.214,.22],[.041,.015,.077]).rotation.x=-.15
  box(g,m.dark,[.005,-.105,.329],[.152,.1,.13],.019,1)
}

export function pack(root,m,s){
  box(root,m.tile,[0,0,0],[.245,.224,.253],.023,1)
  loft(root,m.ivory,[[-.32,.092,.102],[-.257,.144,.135],[.202,.144,.135],[.25,.126,.12]],12,4.5)
  loft(root,m.teal,[[.234,.139,.13],[.272,.143,.132],[.321,.113,.102]],12,4)
  block(root,m.dark,[0,.245,0],[.267,.02,.25])
  pipe(root,m.badge,[[-.071,.30,0],[-.056,.381,0],[.056,.381,0],[.071,.30,0]],.017,9,6)
  const rear=group(root,'Cartridge',0,0,-.14);rear.rotation.y=Math.PI
  block(rear,m.teal,[0,.108,.009],[.158,.158,.015])
  rescueMark(group(rear,'Mark',0,.108,.018),m.pale,0,.113,.004)
  block(rear,m.dark,[0,-.094,.009],[.072,.167,.019])
  block(rear,m.aqua,[0,-.096,.022],[.029,.135,.01])
  block(root,m.cast,[s*.14,0,0],[.033,.36,.104])
  block(root,m.aqua,[s*.158,.04,0],[.009,.135,.054])
  const lamp=group(root,'Exam lamp',-.069*s,.24,.135)
  lamp.rotation.x=.42
  circle(lamp,m.bronze,0,0,-.02,.067,.09)
  circle(lamp,m.dark,0,0,.063,.061,.03)
  circle(lamp,m.light,0,0,.095,.045,.009)
  circle(lamp,m.visorDark,0,0,-.022,.054,.012)
}
