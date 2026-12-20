// SCV 01 · rig in metres. Cab +Z, driver right -X. The tool axes are
// deliberately independent of the rolled shoulder and the elbow clevis.
import * as T from 'three'
import {group,mesh,surface,plate,rod,box,pipe} from '../../firebat/07/model/geo.mjs'

const {PI,cos,sin}=Math
const tau=2*PI
const bitLength=.90

// Stamp lettering directly on the loading face. The narrow breaks in the
// characters leave a bridge for the painted stencil, including at field LOD.
function serial(front,m){
  const contours=[
    [[-15,-7],[-15,7],[-12,10],[-8.6,10],[-8.6,6],[-10,5],[-10,-5],[-8.6,-6],[-8.6,-10],[-12,-10]],
    [[-7.4,10],[-4,10],[-1,7],[-1,-7],[-4,-10],[-7.4,-10],[-7.4,-6],[-6,-5],[-6,5],[-7.4,6]],
    [[1,7],[4,10],[12,10],[15,7],[15,2],[13,.7],[11.4,2.5],[10,2.5],[10,5],[9,6],[6,6],[5,5],[1,5]],
    [[6,2],[11,2],[15,-2],[15,-7],[12,-10],[4,-10],[1,-7],[1,-5],[5,-5],[6,-6],[9,-6],[10,-5],[10,-2],[6,-2]]
  ]
  for(const outline of contours){
    const shape=new T.Shape(outline.map(([x,y])=>new T.Vector2((x+y*.055)*.008,y*.0075)))
    mesh(front,new T.ShapeGeometry(shape),m.pale,'03').position.z=.003
  }
}

// The profile of a stamping is described in the (z,y) side view. Keep the
// pivot point on the axis, and centre the extrusion along X.
function stamp(parent,mat,profile,x,width,bevel=0){
  const item=plate(parent,mat,profile,-width/2,width,bevel)
  item.rotation.y=-PI/2
  item.position.x=x
  return item
}

function shaft(parent,mat,y,z,a,b,r,n){
  return rod(parent,mat,[a,y,z],[b,y,z],r,n)
}

function drum(parent,mat,z0,z1,r,n,tip=r){
  return rod(parent,mat,[0,0,z0],[0,0,z1],r,n,tip)
}

function fastener(g,m,x,y,z,sign,high,r=.014){
  if(high)shaft(g,m.black,y,z,x-sign*.003,x+sign*.003,r*1.3,12)
  shaft(g,m.steel,y,z,x+sign*.001,x+sign*.008,r,6)
  if(high)shaft(g,m.recess,y,z,x+sign*.007,x+sign*.009,r*.52,6)
}

function shoulder(g,m,s,high){
  // Alloy hinge sleeve overlaps the flange of the cab, even at full roll.
  const seg=high?30:10
  shaft(g,m.cast,0,0,-s*.243,s*.206,.141,seg)
  shaft(g,m.black,0,0,-s*.21,-s*.149,.163,seg)
  shaft(g,m.steel,0,0,-s*.217,-s*.192,.16,seg)
  if(high){
    for(const t of [-.185,-.162,.173]){
      shaft(g,m.bronze,0,0,s*t,s*(t+.009),.154,seg)
    }
  }

  // Folded canopy, low at both ends, scooped underneath for the lift ram.
  const shell=[
    [-.265,-.154],[-.265,.085],[-.093,.235],[.092,.235],
    [.273,.032],[.273,-.148],[.207,-.181],[.152,-.123],
    [.11,-.051],[-.104,-.051],[-.166,-.136],[-.217,-.174]
  ]
  stamp(g,m.black,shell.map(([z,y])=>[z*.955,y-.028]),s*.036,.479)
  stamp(g,m.team,shell,s*.038,.493,.009)
  const cheek=[
    [-.243,-.092],[-.243,.059],[-.086,.213],[.081,.213],[.249,.022],
    [.249,-.105],[.194,-.136],[.113,.03],[-.104,.03],[-.18,-.123]
  ]
  stamp(g,m.cast,cheek,s*.297,.026,high?.007:0)
  // Visible edge of the outer bearing in the saddle cut-out.
  shaft(g,m.dark,-.037,0,s*.176,s*.262,.119,seg)
  shaft(g,m.steel,-.037,0,s*.255,s*.271,.094,seg)
  shaft(g,m.black,-.037,0,s*.269,s*.278,.074,seg)
  shaft(g,m.bronze,-.037,0,s*.277,s*.287,.049,high?12:6)
  if(high){
    shaft(g,m.cast,-.037,0,s*.285,s*.291,.032,8)
    for(let i=0;i<6;i++)fastener(g,m,s*.272,-.037+.084*cos(i*PI/3),.084*sin(i*PI/3),s,true,.007)
  }

  // The sloping front is its own plane so lettering and rivets remain flush.
  const front=group(g,'Enamelled slope',s*.038,.1335,.1825)
  front.rotation.x=-Math.atan2(.181,.203)
  plate(front,m.team,[[-.223,-.081],[-.203,-.116],[.195,-.116],[.222,-.082],
    [.222,.102],[.201,.117],[-.21,.117],[-.223,.103]],.009,.009,high?.003:0)
  if(s<0){
    const mark=group(front,'Stencil',0,0,.018)
    serial(mark,m)
  }
  for(const x of [-.189,.189])for(const y of [-.089,.089]){
    if(high)rod(front,m.recess,[x,y,.017],[x,y,.022],.014,10)
    rod(front,m.badge,[x,y,.017],[x,y,.025],.009,6)
  }
  box(g,m.dark,[s*.036,.249,.013],[.284,.014,.098],high?.005:0,1)
  box(g,m.cast,[s*.036,.257,.013],[.266,.01,.086],0)
  for(const x of [-.132,.132])for(let i=0;i<2;i++){
    box(g,m.recess,[x+s*.038,.008-i*.045,-.275],[.148,.023,.01],0)
  }
  if(high){
    for(const [z,y] of [[-.211,.039],[-.202,-.085],[.208,-.085],[.226,.005],[.066,.193],[-.076,.193]]){
      fastener(g,m,s*.311,y,z,s,true)
    }
    box(g,m.tile,[s*.038,-.024,.284],[.252,.036,.012],.005,1)
    for(let k=0;k<6;k++){
      box(g,m.recess,[s*.038+.038*(k-2.5),-.024,.291],[.019,.023,.005],0)
    }
    for(const x of [-.161,.161])for(const z of [-.045,.045]){
      rod(g,m.badge,[x+s*.038,.243,z],[x+s*.038,.25,z],.012,6)
    }
  }
}

function piston(g,m,s,high){
  const n=high?28:10
  // A polished main jack and paired, independently recessed guide rods.
  const axial=(mat,lo,hi,r,sides=n)=>rod(g,mat,[0,lo,0],[0,hi,0],r,sides)
  axial(m.dark,-.269,-.043,.132)
  axial(m.cast,-.276,-.105,.14,high?12:8)
  axial(m.black,-.294,-.268,.115)
  axial(m.badge,-.285,-.268,.133)
  axial(m.edge,-.476,-.278,.088)
  axial(m.dark,-.555,-.458,.116)
  axial(m.steel,-.466,-.44,.103)
  for(const z of [-.114,.114]){
    const x=s*.091
    rod(g,m.steel,[x,-.483,z],[x,-.197,z],.024,high?12:6)
    rod(g,m.dark,[x,-.346,z],[x,-.141,z],.043,high?12:6)
    if(high){
      rod(g,m.bronze,[x,-.343,z],[x,-.323,z],.047,12)
      rod(g,m.dark,[x,-.527,z],[x,-.445,z],.036,12)
    }
  }
  if(high){
    for(const y of [-.154,-.184,-.214])axial(m.tile,y,y+.013,.144)
    for(const y of [-.278,-.458])axial(m.bronze,y,y+.01,.114)
    stamp(g,m.cast,[[.088,-.121],[.112,-.151],[.099,-.248],[-.089,-.248],
      [-.115,-.215],[-.1,-.132]],s*.13,.036,.006)
    for(const z of [-.062,.062])fastener(g,m,s*.149,-.218,z,s,true)
  }
}

function wrist(g,m,s,high){
  const n=high?26:10
  shaft(g,m.dark,0,0,-.175,.175,.14,n)
  for(const j of [-1,1]){
    shaft(g,m.cast,0,0,j*.16,j*.191,.127,n)
    shaft(g,m.steel,0,0,j*.187,j*.198,.088,n)
    shaft(g,m.dark,0,0,j*.196,j*.208,.067,high?16:8)
    if(high){
      shaft(g,m.black,0,0,j*.208,j*.21,.046,12)
      shaft(g,m.bronze,0,0,j*.209,j*.215,.031,8)
      for(let i=0;i<6;i++)fastener(g,m,j*.19,.106*cos(i*PI/3),.106*sin(i*PI/3),j,true,.009)
    }
  }
  // Boxed forearm with chamfered cheeks around the hydraulic core.
  const section=[[-.184,-.112],[-.11,-.182],[.104,-.182],[.185,-.105],
    [.185,.112],[.117,.176],[-.111,.176],[-.184,.11]]
  drum(g,m.dark,.035,.448,.16,high?32:12)
  plate(g,m.ivory,section,.095,.254,.009)
  plate(g,m.cast,section.map(([x,y])=>[.98*x,.98*y]),.351,.027,high?.004:0)
  const inset=[[.141,-.071],[.29,-.071],[.319,-.037],[.319,.049],[.28,.083],[.14,.083]]
  for(const d of [-1,1]){
    stamp(g,m.dark,inset,d*.194,.009,high?.002:0)
    stamp(g,m.steel,[[.155,-.049],[.29,-.049],[.302,.04],[.155,.04]],d*.199,.009)
    if(high){
      for(let i=0;i<4;i++){
        const z=.176+i*.033
        box(g,m.black,[d*.204,-.005,z],[.01,.062,.012],0).rotation.x=.19
      }
      for(const [z,y] of [[.129,-.079],[.319,-.075],[.124,.087]]){
        fastener(g,m,d*.194,y,z,d,true,.012)
      }
    }
  }

  // Two short service loops enter the tool block. The cross-shoulder
  // feed terminates on a separate, outward-facing pressure union.
  for(const x of [-.068,.068]){
    const path=[[x,.11,-.068],[x,.21,-.15],[x,.28,-.072],[x,.26,.095],[x,.167,.165]]
    pipe(g,m.black,path,.022,high?18:7,high?10:5)
    rod(g,m.bronze,[x,.179,.165],[x,.205,.165],.035,high?12:6)
    if(high){
      rod(g,m.dark,[x,.1,-.068],[x,.154,-.095],.029,12)
      for(const z of [.119,.312]){
        rod(g,m.dark,[x*1.39,.181,z],[x*1.39,.191,z],.011,6)
      }
    }
  }
  shaft(g,m.cast,.105,.215,s*.15,s*.199,.047,n)
  shaft(g,m.bronze,.105,.215,s*.193,s*.207,.036,high?12:6)
  if(s<0){
    // Outboard hydraulic accumulator on the heavier drill arm.
    rod(g,m.cast,[s*.197,-.071,.104],[s*.205,-.071,.404],.064,n)
    rod(g,m.team,[s*.20,-.071,.164],[s*.205,-.071,.356],.072,n)
    rod(g,m.brass,[s*.204,-.071,.357],[s*.207,-.071,.395],.066,n)
    if(high)for(const z of [.173,.331])drumBand(g,m.dark,-.2,-.071,z,.076,.015,16)
  }else{
    stamp(g,m.yellow,[[.284,-.103],[.331,-.093],[.331,.093],[.284,.103]],.205,.018)
    if(high)for(const y of [-.078,.078])fastener(g,m,.214,y,.308,1,true,.009)
  }
}
function drumBand(g,m,x,y,z,r,h,n){
  rod(g,m,[x,y,z-h*.5],[x,y,z+h*.5],r,n)
}

// Fixed warning sleeve. The stripes follow the circumference and are skewed
// along the spindle, so they stay legible when seen from the rear quarter.
function gearbox(g,m,high){
  const n=high?48:16
  drum(g,m.dark,.365,.51,.154,n)
  drum(g,m.steel,.318,.366,.198,n)
  drum(g,m.black,.353,.507,.212,n)
  drum(g,m.bronze,.5,.515,.208,n)
  // Axial subdivisions keep the skewed bands outside the barrel between
  // vertices at both LODs. Broad strokes survive a long-lens overhead view.
  for(let i=0;i<7;i++){
    const start=tau*i/7
    mesh(g,surface(high?8:4,high?5:3,(u,v)=>{
      const t=start+.494*u+.42*v
      return [.216*cos(t),.216*sin(t),.357+.144*v]
    }),m.yellow)
  }
  if(high){
    for(const z of [.353,.505])drumBand(g,m.edge,0,0,z,.216,.008,n)
    for(let i=0;i<12;i++){
      const t=tau*i/12,x=.178*cos(t),y=.178*sin(t)
      rod(g,m.black,[x,y,.512],[x,y,.517],.011,10)
      rod(g,m.badge,[x,y,.516],[x,y,.522],.008,6)
    }
    drum(g,m.tile,.374,.387,.177,n)
  }
}

function auger(g,m,high){
  const n=high?44:14
  drum(g,m.black,-.018,.058,.207,n)
  drum(g,m.cast,-.011,.019,.224,n)
  drum(g,m.badge,.019,.049,.202,n)
  drum(g,m.cast,.045,bitLength,.205,n,.014)
  if(high){
    drum(g,m.black,.042,.057,.206,n)
    for(let i=0;i<12;i++){
      const t=i*tau/12
      const unit=new T.Vector3(cos(t),sin(t),0)
      const at=r=>[r*unit.x,r*unit.y,.005]
      rod(g,m.black,at(.223),at(.226),.011,10)
    }
  }
  // Four and a half turns cut from a tapered helix. Keep the bevel, rake
  // and relief as separate strips, preserving a hard edge under rotation.
  const section=high?[
    [-.044,-.005,m.dark],[-.033,.008,m.cast],[-.022,.033,m.bronze],
    [-.016,.042,m.edge],[-.010,.045,m.badge],[.005,.045,m.edge],
    [.012,.041,m.steel],[.035,.006,m.tile],[.042,-.006]
  ]:[
    [-.043,-.005,m.dark],[-.016,.042,m.edge],[-.005,.046,m.badge],
    [.012,.041,m.steel],[.043,-.005]
  ]
  const point=(u,entry)=>{
    const [offset,relief]=entry
    const taper=1-.93*u
    const z=.11+(bitLength-.127)*u+taper*offset*1.30
    const r=.014+(bitLength-z)*(.205-.014)/(bitLength-.045)+taper*relief*1.52
    const theta=tau*4.5*u+.22
    return [cos(theta)*r,sin(theta)*r,z]
  }
  for(let k=0;k<section.length-1;k++){
    mesh(g,surface(high?180:59,1,(u,_v,_i,j)=>point(u,section[k+j])),section[k][2])
  }
  // Close the radial ends of the flight with two triangular fans.
  for(const [u,rev] of [[0,false],[1,true]]){
    const pos=section.flatMap(entry=>point(u,entry))
    const ix=[]
    for(let j=2;j<section.length;j++)ix.push(...(rev?[0,j,j-1]:[0,j-1,j]))
    const cap=new T.BufferGeometry()
    cap.setAttribute('position',new T.Float32BufferAttribute(pos,3))
    cap.setIndex(ix)
    cap.computeVertexNormals()
    mesh(g,cap,m.cast)
  }
}

function guide(g,m,high){
  drum(g,m.cast,.36,.453,.153,high?28:10)
  const shoe=[[-.143,-.178],[-.113,-.229],[.113,-.229],[.143,-.178],
    [.143,.178],[.113,.229],[-.113,.229],[-.143,.178]]
  plate(g,m.dark,shoe,.384,.099,high?.009:0)
  for(const s of [-1,1]){
    const x=s*.105
    rod(g,m.edge,[x,-.253,.5],[x,.253,.5],.031,high?18:6)
    for(const j of [-1,1]){
      rod(g,m.cast,[x,.239*j,.5],[x,.262*j,.5],.045,high?16:6)
      if(high){
        rod(g,m.bronze,[x,.259*j,.5],[x,.266*j,.5],.036,12)
        rod(g,m.dark,[x,.265*j,.5],[x,.277*j,.5],.018,6)
      }
    }
  }
  box(g,m.tile,[0,0,.498],[.116,.41,.058],high?.012:0,1)
  if(high){
    for(let i=-5;i<=5;i++){
      box(g,m.steel,[0,.031*i,.532],[.092,.012,.016],0)
    }
    box(g,m.bronze,[0,0,.417],[.319,.059,.072],.008,1)
    for(const s of [-1,1])fastener(g,m,s*.16,0,.417,s,true,.018)
  }
}

// The claw heels slide on paired rails. The opposed wear shoes are 64 mm
// beyond their local carriage centres. The gripping aperture is consequently
// 468 mm when JawTop and JawBottom are spaced 340 mm apart.
function jaw(g,m,upper,high){
  const s=upper?1:-1
  const n=high?24:8
  const orient=pts=>pts.map(([z,y])=>[z,y*s])
  const upperTip=[[.224,.199],[.444,.199],[.604,.097],[.637,-.05],[.609,-.066],[.574,-.004],[.52,.048],[.438,.083]]
  const lowerTip=[[.216,.19],[.474,.19],[.588,.118],[.58,.07],[.438,.083]]
  const shape=orient([
    [-.025,.068],[.107,.109],...(upper?upperTip:lowerTip),
    [.296,.083],[.222,.054],[.114,-.061],[.016,-.068],[-.041,-.03]
  ])
  stamp(g,m.cast,shape,0,.185,.008)
  const stripes=upper?[[.414,.204],[.452,.204],[.613,.1],[.65,-.049],
    [.616,-.077],[.592,-.031],[.579,.078],[.42,.178]]:
    [[.34,.196],[.48,.196],[.601,.122],[.59,.069],[.558,.069],[.546,.113],[.466,.158],[.34,.16]]
  stamp(g,m.yellow,orient(stripes),0,.199,high?.004:0)
  const leaf=orient([[-.03,.062],[.071,.089],[.151,.159],[.243,.177],
    [.271,.106],[.166,.033],[.104,-.068],[.025,-.073],[-.038,-.032]])
  for(const d of [-1,1]){
    stamp(g,upper?m.steel:m.ivory,leaf,d*.102,.021,high?.006:0)
    if(high){
      for(const [z,y] of [[.177,.112],[.229,.146],[.056,-.046],[.412,.158]]){
        fastener(g,m,d*(z>.35?.094:.114),s*y,z,d,true,.01)
      }
      const rib=orient([[.22,.175],[.393,.174],[.425,.138],[.419,.11],[.275,.105]])
      stamp(g,m.tile,rib,d*.099,.009,.003)
      for(const z of [.302,.341,.38])box(g,m.steel,[d*.105,.139*s,z],[.009,.041,.019],0)
    }
  }
  // The exposed hinge and the recessed hex socket of the service spindle.
  shaft(g,m.dark,0,.026,-.14,.14,.079,n)
  for(const d of [-1,1]){
    shaft(g,m.badge,0,.026,d*.136,d*.152,.064,n)
    shaft(g,m.dark,0,.026,d*.152,d*.161,.04,high?16:6)
    if(high){
      shaft(g,m.steel,0,.026,d*.161,d*.167,.031,6)
      shaft(g,m.black,0,.026,d*.165,d*.169,.018,6)
    }
  }
  // Copper jaws and hard replaceable teeth. Keep the centre at Z=.39
  // clear of the electrode, which is carried on the outside front lip.
  box(g,m.dark,[0,s*.079,.367],[.179,.025,.174],high?.004:0,1)
  if(high){
    for(let i=0;i<5;i++){
      box(g,m.edge,[0,.066*s,.302+i*.033],[.171,.006,.013],0)
    }
  }
  if(!upper){
    const electrode=(mat,y1,y2,r,k=n)=>rod(g,mat,[.075,y1,.53],[.075,y2,.53],r,k)
    electrode(m.dark,-.107,-.063,.044)
    electrode(m.bronze,-.07,-.045,.026)
    electrode(m.brass,-.049,-.035,.032)
    if(high){
      electrode(m.black,-.036,-.034,.012,10)
      pipe(g,m.black,[[.075,-.106,.53],[.123,-.123,.433],[.13,-.118,.295],[.106,-.094,.189]],.009,13,7)
    }
  }
}

export function buildArms(parent,m,high,bones){
  const joint=(host,name,x=0,y=0,z=0)=>{
    const b=group(host,name,x,y,z)
    bones.push(b)
    return b
  }
  const anchor=(host,name,x,y,z,direction)=>{
    const b=joint(host,name,x,y,z)
    b.userData.fxDirection=direction
  }
  for(const [side,s] of [['R',-1],['L',1]]){
    const cover=joint(parent,'Shoulder_'+side,s*.84,1.02,0)
    const upper=joint(cover,'Arm_'+side)
    const hinge=joint(upper,'Elbow_'+side,0,-.57,0)
    shoulder(cover,m,s,high)
    piston(upper,m,s,high)
    wrist(hinge,m,s,high)
    if(side==='R'){
      const chuck=group(hinge,'Cutter collar',0,0,-.515*.28)
      chuck.scale.set(1.24,1.24,1.28)
      gearbox(chuck,m,high)
      const drill=joint(hinge,'Drill',0,0,.52)
      auger(drill,m,high)
      anchor(drill,'DrillTip',0,0,bitLength,[0,0,1])
    }else{
      guide(hinge,m,high)
      const top=joint(hinge,'JawTop',0,.17,.50)
      const bottom=joint(hinge,'JawBottom',0,-.17,.50)
      jaw(top,m,true,high)
      jaw(bottom,m,false,high)
      anchor(bottom,'WeldTip',.075,-.035,.53,[0,1,0])
      anchor(hinge,'Carry',0,0,.89,[0,0,1])
    }
  }
}
