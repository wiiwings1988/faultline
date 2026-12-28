// Upstairs alcoves. All measurements are relative to the centre of each table.
// The open sides face the gallery (+Z). The short inner screens leave side access.
import * as T from 'three'
import { mesh, box, disk, rod, path, painted, randomStream, lightPaint } from './workshop.mjs'

const { PI, sin, cos } = Math
const tau = PI * 2
const signs = [-1, 1]

function at(parent, x, y, z, yaw = 0) {
  const g = new T.Group()
  g.position.set(x,y,z)
  g.rotation.y = yaw
  parent.add(g)
  return g
}

function ring(g,m,x,y,z,r,w) {
  const geo = new T.TorusGeometry(r,w,7,Math.max(24,Math.ceil(r*tau*8)))
  return mesh(g,geo,m,x,y,z)
}

function gem(g,m,x,y,z,size) {
  return mesh(g,new T.OctahedronGeometry(size),m,x,y,z)
}

function weave(red) {
  return painted(768,768,(c,w,h)=>{
    const rnd=randomStream(red ? 1551 : 265)
    const gold=red?'#f8c265':'#dbd7a4'
    const dark=red?'#55141c':'#0f274b'
    const border=red?'#b13a24':'#20608a'
    c.fillStyle=dark
    c.fillRect(0,0,w,h)
    c.translate(w/2,h/2)
    function polygon(n,r,color,width=0,inner=null){
      c.beginPath()
      for(let i=0;i<(inner ? 2*n:n);i++){
        const a=(inner?i+1:i*2+1)*PI/n, rr=inner && i%2 ? inner : r
        c.lineTo(cos(a)*rr,sin(a)*rr)
      }
      c.closePath()
      if(width){c.strokeStyle=color;c.lineWidth=width;c.stroke()}
      else{c.fillStyle=color;c.fill()}
    }
    polygon(8,383,border)
    polygon(8,379,gold,4)
    polygon(8,371,dark)
    polygon(8,333,gold,3)
    polygon(8,324,border)
    polygon(8,313,gold,6)
    polygon(8,305,red?'#922220':'#16466f')
    polygon(16,297,dark,0,161)
    polygon(16,282,gold,3,149)
    for(let k=0;k<8;k++){
      for(let j=-3;j<=3;j++){
        c.save();c.translate(j*39,325)
        polygon(4,16,gold,0,8)
        polygon(4,9,border)
        c.restore()
      }
      c.save();c.translate(0,233)
      polygon(4,43,gold,0,23)
      polygon(4,30,border,0,14)
      c.scale(1,1.6);polygon(4,9,gold);c.restore()
      c.rotate(PI/4)
    }
    for(let y=-384;y<384;y+=3){
      c.fillStyle='#1a0c2638';c.fillRect(-384,y,768,1)
    }
    for(let i=0;i<25000;i++){
      c.fillStyle=rnd()>.5?'#fff6d32a':'#17091538'
      c.fillRect(rnd()*768-384,rnd()*768-384,2,1+rnd()*2)
    }
  })
}

function carpet(g,red,p) {
  const geo = new T.CircleGeometry(3.22,8,PI/8)
  const mat = new T.MeshStandardMaterial({map:weave(red),roughness:.96})
  mesh(g,geo,mat,0,.005,0).rotation.x = -PI/2
  for(const side of signs){
    for(let i=-16;i<=16;i++){
      const tuft=box(g,p.leaves,i*.072,.003,side*3.013,.032,.006,.094+.025*cos(i*7))
      tuft.rotation.y=.121*sin(i*4)
    }
  }
}

// A pulled velvet curtain with a narrow waist, individual folds and gold tape.
function curtain(g,p,side){
  const folds=new T.PlaneGeometry(1,1,46,23)
  const {position,uv}=folds.attributes
  for(let i=0;i<position.count;i++){
    const u=uv.getX(i), v=uv.getY(i)
    const pinch=Math.exp(-((v-.398)**2)*44)
    const w=.82+.42*v-.64*pinch
    const wave=sin(32*u+1.1*v+.8*sin(v*5+u))
    position.setXYZ(i,side*(.11+.3*pinch+(u-.5)*w),
      .08+v*3.07+.043*wave*(1-v),.024+(.085-.048*pinch)*wave+.094*sin(PI*v))
  }
  folds.computeVertexNormals()
  mesh(g,folds,p.cloth)
  for(const col of [1,45]){
    const ps=[]
    for(let j=0;j<=23;j++) ps.push(new T.Vector3().fromBufferAttribute(position,j*47+col).toArray())
    path(g,p.gold,ps,.017)
  }
  rod(g,p.brass,[-.67,3.2,0],[.67,3.2,0],.045)
  for(const dx of signs) gem(g,p.gold,.68*dx,3.2,0,.095)
  path(g,p.gold,[[.59*side,1.44,-.06],[.55*side,1.28,.194],[.37*side,1.258,.222],[.22*side,1.33,.151],[.2*side,1.35,.014]],.032)
  rod(g,p.gold,[.29*side,1.277,.209],[.206*side,1.05,.241],.02)
  disk(g,p.gold,.206*side,.96,.241,.074,.215,.032,12)
  gem(g,p.gold,.206*side,1.082,.241,.054)
}

function divider(g,p,s){
  // Its local X axis runs from the back wall towards the front of the gallery.
  const wall=at(g,-s*3.64,0,-1.96,-PI/2)
  const w=3.52
  for(const x of [-w/2,0,w/2]){
    box(wall,p.base,x,1.65,0,.135,3.3,.178,.02)
    for(const y of [.19,1.11,2.86,3.21])box(wall,p.brass,x,y,0,.205,.094,.222,.016)
    gem(wall,p.gold,x,3.408,0,.123)
  }
  box(wall,p.base,0,.545,0,w,1.09,.116,.022)
  for(const y of [.13,1.068,2.92,3.13])box(wall,p.trim,0,y,0,w,.103,.156,.014)
  for(const x of [-.88,.88]){
    box(wall,p.inset,x,.594,0,1.43,.64,.132,.025)
    for(const sign of signs){
      for(const offset of [-.52,.52]){
        const a=x+offset
        rod(wall,p.brass,[a-.31*sign,1.1,0],[a+.31*sign,2,0],.031)
        rod(wall,p.brass,[a+.31*sign,2,0],[a-.31*sign,2.918,0],.031)
      }
    }
    ring(wall,p.gold,x,2,0,.25,.025)
    gem(wall,p.trim,x,2,0,.173)
  }
  const draw=at(g,-s*3.616,0,.22,s*PI/2)
  // The tie is on the screen side, with the cloth facing the room.
  curtain(draw,p,s)
  box(draw,p.base,0,1.593,-.05,.093,3.184,.097,.018)
}

function builtIns(g,p,s){
  const back=at(g,0,0,-3.89)
  box(back,p.base,0,2.02,0,7.46,4.04,.153,.04)
  for(const y of [.14,1.05,3.92])box(back,p.trim,0,y,.102,7.5,.143,.142,.026)
  for(const x of [-3.55,-1.97,1.97,3.55]){
    box(back,p.trim,x,2,.162,.158,4,.185,.022)
    for(const y of [.29,1.04,3.71])box(back,p.gold,x,y,.18,.232,.077,.219,.013)
  }
  const rnd=randomStream(s+46)
  const volumes=[p.inset,p.trim,p.leaves,p.leather]
  for(const sign of signs){
    const shelf=at(back,sign*2.76,0,.269)
    box(shelf,p.base,0,.495,0,1.442,.99,.522,.026)
    for(const dx of [-.335,.335]){
      box(shelf,p.trim,dx,.535,.264,.592,.76,.071,.029)
      gem(shelf,p.gold,dx*.61,.544,.333,.071)
    }
    for(let i=0;i<=4;i++){
      const y=1.02+i*.68
      box(shelf,p.trim,0,y,0,1.488,.077,.536,.014)
      box(shelf,p.brass,0,y,.268,1.478,.034,.027)
      if(i===4)break
      if(i===2){
        disk(shelf,p.brass,0,y+.076,0,.205,.077,.16,12)
        const stone=gem(shelf,p.spark,0,y+.309,0,.164)
        stone.scale.y=1.39
        ring(shelf,p.gold,0,y+.329,0,.255,.022)
        continue
      }
      let x=-.673
      while(x<.49){
        const h=.29+rnd()*.298, w=.086+rnd()*.123
        box(shelf,volumes[Math.floor(rnd()*4)],x+w*.5,y+.04+h*.5,.046,w-.012,h,.331)
        for(const dy of [.061,h-.067])box(shelf,p.brass,x+w*.5,y+.04+dy,.214,w-.024,.019,.012)
        x+=w
      }
    }
  }

  const side=at(g,s*3.72,0,0,-s*PI/2)
  box(side,p.base,0,1.946,0,7.449,3.892,.135)
  for(const y of [.13,1.115,3.83])box(side,p.trim,0,y,.098,7.48,.134,.156,.028)
  for(const dx of [-2.955,-1.5,0,1.5,2.955]){
    box(side,p.inset,dx,2.434,.083,1.26,2.17,.037)
    for(const dir of signs)box(side,p.brass,dx+.61*dir,2.432,.11,.045,2.16,.056)
    const mark=at(side,dx,2.49,.153)
    ring(mark,p.brass,0,0,0,.364,.025)
    for(let k=0;k<4;k++){
      const bar=at(mark,0,0,.015)
      bar.rotation.z=k*PI/4
      box(bar,p.gold,0,0,0,.045,k%2?.69:1.02,.042)
    }
    gem(mark,p.spark,0,0,.054,.126).scale.y=1.69
  }
  const divan=at(side,-s*.202,0,.472)
  box(divan,p.base,0,.223,0,3.69,.431,.713,.043)
  box(divan,p.brass,0,.383,0,3.706,.066,.733,.022)
  for(let i=-1;i<=1;i++){
    box(divan,p.leather,i*1.123,.551,.021,1.111,.285,.677,.098)
    box(divan,p.leather,i*1.123,.886,-.201,1.111,.769,.246,.11).rotation.x=-.146
    for(const x of [-.344,0,.344])gem(divan,p.brass,i*1.123+x,.939,-.073,.045)
  }
  for(const dx of signs)box(divan,p.trim,dx*1.787,.629,0,.177,.545,.712,.072)
}

// The observatory looks onto a ringed planet, with a mechanical setting circle
// and an alidade on the room side of the glass.
function firmament() {
  return painted(768,768,(c,w,h)=>{
    const rnd=randomStream(1323)
    const outer=c.createLinearGradient(0,0,w,h)
    outer.addColorStop(0,'#263368')
    outer.addColorStop(.47,'#0b1b3f')
    outer.addColorStop(.78,'#275d8a')
    outer.addColorStop(1,'#76436f')
    c.fillStyle=outer;c.fillRect(0,0,w,h)
    for(let i=0;i<3200;i++){
      const u=rnd(),x=w*u,y=(.85-.72*u+(rnd()+rnd()+rnd()-1.5)*.27)*h
      c.fillStyle=i%3?'#9cc4ff09':'#b975e309'
      c.beginPath();c.arc(x,y,1+rnd()*23,0,tau);c.fill()
    }
    for(let i=0;i<1370;i++){
      const x=rnd()*w,y=rnd()*h,r=.28+2.1*rnd()**7
      c.fillStyle=i%3?'#b0d6f8':'#fff4cc'
      c.beginPath();c.arc(x,y,r,0,tau);c.fill()
      if(i%31===0){
        c.fillRect(x-6,y-.56,12,1.12)
        c.fillRect(x-.56,y-9,1.12,18)
      }
    }
    c.save()
    c.translate(349,360);c.rotate(-.46)
    function rings(offset) {
      for(const [r,s,color] of [[242,24,'#b8a0d0'],[278,10,'#d9ebff'],[296,3,'#94dbe7']]){
        c.beginPath();c.ellipse(0,0,r,r*.193,0,offset,PI+offset)
        c.lineWidth=s;c.strokeStyle=color;c.stroke()
      }
    }
    rings(PI)
    const planet=c.createRadialGradient(-42,59,0,0,0,155)
    planet.addColorStop(.3,'#0c1443');planet.addColorStop(.76,'#284378')
    planet.addColorStop(.93,'#3ea8cf');planet.addColorStop(1,'#ddfbff')
    c.fillStyle=planet;c.shadowColor='#63bfff';c.shadowBlur=34
    c.beginPath();c.arc(0,0,154,0,tau);c.fill()
    c.shadowBlur=0
    c.save();c.clip()
    for(let i=0;i<180;i++){
      c.fillStyle=i%3?'#4a8ccc18':'#b5c8dd1f'
      c.beginPath();c.ellipse(rnd()*312-156,rnd()*312-156,8+rnd()*98,1+rnd()*3,0,0,tau);c.fill()
    }
    c.restore()
    rings(0)
    c.restore()
    c.beginPath();c.arc(541,524,29,0,tau);c.fillStyle='#f5d9ac';c.fill()
    c.beginPath();c.arc(529,534,27,0,tau);c.fillStyle='#29447a';c.fill()
  })
}

function observatory(k,g,p) {
  const dial=at(g,0,2.186,-3.65)
  if(k.ports)k.ports.add(dial,2.968,2.968,0,.062,true)
  else{
    const sky=new T.MeshBasicMaterial({map:firmament(),color:new T.Color(1.22,1.36,1.6)})
    mesh(dial,new T.CircleGeometry(1.484,88),sky,0,0,.062)
  }
  disk(dial,p.base,0,0,-.052,1.753,.174,1.753,64).rotation.x=PI/2
  for(const [r,b,m] of [[1.45,.031,p.spark],[1.518,.065,p.brass],[1.69,.027,p.gold],[1.785,.057,p.trim]]){
    ring(dial,m,0,0,.079,r,b)
  }
  for(let i=0;i<60;i++){
    const n=at(dial,0,0,.113)
    n.rotation.z=tau*i/60
    box(n,p.gold,0,1.611,0,i%5?.013:.046,i%5?.066:.144,.022)
    if(i%15===0)gem(n,p.spark,0,1.375,0,.086).scale.y=1.8
  }
  const pointer=at(dial,0,0,.162)
  pointer.rotation.z=1.09
  rod(pointer,p.gold,[0,1.02,0],[0,1.799,0],.034)
  gem(pointer,p.gold,0,1.034,0,.098).scale.y=1.62
  gem(pointer,p.trim,0,1.659,0,.148)

  const tripod=at(g,-2.348,0,-2.526,.37)
  k.shade(tripod,0,.008,0,1.94,1.66,.69)
  for(let i=0;i<3;i++){
    const leg=at(tripod,0,0,0,tau*i/3)
    rod(leg,p.brass,[0,.058,.646],[0,1.307,.1],.064)
    rod(leg,p.trim,[0,.521,.445],[0,1.305,.1],.096)
    rod(leg,p.gold,[0,.516,.444],[0,.593,.413],.104)
    rod(leg,p.brass,[0,.49,.45],[0,.409,0],.036)
    disk(leg,p.base,0,.054,.65,.111,.1,.077,10)
  }
  disk(tripod,p.base,0,1.285,0,.256,.19,.25,20)
  disk(tripod,p.gold,0,1.393,0,.262,.041,.262,20)
  for(const sign of signs){
    box(tripod,p.brass,0,1.518,sign*.241,.179,.355,.065,.029)
    disk(tripod,p.gold,0,1.683,sign*.274,.113,.121,.101,12).rotation.x=PI/2
  }
  const tube=at(tripod,0,1.686,0)
  tube.rotation.z=-1.104
  for(const [m,y,r,h] of [
    [p.brass,-.76,.072,.48],[p.base,-.984,.111,.108],[p.brass,-.436,.13,.362],
    [p.trim,.155,.207,1.143],[p.brass,-.381,.231,.123],[p.brass,.42,.223,.083],
    [p.gold,.618,.238,.043],[p.base,.834,.274,.394],[p.gold,1.021,.303,.083],
    [p.spark,1.069,.245,.016]
  ])disk(tube,m,0,y,0,r,h,r,24)
  rod(tube,p.brass,[.226,-.315,0],[.226,.299,0],.045)
  // An armillary on the second pedestal, opposite the telescope.
  const globe=at(g,2.566,0,-2.608)
  disk(globe,p.base,0,.138,0,.461,.276,.388,8)
  disk(globe,p.trim,0,.661,0,.294,.975,.243,8)
  for(const y of [.269,1.067])disk(globe,p.gold,0,y,0,.34,.059,.34,8)
  disk(globe,p.brass,0,1.172,0,.34,.155,.454,12)
  ring(globe,p.brass,0,1.827,0,.611,.044).rotation.y=-.48
  for(let i=0;i<3;i++)ring(globe,p.gold,0,1.827,0,.543-i*.023,.023).rotation.set(.499+1.024*i,.121,.362)
  rod(globe,p.brass,[-.229,1.199,0],[.238,2.519,0],.031)
  mesh(globe,new T.SphereGeometry(.188,22,14),p.spark,0,1.827,0)
  k.glow(globe,0,1.838,.214,1.18,0x53deff,.49)
}

function relief(g,m,xy,depth,bevel) {
  const shape=new T.Shape(xy.map(([x,y])=>new T.Vector2(x,y)))
  shape.closePath()
  return mesh(g,new T.ExtrudeGeometry(shape,{depth,bevelSize:bevel,bevelThickness:bevel,bevelSegments:1}),m)
}

function crown(g,p) {
  box(g,p.inset,0,0,0,1.805,1.344,.163,.063)
  for(const side of signs){
    const sword=at(g,0,0,.092)
    sword.rotation.z=side*1.088
    relief(sword,p.steel,[[-.082,-.755],[.082,-.755],[.082,.99],[0,1.39],[-.082,.99]],.04,.013)
    box(sword,p.brass,0,-.84,.03,.465,.088,.084,.015)
    box(sword,p.trim,0,-1.021,.03,.104,.365,.071,.018)
    gem(sword,p.gold,0,-1.223,.041,.102)
  }
  disk(g,p.base,0,0,.164,.686,.115,.686,32).rotation.x=PI/2
  ring(g,p.gold,0,0,.235,.631,.043)
  relief(at(g,0,0,.262),p.gold,[
    [-.297,-.176],[-.444,.248],[-.183,.083],[0,.399],[.183,.083],[.444,.248],[.297,-.176]
  ],.053,.016)
  box(g,p.gold,0,-.279,.283,.656,.087,.094,.021)
  gem(g,p.spark,0,-.015,.352,.091).scale.y=1.53
}

function hearth(k,g,p) {
  const fire=at(g,0,0,-3.802)
  const stone=k.stone(0x85514a),marble=k.stone(0xbf9071)
  const orange=lightPaint(0xff450a,2.8)
  const yellow=lightPaint(0xffb831,4.3)
  const charcoal=k.wood(0x321e22)
  box(fire,stone,0,2.826,.21,3.095,2.164,.346,.022)
  box(fire,p.base,0,1.132,.178,2.705,2.081,.255)
  box(fire,stone,0,.137,.49,3.565,.27,.99,.038)
  box(fire,marble,0,.251,.518,3.666,.115,1.009,.022)
  for(const side of signs){
    for(let i=0;i<4;i++)box(fire,stone,side*1.274,.401+i*.281,.529,.524,.267,.666,.021)
    box(fire,p.brass,side*1.273,1.451,.551,.629,.147,.707,.026)
    box(fire,marble,side*1.521,1.263,.507,.285,1.888,.756,.024)
    for(const y of [.376,2.034])box(fire,p.brass,side*1.52,y,.544,.359,.156,.785,.02)
  }
  // Individual voussoirs span the opening. The projecting central stone is
  // deeper than its neighbours and carries the same inset ruby as the crown.
  const arch=at(fire,0,1.117,.273)
  for(let i=0;i<13;i++){
    const a=i*PI/13+.015,b=(i+1)*PI/13-.015
    const polar=(angle,r)=>[r*cos(angle),.774*r*sin(angle)]
    const points=[polar(a,.959),polar(a,1.395),polar(b,1.395),polar(b,.959)]
    relief(arch,i===6?p.brass:marble,points,i===6?.702:.591,.014)
  }
  gem(arch,p.spark,0,.884,1.005,.089).scale.y=1.47
  box(fire,p.trim,0,2.187,.563,3.694,.197,.908,.043)
  box(fire,p.brass,0,2.273,.558,3.761,.073,.934,.018)
  crown(at(fire,0,3.081,.468),p)
  for(const side of signs){
    for(let j=0;j<3;j++){
      const x=side*(1.284+.2*j), y=2.534+(j%2)*.15
      disk(fire,p.brass,x,2.338,.775,.102,.063,.081,12)
      disk(fire,marble,x,(2.353+y)/2,.775,.063,y-2.353,.063,10)
      gem(fire,yellow,x,y+.085,.775,.045).scale.y=2.3
    }
    k.glow(fire,side*1.451,2.704,.829,1.414,0xff913c,.38)
  }
  for(let i=0;i<3;i++){
    const sign=i%2?1:-1
    rod(fire,charcoal,[-.694,.385+i*.043,.574+.153*sign],[.724,.388+i*.046,.581-.105*sign],.116,9)
  }
  const rnd=randomStream(4768), flames=[]
  for(let i=0;i<13;i++){
    const x=(i-6)*.119, h=(.31+rnd()*.468)*(1.42-x*x)
    const tongue=at(fire,x,.452,.614+rnd()*.109)
    tongue.rotation.z=.408*(rnd()-.5)
    disk(tongue,orange,0,h*.19,0,.085,h*.38,.162,7)
    disk(tongue,orange,0,h*.687,0,.163,h*.64,.005,7)
    disk(tongue,yellow,0,h*.283,.113,.093,h*.573,.003,7)
    k.batch(tongue)
    tongue.children.forEach(o=>o.userData.dynamic=true)
    const spark=gem(fire,orange,x,.866+rnd()*.599,.687,.021)
    spark.userData.dynamic=true
    flames.push({tongue,spark,x})
  }
  for(let i=-4;i<=4;i++)rod(fire,p.base,[i*.192,.303,.849],[i*.192,.697,.844],.032,8)
  rod(fire,p.base,[-.84,.612,.84],[.84,.612,.84],.052)
  const ember=k.glow(fire,0,.832,.97,3.598,0xff6e1d,.68)
  return t=>{
    ember.material.opacity=.65+.05*sin(t*7)+.037*sin(t*19)
    for (const {tongue,spark,x} of flames){
      const age=(.52*t+2+x*3.37)%1
      tongue.scale.y=.9+.17*sin(t*6+12*x)+.109*cos(t*11-5*x)
      tongue.rotation.z=.16*sin(4.3*t+9*x)-x*.18
      spark.position.y=.64+age*.99
      spark.position.x=x+.067*sin(t*2+age*8)
      spark.scale.setScalar(sin(PI*age))
    }
  }
}

export function buildSuites(kit) {
  const {stage,wood,metal,leather,batch}=kit
  const root=at(stage,0,0,0)
  root.name='Gallery alcoves'
  let animateFire
  for(const s of signs){
    const red=s>0
    const room=at(root,15.95*s,0,-9.43)
    const p={
      base:red?wood(0x491e23):metal(0x213246),
      trim:red?wood(0x8d422d):metal(0x456587),
      brass:metal(0xad6e3a),gold:metal(0xf1bd67),steel:metal(0xe8ccae),
      inset:wood(red?0x98142a:0x185981),leaves:wood(0xab844e),
      leather:leather(red?0xbe2b33:0x24598b),
      cloth:new T.MeshStandardMaterial({color:red?0xac1232:0x194586,roughness:.94,side:T.DoubleSide}),
      spark:lightPaint(red?0xff3010:0x6adfff,1.79)
    }
    carpet(room,red,p)
    builtIns(room,p,s)
    divider(room,p,s)
    if(red)animateFire=hearth(kit,room,p)
    else observatory(kit,room,p)
    // Short rods at the sides keep the sightline above the games unobstructed.
    for(const sign of signs){
      const post=at(room,sign*3.049,0,3.213)
      box(post,p.base,sign*.507,1.591,-.076,.162,3.182,.167,.028)
      for(const y of [.12,3.109])box(post,p.brass,sign*.507,y,-.076,.238,.15,.237,.019)
      curtain(post,p,sign)
    }
  }
  batch(root)
  return animateFire
}
