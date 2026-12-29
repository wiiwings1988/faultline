// Table projectors. XZ unit disk, Y up. The host positions and scales the whole
// projector and supplies the clock, so opening a menu can pause all three stories.
import * as T from 'three'
import {mapLayout,mapSize} from '../../../../../domain/shared.ts'

const {sin, cos, PI, sqrt, abs, max, exp} = Math
const TAU = PI * 2
const vec = (x, y, z) => new T.Vector3(x, y, z)
const up = vec(0, 1, 0)
const faces = new Map()
const paint = new T.MeshBasicMaterial({vertexColors: true, color: new T.Color(.44,.39,.36)})
const brass = 0xffb83d
const cyan = 0x24f8ff
const ice = 0xdbffff

// Projected miniatures are self-illuminated. Bake a miniature key and rim light
// into the vertices so the red and blue pieces stay readable under a cyan lamp.
// All parts rigidly attached to each other become a single draw.
class Casting {
  xyz = []
  rgb = []

  shape(key, factory, color, center, scale, rotation, power = 0) {
    if (!faces.has(key)) {
      const g = factory()
      faces.set(key, g.index ? g.toNonIndexed() : g)
    }
    const {position, normal} = faces.get(key).attributes
    const q = rotation?.isQuaternion ? rotation : new T.Quaternion().setFromEuler(new T.Euler(...(rotation || [])))
    const m = new T.Matrix4().compose(vec(...center), q, vec(...scale))
    const n = new T.Matrix3().getNormalMatrix(m)
    const v = vec(), tint = new T.Color(color)
    const luma = tint.r*.24 + tint.g*.62 + tint.b*.14
    tint.lerp(new T.Color(luma,luma,luma),power ? .028 : .19)
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position, i).applyMatrix4(m)
      this.xyz.push(v.x, v.y, v.z)
      v.fromBufferAttribute(normal, i).applyNormalMatrix(n)
      const k = power || .32 + .91 * max(0, -.53*v.x + .76*v.y + .37*v.z)
      const rim = power ? 0 : .49 * max(0, .65*v.x + .24*v.y - .72*v.z)
      this.rgb.push(tint.r * (k + rim*.64), tint.g * (k + rim*.88), tint.b * (k + rim))
    }
  }
  box(c, x,y,z, w,h,d, rot, light) {
    this.shape('box', () => new T.BoxGeometry(), c, [x,y,z], [w,h,d], rot, light)
  }
  gem(c, x,y,z, rx,ry,rz, light, rot) {
    this.shape('gem', () => new T.IcosahedronGeometry(1), c, [x,y,z], [rx,ry,rz], rot, light)
  }
  column(c, x,y,z, top,foot,h, sides = 8, light, rot) {
    const r = max(top, foot)
    const a = top/r, b = foot/r
    this.shape('c'+[sides,a,b].join(','), () => new T.CylinderGeometry(a,b,1,sides), c, [x,y,z], [r,h,r], rot, light)
  }
  rod(c, a, b, r, light, end = r) {
    const d = vec(...b).sub(vec(...a))
    const mid = vec(...a).addScaledVector(d,.5)
    this.column(c, mid.x,mid.y,mid.z, end,r,d.length(),6,light,
      new T.Quaternion().setFromUnitVectors(up,d.normalize()))
  }
  ring(c,x,y,z,r,width, light, angle = 0, sweep = TAU) {
    this.shape('r'+[r,width,angle,sweep].join(','), () =>
      new T.RingGeometry(r-width,r,Math.ceil(72*sweep/TAU),1,angle,sweep),
      c,[x,y,z],[1,1,1],[-PI/2,0,0],light)
  }
  finish(parent, amount = 1) {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.xyz,3))
    g.setAttribute('color', new T.Float32BufferAttribute(this.rgb,3))
    const object = amount === 1 ? new T.Mesh(g,paint) : new T.InstancedMesh(g,paint,amount)
    // Already batched in projector space. Don't fold into the room's static
    // draw lists: some batches are mounted on moving parents or rotating joints.
    object.userData.dynamic = true
    if (amount > 1) object.frustumCulled = false
    parent.add(object)
    return object
  }
}

function instances(parent, piece, count, update) {
  const mesh = piece.finish(parent,count)
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const pose = new T.Object3D()
  return time => {
    for (let i=0; i<count; i++) {
      update(pose,time,i)
      pose.updateMatrix()
      mesh.setMatrixAt(i,pose.matrix)
    }
    mesh.instanceMatrix.needsUpdate = true
  }
}

function projector(stage,kind) {
  const model = new Casting()
  const [deep,surface,grid,edge] = {
    siege: [0x0a4564,0x0e5768,0x168997,cyan],
    duel: [0x4b1b0a,0x522914,0x994312,0xff8f18],
    colony: [0x164437,0x458335,0x61a03b,0xbcff52],
  }[kind]
  model.column(deep,0,.023,0,.993,.956,.045,72)
  model.column(surface,0,.049,0,.96,.988,.01,72,.84)
  for (let i=-7;i<=7;i++) {
    const v=i*.12, span=2*sqrt(.938**2-v*v)
    model.box(grid,0,.055,v,span,.002,.004,null,.85)
    model.box(grid,v,.055,0,.004,.002,span,null,.85)
  }
  model.ring(edge,0,.057,0,.981,.009,2.2)
  for (let i=0;i<12;i++) {
    const a=i*TAU/12
    model.ring(edge,0,.058,0,.954,.017,1.45,a,.37)
    for (let j=0;j<3;j++) {
      const b=a+.422+j*.035
      model.box(edge,.936*cos(b),.06,.936*sin(b),.043,.005,.008,[0,-b,0],1.9)
    }
  }
  const sparks = new Casting()
  sparks.gem(edge,0,0,0,.006,.017,.006,3)
  const flicker = instances(stage,sparks,44,(o,t,i)=>{
    const u = (t*(.26+.09*sin(i)) + i*.618) % 1
    const a=i*2.4+t*.08, r=.90+.05*sin(91*i)
    o.position.set(r*cos(a),.06+u*(.27+.21*cos(5*i)),r*sin(a))
    o.scale.setScalar(sin(u*PI))
  })
  return {model,flicker}
}

function citadel(m) {
  const stone=0xffefd3, trim=0xc08b47, roof=0x204ff6, shadow=0x22335a
  function turret(x,z,r,h,spire) {
    m.column(shadow,x,.135,z,r*1.09,r*1.4,.09)
    m.column(stone,x,(h+.135)/2,z,r,r*1.08,h-.135)
    m.column(trim,x,h-.016,z,r*1.13,r,.035)
    m.column(stone,x,h+.015,z,r*1.14,r*1.14,.026)
    for(let i=0;i<6;i++){
      const a = i*PI/3
      m.box(shadow,x+r*sin(a),h-.093,z+r*cos(a),r*.23,.067,.012,[0,a,0])
    }
    m.column(0x0a2c99,x,h+.046,z,r*1.39,r*1.4,.032)
    m.column(roof,x,h+.057+spire/2,z,.004,r*1.43,spire)
    m.column(brass,x,h+.073+spire,z,.002,.018,.072,6,1.6)
  }
  // Main keep, curtain wall, gate with a gilded arch and projecting battlements.
  m.box(stone,0,.315,-.475,.491,.352,.26)
  m.column(roof,0,.529,-.481,.06,.297,.16,4,0,[0,PI/4,0])
  turret(.058,-.527,.127,.608,.269)
  turret(-.26,-.46,.088,.52,.198)
  turret(.29,-.425,.078,.426,.194)
  m.box(stone,0,.234,-.25,.683,.196,.145)
  m.box(trim,0,.311,-.25,.702,.021,.163)
  for(let i=-5;i<=5;i++) m.box(stone,i*.06,.353,-.195,.036,.049,.045)
  for(const s of [-1,1]) {
    turret(s*.312,-.231,.069,.357,.147)
    turret(s*.137,-.198,.056,.412,.129)
    m.box(stone,s*.093,.247,-.149,.03,.213,.059)
  }
  m.box(shadow,0,.211,-.167,.13,.151,.042)
  for(let i=0;i<=8;i++){
    const a=i*PI/8
    m.box(trim,.079*cos(a),.284+.079*sin(a),-.139,.038,.034,.044,[0,0,a])
  }
  for(let i=-2;i<=2;i++) m.box(trim,i*.023,.226,-.142,.008,.16,.012)
  // The blue pennant hangs off the portcullis tower.
  m.box(roof,.215,.256,-.111,.096,.196,.018)
  m.box(brass,.215,.259,-.098,.049,.049,.012,[0,0,PI/4],1.6)
  m.box(brass,.215,.359,-.111,.116,.012,.019)
  m.column(brass,.058,.958,-.527,.005,.006,.148,6,1.45)
  m.gem(0xffda8a,.058,1.034,-.527,.013,.016,.013,2.4)
}

// A forked pennant on the tallest spire: move only the free end of the cloth.
function pennant(root) {
  const strip = new T.PlaneGeometry(.228,.089,12,4)
  const {position,uv}=strip.attributes
  const color=[]
  const tone=new T.Color()
  for(let i=0;i<position.count;i++){
    const u=uv.getX(i), v=uv.getY(i)
    const gold=v===0 || v===1 || abs(u-.26)*3+abs(v-.5)<.31
    tone.set(gold?0xffd358:0x164fef).multiplyScalar(1.3)
    color.push(tone.r,tone.g,tone.b)
    const notch = max(0,u-.7)*.18*(1-abs(v-.5)*2)
    position.setX(i,u*.228-notch)
  }
  strip.setAttribute('color',new T.Float32BufferAttribute(color,3))
  const flag = new T.Mesh(strip,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}))
  flag.position.set(.058,.984,-.527)
  flag.userData.dynamic=true
  root.add(flag)
  return t=>{
    for(let i=0;i<position.count;i++){
      const u=uv.getX(i), wave=u*8-t*4
      position.setY(i,(uv.getY(i)-.5)*.089+.014*u*sin(wave))
      position.setZ(i,.036*u*cos(wave))
    }
    position.needsUpdate=true
  }
}

function siege(root,m) {
  const basalt=[0x136174,0x165164,0x167885,0x185068,0x208491]
  // Light follows each break of slope. Leave a channel through the cliffs.
  for(const s of [-1,1]) for(let i=0;i<15;i++) {
    const a=-.87+i*.127, r=.792+.03*sin(i*87+s)
    const x=s*r*cos(a), z=r*sin(a)
    const h=.077+.064*(1+sin(i*1.23+s))+(i<5 ? .057 : 0)
    m.column(basalt[(i+2+s)%5],x,.055+h/2,z,.089,.14,h,5)
    m.column(cyan,x,.055+h,z,.09,.091,.009,5,1.31)
    m.column(0x268a96,x,.062+h,z,.08,.083,.01,5)
  }
  m.column(0x194557,0,.098,-.388,.443,.496,.086,10)
  m.column(cyan,0,.143,-.388,.445,.445,.009,10,1.8)
  m.column(0x177886,0,.149,-.388,.428,.428,.012,10)
  for(let i=0;i<17;i++){
    const x = (i-8)*.079
    const z = u => .215+.091*sin(u*5.8+.4)
    m.rod(0x1294cd,[x,.031,z(x)],[x+.079,.031,z(x+.079)],.066,1)
    m.rod(0x59edff,[x,.095,z(x)],[x+.079,.095,z(x+.079)],.012,1.85)
  }
  for(let i=0;i<13;i++) {
    const z=i*.067-.1
    m.box(i%2?0x425566:0x38485f,0,.108-z*.054,z,.402,.056,.065)
    for(const s of [-1,1]) m.box(0x23bacf,.198*s,.135-z*.054,z,.013,.009,.065,null,1.35)
  }
  citadel(m)
  const wind=pennant(root)
  const towers = [[-.59,-.09],[.56,.103],[-.444,.483]]
  for (const [x,z] of towers) {
    m.column(0x29445b,x,.184,z,.102,.161,.252)
    m.column(0x997450,x,.222,z,.071,.101,.215)
    m.column(brass,x,.302,z,.114,.071,.063)
    m.column(0x1d293b,x,.332,z,.114,.114,.027)
    m.column(cyan,x,.357,z,.049,.059,.032,8,2)
    for(let i=0;i<6;i++){
      const a=i*PI/3
      m.rod(0xead19b,[x+.14*sin(a),.064,z+.14*cos(a)],[x+.096*sin(a),.281,z+.096*cos(a)],.019,0,.014)
      m.box(0xffefc7,x+.092*sin(a),.367,z+.092*cos(a),.049,.064,.04,[0,a,0])
    }
  }
  const shell = new Casting()
  shell.gem(0xc9072b,0,.044,.018,.054,.043,.083)
  shell.gem(0xff4225,0,.055,-.036,.06,.042,.056)
  shell.box(0xff8b4a,0,.084,.008,.011,.009,.089,null,2.6)
  for(const s of [-1,1]){
    shell.gem(0xffde72,s*.026,.065,-.079,.011,.008,.011,3)
    shell.rod(0xff142d,[s*.031,.053,-.041],[s*.073,.091,-.068],.017,1.1)
    shell.rod(0xff5433,[s*.073,.091,-.068],[s*.068,.011,-.097],.017,1.2,.002)
    for(let i=0;i<3;i++){
      const z=i*.043-.04
      shell.rod(0xb6112e,[s*.023,.036,z],[s*.079,.061,z],.011)
      shell.rod(0xff3344,[s*.079,.061,z],[s*.096,.007,z+.02],.01,1,.002)
    }
  }
  // Shrink into the gate and respawn at the near edge, staggered by half a file.
  const swarm=instances(root,shell,10,(o,t,i)=>{
    const u=(i*.1+.109*t)%1, z=.83-.885*u
    o.position.set((i%2 ? .104 : -.104)+.015*sin(9*t+i),.14-z*.057+.007*sin(22*t+i),z)
    o.rotation.set(.05,.11*sin(i+7*t),.088*sin(t*16+i))
    o.scale.setScalar(Math.min(1,u*17,(1-u)*20))
  })
  const shots=new Casting(), flare=new Casting()
  shots.gem(ice,0,0,0,.026,.026,.026,5)
  shots.rod(cyan,[0,0,0],[0,0,-.14],.022,2,.001)
  flare.gem(0xffaf37,0,0,0,.074,.116,.074,4)
  flare.ring(0xff9341,0,.013,0,.166,.019,3)
  for(let i=0;i<7;i++) flare.rod(0xffda87,[0,.025,0],[.14*sin(i*2.4),.11+.047*sin(i),.14*cos(i*2.4)],.011,3,.001)
  const impact = instances(root,flare,3,(o,t,i)=>{
    const u = (t*.68+i/3)%1
    o.position.set(i===1 ? .103 : -.099,.14,.51-i*.181)
    o.scale.setScalar(u>.39&&u<.57 ? sin((u-.39)*PI/.18) : 0)
  })
  const tangent = vec()
  const forward = vec(0,0,1)
  const flight = instances(root,shots,3,(o,t,i)=>{
    const u=(t*.68+i/3)%1/.41
    if (u>1) {o.scale.setScalar(0); return}
    const [x,z]=towers[i], dx=(i===1 ? .103 : -.099)-x, dz=.51-i*.181-z
    o.position.set(x+dx*u,.383-.24*u+.64*u*(1-u),z+dz*u)
    o.quaternion.setFromUnitVectors(forward,tangent.set(dx,.4-1.28*u,dz).normalize())
    o.scale.setScalar(1)
  })
  return t=>{swarm(t);flight(t);impact(t);wind(t)}
}

// Two different machines share a rig: an exposed piston striker and a low,
// plate-armoured counterpuncher. Each has a grounded chassis, a sprung thorax,
// and a ram on a sliding rail. They face local +X; alternate on a shared beat.
function pugilist(root,side) {
  const left=side<0
  const hull=left?0xea5913:0xe79a36, panel=left?0xfa9b37:0xffd681
  const trim=left?0xff9a22:0xffd559, lit=left?0xffcf53:0xffeac6
  const joint=0x4c2114, core=0x73290e
  const frame = new T.Group()
  root.add(frame)
  frame.position.set(side*.462,0,0)
  frame.rotation.y=left?-.14:PI+.14
  const legs=new Casting()
  for (const s of [-1,1]) {
    const x=.107*s, z=.139*s, k=.123+.077*s
    legs.column(joint,x,.073,z,.127,.135,.023,8)
    legs.box(joint,x+.01,.102,z,.236,.061,.165)
    legs.box(hull,x+.021,.139,z,.202,.049,.146)
    legs.box(lit,x+.117,.145,z,.017,.028,.144,null,2.4)
    legs.rod(core,[x,.137,z],[k,.306,z],.062,0,.081)
    legs.rod(trim,[x+.04,.148,z+s*.056],[k+.047,.302,z+s*.063],.018,2)
    legs.rod(joint,[k,.304,z],[0,.45,s*.071],.067,0,.092)
    legs.rod(hull,[k,.304,z],[0,.453,s*.071],.058,0,.067)
    legs.column(joint,k,.306,z,.073,.073,.151,10,0,[PI/2,0,0])
    legs.column(panel,k,.306,z+s*.079,.047,.047,.026,8,1,[PI/2,0,0])
    legs.column(lit,k,.306,z+s*.095,.019,.019,.014,6,3,[PI/2,0,0])
  }
  legs.box(core,0,.433,0,.22,.12,.289)
  legs.column(trim,0,.465,0,.133,.136,.023,10,2.2)
  legs.column(joint,0,.496,0,.117,.119,.117)
  legs.finish(frame)
  const chest=new Casting(), carriage=new T.Group()
  frame.add(carriage)
  chest.box(joint,0,.123,0,.24,.277,.285)
  chest.box(hull,.023,.155,0,.285,.191,.304,[0,0,-.09])
  chest.box(core,.161,.154,0,.05,.114,.188)
  for(let i=0;i<3;i++) chest.box(trim,.189,.121+.033*i,0,.014,.014,.159,null,2.25)
  chest.box(joint,.037,.269,0,.181,.101,.157)
  chest.box(panel,.067,.323,0,.206,.063,.185)
  chest.box(lit,.129,.279,0,.03,.031,.148,null,3.4)
  chest.box(trim,.033,.353,0,.192,.014,.19,null,2.1)
  for (const s of [-1,1]) {
    chest.box(left?hull:panel,-.03,.186,s*.197,.23,.173,.149,[s*.19,0,0])
    chest.box(trim,-.022,.275,s*.21,.22,.021,.144,[s*.19,0,0],2.6)
    chest.box(core,-.029,.187,s*.277,.122,.084,.014)
    chest.box(lit,-.029,.19,s*.29,.091,.022,.013,null,3.2)
    if(left) {
      chest.column(joint,-.129,.284,.093*s,.032,.043,.219)
      chest.column(trim,-.129,.388,.093*s,.041,.041,.041,8,2)
    } else {
      chest.box(hull,-.103,.258,.181*s,.222,.184,.169,[0,0,.19])
      chest.box(trim,-.121,.353,.18*s,.225,.022,.17,[0,0,.19],2.25)
    }
  }
  // Off arm guarding the visor, close arm punching into the other machine's guard.
  chest.rod(joint,[0,.16,-.22],[.125,.018,-.21],.063)
  chest.rod(panel,[.125,.018,-.21],[.223,.107,-.15],.073)
  chest.box(trim,.242,.132,-.132,.103,.108,.121,null,1.55)
  chest.box(joint,.081,.123,.188,.198,.085,.112)
  chest.box(lit,.119,.137,.242,.17,.023,.017,null,2)
  chest.finish(carriage)
  const arm=new Casting()
  arm.box(joint,-.07,0,0,.229,.077,.103)
  arm.box(hull,.008,0,0,.167,.13,.133)
  arm.box(trim,.006,.065,0,.158,.014,.111,null,2.3)
  arm.box(core,.087,0,0,.127,.143,.145)
  if(left){
    for(let i=-1;i<=1;i++){
      arm.box(panel,.142,.046*i,0,.079,.04,.163)
      arm.box(lit,.183,.046*i,0,.013,.036,.159,null,2.8)
    }
  }else{
    arm.column(panel,.143,0,0,.129,.14,.074,8,0,[0,0,-PI/2])
    arm.column(trim,.176,0,0,.122,.128,.022,8,2.2,[0,0,-PI/2])
    arm.column(core,.194,0,0,.096,.104,.023,8,0,[0,0,-PI/2])
    arm.column(lit,.211,0,0,.052,.058,.026,6,2.3,[0,0,-PI/2])
  }
  const fist=arm.finish(carriage)
  return (swing,recoil,load,t) => {
    const breath=sin(t*4.5+side)
    carriage.position.set(.069*swing-.046*recoil-.039*load,.467+.009*breath-.045*load-.028*recoil,0)
    carriage.rotation.z = -.075-.118*swing+.225*recoil-.058*load+.024*breath
    carriage.rotation.y = .41*swing-.077*recoil
    fist.position.set(.137+.106*swing-.066*load,.122+.111*swing+.021*breath,.159-.067*swing)
    fist.rotation.z = -.123+.34*swing-.227*load
    fist.rotation.y = .21*swing
  }
}

function duel(root,m) {
  for(const r of [.279,.619,.772,.826]) m.ring(0xff931c,0,.062,0,r,.015,1.84)
  for(let i=0;i<8;i++){
    const a=i*TAU/8
    m.ring(0xffb02c,0,.065,0,.814,.035,1.95,a,.452)
    m.box(0xff9919,.712*sin(a),.061,.712*cos(a),.017,.005,.091,[0,a,0],1.7)
  }
  m.box(0xff8022,0,.059,0,.009,.002,1.47,null,1.8)
  const left=pugilist(root,-1), right=pugilist(root,1)
  const spark = new Casting(), star=new Casting()
  spark.gem(0xffdf82,0,0,0,.014,.031,.014,3)
  star.gem(0xffdd77,0,0,0,.116,.134,.116,5)
  for(let i=0;i<8;i++){
    const a=TAU*i/8
    star.rod(0xffaf2d,[0,0,0],[.178*cos(a),.237*sin(a),.138*sin(i*3.6)],.027,3.7,.002)
  }
  const flash=star.finish(root)
  const shards=instances(root,spark,19,(o,u,i)=>{
    const a=i*2.4,r=(.121+.224*abs(sin(i)))*u
    o.position.set(r*cos(a),.57+(.578+.431*sin(i*19))*u-1.04*u*u,r*sin(a))
    o.scale.setScalar(u>0 ? 1-u : 0)
    o.rotation.set(i+6*u,0,i*7+12*u)
  })
  const beat=(u,c,w)=>exp(-(((u-c)/w)**2))
  return t=>{
    const cycle=(t*.87)%2, u=cycle%1
    const swing=beat(u,.495,.122), recoil=beat(u,.593,.104), load=beat(u,.244,.131)
    const striker=cycle<1 ? left : right
    const guard=cycle<1 ? right : left
    striker(swing,0,load,t)
    guard(.067,recoil,0,t)
    flash.position.set(cycle<1 ? .113 : -.116,.574,.075)
    flash.scale.setScalar(beat(u,.478,.051))
    shards(Math.min(1,max(0,(u-.468)*2.79)))
  }
}

function homestead(m,x,z,s) {
  const body=0xffbb56,dark=0x612d21,red=0xdd3417
  m.column(0x29461c,x,.063,z,.331*s,.331*s,.008,9)
  m.column(dark,x,.066+.016*s,z,.208*s,.222*s,.032*s,8)
  m.column(body,x,.066+.113*s,z,.186*s,.199*s,.181*s,8)
  for(let j=0;j<8;j++){
    const a=j*PI/4
    m.column(dark,x+cos(a)*.203*s,.066+.11*s,z+sin(a)*.203*s,.018*s,.024*s,.228*s,5)
  }
  m.column(dark,x,.066+.292*s,z,.082*s,.298*s,.18*s,8)
  m.column(red,x,.066+.31*s,z,.068*s,.298*s,.17*s,8)
  m.column(brass,x,.066+.399*s,z,.047*s,.083*s,.023*s,8,1.48)
  m.box(dark,x,.066+.091*s,z+.213*s,.111*s,.18*s,.092*s)
  m.box(0xff9e1e,x,.066+.068*s,z+.264*s,.071*s,.114*s,.016*s,null,1.48)
  for(const side of [-1,1]) {
    m.rod(0xffebbd,[x+side*.149*s,.066+.237*s,z+.138*s],
      [x+side*.217*s,.066+.394*s,z+.147*s],.038*s,0,.003*s)
  }
  m.column(dark,x-.094*s,.066+.371*s,z-.064*s,.032*s,.037*s,.225*s,6)
}

function reactor(m,x,z,s) {
  const slate=0x1c335b, shell=0xd2f6ef, plate=0x3066ce
  m.column(0x274733,x,.063,z,.334*s,.342*s,.012,10)
  m.column(slate,x,.066+.102*s,z,.198*s,.243*s,.209*s)
  m.column(shell,x,.066+.207*s,z,.189*s,.229*s,.071*s)
  m.column(plate,x,.066+.249*s,z,.147*s,.183*s,.023*s)
  m.column(slate,x,.066+.316*s,z,.106*s,.121*s,.122*s)
  m.column(cyan,x,.066+.373*s,z,.113*s,.113*s,.03*s,10,2.5)
  m.column(shell,x,.066+.399*s,z,.097*s,.12*s,.039*s)
  for(let i=0;i<6;i++){
    const a=i*TAU/6
    m.box(plate,x+.206*s*sin(a),.066+.097*s,z+.206*s*cos(a),.117*s,.196*s,.189*s,[0,a,0])
    m.box(shell,x+.225*s*sin(a),.066+.171*s,z+.225*s*cos(a),.123*s,.065*s,.164*s,[0,a,0])
    m.box(cyan,x+.305*s*sin(a),.066+.127*s,z+.305*s*cos(a),.086*s,.052*s,.02*s,[0,a,0],2.1)
  }
}

function colony(root,m) {
  const gold=0xc3ad4b
  // Forked dirt track connecting the two settlements.
  for (const x of [-.23,0,.23]) m.rod(gold,[0,.031,.013],[x,.031,.62],.067,1)
  m.rod(gold,[-.382,.031,.199],[.324,.031,.183],.074,1)
  homestead(m,-.462,-.062,1.1)
  homestead(m,-.285,.494,.671)
  reactor(m,.441,-.118,1.11)
  reactor(m,.353,.421,.57)
  for(let i=0;i<12;i++){
    const a=i*.265+.164
    const x=-.465+.378*cos(a),z=-.077-.389*sin(a)
    m.column(0x7a3e1e,x,.157,z,.037,.047,.198,5)
    m.column(0xffd28a,x,.29,z,.001,.037,.071,5)
  }
  // Pine forest at the foot of bare mountains towards the back of the board.
  for(let i=0;i<19;i++){
    const a=.85+i*.082, r=.76+.053*sin(i*27)
    const x=r*cos(a), z=-r*sin(a), h=.176+.139*cos(i*17)
    m.column(0x6c8d65,x,.056+h/2,z,.026,.108,h,6)
    if(h>.21) m.column(0xe1eada,x,.056+h,z,.001,.047,.089,6)
    const tx=x*.79, tz=z*.757
    m.column(0x704126,tx,.142,tz,.014,.019,.194,5)
    m.column(0x136043,tx,.181+h*.28,tz,.005,.078,.126+h*.41,6)
    m.column(0x319e3f,tx,.245+h*.35,tz,.004,.058,.131+h*.17,6)
    m.column(0x92c633,tx,.313+h*.398,tz,.001,.041,.113,6)
  }
  for(let i=0;i<24;i++){
    const a=.65+i*.094
    const x=.831*cos(a),z=.807*sin(a)
    m.gem(i%2?0x57922c:0xbddb44,x,.081,z,.053,.035+.032*cos(i),.049)
  }
  const smoke=new Casting()
  smoke.gem(0xd5d8a3,0,0,0,.052,.05,.041)
  const puffs=instances(root,smoke,13,(o,t,i)=>{
    const small=i>=8, k=small ? .671 : 1.1
    const u=(i/(small?5:8)+.313*t)%1
    o.position.set((small?-.285:-.462)-.094*k+.152*u*u+.017*sin(4*t+i),
      .066+.473*k+.356*u,(small ? .494 : -.062)-.064*k-.116*u)
    o.scale.setScalar((.446+.71*u)*k*sin(u*PI))
    o.rotation.set(u,i,u*3.5)
  })
  const crystal=new Casting()
  crystal.column(0x21caff,0,.063,0,.001,.078,.126,5,1.63)
  crystal.column(0x2880fe,0,-.063,0,.078,.001,.126,5,1.5)
  crystal.ring(cyan,0,0,0,.126,.013,1.89)
  const beacon=crystal.finish(root)
  const pulse=new Casting()
  pulse.ring(0x8dffff,0,0,0,.173,.017,2.67)
  const wave=pulse.finish(root)
  return t=>{
    puffs(t)
    beacon.position.set(.441,.718+.032*sin(t*3),-.118)
    beacon.rotation.set(.232,t*1.67,.25*cos(1.9*t))
    const u=(t*.68)%1
    wave.position.set(.441,.561+.311*u,-.118)
    wave.scale.setScalar(sin(u*PI))
  }
}

export function buildDiorama(root,kind) {
  const {model,flicker}=projector(root,kind)
  const animate={siege,duel,colony}[kind](root,model)
  model.finish(root)
  const update=t=>{animate(t);flicker(t)}
  update(0)
  return update
}

// The waiting grid and the miniature are independent. An unselected map
// never borrows another room's terrain or the last local import.
export function buildTableLens(root,kind){
  const standby=new T.Group()
  root.add(standby)
  const {model,flicker}=projector(standby,kind)
  model.finish(standby)
  let source,miniature,skirmish,animate
  return (t,map,playing)=>{
    if(source!==map){
      if(miniature){
        miniature.removeFromParent()
        miniature.geometry.dispose()
        miniature=undefined
      }
      source=map
      if(map)miniature=mapModel(standby,map)
    }
    // A battle vignette denotes a running match. No combat state, unit
    // locations or player vision are sent to the public lobby.
    if(playing&&!skirmish){
      skirmish=new T.Group()
      root.add(skirmish)
      animate=buildDiorama(skirmish,kind==='duel'?'duel':'siege')
    }
    if(skirmish)skirmish.visible=playing
    standby.visible=!playing
    if(playing)animate(t)
    else flicker(t)
  }
}

function mapModel(root,map){
  const builtin=typeof map==='string'
  const layout=builtin?mapLayout(map):map.layout
  const {width,height}=builtin?mapSize(map):map.size
  const scale=1.55/Math.hypot(width,height)
  const project=p=>[(p.x-width/2)*scale,(p.y-height/2)*scale]
  const m=new Casting()
  const w=width*scale,h=height*scale
  for(const side of [-1,1]){
    m.box(cyan,side*w/2,.068,0,.009,.008,h,null,1.5)
    m.box(cyan,0,.068,side*h/2,w,.008,.009,null,1.5)
  }
  const starts=layout.starts.length?layout.starts:layout.homes
  const size=starts.length<=2 ? .63 : starts.length<=4 ? .49 : .35
  for(const [i,p] of starts.slice(0,12).entries()){
    const [x,z]=project(p)
    const side=Number.isInteger(p.team)?p.team%2:i%2
    if(side)reactor(m,x,z,size)
    else homestead(m,x,z,size)
  }
  for(const rock of layout.rocks.slice(0,64)){
    const [x,z]=project(rock)
    const r=T.MathUtils.clamp(rock.r*scale,.018,.075)
    m.column(0x578999,x,.069+r*.5,z,r*.65,r,r,6)
  }
  for(const p of layout.ores.slice(0,96)){
    const [x,z]=project(p)
    m.gem(0x46deff,x,.102,z,.025,.048,.024,2.4)
  }
  return m.finish(root)
}
