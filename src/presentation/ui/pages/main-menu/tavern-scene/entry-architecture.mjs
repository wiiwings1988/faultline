// Exterior vestibule. Coordinates below are local to the face of the shut doors;
// increasing Z runs out of the inn. The centre passage has no backing mesh.
import * as T from 'three'
import {box, disk, lightPaint, mesh, painted, panel, path, randomStream, rod} from './workshop.mjs'
import {group} from './hall.mjs'
import {buildForecourt} from './entry-court.mjs'
import {ashlar,innerVault,rampart} from './entry-masonry.mjs'
import wing from '../../../../../../assets/ui/v19/crest-terran.webp'
import spiral from '../../../../../../assets/ui/v19/crest-zerg.webp'
import shard from '../../../../../../assets/ui/v19/crest-protoss.webp'

const {PI,cos,sin,abs,hypot,atan2}=Math
const sides=[-1,1]
const threshold=12.85, jamb=2.4, doorHeight=4.6
const halfTurn=PI/2

function finishes(k) {
  const granite=[0x77645a,0x615761,0x705c53,0x635462,0x80685b].map(k.stone)
  const timber=[0x9f552e,0x874529,0x914526,0x99512c,0xb96234,0x924527,0xad582f].map(k.wood)
  const glass=painted(192,192,(ctx,w,h)=>{
    const grad=ctx.createRadialGradient(88,112,9,96,96,118)
    for(const [p,c] of [[0,'#ffbf4d'],[.4,'#ff9627'],[.78,'#da5310'],[1,'#8d2709']])grad.addColorStop(p,c)
    ctx.fillStyle=grad;ctx.fillRect(0,0,w,h)
    const rand=randomStream(351)
    for(let i=0;i<2000;i++){
      ctx.fillStyle=i%3?'#fffee321':'#8436001d'
      ctx.fillRect(rand()*w,rand()*h,1+rand()*2,1+rand()*3)
    }
  })
  return {
    k,rand:randomStream(11571),granite,timber,ash:k.stone(0x302935),
    iron:k.metal(0x383846),plate:k.metal(0x566075),edge:k.metal(0x8792a4),
    dark:k.metal(0x201f29),bronze:k.metal(0x965632),brass:k.metal(0xc38243),gold:k.metal(0xe2b16a),
    beam:k.wood(0x61301f),cedar:k.wood(0x894728),knot:k.wood(0x351e1a),
    glow:lightPaint(0xff8012,2.32),core:lightPaint(0xffc830,3.08),
    blue:lightPaint(0x0caeff,1.77),
    pane:new T.MeshBasicMaterial({map:glass,color:new T.Color(2.31,1.13,.152)})
  }
}

// All trim, stones and strap ends project out from the same XY section.
function relief(g,m,outline,z,d,bevel=.01){
  const shape=new T.Shape(outline.map(([x,y])=>new T.Vector2(x,y)))
  shape.closePath()
  return mesh(g,new T.ExtrudeGeometry(shape,{depth:d,bevelThickness:bevel,bevelSize:bevel,
    bevelEnabled:bevel>0,bevelSegments:1}),m,0,0,z)
}
function beam(g,m,x,y,u,v,z,w,d,b=0){
  const shape=box(g,m,(x+u)/2,(y+v)/2,z,hypot(u-x,v-y),w,d,b)
  shape.rotation.z=atan2(v-y,u-x)
  return shape
}
function stud(g,m,x,y,z,r=.039,d=.032,n=8){
  const o=disk(g,m,x,y,z,r,d,r*.84,n)
  o.rotation.x=halfTurn
  return o
}
function loop(g,m,x,y,z,r,b){
  return mesh(g,new T.TorusGeometry(r,b,7,36),m,x,y,z)
}
function lamp(g,m,x,y,z,scale,hanger){
  const cage=group(g,x,y,z)
  cage.scale.setScalar(scale)
  if(hanger>0){
    const reach=hanger/scale-.516,count=Math.max(1,Math.ceil(reach/.144))
    for(let i=0;i<count;i++){
      const link=loop(cage,m.bronze,0,.516+(i+.5)*reach/count,0,.067,.017)
      link.rotation.y=i%2?.355:1.21
      link.scale.y=1.66
    }
  }
  loop(cage,m.brass,0,.503,0,.079,.023)
  disk(cage,m.dark,0,.367,0,.353,.174,.098,8)
  disk(cage,m.brass,0,.268,0,.358,.046,.36,8)
  disk(cage,m.bronze,0,-.278,0,.127,.119,.288,8)
  disk(cage,m.gold,0,-.217,0,.277,.038,.301,8)
  disk(cage,m.dark,0,-.363,0,.048,.097,.151,8)
  disk(cage,m.glow,0,.017,0,.227,.469,.281,8)
  for(let i=0;i<8;i++){
    const a=i*PI/4,c=cos(a),s=sin(a)
    rod(cage,m.dark,[.232*c,-.212,.232*s],[.297*c,.26,.297*s],.024,6)
  }
  disk(cage,m.brass,0,.421,0,.155,.096,.081,8)
  disk(cage,m.gold,0,.244,0,.321,.036,.344,8)
  disk(cage,m.brass,0,-.176,0,.241,.041,.265,8)
  disk(cage,m.bronze,0,-.445,0,.086,.084,.071,8)
  for(const d of sides){
    rod(cage,m.bronze,[0,-.133,.245],[d*.111,.038,.254],.013,6)
    rod(cage,m.bronze,[d*.111,.038,.254],[0,.204,.288],.013,6)
    stud(cage,m.gold,d*.215,.253,.224,.027)
  }
  mesh(cage,new T.OctahedronGeometry(.11),m.core,0,.034,.271).scale.set(.82,1.57,.49)
  m.k.glow(cage,0,0,.29,1.88,0xff730b,.36)
}

// Stencils use only the project's cast V19 crests. Transfer the alpha silhouette,
// chip holes through the pigment and let the deck seams remain visible below it.
function stencil(g,src,color,x,y,z,size,tilt,seed){
  const transfer=painted(320,320,()=>{})
  const mat=new T.MeshStandardMaterial({color,map:transfer,roughness:.85,transparent:true,
    opacity:.73,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1})
  const decal=panel(g,mat,x,y,z,size,size)
  decal.rotation.z=tilt
  decal.castShadow=false
  const pic=new Image()
  pic.onload=()=>{
    const rand=randomStream(seed),c=transfer.image.getContext('2d')
    c.drawImage(pic,12,10,296,271)
    c.globalCompositeOperation='source-in';c.fillStyle='#fff';c.fillRect(0,0,320,320)
    c.globalCompositeOperation='source-over'
    // Streaks originate inside a solid patch of paint.
    const pixels=c.getImageData(0,0,320,320).data
    for(let i=0;i<45;i++){
      const u=Math.floor(51+rand()*220),v=Math.floor(160+rand()*100)
      if(pixels[(u+320*v)*4+3]>115)c.fillRect(u,v,1+rand()*2,10+rand()*47)
    }
    c.globalCompositeOperation='destination-out'
    for(let j=0;j<1900;j++){
      c.globalAlpha=.2+rand()*.77
      c.fillRect(rand()*320,rand()*302,rand()**3*8+1,rand()*2.5+.4)
    }
    transfer.needsUpdate=true
  }
  pic.onerror=()=>console.warn('酒馆门厅喷绘纹章未载入',seed)
  mat.addEventListener('dispose',()=>{pic.onload=pic.onerror=null})
  pic.src=src
}

// The pole is rigid. The woven surface sags between the ties; the irregular
// hem, V-shaped tail and deep folds are in the mesh, including its silhouette.
function pennant(g,m,side){
  const blue=side<0
  const cloth=group(g,side*5.979,blue?4.91:4.434,1.32,-side*.221)
  cloth.scale.set(.924,.928,1)
  const slope=blue?-.203:.313
  const textile=painted(256,448,(c,w,h)=>{
    const rand=randomStream(blue?823:855)
    const field=c.createLinearGradient(0,0,0,h)
    for(const [i,col] of (blue?['#152040','#214898','#243e70','#121935']:['#771c17','#ed4329','#aa1b10','#6e1513']).entries())field.addColorStop(i/3,col)
    c.fillStyle=field;c.fillRect(0,0,w,h)
    const edge=blue?'#dca654':'#3f1e19'
    c.strokeStyle=edge;c.lineWidth=6;c.strokeRect(10,8,w-20,h-19)
    c.strokeStyle=blue?'#6e8ec9':'#ed8767';c.lineWidth=2;c.strokeRect(18,17,w-36,h-35)
    c.translate(w/2,182)
    c.scale(.891,.989)
    const fill=(pts,paint=edge)=>{
      c.fillStyle=paint;c.beginPath()
      for(const [x,y] of pts)c.lineTo(x,y)
      c.closePath();c.fill()
    }
    if(blue){
      // Split gold mane, paired ears, brow, muzzle and chin tuft. The blue
      // ground shows through the eyes and the cut between the two cheek curls.
      // Bold coiled outline maintains contrast at the full facade scale.
      const wreath=[]
      for(let i=0;i<36;i++){
        const a=PI*i/18,r=i%2?.826:1
        wreath.push([cos(a)*r*114,sin(a)*r*129])
      }
      fill(wreath,'#ffc156')
      fill(wreath.map(([a,b])=>[a*.858,b*.858]),'#142848')
      c.scale(.747,.788)
      for(const d of sides){
        const half=points=>points.map(([x,y])=>[d*x,y])
        fill(half([[0,-103],[24,-83],[42,-101],[50,-76],[86,-83],[84,-57],[68,-43],
          [101,-23],[79,-12],[100,23],[79,17],[88,61],[55,48],[64,89],[25,78],[0,126],
          [0,86],[31,55],[36,20],[59,8],[55,-32],[20,-58],[0,-47]]))
        fill(half([[43,-63],[77,-74],[67,-51],[49,-42]]),'#ffe091')
        fill(half([[0,-68],[35,-54],[52,-31],[40,-13],[25,-18],[12,14],[1,8]]),'#ffc560')
        fill(half([[54,-14],[34,-8],[17,17],[43,36],[58,18],[69,29]]),'#e8a341')
        fill(half([[17,-35],[40,-29],[29,-23]]),'#1a305f')
        fill(half([[0,32],[20,22],[32,40],[18,50],[0,44]]),'#ffe6a1')
      }
      fill([[-27,56],[0,68],[27,56],[0,97]],'#f1b14e')
      fill([[-14,13],[14,13],[0,26]],'#e59137')
    }else{
      // Twin iron tusks around a split obsidian heart.
      for(const d of sides)fill([[d*91,-106],[d*60,-21],[d*16,7],[d*7,94],[d*80,15],[d*98,-37]],'#251b20')
      fill([[0,-79],[38,-32],[0,-6],[-38,-32]],'#241923')
      fill([[0,18],[13,79],[0,127],[-13,79]],'#f2914a')
    }
    c.setTransform(1,0,0,1,0,0)
    for(let x=0;x<w;x+=2){
      c.fillStyle=x%4?'#fff7ad12':'#250c1b22';c.fillRect(x,0,1,h)
    }
    for(let i=0;i<1900;i++){
      c.fillStyle=i%2?'#2b1c2630':'#ffda9b25'
      c.fillRect(rand()*w,rand()*h,rand()*2.5,.5+rand()*7)
    }
  })
  const mat=new T.MeshStandardMaterial({map:textile,side:T.DoubleSide,roughness:.927,
    emissive:0xffce8d,emissiveMap:textile,emissiveIntensity:.075})
  const geo=new T.PlaneGeometry(1,1,44,34),v=geo.attributes.position
  for(let i=0;i<v.count;i++){
    const u=v.getX(i),t=.5-v.getY(i),w=u*1.435
    const fold=.129*sin(u*15+t*2.5)+.066*sin(u*32+t*4+.54)+.017*cos(u*61-t)
    const tail=t**2*(.85-1.54*abs(u))+t**13*.153*m.rand()
    const x=w*(1-.055*t)+sin(t*7)*.056*t
    v.setXYZ(i,x,slope*w*(1-t)-t*(blue?2.396:1.966)-tail-.15*cos(PI*u),
      .053+fold*(.395+t*.682)+.123*t*t+.018*cos(u*54+t*7))
  }
  geo.computeVertexNormals()
  mesh(cloth,geo,mat)
  const pole=x=>[x,.058+x*slope,0]
  rod(cloth,m.bronze,pole(-.988),pole(.988),.075)
  for(const d of sides){
    rod(cloth,m.dark,pole(d*.82),[d*.82,.058+d*.82*slope,-.73],.07)
    for(const [p,q] of [[.88,.941],[.698,.727],[.35,.377]]){
      rod(cloth,m.gold,pole(p*d),pole(q*d),.094)
    }
    stud(cloth,m.brass,d*.84,.058+d*.84*slope,-.08,.132,.218)
    for(const x of [.357*d,.677*d])box(cloth,m.brass,x,-.028+slope*x,0,.064,.233,.189,.019)
  }
  // Frayed, uneven tassels are tied to the actual last row of the drape.
  const fringe=blue?m.brass:m.k.leather(0x98271b)
  for(let i=v.count-45;i<v.count;i++){
    const x=v.getX(i),y=v.getY(i),z=v.getZ(i)
    const n=.069+m.rand()**2*.236
    rod(cloth,fringe,[x,y+.02,z],[x+.04*(m.rand()-.5),y-n,z+.039],.011+m.rand()*.011,4)
  }
}

// The hinge axis is on the inner face. With both leaves at 90 degrees the
// handles face each other; neither the fittings nor the planks cut the jamb.
function doorLeaf(parent,m,side) {
  const leaf=group(parent,side*jamb,0,threshold-.102)
  leaf.name=side<0?'entry.west-door':'entry.east-door'
  const dx=-side
  box(leaf,m.knot,dx*1.203,2.31,.091,2.366,4.51,.18,.014)
  for(let i=0;i<8;i++){
    const x=dx*(.168+i*.296)
    const board=box(leaf,m.timber[(side===1?i*3:i*2+2)%7],x,2.31,.178,4.492,.288,.079,.015)
    board.rotation.z=halfTurn
    m.k.fitPlank(board,i,side)
  }
  for(const y of [.21,4.42]){
    box(leaf,m.beam,dx*1.195,y,.023,2.32,.246,.094,.013)
    box(leaf,m.bronze,dx*1.205,y,.227,2.322,.049,.052,.009)
  }
  for(const x of [.097,2.31]){
    beam(leaf,m.cedar,dx*x,.08,dx*x,4.535,.209,.128,.086,.015)
    beam(leaf,m.brass,dx*(x+.045),.079,dx*(x+.045),4.542,.256,.016,.027)
  }
  // Forged hinge straps: recessed iron, brass arrises and square nail heads.
  for(const y of [.78,4.02]){
    for(const [mat,margin,z] of [[m.brass,0,.228],[m.iron,.033,.271]]){
      const end=1.74-margin*2,h=.132-margin
      relief(leaf,mat,[[.056,h],[1.49,h*.69],[1.56,h],[end,0],[1.56,-h],[1.49,-h*.69],[.056,-h]]
        .map(([x,v])=>[x*dx,y+v]),z,.039)
    }
    for(const x of [.21,.52,.84,1.16,1.43,1.56]){
      const radius=x===1.56?.056:.034
      stud(leaf,m.dark,dx*x,y,.323,radius*1.42,.017)
      stud(leaf,m.gold,dx*x,y,.342,radius,.031,6)
    }
    for(const h of [-.091,.091]){
      beam(leaf,m.bronze,dx*.24,y+h,dx*1.464,y+h*.653,.321,.014,.019)
    }
    box(leaf,m.brass,dx*.124,y,.259,.231,.486,.082,.027)
    box(leaf,m.dark,dx*.123,y,.255,.196,.44,.163,.027)
    for(const h of [-.16,.16])stud(leaf,m.brass,dx*.123,y+h,.34)
  }
  // Bevelled circular casement with diamond leading. Back and front share
  // an axis, so that the far side still reads as a window during the swing.
  const cx=dx*1.35,cy=3.23
  stud(leaf,m.dark,cx,cy,.241,.544,.128,40)
  loop(leaf,m.brass,cx,cy,.302,.476,.054)
  loop(leaf,m.gold,cx,cy,.34,.42,.018)
  loop(leaf,m.bronze,cx,cy,.306,.543,.016)
  loop(leaf,m.dark,cx,cy,.334,.39,.017)
  stud(leaf,m.pane,cx,cy,.319,.43,.02,48)
  for(const s of sides)for(const offset of [-.274,0,.274]){
    const l=Math.sqrt(.419**2-offset**2)
    const point=q=>[cx+(q-offset)*Math.SQRT1_2,cy+s*(q+offset)*Math.SQRT1_2,.35]
    rod(leaf,m.bronze,point(-l),point(l),.02,6)
  }
  for(let i=0;i<10;i++){
    const t=i*PI/5
    stud(leaf,m.gold,cx+.485*cos(t),cy+.485*sin(t),.358,.021,.012)
  }
  m.k.glow(leaf,cx,cy,.396,1.19,0xff9e34,.16)
  const handle=group(leaf,dx*2.084,2.04,.247)
  const shield=[[0,.462],[.159,.352],[.159,-.36],[0,-.46],[-.159,-.36],[-.159,.352]]
  relief(handle,m.brass,shield,0,.044)
  relief(handle,m.iron,shield.map(([x,y])=>[x*.85,y*.91]),.043,.036)
  for(const s of sides){
    stud(handle,m.gold,0,s*.353,.088,.033,.024)
    stud(handle,m.brass,0,s*.212,.117,.102,.095,12)
    stud(handle,m.gold,0,s*.212,.167,.066,.12,12)
  }
  path(handle,m.gold,[[0,-.212,.176],[0,-.18,.274],[0,0,.304],[0,.18,.274],[0,.212,.176]],.046)
  rod(handle,m.knot,[0,-.126,.29],[0,.126,.29],.047)
  for(const h of [-.133,.133]){
    disk(handle,m.brass,0,h,.286,.057,.032,.057,10)
    loop(handle,m.bronze,0,h*1.58,.15,.103,.014)
  }
  if (side>0)stencil(leaf,spiral,0xdc7bac,-1.15,1.53,.223,1.32,.38,19)
  else{
    for(const [x,y,c] of [[.88,1.27,m.k.metal(0x7d9da7)],[1.36,.98,m.k.metal(0x99372c)]]){
      for(const h of [0,.13])relief(leaf,c,[[x-.51,y-.28+h],[x-.21,y-.026+h],[x+.46,y+.3+h],[x-.05,y+.009+h]],.222,.002,0)
    }
  }
  m.k.batch(leaf)
  leaf.traverse(o=>{if(o.isMesh)o.userData.dynamic=true})
  return leaf
}

function portal(g,m) {
  const y0=doorHeight+.31
  // A shallow elliptical transom; calculate the limits of each light strip
  // against the elliptical edge rather than extending the grille into stone.
  const rx=2.385,ry=.88
  const at=(i,r=0)=>[(rx+r)*cos(i),(ry+r)*sin(i)+y0]
  const arch=Array.from({length:41},(_,i)=>at(i*PI/40))
  relief(g,m.knot,[[-2.46,4.6],[2.46,4.6],[2.46,6.43],[-2.46,6.43]],-.31,.37,0)
  const win=relief(g,m.pane,arch,.065,.039,0)
  const uv=win.geometry.attributes.uv
  for(let i=0;i<uv.count;i++)uv.setXY(i,.5+.5*uv.getX(i)/rx,(uv.getY(i)-y0)/ry)
  for(const slope of sides)for(let j=-5;j<=5;j++){
    const b=j*.568,a=1/(rx*rx)+1/(ry*ry),c=b/(ry*ry)
    const d=Math.sqrt(Math.max(0,c*c-a*(b*b/(ry*ry)-1)))
    const left=Math.max(-b,(-c-d)/a),right=(-c+d)/a
    if(right>left)beam(g,m.bronze,slope*left,y0+b+left,slope*right,y0+b+right,.136,.037,.066)
  }
  for(const x of [-1.25,0,1.25]){
    const h=ry*Math.sqrt(1-(x/rx)**2)
    beam(g,m.beam,x,y0,x,y0+h,.202,x===0?.193:.082,.193)
  }
  for(let i=0;i<19;i++){
    const a=i*PI/19+.005,b=(i+1)*PI/19-.005
    relief(g,m.granite[i%5],[at(a),at(b),at(b,.269),at(a,.269)],.126,.312,.012)
    relief(g,m.plate,[at(a,.305),at(b,.305),at(b,.558),at(a,.558)],.116,.284,.009)
    for(const r of [.288,.583])beam(g,m.brass,...at(a,r),...at(b,r),.427,.043,.053)
    if([3,4,14,15].includes(i))beam(g,m.blue,...at(a+.01,.427),...at(b-.01,.427),.419,.055,.041)
    else stud(g,m.brass,...at((a+b)/2,.437),.42,.032)
  }
  box(g,m.beam,0,4.758,.185,5.74,.289,.786,.038)
  for(const y of [4.635,4.883])box(g,m.brass,0,y,.584,4.98,.038,.044)
  for(const d of sides){
    const x=d*2.792
    box(g,m.iron,x,2.409,.135,.758,4.82,.854,.04)
    for(let i=0;i<5;i++){
      const mat=i%2===0?m.granite[(i+2)%5]:m.plate
      if(i%2)box(g,mat,x,.49+i*.949,.538,.681,.913,.326,.042)
      else ashlar(g,mat,m.rand,x,.49+i*.949,.527,.691,.921,.343,.783)
    }
    for(const [y,h] of [[.202,.386],[1.135,.22],[1.965,.285],[4.713,.364]]){
      box(g,m.iron,x,y,.32,.882,h,1.021,.039)
      box(g,m.brass,x,y+h*.34,.313,.904,.046,1.059,.012)
      for(const s of sides){
        stud(g,m.dark,x+s*.27,y,.857,.064)
        stud(g,m.edge,x+s*.27,y,.884,.041)
      }
    }
    for(const y of [.78,4.02]){
      rod(g,m.dark,[d*2.397,y-.24,.19],[d*2.397,y+.24,.19],.087)
      for(const h of [-.21,0,.21])disk(g,m.brass,d*2.397,y+h,.19,.103,.052)
    }
    // Recessed warm glass on the inside of the reveal. The hardware is
    // carried by the piers rather than crossing the free sweep of each leaf.
    for(const [lo,hi] of [[.469,.98],[1.25,1.784],[2.192,3.766],[4.29,4.457]]){
      const u=x-.349*d
      beam(g,m.bronze,u,lo,u,hi,.569,.092,.093,.013)
      beam(g,m.glow,u,lo+.028,u,hi-.028,.619,.017,.016)
    }
    const greave=[[-.302,.43],[.285,.43],[.285,1.338],[-.166,1.338],[-.298,1.158]]
    relief(g,m.bronze,greave.map(([u,y])=>[x+d*u,y]),.708,.096,.023)
    relief(g,m.plate,[[-.225,.468],[.193,.468],[.193,1.297],[-.102,1.297],[-.225,1.11]]
      .map(([u,y])=>[x+d*u,y]),.787,.061,.016)
    for(const [u,y] of [[-.146,.55],[.114,1.247],[.192,2.416],[-.249,3.402],[.071,4.423]]){
      const z=y<1.4?.856:.742
      stud(g,m.dark,x+d*u,y,z,.057,.034)
      stud(g,m.brass,x+d*u,y,z+.022,.035,.023)
    }
    for(const y of [.78,4.02]){
      const u=x-.308*d
      const saddle=group(g,u,y,.344)
      box(saddle,m.plate,0,0,0,.137,.491,.245,.015)
      for(const h of [-.191,.191]){
        disk(saddle,m.dark,-.049*d,h,0,.098,.106,.098,10)
        disk(saddle,m.gold,-.049*d,h,.001,.111,.042,.111,10)
      }
      stud(saddle,m.gold,0,.116,.15,.031)
      stud(saddle,m.gold,0,-.116,.15,.031)
    }
    const line=(points,w,depth,mat)=>{
      for(let i=1;i<points.length;i++){
        const [a,b]=points[i-1],[u,v]=points[i]
        beam(g,mat,x+d*a,b,x+d*u,v,.726,w,depth)
      }
    }
    line([[-.23,.4],[-.23,.99],[.14,1.34],[.14,2.04]],.104,.075,m.brass)
    line([[.255,2.1],[-.164,2.48],[-.164,3.22],[.08,3.47],[.08,4.65]],.069,.075,m.edge)
    box(g,m.dark,x+.202*d,3.69,.732,.133,.66,.064,.023)
    box(g,m.blue,x+.202*d,3.69,.767,.038,.521,.023)
    m.k.glow(g,x+.202*d,3.69,.818,.73,0x3fbaff,.34)
    if(d<0){
      box(g,m.dark,x,2.84,.76,.35,.463,.117,.04)
      for(let i=0;i<4;i++)box(g,m.glow,x,2.72+i*.081,.827,.183,.037,.023)
    }
  }
  // The brass sill bridges the last floor plank and the exterior stone.
  box(g,m.iron,0,-.044,.167,4.84,.164,.64,.025)
  for(const z of [-.053,.394])box(g,m.brass,0,.041,z,4.825,.021,.057)
  for(const x of [-2.05,-.58,.58,2.05])box(g,m.brass,x,.041,.171,.184,.034,.414,.009)
}

function tapSign(g,m){
  const frame=group(g,4.026,4.292,1.707,-.341)
  frame.rotation.z=.143
  frame.scale.setScalar(1.008)
  const board=[[-.63,-.51],[-.63,.45],[-.45,.63],[.45,.63],[.63,.45],[.63,-.51],[.45,-.7],[-.45,-.7]]
  relief(frame,m.brass,board,0,.132,.03)
  relief(frame,m.beam,board.map(p=>p.map(v=>v*.928)),.119,.049,.019)
  for(let i=0;i<4;i++)box(frame,m.cedar,(i-1.5)*.265,-.024,.162,.253,1.014,.037,.016)
  for(const s of sides){
    loop(frame,m.bronze,s*.397,.672,.047,.089,.025)
    for(let i=0;i<3;i++){
      const hook=loop(frame,m.brass,s*.397,.799+.128*i,.047,.071,.022)
      hook.rotation.y=i%2?1.16:.316
      hook.scale.y=1.32
    }
    stud(frame,m.gold,s*.493,-.505,.204)
  }
  for(const d of sides){
    const ends=[[-.49,.365],[-.248,.496],[0,.569],[.248,.496],[.49,.365]]
    for(let i=1;i<ends.length;i++){
      const [a,b]=ends[i-1],[x,y]=ends[i]
      beam(frame,m.gold,a,d*b,x,d*y,.219,.023,.023)
    }
  }
  const pint=group(frame,-.085,-.056,.258)
  pint.scale.setScalar(1.14)
  pint.rotation.z=.14
  loop(pint,m.gold,.314,.021,.063,.18,.057)
  box(pint,m.brass,0,0,.08,.544,.615,.22,.064)
  for(const x of [-.174,-.057,.057,.174])box(pint,m.cedar,x,0,.187,.102,.531,.061,.02)
  for(const y of [-.257,.215])box(pint,m.gold,0,y,.17,.605,.08,.142,.022)
  for(const [x,y,r] of [[-.23,.29,.121],[-.097,.328,.129],[.037,.31,.093],[.171,.329,.133],[.249,.27,.09],[-.16,.228,.08]]){
    mesh(pint,new T.SphereGeometry(r,9,6),m.k.stone(0xffe2a9),x,y,.21)
  }
}

function serviceWindow(g,m,d){
  const bay=group(g,d*3.825,0,.093,d*.243)
  const w=.594, spring=3.043
  // Recessed oak niche, continuous spring arch with radial cut stones.
  box(g,m.knot,d*3.94,2.34,-.418,1.941,4.74,.339)
  for(let i=0;i<4;i++){
    ashlar(bay,m.granite[(i+1)%5],m.rand,d*.063,i*.453+.225,.129,1.585,.441,.684)
  }
  const curve=(a,r=0)=>[(w+r)*cos(a),spring+(w+.139+r)*sin(a)]
  const head=Array.from({length:25},(_,i)=>curve(i*PI/24))
  const shape=[[w,1.92],...head,[-w,1.92]]
  relief(bay,m.knot,[[.766,1.82],[.766,4.412],[-.767,4.412],[-.767,1.82]],-.118,.131)
  const glass=relief(bay,m.pane,shape,.024,.038,0)
  const uv=glass.geometry.attributes.uv
  for(let i=0;i<uv.count;i++)uv.setXY(i,.5+.5*uv.getX(i)/w,(uv.getY(i)-1.92)/1.861)
  for(let i=0;i<9;i++){
    const a=i*PI/9+.006,b=(i+1)*PI/9-.006
    relief(bay,m.granite[(i+2)%5],[curve(a),curve(b),curve(b,.261),curve(a,.261)],.068,.271,.013)
    beam(bay,m.cedar,...curve(a),...curve(b),.314,.072,.103,.009)
    beam(bay,m.brass,...curve(a,.281),...curve(b,.281),.345,.026,.041)
  }
  for(const side of sides){
    const x=w*side
    for(let i=0;i<3;i++)ashlar(bay,m.granite[(i+3)%5],m.rand,x*1.22,2.127+i*.365,.144,.252,.351,.409)
    box(bay,m.beam,x,2.491,.263,.11,1.27,.212,.019)
    box(bay,m.brass,x,2.51,.37,.032,1.261,.056)
  }
  for(const h of [1.963,2.659,3.04])box(bay,m.beam,0,h,.154,1.213,.072,.151,.011)
  for(const x of [-.34,0,.34]){
    const y=curve(Math.acos(x/w))[1]
    beam(bay,m.bronze,x,1.913,x,y,.138,x?.034:.068,.114)
  }
  for(const y of [2.328,2.85,3.264])for(const side of sides){
    for(const x of [-.29,.29])beam(bay,m.bronze,x-.28,y-.19*side,x+.28,y+.19*side,.124,.035,.044)
  }
  box(bay,m.cedar,0,1.878,.397,1.755,.157,.996,.039)
  box(bay,m.gold,0,1.909,.903,1.741,.042,.038)
  for(const s of sides){
    const x=s*.557
    rod(bay,m.iron,[x,1.407,.396],[x,1.845,.787],.075,6)
    stud(bay,m.gold,x,1.873,.901,.041)
  }
  // An open tankard and corked travelling flask left on the sill.
  const cup=group(bay,d*.148,1.948,.669)
  disk(cup,m.brass,0,.185,0,.153,.359,.132,12)
  disk(cup,m.knot,0,.366,0,.128,.01,.128,12)
  for(const y of [.037,.329])disk(cup,m.gold,0,y,0,.154,.041,.151,12)
  loop(cup,m.brass,d*.156,.178,0,.113,.022)
  const flask=group(bay,d*.501,1.934,.622)
  disk(flask,m.dark,0,.144,0,.113,.271,.102,11)
  disk(flask,m.dark,0,.313,0,.107,.092,.052,11)
  disk(flask,m.bronze,0,.398,0,.052,.112,.051,11)
  disk(flask,m.brass,0,.453,0,.062,.026,.064,11)
  disk(flask,m.cedar,0,.484,0,.037,.051,.042,8)
  disk(flask,m.cedar,0,.136,0,.117,.117,.114,11)
  lamp(g,m,d*3.397,3.113,.872,.562,1.286)
  if(d<0)lamp(g,m,d*3.682,2.53,.799,.424,1.594)
}

function flank(g,m,d){
  serviceWindow(g,m,d)
  rampart(g,m,d)
  // Irregular plate overlaps follow the stone beneath. Roll into the rub rail
  // at the outside corner; there is no straight wall extending into the sky.
  const p=group(g,d*7.44,2.579,.785,-d*.089)
  const plate=[[-.961,-1.206],[.285,-1.206],[.657,-.917],[1.12,-.917],[1.12,.936],[.508,.936],
    [.339,1.112],[-.219,1.112],[-.388,.974],[-.961,.974]]
  const outline=s=>plate.map(([x,y])=>[d*x*s,y*s])
  relief(p,m.bronze,outline(1),-.054,.093)
  relief(p,m.plate,outline(.963),.028,.064,.021)
  for(const y of [-.936,.827])for(const x of [-.816,.116])stud(p,m.edge,x*d,y,.121,.036)
  stencil(p,d<0?wing:shard,d<0?0x7acaef:0xffb435,.07*d,.05,.125,d<0?1.29:1.34,d<0?-.1:.083,d<0?49:69)
  const vent=group(g,d*7.47,4.238,.793,-d*.117)
  const shell=[[-.711,-.426],[.604,-.426],[.742,-.253],[.742,.467],[-.338,.467],[-.711,.163]]
  relief(vent,m.bronze,shell,-.052,.155,.027)
  relief(vent,m.iron,shell.map(([x,y])=>[x*.926,y*.869]),.106,.048)
  box(vent,m.dark,0,-.039,.157,.892,.47,.043)
  for(let i=0;i<6;i++)box(vent,m.bronze,0,(i-2.82)*.073,.194,.883,.033,.108).rotation.x=.36
  for(const s of sides){
    stud(vent,m.gold,s*.563,-.297,.173,.031)
    stud(vent,m.edge,s*.437,.313,.173,.022)
  }
  for(const h of [1.193,3.768,4.839]){
    const run=[[4.932,h],[6.211,h],[6.437,h+.216],[7.197,h+.216],[7.428,h],[8.365,h]]
    for(let j=1;j<run.length;j++){
      const [x,y]=run[j-1],[u,v]=run[j]
      beam(g,m.iron,d*x,y,d*u,v,.806,.17,.153,.017)
      beam(g,m.brass,d*x,y+.062,d*u,v+.062,.891,.027,.027)
    }
    for(const i of [0,2,4,5])stud(g,m.gold,d*run[i][0],run[i][1],.906,.032)
  }
  pennant(g,m,d)
  const ly=d<0?4.116:3.621
  lamp(g,m,d*(d<0?4.566:8.056),ly,1.813,1.148,d<0?1.501:1.446)
  const rand=randomStream(883)
  // The corner piers turn into the inn, leaving sky beyond the broken ledge.
  for(let i=0;i<3;i++){
    const pier=group(g,d*(9.04-i*.244),0,-.622-i*1.331,d*.169)
    const h=4.95-i*.296
    box(pier,m.ash,0,h*.5,-.182,1.049,h,1.39)
    for(let j=0;j<7;j++){
      ashlar(pier,m.granite[(i+j)%5],rand,0,h*(j+.5)/7,.015,1.19,h/7,1.61)
    }
    ashlar(pier,m.granite[(i+3)%5],rand,0,h,.063,1.364,.31,1.511)
  }
}

function roof(g,m) {
  const crest=7.185
  const eave=x=>crest-abs(x)*.174-.0061*x*x
  innerVault(g,m)
  relief(g,m.knot,[[-10,4.602],[10,4.602],[10,eave(10)],[0,crest],[-10,eave(10)]],-1.32,.913,0)
  for(const d of sides){
    for(let i=0;i<18;i++){
      const x=.274+.547*i,base=x>4.82?4.945:4.706
      beam(g,m.timber[(i+4)%7],d*x,base,d*x,eave(x),-.288,.53,.257,.016)
    }
    // The crown bows slightly. Each section breaks at a copper tie, with
    // separate slate, exposed end grain, iron drip cap and spruce fascia.
    const joints=[0,3.185,5.517,7.302,9.592]
    for(let i=1;i<joints.length;i++){
      const a=joints[i-1]-.056,b=joints[i]+.052
      const timber=(mat,offset,z,h,depth,edge)=>{
        beam(g,mat,d*a,eave(a)+offset,d*b,eave(b)+offset,z,h,depth,edge)
      }
      timber(m.iron,.172,.16,.224,3.41,.025)
      timber(m.beam,-.188,.042,.538,3.22,.026)
      timber(m.timber[i+1],-.192,1.698,.381,.197,.036)
      timber(m.brass,.056,1.817,.043,.092,.012)
      timber(m.bronze,-.408,1.787,.063,.051,.011)
      timber(m.dark,.204,1.863,.071,.067,.012)
      if(i!==2){
        const cx=(a+b)*.5+(d<0?.152:-.132)
        const half=[0,.444,0,.61,.572][i]
        const pitch=atan2(eave(b)-eave(a),b-a)
        const tube=group(g,d*cx,eave(cx)-.195,1.798)
        tube.rotation.z=d*pitch
        box(tube,m.dark,0,0,0,half*2,.145,.099,.05)
        box(tube,m.edge,0,0,.053,half*2-.068,.08,.018,.009)
        box(tube,m.blue,0,0,.068,half*2-.126,.038,.022,.011)
      }
    }
    for(let i=0;i<10;i++){
      const x=.627+i*.933
      const end=box(g,m.timber[(i+3)%7],x*d,eave(x)-.486,.75,.182,.189,1.622,.027)
      end.rotation.z=-d*.204
    }
    for(const x of [3.185,5.517,7.302,9.592]){
      const y=eave(x)-.065
      const joint=group(g,d*x,y,1.673)
      joint.rotation.z=-d*(.174+.012*x)
      if(x===3.185)joint.scale.set(1.16,1.233,1.114)
      else joint.scale.set(.86,.759,.918)
      box(joint,m.brass,0,0,0,x===3.185?.556:.31,.967,.592,.061)
      box(joint,m.plate,0,.023,.282,x===3.185?.434:.236,.836,.085,.026)
      for(const h of [-.3,.342])stud(joint,m.gold,0,h,.348)
    }
    // Twin conduits disappear behind the left capital. On the right the
    // copper feed rounds the hanger bracket and drops into the masonry.
    if(d<0){
      for(const [off,mat] of [[0,m.bronze],[.146,m.dark]]){
        path(g,mat,[[-3.19-off,5.996,1.368],[-3.246-off,5.462,.739],[-3.52-off,5.249,.61],
          [-3.572-off,4.759,.56],[-3.382-off,4.431,.524],[-3.112-off,4.339,.48]],.077)
      }
      for(const y of [4.583,5.116])box(g,m.brass,-3.64,y,.576,.366,.099,.23,.021)
    }else{
      const run=[[3.11,5.13,1.813],[4.68,5.729,1.831],[4.963,5.667,1.693],[5.17,5.224,1.542],
        [5.364,5.091,1.457],[6.642,4.83,1.322],[6.922,4.717,1.196],[6.991,4.478,1.17],
        [7.172,4.342,1.151],[8.08,4.51,1.181]]
      path(g,m.bronze,run,.089)
      for(const [i,t] of [[0,.142],[0,.553],[0,.868],[2,.473],[4,.227],[4,.758],[6,.56],[8,.737]]){
        const a=new T.Vector3(...run[i]),b=new T.Vector3(...run[i+1])
        rod(g,m.gold,a.clone().lerp(b,t-.039).toArray(),a.lerp(b,t+.039).toArray(),.108,12)
      }
      box(g,m.iron,6.011,4.953,1.412,.752,.273,.297,.05).rotation.z=-.182
      box(g,m.brass,6.011,4.953,1.557,.595,.164,.032,.016).rotation.z=-.182
      box(g,m.blue,6.011,4.953,1.581,.455,.062,.04,.018).rotation.z=-.182
    }
  }
  relief(g,m.brass,[[-.332,7.394],[0,7.573],[.332,7.394],[.205,6.149],[-.205,6.149]],.565,1.334,.025)
  box(g,m.iron,0,6.672,1.911,.424,1.023,.124,.043)
  for(const x of [-.104,.104])stud(g,m.gold,x,6.267,1.984)
  lamp(g,m,0,7.031,2.133,.87,0)
  rod(g,m.bronze,[3.256,5.421,1.57],[4.691,5.661,1.918],.072)
  tapSign(g,m)
}

export function buildEntryArchitecture(kit,parent){
  const m=finishes(kit)
  const facade=group(parent,0,0,threshold)
  facade.name='entry.masonry-and-bulkheads'
  buildForecourt(facade,m)
  portal(facade,m)
  for(const side of sides)flank(facade,m,side)
  roof(facade,m)
  // Keep the casements separate, never batch the parent (shared with the sky).
  kit.batch(facade)
  const doors=sides.map(side=>doorLeaf(parent,m,side))
  // Set the slit just inside the lip of the front boards. A deeply recessed
  // leak would disappear behind the brass sill as the viewing angle steepens.
  const shine=group(parent,0,0,threshold+.105)
  box(shine,lightPaint(0xff890b,8.8),0,2.31,0,.034,4.526,.012)
  box(shine,lightPaint(0xff7807,5.3),0,.061,.016,4.72,.034,.015)
  for(const x of [-1.735,0,1.71]){
    const leak=kit.glow(shine,x,.074,.09,1,0xff7306,.67)
    leak.scale.set(x===0?1.36:.83,x===0?.339:.2,1)
  }
  const lantern=(x,y,z,color,intensity,reach)=>{
    const l=new T.PointLight(color,intensity,reach,2)
    l.position.set(x,y,z)
    parent.add(l)
    return l
  }
  lantern(-4.38,4.03,14.819,0xff7c13,5.7,5.6)
  lantern(4.46,3.28,14.46,0xff891f,4.1,5.4)
  lantern(0,6.67,15.156,0xff892a,3.66,4.7)
  const spill=lantern(0,.518,13.483,0xff8426,2.16,4.8)
  return {
    setDoorOpen(fraction){
      const open=T.MathUtils.clamp(fraction,0,1)
      doors[0].rotation.y=halfTurn*open
      doors[1].rotation.y=-halfTurn*open
      // No fixed glow card crosses the line of sight once the leaves part.
      shine.visible=open<.004
      spill.intensity=1.22+open*2.43
    }
  }
}
