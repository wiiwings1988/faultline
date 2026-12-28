// 05 · The mapmaker's old standards and the expedition hall's illuminated
// honours board. These are display-only local references, outside the match.
import * as T from 'three'
import {mesh, box, disk, rod, panel, painted, lightPaint} from './workshop.mjs'

// Project V19 cast faction emblems.
import terranOriginal from '../../../../../../assets/placeholder-sc2/terran/ui/crest_terran.png'
import zergOriginal from '../../../../../../assets/placeholder-sc2/terran/ui/crest_zerg.png'
import protossOriginal from '../../../../../../assets/placeholder-sc2/terran/ui/crest_protoss.png'
import terran from '../../../../../../assets/ui/v19/crest-terran.webp'
import zerg from '../../../../../../assets/ui/v19/crest-zerg.webp'
import protoss from '../../../../../../assets/ui/v19/crest-protoss.webp'
// PLACEHOLDER_SC2 • complete existing wordmark.
import starcraft from '../../../../../../assets/placeholder-sc2/terran/ui/sc2_logo.png'
// PLACEHOLDER_WC3. Use only installed local portrait icons. No archive access.
import {wc3Icons} from '../../../../models/wc3/assets.ts'

const {PI,sin,cos}=Math
const both=[-1,1]

function anchor(parent,x=0,y=0,z=0) {
  const g=new T.Group()
  g.position.set(x,y,z)
  parent.add(g)
  return g
}

async function imageMap(src) {
  const img=new Image()
  img.src=src
  await img.decode()
  const map=new T.Texture(img)
  map.colorSpace=T.SRGBColorSpace
  map.anisotropy=8
  map.needsUpdate=true
  return map
}

// A brass shop sign in ordinary serif type. This is scenery lettering,
// independent of the game title artwork.
function foundryLetters() {
  return painted(1536,288,(ctx,w,h)=>{
    ctx.font='bold 219px Georgia, "Times New Roman", serif'
    ctx.textAlign='center'
    ctx.textBaseline='middle'
    const line=(fill,y)=>{
      ctx.fillStyle=fill
      ctx.fillText('WARCRAFT',w/2,y,w-30)
    }
    for(let i=14;i>0;i--) line(i>9?'#3d180d':'#a85c21',h/2+8+i)
    ctx.lineWidth=7
    ctx.strokeStyle='#ffe7a0'
    ctx.strokeText('WARCRAFT',w/2,h/2+8,w-30)
    const gold=ctx.createLinearGradient(0,52,0,226)
    for(const [t,c] of [[0,'#ffe9a7'],[.39,'#ffcb60'],[.47,'#d78c32'],[.68,'#f5a543'],[1,'#ffe69e']])
      gold.addColorStop(t,c)
    line(gold,h/2+8)
  })
}

function litMap(map,strength,metalness=.17) {
  return new T.MeshStandardMaterial({
    map,emissiveMap:map,emissive:0xffffff,emissiveIntensity:strength,
    metalness,roughness:.51,alphaTest:.32
  })
}

function materials(k,textures) {
  const [eagle,coil,blade,title,...icons]=textures
  const crests=[eagle,coil,blade].map((map,i)=>{
    if(k.collection){
      const blue=litMap(map,1.26,.21)
      blue.alphaTest=.08
      blue.emissive.setRGB(.09,.39,.64)
      blue.emissiveMap=null
      return blue
    }
    const m=litMap(map,i===0 ? .89 : 1.34,.48)
    m.bumpMap=map
    m.bumpScale=.025
    return m
  })
  const logo=new T.MeshBasicMaterial({
    map:title,color:new T.Color(1.32,1.32,1.32),transparent:true,depthWrite:false
  })
  return {
    crests,logo,letters:litMap(foundryLetters(),.84,.4),
    flags:icons.map(t=>litMap(t,.61)),
    velvet:[0x1c51a0,0xa72d1e,0x167051,0x502872].map(c=>k.leather(c)),
    enamel:[0x2364a7,0x802761,0x275550].map(c=>k.metal(c)),
    cedar:k.wood(0x8c4825),heart:k.wood(0x562918),honey:k.wood(0xb96a31),
    copper:k.metal(0x9b542c),gold:k.metal(0xf5bf6a),iron:k.metal(0x344156),
    frame:k.metal(0x56718d),steel:k.metal(0xb5c7cc),blue:k.metal(0x214a78),
    goldLine:lightPaint(0xffb349,1.12),ice:lightPaint(0x53e3ff,2.15),
    amber:lightPaint(0xffa533,2.12)
  }
}

function boss(g,m,x,y,z,r,d=.028,n=8) {
  const o=disk(g,m,x,y,z,r,d,r*.873,n)
  o.rotation.x=PI/2
  return o
}

function slab(g,m,points,z,depth,b=.012) {
  const outline=new T.Shape(points.map(([x,y])=>new T.Vector2(x,y)))
  outline.closePath()
  const geo=new T.ExtrudeGeometry(outline,{depth,bevelSize:b,bevelThickness:b,bevelSegments:2})
  return mesh(g,geo,m,0,0,z)
}

function strip(g,m,x0,y0,x1,y1,z,w,h) {
  const o=box(g,m,(x0+x1)/2,(y0+y1)/2,z,Math.hypot(x1-x0,y1-y0),w,h)
  o.rotation.z=Math.atan2(y1-y0,x1-x0)
}

function ring(g,m,x,y,z,r,line) {
  mesh(g,new T.TorusGeometry(r,line,7,48),m,x,y,z)
}

function cutPanel(w,h,b) {
  const x=w/2,y=h/2
  return [[-x+b,y],[x-b,y],[x,y-b],[x,-y+b],[x-b,-y],[-x+b,-y],[-x,-y+b],[-x,y-b]]
}

// The face cloth follows an undulating hem. Separately formed gold braids
// share the cloth's surface, including the two sloped edges of the point.
function standardBody(g,m,color) {
  const point=(u,v)=>{
    const h=1.203+.266*(1-Math.abs(2*u-1))
    return [(u-.5)*1.057,-h*v,.048*sin(PI*5*u+.71*v)*(.32+.68*v)+.034*v]
  }
  const cloth=new T.PlaneGeometry(1,1,24,14)
  const {position,uv}=cloth.attributes
  for(let j=0;j<position.count;j++){
    const u=uv.getX(j),v=1-uv.getY(j)
    position.setXYZ(j,...point(u,v))
    uv.setXY(j,u,1-v)
  }
  cloth.computeVertexNormals()
  mesh(g,cloth,color)
  const braid=(ps,r)=>{
    const points=ps.map(([u,v])=>{
      const [x,y,z]=point(u,v)
      return new T.Vector3(x,y,z+.008)
    })
    const curve=new T.CatmullRomCurve3(points)
    mesh(g,new T.TubeGeometry(curve,ps.length*2,r,5),m.gold)
  }
  for (const margin of [.032,.074]){
    const radius=margin<.04 ? .014 : .007
    for(const u of [margin,1-margin]) braid([[u,0],[u,.5],[u,1-margin]],radius)
    braid(Array.from({length:19},(_,i)=>[margin+(1-2*margin)*i/18,1-margin]),radius)
  }
  for(let i=-3;i<=3;i++){
    const [x,y,z]=point(.5+i*.13,1)
    rod(g,m.gold,[x,y,z],[x,y-.062,z],.008,5)
    disk(g,m.gold,x,y-.071,z,.022,.063,.01,6)
  }
}

// Square enamel relic inset into a chased frame. Its four pins hold the
// corners proud of the cloth, keeping the central painting undistorted.
function enamelRelic(g,m,index,width) {
  const border=width*.046
  box(g,m.copper,0,0,0,width+.096,width+.096,.061,.022)
  panel(g,m.flags[index],0,0,.034,width,width)
  for (const s of both) {
    box(g,m.gold,s*width*.509,0,.044,border,width+.061,.024,.008)
    box(g,m.gold,0,s*width*.509,.044,width+.061,border,.024,.008)
    for(const t of both) {
      const x=s*width*.487, y=t*width*.487
      box(g,m.gold,x,y,.063,.083,.083,.024).rotation.z=PI/4
      boss(g,m.copper,x,y,.083,.027)
    }
  }
}

function mapmakers(g,m) {
  // High-backed carved oak frame. The beam is supported off the bulkhead,
  // with room underneath for each individual suspended pennon.
  for(const s of both) {
    for (const y of [-.75,.84]) box(g,m.heart,s*2.124,y,-.39,.223,.236,.739,.029)
    box(g,m.heart,s*2.516,-.005,-.082,.17,2.302,.161,.025)
    for (const y of [-1.081,-.741,.212,1.065])
      box(g,m.copper,s*2.518,y,-.067,.234,.104,.242,.014)
  }
  for(let j=0;j<13;j++){
    const h=2.321+.06*cos(1.67*j)
    box(g,j%3?m.cedar:m.honey,(j-6)*.374,-.153,-.099,.366,h,.115,.013)
  }
  for(const y of [-1.197,.279]) {
    box(g,m.heart,0,y,.002,5.06,.169,.161,.02)
    box(g,m.gold,0,y+.047,.098,5.073,.022,.038)
  }
  const name=anchor(g,0,.855,0)
  slab(name,m.copper,cutPanel(5.16,1.082,.204),.012,.088,.036)
  slab(name,m.gold,cutPanel(5.069,.996,.168),.118,.035)
  slab(name,m.heart,cutPanel(4.971,.902,.139),.165,.031)
  // The lip is a raised ogee traced around the name panel. Alternating
  // highlights and recessed nail heads catch the light at a grazing angle.
  for(const d of both) {
    box(name,m.copper,.389,.407*d,.205,3.79,.034,.025)
    box(name,m.goldLine,.389,.405*d,.22,3.31,.009,.012)
    for(const j of [-1,1]){
      box(name,m.gold,.389+1.718*j,.406*d,.224,.054,.054,.018).rotation.z=PI/4
    }
  }
  const keystone=anchor(name,0,.47,.177)
  slab(keystone,m.copper,[[-.803,.019],[-.394,.057],[0,.178],[.394,.057],[.803,.019],
    [.352,-.023],[0,.012],[-.352,-.023]],.005,.043)
  for(const s of both){
    strip(keystone,m.gold,0,.146,s*.479,.025,.068,.022,.023)
    strip(keystone,m.gold,.492*s,.024,.716*s,.017,.068,.018,.02)
    boss(keystone,m.gold,s*.473,.026,.07,.026)
  }
  box(keystone,m.gold,0,.08,.072,.11,.11,.053,.009).rotation.z=PI/4
  box(keystone,m.velvet[1],0,.08,.104,.075,.075,.035,.009).rotation.z=PI/4
  panel(name,m.letters,.397,.023,.232,3.858,.723)
  enamelRelic(anchor(name,-1.943,0,.258),m,4,.738)
  for (const s of both) {
    // Carved scroll ends, crown-shaped bosses and brass sunburst cuts.
    const cap=anchor(name,s*2.434,0,.235)
    for(let j=-2;j<=2;j++){
      const q=anchor(cap)
      q.rotation.z=j*PI/6
      box(q,m.copper,s*.156,0,0,.246,.081,.081,.023)
      box(q,m.gold,s*.172,0,.048,.226,.025,.014)
    }
    boss(cap,m.gold,0,0,.026,.128,.067,12)
    boss(cap,m.copper,0,0,.083,.088,.05,10)
    boss(cap,m.amber,0,0,.123,.048,.024,8)
  }
  rod(g,m.gold,[-2.58,.221,.19],[2.58,.221,.19],.039,12)
  for (const x of [-2.62,2.62]) mesh(g,new T.SphereGeometry(.078,10,6),m.gold,x,.221,.19)
  for(let i=0;i<4;i++){
    const x=(i-1.5)*1.216
    const bearer=anchor(g,x,.158,.182)
    for(const side of both) {
      const hanger=anchor(bearer,side*.339,.027,0)
      box(hanger,m.velvet[i],0,0,0,.129,.178,.108,.016)
      boss(hanger,m.gold,0,-.018,.063,.035)
    }
    standardBody(bearer,m,m.velvet[i])
    enamelRelic(anchor(bearer,0,-.656,.088),m,i,.797)
  }
}

function medallion(g,m,index,r) {
  boss(g,m.iron,0,0,0,r,.11,32)
  boss(g,m.gold,0,0,.062,r*.97,.037,32)
  boss(g,m.enamel[index],0,0,.091,r*.901,.041,48)
  ring(g,m.copper,0,0,.119,r*.82,.021)
  for(let i=0;i<12;i++){
    const a=PI*i/6
    boss(g,m.gold,r*.891*cos(a),r*.891*sin(a),.123,.016,.018,6)
  }
  const crest=new T.PlaneGeometry(r*1.539,r*1.539,30,30)
  const pos=crest.attributes.position
  for(let i=0;i<pos.count;i++) {
    const a=pos.getX(i)/r,b=pos.getY(i)/r
    pos.setZ(i,.057*Math.max(0,1-a*a-b*b))
  }
  crest.computeVertexNormals()
  mesh(g,crest,m.crests[index],0,0,.133)
}

function expedition(g,m) {
  // Enamel honour plates below a recessed light box, with stepped steel side
  // cheeks, steel louvres and high-visibility sight marks around the seal.
  for(const s of both) for(const y of [-.75,.84])
    box(g,m.iron,s*2.17,y,-.367,.174,.206,.754,.012)
  slab(g,m.iron,cutPanel(5.374,2.729,.29),-.16,.209,.039)
  slab(g,m.steel,cutPanel(5.233,2.584,.255),.063,.041)
  slab(g,m.blue,cutPanel(5.121,2.472,.228),.118,.034)
  const screen=anchor(g,0,.491,.195)
  slab(screen,m.iron,cutPanel(4.254,1.685,.142),-.023,.049)
  for(let j=-6;j<=6;j++){
    box(screen,j%2?m.frame:m.blue,0,j*.119,.036,3.989,.111,.034)
  }
  for(const s of both) {
    box(screen,m.ice,0,s*.801,.055,3.762,.018,.018)
    for(let j=0;j<3;j++){
      const tab=anchor(screen,s*(1.904+j*.135),-.032,0)
      box(tab,m.frame,0,0,.071,.103,1.276,.129,.014)
      box(tab,m.ice,0,0,.145,.044,1.072-j*.194,.019)
    }
    const shoulder=anchor(g,s*2.462,.027,.15)
    box(shoulder,m.frame,0,0,0,.222,2.179,.229,.039)
    for(let i=0;i<11;i++) {
      const fin=box(shoulder,m.iron,0,-.661+.133*i,.16,.252,.078,.112,.012)
      fin.rotation.x=.26
    }
    for(const side of both) {
      boss(shoulder,m.steel,0,side*.919,.141,.075,.065)
      boss(shoulder,m.iron,0,side*.919,.179,.035,.024,6)
      const corner=anchor(g,s*2.442,side*1.162,.138)
      corner.rotation.z=-s*side*PI/4
      box(corner,m.copper,0,0,.035,.532,.093,.079)
      box(corner,m.amber,0,0,.086,.316,.038,.024)
    }
  }
  // Original 420 by 205 art is shown uncropped, including the blue lens halo.
  const sign=panel(screen,m.logo,0,.043,.126,3.692,3.692*205/420)
  sign.castShadow=sign.receiveShadow=false
  sign.renderOrder=1
  for(const side of both) {
    for(let j=0;j<3;j++){
      const x0=side*(1.815+j*.115), y=-.618-.153*j
      strip(g,m.steel,x0-.071*side,y-.078,x0+.018*side,y+.071,.184,.068,.041)
    }
  }
  for(let i=0;i<3;i++) {
    const x=(i-1)*1.233
    box(g,m.iron,x,-.797,.172,.939,.83,.124,.057)
    for(const s of both) box(g,m.gold,x+s*.526,-.788,.225,.049,.405,.068,.009)
    medallion(anchor(g,x,-.797,.258),m,i,.487)
  }
}

// Use only the alternate, unoccupied railing bays. Coordinates are relative
// to the upper room so the whole installation follows the cutaway control.
function balcony(g,m,terrace) {
  const spans=terrace?[[-19.875,-11.70,4],[-9.26,19.875,13]]:[[-19.875,-6.56,6],[-4.12,19.875,11]]
  const slots=[]
  for(const [lo,hi,n] of spans) {
    for(let i=1;i<n;i+=2) slots.push(lo+(hi-lo)*(i+.5)/n)
  }
  // Leave the central span open over the bar.
  const chosen=[0,1,2,3,slots.length-3,slots.length-2,slots.length-1]
  for(const [index,slot] of chosen.entries()){
    const plaque=anchor(g,slots[slot],.976,-3.914)
    for(const side of both) {
      rod(plaque,m.copper,[side*.284,0,-.151],[side*.284,0,.009],.022)
      boss(plaque,m.gold,side*.284,0,.046,.035)
    }
    rod(plaque,m.gold,[-.472,0,0],[.472,0,0],.028)
    if(index<4){
      const tab=anchor(plaque,0,-.013,.016)
      tab.scale.set(.729,.66,.69)
      standardBody(tab,m,m.velvet[index])
      if(m.flags[index])enamelRelic(anchor(tab,0,-.624,.081),m,index,.736)
    }else{
      const shield=anchor(plaque,0,-.461,.008)
      const rim=[[-.39,.413],[0,.374],[.39,.413],[.358,-.101],[.221,-.272],[0,-.433],[-.221,-.272],[-.358,-.101]]
      slab(shield,m.gold,rim,-.039,.061)
      slab(shield,m.enamel[index-4],rim.map(([x,y])=>[x*.918,y*.922]),.027,.024)
      panel(shield,m.crests[index-4],0,.053,.069,.546,.546)
      for(const side of both){
        boss(shield,m.gold,.309*side,.314,.066,.022)
        strip(shield,m.gold,0,-.337,.182*side,-.214,.062,.022,.016)
      }
    }
  }
}

// The three shallow seals fit inside the eastern steel aisle. Their upper
// surfaces stay flush enough for boots, well clear of chairs and table edges.
function floorSeals(g,m) {
  for(const [index,z] of [-1.613,3.38,8.173].entries()){
    const seal=anchor(g,9.96,.014,z)
    seal.rotation.x=-PI/2
    seal.scale.set(1,1,.129)
    medallion(seal,m,index,.545)
    ring(seal,m.gold,0,0,.026,.644,.015)
    for(let j=0;j<24;j++){
      const spoke=anchor(seal)
      spoke.rotation.z=j*PI/12
      box(spoke,j%3?m.copper:m.gold,0,.596,.051,.017,j%3 ? .046 : .072,.02)
    }
  }
}

export async function addInsignia(kit,venue,check,yieldIfBusy=async()=>{}) {
  const {Hamg:human,Obla:orc,Edem:elf,Udea:undead,hfoo:standard}=wc3Icons
  const pictures=await Promise.all([
    ...(kit.collection?[terranOriginal,zergOriginal,protossOriginal]:[terran,zerg,protoss]),
    starcraft,...[human,orc,elf,undead,standard].filter(Boolean)
  ].map(imageMap))
  check()
  const m=materials(kit,pictures)
  const lower=anchor(venue.floors[0]),upper=anchor(venue.floors[1])
  lower.name='Guild standards and expedition honours'
  upper.name='Gallery livery'
  const old=anchor(lower,-5.37,2.49,-12.84)
  const flight=anchor(lower,12.47,2.73,-12.84)
  flight.scale.set(.645,.713,1)
  old.rotation.x=flight.rotation.x=-.102
  if(m.flags.length===5)mapmakers(old,m)
  expedition(flight,m)
  floorSeals(lower,m)
  await yieldIfBusy()
  balcony(upper,m,venue.terrace)
  await yieldIfBusy()
  kit.batch(lower)
  kit.batch(upper)
}
