// Counter close-up. All distances are in metres, with the serving surface
// at y=0. The middle stays clear for the innkeeper's two forelimbs.
import * as T from 'three'
import {box,disk,mesh,path,rod,painted,lightPaint,randomStream} from './workshop.mjs'

const {PI,sin,cos}=Math
const tau=2*PI
function at(parent,x,y,z){
  const root=new T.Group()
  root.position.set(x,y,z)
  parent.add(root)
  return root
}
function ring(root,m,x,y,z,r,t){
  return mesh(root,new T.TorusGeometry(r,t,6,28),m,x,y,z)
}
function turned(root,m,profile,sides=24){
  return mesh(root,new T.LatheGeometry(profile.map(([r,h])=>new T.Vector2(r,h)),sides),m)
}

// One longitudinal grain field across the whole top, including the front
// bevel. The three strips take separate slices, never repeated tiles.
function figuredOak(kit){
  const oak=kit.wood(0xffffff).clone()
  oak.roughness=.32
  oak.map=painted(1536,256,(c,w,h)=>{
    const random=randomStream(2027)
    const g=c.createLinearGradient(0,0,0,h)
    for(const [y,color] of [[0,'#693020'],[.16,'#a34d29'],[.58,'#b06036'],[.92,'#cb7840'],[1,'#67301d']])g.addColorStop(y,color)
    c.fillStyle=g
    c.fillRect(0,0,w,h)
    for(let j=0;j<680;j++){
      const u=random()*1.4-.4,v=random()*1.2-.1
      const span=.048+random()**2*.7
      c.lineWidth=.35+random()**3*3.2
      c.strokeStyle=random()<.5?'#42160e4b':'#ffb86441'
      c.beginPath()
      for(let i=0;i<=24;i++){
        const x=u+span*i/24
        const d=(x-.66)**2*260+(v-.68)**2*32
        const y=v+.025*sin(16*x+2*v)+.007*sin(32*x+7*v)+(v-.68)*Math.exp(-d)
        c.lineTo(x*w,y*h)
      }
      c.stroke()
    }
    for(let i=0;i<410;i++){
      const x=random()*w,y=random()*h
      c.fillStyle=i%3?'#43150643':'#ffdf9c63'
      c.fillRect(x,y,1+random()**3*32,.5+random())
    }
    // Old, incomplete tankard rings on the worn side of the bar.
    for(const [x,y,r] of [[427,78,47],[506,132,53],[1043,114,42]]){
      c.strokeStyle='#4c1b133b'
      c.lineWidth=3
      c.beginPath(); c.arc(x,y,r,.54,5.57); c.stroke()
    }
  })
  return oak
}

function chest(kit,root,m){
  const {brass,gold,steel,black,walnut,cyan}=m
  const top=figuredOak(kit)
  box(root,black,0,-.245,.66,9.93,.27,1.49,.057)
  for(let i=0;i<3;i++){
    const board=box(root,top,0,-.086,.139+i*.522,9.96,.172,.518,.022,2)
    const {position,uv}=board.geometry.attributes
    for(let n=0;n<position.count;n++){
      uv.setXY(n,position.getX(n)/10+.5,.91-i*.298-position.getZ(n)*.565+position.getY(n)*.31)
    }
  }
  box(root,walnut,0,-1.015,.735,9.67,1.43,1.21,.052)
  for(let i=0;i<23;i++){
    const board=kit.wood([0x854027,0x603327,0x7b3921,0x713429][i%4])
    box(root,board,(i-11)*.412,-1,1.34,.395,1.24,.069,.02)
  }
  for(const [y,h,z,w,d,mat] of [
    [-.179,.045,1.411,9.91,.075,gold],[-.266,.094,1.413,9.92,.068,steel],
    [-.328,.023,1.42,9.89,.057,cyan],[-.379,.068,1.409,9.88,.086,brass],
    [-1.597,.043,1.381,9.62,.082,brass],[-1.703,.18,.749,9.86,1.405,black],
    [-1.8,.062,.75,9.72,1.345,brass]
  ])box(root,mat,0,y,z,w,h,d,.012)
  for(const s of [-1,1]){
    for(const [x,w] of [[4.74,.5],[3.56,.24],[1.84,.22]]){
      box(root,steel,s*x,-.986,1.38,w*.84,1.52,.154,.031)
      box(root,brass,s*x,-.98,1.46,w*.56,1.45,.042,.016)
      box(root,brass,s*x,-.182,.68,w,.398,1.618,.048)
      box(root,steel,s*x,-.186,1.49,w*.78,.269,.05,.024)
      for(const y of [-.186,-.53,-1.44]){
        disk(root,gold,s*x,y,1.522,.063,.045,.052,6).rotation.x=PI/2
      }
      for(const z of [.077,1.276])disk(root,gold,s*x,.021,z,.042,.018,.04,8)
    }
    for(let i=0;i<5;i++){
      const x=s*(3.82+i*.13)
      box(root,black,x,-.792,1.387,.071,.352,.064,.013).rotation.z=-s*.31
      box(root,cyan,x,-.792,1.421,.026,.268,.012).rotation.z=-s*.31
    }
    for(const x of [.44,1.25,2.38,3.05,4.115]){
      disk(root,brass,s*x,-.264,1.45,.031,.017,.023,8).rotation.x=PI/2
    }
  }
}

function lantern(kit,root,m){
  const g=at(root,-4.41,.002,.634)
  const {brass,gold,steel,black}=m
  kit.shade(g,0,.006,0,1.32,1.04,.8)
  turned(g,black,[[.39,0],[.397,.068],[.366,.081],[.32,.147],[.326,.212],[.36,.236],[0,.248]],12)
  for(const [y,r,h] of [[.066,.414,.037],[.206,.366,.044],[1.104,.36,.066],[1.17,.402,.042],[1.35,.154,.06]]){
    disk(g,brass,0,y,0,r,h,r*.99,12)
  }
  const glass=lightPaint(0xffac32,2.5)
  glass.map=painted(32,192,(c,w,h)=>{
    const f=c.createLinearGradient(0,0,0,h)
    for(const [y,color] of [[0,'#d64d10'],[.22,'#ffbc51'],[.58,'#fffce0'],[.72,'#ffffea'],[1,'#e36319']])f.addColorStop(y,color)
    c.fillStyle=f;c.fillRect(0,0,w,h)
  })
  disk(g,glass,0,.66,0,.287,.869,.317,8)
  const pt=(a,y,r)=>[r*sin(a),y,r*cos(a)]
  for(let i=0;i<8;i++){
    const a=(i+.5)*PI/4
    rod(g,steel,pt(a,.225,.33),pt(a,1.113,.366),.029,8)
    for(const s of [-1,1]){
      rod(g,brass,pt(a,.257,.327),pt(a+s*PI/4,.596,.361),.012,6)
      rod(g,brass,pt(a,1.105,.371),pt(a+s*PI/4,.795,.373),.013,6)
    }
    disk(g,gold,sin(a)*.362,1.182,cos(a)*.362,.023,.034,.015,8)
  }
  turned(g,steel,[[.388,1.19],[.328,1.249],[.19,1.29],[.139,1.361],[.126,1.41],[0,1.416]],12)
  disk(g,gold,0,1.422,0,.078,.072,.066,12)
  ring(g,brass,0,1.551,0,.115,.024).rotation.y=.35
  const halo=kit.glow(g,0,.647,.36,1.91,0xff8118,.46)
  return t=>{
    const power=1+.038*sin(t*6.4)+.019*sin(t*19.8)
    glass.color.setHex(0xffc767).multiplyScalar(power*3.5)
    halo.material.opacity=.44*power
  }
}

function drinks(kit,root,m){
  const {brass,gold,walnut}=m
  for(const [x,z,r,h,color] of [[-3.79,.24,.166,1.22,0x175049],[-3.31,.18,.19,.89,0x7b202a]]){
    const g=at(root,x,0,z)
    kit.shade(g,0,.006,0,r*3.8,r*3.6,.78)
    const mat=new T.MeshStandardMaterial({color,metalness:.2,roughness:.16,emissive:color,emissiveIntensity:.25})
    turned(g,mat,[[0,0],[r*.89,0],[r,.044],[r,h*.55],[r*.9,h*.61],[r*.43,h*.69],[r*.38,h*.72],[r*.38,h],[0,h]])
    disk(g,kit.leather(0xd2a568),0,h*.33,0,r+.004,h*.214)
    disk(g,brass,0,h*.96,0,r*.51,.069)
    disk(g,walnut,0,h+.018,0,r*.32,.053)
    disk(g,m.wax,0,h*.33,r+.007,.062,.023,.066,14).rotation.x=PI/2
  }
  const mug=at(root,-2.85,0,.89)
  mug.rotation.y=.16
  kit.shade(mug,0,.008,0,1.07,1.16,.86)
  turned(mug,walnut,[[0,0],[.28,.015],[.315,.207],[.32,.45],[.278,.674],[0,.682]])
  for(const [y,r,h] of [[.044,.309,.072],[.149,.322,.042],[.52,.336,.047],[.659,.306,.07]])disk(mug,brass,0,y,0,r,h)
  for(let i=0;i<14;i++){
    const a=i*tau/14
    rod(mug,m.black,[.315*sin(a),.175,.315*cos(a)],[.321*sin(a),.488,.321*cos(a)],.006,5)
    disk(mug,gold,.319*sin(a),.529,.319*cos(a),.019,.046,.021,8).rotation.set(PI/2,0,-a)
  }
  path(mug,brass,[[-.289,.552,0],[-.54,.534,0],[-.58,.36,0],[-.515,.196,0],[-.296,.13,0]],.048)
  const froth=new T.MeshStandardMaterial({color:0xffe1ae,roughness:.67})
  const ball=new T.SphereGeometry(1,10,7),rand=randomStream(822)
  mesh(mug,ball,froth,0,.695,0).scale.set(.296,.12,.298)
  for(let i=0;i<29;i++){
    const angle=i*2.4,r=.273*Math.sqrt(rand())
    mesh(mug,ball,froth,r*cos(angle),.751+rand()*.047-r*.15,r*sin(angle)).scale.setScalar(.041+rand()*.055)
  }
  for(const [x,y,z,r,h] of [[.105,.679,.265,.073,.086],[.11,.604,.279,.042,.113],[.115,.534,.298,.046,.058]]){
    mesh(mug,ball,froth,x,y,z).scale.set(r,h,r)
  }
}

function minerals(kit,root,m){
  const g=at(root,4.27,0,.466)
  kit.shade(g,0,.006,0,1.62,1.36,.8)
  disk(g,m.black,0,.074,0,.53,.142,.483,10)
  disk(g,m.brass,0,.081,0,.515,.036,.509,10)
  disk(g,m.cyan,0,.154,0,.425,.022,.419,10)
  // Opaque, two-tone facets simulate internal reflection without a
  // transmission pass or a dependence on the colour behind the cutout.
  const positions=[],colors=[],rgb=new T.Color()
  const face=(a,b,c,tint,gain)=>{
    positions.push(...a,...b,...c)
    rgb.setHex(tint)
    for(const value of gain)colors.push(rgb.r*value,rgb.g*value,rgb.b*value)
  }
  const facets=[0x249ff9,0x3679ed,0x52e2ff,0x124eb7,0x37caff,0x2165e9]
  for(const [x,z,h,r,lean,angle] of [
    [-.08,-.034,1.34,.227,.12,.32],[-.249,.12,.87,.161,-.282,.85],
    [.199,.047,.937,.177,.262,1.41],[.073,.266,.598,.156,.074,2.1],
    [-.148,.304,.468,.098,-.127,1.32]
  ]){
    const at=(i,y,w)=>[x+lean*y+w*cos(i*PI/3+angle),.16+h*y,z+w*sin(i*PI/3+angle)]
    const tip=at(0,1,0)
    for(let i=0;i<6;i++){
      const a=at(i,0,r*.65),b=at(i+1,0,r*.65)
      const p=at(i,.695+.073*sin(i*PI/3+angle),r),q=at(i+1,.695+.073*sin((i+1)*PI/3+angle),r)
      face(a,b,p,facets[i],[.21,.065,1.07])
      face(p,b,q,facets[i],[1.07,.065,.69])
      face(p,q,tip,facets[(i+2)%6],[1.85,.49,2.38])
      face(p,at(i+.067,.695+.073*sin(i*PI/3+angle),r*1.006),tip,0xbcfaff,[2,.57,2.8])
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  mesh(g,geo,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}))
  const glow=kit.glow(g,0,.58,.413,1.89,0x198aff,.34)
  return t=>{glow.material.opacity=.32+.044*sin(t*1.87)}
}

function ledger(kit,root,m){
  const book=at(root,3.119,0,.559)
  book.rotation.y=-.193
  kit.shade(book,0,.006,0,2.34,1.48,.82)
  const hide=kit.leather(0x76232a),vellum=kit.leather(0xd5aa6c)
  box(book,vellum,0,.147,0,1.133,.21,.686,.023)
  for(const y of [.03,.272])box(book,hide,0,y,0,1.226,.06,.782,.024)
  box(book,hide,.543,.167,0,.146,.303,.756,.051,2)
  for(const s of [-1,1]){
    for(const end of [-1,1])box(book,m.brass,s*.517,.279,end*.327,.189,.068,.124,.01)
    box(book,m.gold,0,.304,s*.254,.856,.009,.014)
    box(book,m.gold,s*.43,.304,0,.014,.009,.51)
    box(book,m.walnut,s*.281,.156,0,.068,.33,.787,.011)
  }
  box(book,m.brass,0,.172,.37,.144,.255,.047,.025)
  disk(book,m.gold,0,.17,.399,.041,.021,.039,8).rotation.x=PI/2
  disk(book,m.brass,0,.308,0,.187,.019,.187,8)
  disk(book,m.cyan,0,.326,0,.09,.031,.03,4)
  const stamp=kit.metal(0xd68327)
  for(const [x,z,n] of [[4.219,1.128,4],[3.886,1.15,1],[3.56,1.252,2],[4.564,.995,7],[4.808,1.229,1]]){
    kit.shade(root,x,.006,z,.452,.432,.83)
    for(let i=0;i<n;i++){
      disk(root,i%2?m.gold:m.brass,x+.013*cos(i),.022+i*.043,z+.011*sin(i),.12,.041,.124,14)
    }
    disk(root,stamp,x,.043*n,z,.084,.007,.081,8)
  }
}

export function buildWelcomeBar(kit){
  const root=at(kit.stage,0,0,0)
  root.name='Welcome • counter'
  const m={
    brass:kit.metal(0xb66b2d), gold:kit.metal(0xf9bb5c), steel:kit.metal(0x485469),
    black:kit.metal(0x262132), walnut:kit.wood(0x73331e), wax:kit.leather(0x9e2321),
    cyan:lightPaint(0x28c9ff,1.72),
  }
  chest(kit,root,m)
  const flame=lantern(kit,root,m)
  drinks(kit,root,m)
  const pulse=minerals(kit,root,m)
  ledger(kit,root,m)
  kit.batch(root)
  return t=>{flame(t);pulse(t)}
}
