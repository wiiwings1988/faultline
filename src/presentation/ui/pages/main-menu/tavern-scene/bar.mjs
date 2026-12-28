import * as T from 'three'
import { painted, mesh, box, disk as cylinder, lightPaint as lit } from './workshop.mjs'
import {barCandles, makeFlame} from './candle-flames.mjs'

const { PI, cos, sin } = Math
const tau = 2 * PI

// The counter and its reveal share a common centre for the curved return.
function countertop(inset, thickness, bevel) {
  const edge = new T.Shape()
  const r = 1.37 - inset, inside = .21 + inset
  edge.moveTo(10.84 - inset, 3.32 + inset)
  edge.lineTo(2.97, 3.32 + inset)
  edge.absarc(2.97, 4.69, r, -PI / 2, -PI, true)
  edge.lineTo(1.6 + inset, 5.88 - inset)
  edge.lineTo(2.76 - inset, 5.88 - inset)
  edge.lineTo(2.76 - inset, 4.69)
  edge.absarc(2.97, 4.69, inside, PI, 1.5 * PI, false)
  edge.lineTo(10.84 - inset, 4.48 - inset)
  edge.closePath()
  const geometry = new T.ExtrudeGeometry(edge, {
    depth: thickness - bevel * 2, bevelEnabled: true, bevelThickness: bevel,
    bevelSize: bevel, bevelSegments: 2, curveSegments: 14
  })
  geometry.rotateX(-PI / 2)
  geometry.translate(0, bevel, 0)
  const uv = geometry.attributes.uv
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * .32, uv.getY(i) * .65)
  return geometry
}

function turned(profile, sides = 24) {
  return new T.LatheGeometry(profile.map(([x, y]) => new T.Vector2(x, y)), sides)
}

function survey() {
  return painted(512, 256, c => {
    c.fillStyle = '#eed39b'
    c.fillRect(0, 0, 512, 256)
    c.strokeStyle = '#99603d'
    c.lineWidth = 2
    c.strokeRect(18, 13, 476, 230)
    c.strokeRect(22, 17, 468, 222)
    c.strokeStyle = '#bb9663'
    c.lineWidth = 1
    for (let x = 45; x < 480; x += 24) for (let y = 41; y < 238; y += 24) {
      c.strokeRect(x - 24, y - 24, 24, 24)
    }
    c.strokeStyle = '#895239'
    for (let i = 0; i < 6; ++i) {
      c.beginPath()
      c.moveTo(24, 180 + 8 * i)
      c.bezierCurveTo(220, 120 + i * 13, 120, 30 + 9 * i, 270, 24 + i * 10)
      c.stroke()
    }
    c.lineWidth = 5
    c.strokeStyle = '#483e38'
    c.strokeRect(160, 72, 192, 112)
    for (const x of [160, 352]) for (const y of [72, 184]) c.strokeRect(x - 15, y - 15, 30, 30)
    c.lineWidth = 3
    c.beginPath()
    c.arc(425, 72, 32, 0, tau)
    c.stroke()
    c.fillStyle = '#b34023'
    c.translate(425, 72)
    for (let j = 0; j < 8; ++j) {
      c.rotate(PI / 4)
      c.beginPath()
      c.moveTo(-6, 0)
      c.lineTo(0, j % 2 ? 41 : 22)
      c.lineTo(6, 0)
      c.fill()
    }
  })
}

export function buildBar({stage, wood, metal, leather, glow, shade, batch}) {
  const root = new T.Group()
  root.name = 'The orbital taproom'
  stage.add(root)
  const brass = metal(0xd89742), gilt = metal(0xffcf70), steel = metal(0x99a4be)
  const gunmetal = metal(0x424258), black = metal(0x2c2430)
  const oak = wood(0x995030), walnut = wood(0x582c24), burnt = wood(0x361f23)
  const cherry = wood(0xb9683c), velvet = leather(0x932537)
  const polished = cherry.clone()
  polished.roughness = .28
  const light = lit(0xffb34f, .61), amber = lit(0xe9661d, .52)
  const shelfGlow = []
  const v = (x,y,z) => new T.Vector3(x,y,z)
  const piece = mesh.bind(null, root)
  const block = box.bind(null, root)
  function disk(mat,x,y,z,r,h,rt=r,seg=20) {
    return cylinder(root,mat,x,y,z,r,h,rt,seg)
  }
  function bead(mat,x,y,z,r) {
    return piece(new T.SphereGeometry(r,10,7),mat,x,y,z)
  }
  function rail(mat,r,nodes,steps = 20) {
    const path = new T.CatmullRomCurve3(nodes)
    return piece(new T.TubeGeometry(path,steps,r,8,false),mat)
  }
  const ring = (mat,x,y,z,rad,tube) => piece(new T.TorusGeometry(rad,tube,8,28),mat,x,y,z)

  // A continuous strip tucked under a rolled bronze lip. Follow the curved
  // perimeter in arc length so the vertical staves keep their actual width.
  for (const [base, thick, inset, bevel, mat] of [
    [.015,.13,.10,.018,black], [.145,.042,.09,.008,brass],
    [.187,.83,.177,.013,burnt], [1.017,.045,.12,.007,brass],
    [1.062,.064,.072,.01,walnut], [1.126,.046,.025,.008,brass],
    [1.172,.108,.02,.022,polished]
  ]) piece(countertop(inset,thick,bevel),mat,0,base,0)
  const bend = 1.2 * PI/2
  function atEdge(d,extra=0) {
    const a = T.MathUtils.clamp(-d/1.2,0,PI/2)
    const x = 2.97 + Math.max(d,0) - sin(a)*(1.2 + extra)
    const z = -4.69 + Math.min(d+bend,0) + cos(a)*(1.2 + extra)
    return {x,z,a}
  }
  for(let i=0;i<48;i++){
    const d = -2.88 + i*.22, {x,z,a} = atEdge(d)
    block([walnut,oak,walnut,oak,oak][i%5],x,.594,z,.213,.79,.07).rotation.y = -a
    if(i%4===0){
      block(burnt,x,.61,z,.095,.86,.154).rotation.y = -a
      const p = atEdge(d,.074)
      for(const y of [.26,.93]) bead(brass,p.x,y,p.z,.036)
    }
  }
  const footing = []
  for(let i=0;i<=50;i++){
    const {x,z,a} = atEdge(-2.87 + .209*i,.217)
    footing.push(v(x,.265,z))
    if(i%5===0) {
      const p=atEdge(-2.87 + .209*i,.11)
      block(black,p.x,.245,p.z,.08,.085,.255).rotation.y=-a
      bead(brass,x,.26,z,.056)
    }
  }
  rail(brass,.033,footing,60)
  for(let i=0;i<12;i++){
    const x=3.04+i*.68
    block(brass,x,1.281,-3.903,.012,.005,1.12)
    for(const z of [-3.394,-4.397]) disk(gilt,x,1.285,z,.023,.011)
  }
  shade(root,6.47,.008,-3.80,10.2,2,.68)
  shade(root,2.27,.008,-4.63,2.3,2.81,.72)

  // Upholstered swivel seats with turned legs, piped seams and a foot hoop.
  const seat = turned([[0,0],[.322,0],[.35,.032],[.36,.094],[.342,.14],[.278,.157],[0,.177]],28)
  for(const x of [2.74,3.82,4.9,6.2,7.48,9.25,10.31]){
    const z = -2.68 + .068*sin(x*14)
    shade(root,x,.011,z,1.19,1.19,.8)
    for(let i=0;i<4;++i){
      const a=i*PI/2+.75+sin(x*17)*.3
      const dx=cos(a), dz=sin(a)
      const leg=disk(walnut,x+.278*dx,.41,z+.278*dz,.037,.745,.054,9)
      leg.quaternion.setFromUnitVectors(v(0,1,0),v(-.087*dx,.74,-.087*dz).normalize())
      disk(brass,x+.321*dx,.062,z+.321*dz,.046,.091,.042,10)
      disk(black,x+.242*dx,.706,z+.242*dz,.064,.105,.069,10)
    }
    ring(brass,x,.306,z,.296,.025).rotation.x=PI/2
    disk(black,x,.746,z,.288,.103,.351)
    disk(brass,x,.802,z,.353,.03,.358)
    piece(seat,velvet,x,.815,z)
    ring(velvet,x,.944,z,.349,.009).rotation.x=PI/2
    for(let i=0;i<14;i++){
      const a=i*tau/14
      bead(gilt,x+sin(a)*.354,.863,z+cos(a)*.354,.013)
    }
  }

  // Back bar. Cased drawers, ribbed panels and three glass shelves.
  block(burnt,6.22,.639,-6.955,9.25,1.27,.86)
  block(black,6.22,1.273,-6.96,9.30,.125,.96)
  block(brass,6.22,1.271,-6.466,9.30,.036,.032)
  for(let j=0;j<10;j++){
    const x=2.115+.913*j
    block(walnut,x,.68,-6.51,.846,.96,.09)
    block(oak,x,.695,-6.448,.68,.78,.038)
    bead(brass,x+.206,.925,-6.391,.048)
  }
  const glass = [0x2d8466,0xb14a1e,0x174350,0x6a202d,0xcb6d12,0x253768].map(color=>
    new T.MeshStandardMaterial({color,emissive:color,emissiveIntensity:.18,roughness:.16,metalness:.19}))
  const label = new T.MeshStandardMaterial({color:0xf7cb80,roughness:.8})
  function bottle(x,y,z,i) {
    const r = .073+.014*sin(i*17), h=.32+.09*cos(i*2)
    const m = glass[i%glass.length]
    const neck=r*.42
    piece(turned([[0,0],[r,0],[r,h*.58],[r*.91,h*.68],[neck,h*.78],[neck,h],[0,h]],12),m,x,y,z)
    disk(i%3?brass:velvet,x,y+h,z,neck*1.19,.056,neck*1.29,12)
    if(i%4!==0) disk(i%3?label:gunmetal,x,y+h*.31,z,r+.001,h*.242,r+.001,12)
    block(gilt,x-r*.47,y+h*.36,z+r*.883,.006,h*.42,.006)
  }
  block(walnut,3.34,2.57,-7.246,3.37,2.67,.19)
  for(const x of [1.695,3.35,5.005]){
    block(burnt,x,2.635,-6.958,.161,2.656,.68)
    block(brass,x,2.65,-6.59,.052,2.58,.044)
    for(const y of [1.47,3.837]) block(brass,x,y,-6.605,.19,.16,.149)
  }
  for(let j=0;j<4;j++){
    const y=1.39+j*.839
    block(oak,3.35,y,-6.926,3.527,.118,.73)
    block(brass,3.35,y,-6.55,3.535,.031,.027)
    if(j>0)block(light,3.35,y-.067,-6.676,3.35,.033,.069)
    if(j===3)break
    for(const x of [2.523,4.177]){
      block(amber,x,y+.23,-7.125,1.47,.263,.031)
      shelfGlow.push(glow(root,x,y+.304,-6.823,1.56,0xff8833,.14))
      for(let i=0;i<6;i++) {
        const id=(x<3?0:9)+i+j*7
        bottle(x-.549+i*.22,y+.059,-6.749+.06*sin(id),id)
        if(i%2) bottle(x-.661+i*.22,y+.059,-6.983,id+8)
      }
    }
  }

  // Two coopered kegs and a third smaller one strapped into a triangular rack.
  function keg(x,y,z,r) {
    const length=r*1.57
    const end=z+length*.5
    const barrel=turned([[0,0],[.88*r,0],[r,length*.4],[r,length*.6],[.88*r,length],[0,length]],26)
    piece(barrel,oak,x,y,z-length*.5).rotation.x=PI/2
    for(const q of [-.42,0,.42]) {
      const radius=r*(q===0?1.027:.928)
      disk(gunmetal,x,y,z+q*length,radius,.081).rotation.x=PI/2
    }
    for(let j=-2;j<=2;j++){
      const w=r*.3
      const h=Math.sqrt(r*r*.732-(j*w)**2)*1.906
      block(j%2?walnut:oak,x+j*w,y,end,w-.012,h,.031)
    }
    ring(brass,x,y,end,r*.85,.029)
    ring(gunmetal,x,y,end-.04,r*.898,.047)
    for(let i=0;i<10;i++)bead(gilt,x+r*.84*cos(i*tau/10),y+r*.84*sin(i*tau/10),end+.018,.018)
    disk(brass,x,y-r*.36,end+.09,.067,.16).rotation.x=PI/2
    disk(brass,x,y-r*.36-.04,end+.162,.032,.151)
    bead(gilt,x,y-r*.36+.092,end+.162,.039)
  }
  for(const x of [8.67,9.98]){
    block(burnt,x,1.407,-6.89,1.233,.143,.77)
    for(const dx of [-.354,.354]) block(brass,x+dx,1.493,-6.88,.12,.183,.74).rotation.z=dx
    keg(x,2.015,-6.936,.581)
  }
  keg(9.325,2.919,-6.95,.491)
  for(let i=0;i<5;++i)bottle(5.46+i*.237,1.34,-6.79+.07*sin(i*3),i)

  // Custom bent tube sign on a recessed wood panel. The orbit passes behind
  // the mug and the star floats above the head of foam.
  for(let i=-4;i<=4;i++){
    block(i%2?burnt:walnut,6.605+i*.311,2.85,-7.293,.299,3.093,.15)
  }
  for(const x of [5.201,8.009]){
    block(black,x,2.85,-7.142,.07,3.189,.18)
    block(brass,x,2.85,-7.044,.025,3.07,.026)
  }
  const neon = lit(0xef7916,.58)
  const neonHot = lit(0xffbc54,1.08)
  function neonPath(points,hot=false,r=.037) {
    const nodes = points.map(([x,y])=>v(6.6+x,3.04+y,-6.932))
    rail(black,r*1.67,nodes.map(n=>n.clone().add(v(0,0,-.067))),nodes.length*4)
    rail(hot?neonHot:neon,r,nodes,nodes.length*4)
  }
  const orbit=(start,end)=>Array.from({length:25},(_,i)=>{
    const a=start+(end-start)*i/24
    return [1.247*cos(a),.166+.413*sin(a)+.24*cos(a)]
  })
  neonPath(orbit(.54*PI,1.383*PI),false,.03)
  neonPath(orbit(1.71*PI,2.454*PI),false,.03)
  neonPath([[-.44,.02],[-.426,-.728],[-.354,-.836],[.304,-.836],[.394,-.751],[.422,.008]])
  neonPath([[-.43,-.039],[-.467,.126],[-.381,.223],[-.239,.23],[-.137,.311],[.024,.312],[.132,.221],[.329,.215],[.425,.132],[.419,-.022],[.29,-.08],[.175,-.024],[.032,-.216],[-.113,-.023],[-.273,-.105],[-.43,-.039]],true,.031)
  neonPath([[.418,-.141],[.626,-.121],[.686,-.247],[.626,-.541],[.395,-.594]])
  neonPath([[0,1.111],[.096,.803],[.334,.729],[.089,.633],[0,.393],[-.086,.636],[-.345,.73],[-.091,.805],[0,1.111]],true,.034)
  for(const x of [6.41,6.592,6.783])block(neon,x,2.57,-6.928,.035,.298,.039)

  // Footed beer tankards, dip candles and a brass three-tap draught tower.
  function mug(x,z) {
    disk(black,x,1.302,z,.157,.028)
    disk(steel,x,1.476,z,.122,.322,.134)
    disk(brass,x,1.345,z,.134,.037)
    ring(gilt,x,1.623,z,.132,.014).rotation.x=PI/2
    disk(walnut,x,1.645,z,.117,.01)
    ring(brass,x+.133,1.485,z,.088,.021)
  }
  for(const [x,z] of [[2.14,-4.361],[3.04,-3.71],[4.22,-4.07],[8.91,-3.678],[10.19,-4.033]])mug(x,z)
  for(let i=0;i<4;i++) bottle(2.01+i*.194,1.28,-5.25+.124*cos(i*5),i)
  const wax = new T.MeshStandardMaterial({color:0xffd99a,emissive:0xb35f19,emissiveIntensity:.37,roughness:.5})
  const melt = lit(0xffdf93,1.86)
  const flames=barCandles.map((p,i)=>{
    const wick=root.worldToLocal(v(p.x,p.y,p.z))
    const {x,y,z}=wick
    const h=y-.047-1.37
    disk(black,x,1.304,z,.182,.038,.19)
    disk(brass,x,1.343,z,.176,.066,.218)
    ring(gilt,x,1.378,z,.20,.014).rotation.x=PI/2
    // Three cooled rivulets and a shallow molten crown, with the wick
    // left in the centre. Merge the static holder and wax with the bar.
    disk(wax,x,1.37+h*.5,z,.133,h,.125)
    for(let j=0;j<3;j++){
      const a=(j+i*.41)*tau/3,fall=[.102,.054,.084][j]
      bead(wax,x+.119*sin(a),y-.038-fall,z+.119*cos(a),.023).scale.y=fall/.023
    }
    disk(melt,x,y-.049,z,.119,.018)
    disk(burnt,x,y-.02,z,.012,.066)
    return makeFlame(root,glow,wick,i)
  })
  block(black,7.533,1.306,-3.928,1.051,.048,.69)
  for(let i=-5;i<=5;i++)block(steel,7.535+i*.083,1.331,-3.839,.031,.012,.44)
  for(const x of [7.145,7.915]){
    disk(brass,x,1.65,-4.097,.061,.689)
    disk(gunmetal,x,1.394,-4.097,.108,.146,.082)
  }
  disk(brass,7.53,1.993,-4.097,.091,.946).rotation.z=PI/2
  for(const x of [7.229,7.529,7.829]){
    disk(gilt,x,1.984,-3.963,.056,.289).rotation.x=PI/2
    disk(brass,x,1.945,-3.812,.033,.182)
    disk(brass,x,2.113,-3.885,.027,.238)
    disk(walnut,x,2.269,-3.885,.053,.142,.068)
    bead(gilt,x,2.369,-3.885,.071)
    bead(black,x,2.371,-3.844,.059)
  }

  const vellum = new T.MeshStandardMaterial({map:survey(),roughness:.86})
  piece(new T.PlaneGeometry(1.832,.944),vellum,5.8,1.297,-3.874).rotation.x=-PI/2
  for(const x of [4.906,6.694]){
    disk(label,x,1.365,-3.874,.086,.992).rotation.x=PI/2
    disk(walnut,x,1.365,-3.372,.054,.021).rotation.x=PI/2
    ring(label,x,1.365,-3.36,.035,.006)
  }
  // A floating architectural model above the physical parchment.
  const ink = new T.MeshBasicMaterial({color:0x2c84ff,transparent:true,opacity:.61,depthWrite:false})
  const highlight = lit(0x83e8ff,3.6)
  function turret(x,y,z,r,h) {
    disk(ink,x,y+h/2,z,r,h,r,8)
    disk(ink,x,y+h+r*.906,z,r*1.25,r*1.812,.001,8)
    for(const level of [y,y+h])ring(highlight,x,level,z,r,.009).rotation.x=PI/2
    for(const a of [0,PI/2,PI,PI*1.5]){
      const p=v(x+r*cos(a),y+h,z+r*sin(a))
      rail(highlight,.007,[v(p.x,y,p.z),p,v(x,y+h+r*1.812,z)],8)
    }
  }
  block(ink,5.8,1.401,-3.874,.868,.04,.55)
  for(const x of [5.453,6.147]) for(const z of [-4.056,-3.692])turret(x,1.423,z,.087,.222)
  turret(5.8,1.423,-3.965,.157,.428)
  for(const z of [-4.056,-3.692])block(ink,5.8,1.488,z,.68,.139,.089)
  const aura=glow(root,5.8,1.597,-3.752,1.261,0x28baff,.41)
  batch(root)
  return t=>{
    aura.material.opacity=.32+.043*sin(t*2.42)
    const left=flames[0](t),right=flames[1](t)
    // The shelves start behind the left candle. Give that flame the
    // strongest contribution to their reflected glints.
    const bounce=.8*left+.2*right
    for(const s of shelfGlow)s.material.opacity=.14*bounce
    for(const g of glass)g.emissiveIntensity=.18*bounce
  }
}
