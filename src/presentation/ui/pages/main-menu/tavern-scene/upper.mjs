import * as T from 'three'
import { mesh, box, disk, rod, path, lightPaint, randomStream, painted } from './workshop.mjs'

const { PI, sin, cos } = Math
const LEVEL = 4.85
const STEPS = 27
const RISE = LEVEL / STEPS
const RAIL = 1.115

// Two tangent quarter circles and a short straight flight. The first and
// second curves share the same centreline tangent at the change of winding.
function gallerySection(s, offset = 0, height = s * RISE) {
  const a = (s < 11 ? s : 22 - s) * PI / 22
  const p = new T.Vector3()
  if (s < 11) p.set(-7.75 - (2.41 - offset) * cos(a), height, 2.32 - (2.41 - offset) * sin(a))
  else if (s < 22) p.set(-7.75 + (2.41 + offset) * cos(a), height, -2.5 + (2.41 + offset) * sin(a))
  else p.set(-5.34 + offset, height, -2.5 - .3 * (s - 22))
  return p
}

// The rear terrace has two flights of 18 risers. Stations 18–23 are five
// level boards across the landing, preserving the same spacing for the lens.
const TERRACE_RISE = LEVEL / 36
function terraceHeight(s) {
  return (Math.min(18,s) + Math.max(0,s-23)) * TERRACE_RISE
}
function terraceSection(s, offset = 0, height = terraceHeight(s)) {
  const a = (s < 9 ? s : 18 - s) * PI / 18
  const p = new T.Vector3()
  if (s < 9) p.set(-8.34 + (2.14 + offset) * cos(a), height, -.33 - (2.14 + offset) * sin(a))
  else if (s < 18) p.set(-8.34 - (2.14 - offset) * cos(a), height, -4.61 + (2.14 - offset) * sin(a))
  else if (s < 23) p.set(-10.48 + offset, height, -4.61 - (s - 18) * 1.79 / 5)
  else p.set(-10.48 + offset, height, -6.4 - (s - 23) * .4)
  return p
}

// Loft between two transverse sections. This preserves the inner and outer
// step widths, with no overlapping boxes or seams in the risers.
function loft(section, parent, mat, s0, s1, left, right, y0, y1, h, h1=h) {
  const g = new T.BoxGeometry()
  const pos = g.attributes.position
  for (let i = 0; i < pos.count; ++i) {
    const front = pos.getZ(i) > 0
    const p = section(front ? s0 : s1, pos.getX(i) < 0 ? left : right,
      (front ? y0 : y1) + (front ? h : h1) * (pos.getY(i) - .5))
    pos.setXYZ(i, p.x, p.y, p.z)
  }
  g.computeVertexNormals()
  return mesh(parent, g, mat)
}

function pennantTexture(color, compass) {
  return painted(256, 512, c => {
    c.fillStyle = color
    c.fillRect(0, 0, 256, 512)
    c.strokeStyle = '#ffc967'
    for (const b of [12,22]) {
      c.lineWidth = b === 12 ? 6 : 2
      c.beginPath()
      c.moveTo(b, 0)
      c.lineTo(b, 410 - b / 3)
      c.lineTo(128, 507 - b)
      c.lineTo(256 - b, 410 - b / 3)
      c.lineTo(256 - b, 0)
      c.stroke()
    }
    c.translate(128, 245)
    for (const radius of [78,69]) {
      c.lineWidth = radius === 78 ? 5 : 2
      c.beginPath()
      c.arc(0,0,radius,0,PI*2)
      c.stroke()
    }
    c.fillStyle = '#ffdd92'
    c.save()
    for(let i=0; i<8; i++) {
      c.rotate(PI/4)
      c.beginPath()
      c.moveTo(0,-11)
      c.lineTo(-15,-30)
      c.lineTo(0,i%2 ? (compass ? 100 : 57) : (compass ? 46 : 84))
      c.lineTo(15,-30)
      c.fill()
    }
    c.restore()
    if (!compass) {
      c.beginPath()
      c.lineWidth = 9
      c.ellipse(0,0,105,29,-PI/5,0,PI*2)
      c.stroke()
    }
    c.beginPath()
    c.moveTo(-18,112)
    c.lineTo(0,96)
    c.lineTo(18,112)
    c.lineTo(0,192)
    c.fill()
    for(let j=0;j<512;j+=4){
      c.fillStyle = '#3721351a'
      c.fillRect(-128,j-245,256,1)
    }
  })
}

function pennantGeometry() {
  const g = new T.PlaneGeometry(1,1,24,10)
  const {position:p,uv} = g.attributes
  for (let i = 0; i < p.count; i++) {
    const u = uv.getX(i), t = 1-uv.getY(i)
    const drop = t * (1.88 - .39 * Math.abs(2*u - 1))
    const z = (.058 * sin(9*PI*u+.82*t) + .021*sin(18*PI*u)) * (.32+.68*t)
    p.setXYZ(i,(u-.5)*1.07,-drop,z+.04*t)
    uv.setY(i,1-drop/1.88)
  }
  g.computeVertexNormals()
  return g
}

// One length of cloth wraps over the step noses. The lane underfoot has
// faded to russet, but the edges under the brass rods keep their deep red.
function oldRunner(leather) {
  const cloth=leather(0xffffff).clone()
  const grain=cloth.map.image
  cloth.roughness=.91
  cloth.metalness=0
  cloth.normalScale.setScalar(.18)
  cloth.map=painted(256,1024,(c,w,h)=>{
    const dye=c.createLinearGradient(0,0,w,0)
    for(const [at,color] of [[0,'#541022'],[.09,'#821327'],[.26,'#a0252d'],
      [.53,'#ba3e34'],[.78,'#a0252d'],[.91,'#821327'],[1,'#541022']])dye.addColorStop(at,color)
    c.fillStyle=dye
    c.fillRect(0,0,w,h)
    c.globalCompositeOperation='multiply'
    c.drawImage(grain,0,0,w,h)
    c.globalCompositeOperation='source-over'
    for(const x of [20,234]){
      c.fillStyle='#dda04b80'
      c.fillRect(x,0,2,h)
    }
    const wear=randomStream(35871)
    for(let i=0;i<1900;i++){
      const x=(wear()+wear())*w*.5
      c.fillStyle=wear()<.5?'#41091861':'#ffc17542'
      c.fillRect(x,wear()*h,1+wear()*6,.5+wear()*1.5)
    }
  })
  cloth.map.wrapT=T.RepeatWrapping
  return cloth
}

export function buildUpper({stage, metal, wood, leather, batch, glow, shade}, terrace=false) {
  const deck = new T.Group(), stairs = new T.Group(), supports = new T.Group()
  deck.name = 'Gallery • plank floor and parapet'
  stairs.name = 'Gallery • double sweep'
  supports.name = 'Gallery • columns and corbels'
  if (terrace) {
    deck.position.z = supports.position.z = -9.6
    supports.name = 'Terrace • narrow cornice'
  }
  stage.add(deck, stairs, supports)
  const dark = wood(0x482331), oak = wood(0x814124), cedar = wood(0xb9713d)
  const iron = metal(0x292639), bronze = metal(0x8c582d), gold = metal(0xeab253)
  const stairLamp = new T.Vector3()
  const carpet = oldRunner(leather)
  const handrail = wood(0x70371f).clone()
  handrail.roughness=.29
  handrail.normalScale.setScalar(.19)
  const spindle = new T.LatheGeometry([
    [.041,0],[.042,.089],[.027,.143],[.024,.384],[.056,.435],[.068,.49],
    [.037,.572],[.024,.73],[.03,.91],[.045,.934],[.045,1]
  ].map(([r,y])=>new T.Vector2(r,y)),8)
  const orb = new T.SphereGeometry(1,12,8)
  const jewel = new T.OctahedronGeometry(.082)
  function spindleAt(parent,{x,y,z},h){
    mesh(parent,spindle,bronze,x,y,z).scale.y=h
    mesh(parent,jewel,gold,x,y+h*.486,z)
  }
  function standard(parent,{x,y,z},lamp=false) {
    box(parent,dark,x,y+.50,z,.158,1.012,.158,.017)
    for(const [height,w,h,mat] of [[.08,.228,.18,iron],[.19,.23,.044,gold],
      [.861,.19,.049,bronze],[1.015,.216,.083,gold],[1.077,.191,.052,iron]]){
      box(parent,mat,x,y+height,z,w,h,w,.009)
    }
    disk(parent,bronze,x,y+1.143,z,.083,.087,.063,10)
    if (!lamp) {
      mesh(parent,orb,bronze,x,y+1.196,z).scale.set(.104,.111,.104)
      return
    }
    // A single caged lantern at the turn. Keep its exact glass centre for
    // the room's shared lighting pass, independent of the sprite offset.
    stairLamp.set(x,y+1.41,z)
    const glass=lightPaint(0xffffff,2.55)
    glass.map=painted(16,64,(c,w,h)=>{
      const g=c.createLinearGradient(0,0,0,h)
      for(const [at,color] of [[0,'#e16a15'],[.3,'#ffb43c'],[.6,'#ffdf85'],[1,'#ff8216']])g.addColorStop(at,color)
      c.fillStyle=g
      c.fillRect(0,0,w,h)
    })
    disk(parent,glass,x,stairLamp.y,z,.184,.39,.2,6).rotation.y=PI/6
    for(const [dy,r,h,rt,m] of [
      [1.186,.124,.071,.221,bronze],[1.226,.222,.037,.218,gold],
      [1.6,.236,.046,.238,gold],[1.682,.255,.126,.084,bronze],[1.75,.083,.028,.061,gold]
    ])disk(parent,m,x,y+dy,z,r,h,rt,6).rotation.y=PI/6
    for(let j=0;j<6;j++){
      const a=j*PI/3,dx=cos(a),dz=sin(a)
      rod(parent,iron,[x+.186*dx,y+1.233,z+.186*dz],[x+.203*dx,y+1.59,z+.203*dz],.019,6)
    }
    mesh(parent,orb,gold,x,y+1.802,z).scale.setScalar(.055)
    glow(parent,x,stairLamp.y+.075,z+.17,1.62,0xff8b24,.54)
  }

  // Gallery floor. Individual boards have staggered ends and per-board UVs,
  // with only a few shared material draws after batching.
  box(deck,dark,0,4.63,-8.8,40,.258,9.6)
  const boards = [0x794528,0x71422c,0x8f5735,0x885235,0x6f4230].map(c=>wood(c))
  const rng = randomStream(987461)
  for(let j=0;j<24;++j){
    let x=-20
    while(x<19.999) {
      const remain=20-x, target=x===-20 ? 1.25+rng()*3.75 : 3.2+rng()*2.4
      const len = remain-target<1.02 ? remain : target
      const plank=box(deck,boards[Math.floor(rng()*boards.length)],x+len*.5,4.803,-4.2-.4*j,len-.012,.094,.389)
      if(rng()>.5)plank.rotation.y=PI
      x+=len
    }
  }
  for(const z of [-4.36,-4.446,-13.26]) box(deck,bronze,0,4.851,z,40,.005,.025)
  if (terrace) {
    // There is a full-height wall immediately below the new front edge.
    box(supports,dark,0,4.77,-4.045,40,.146,.193)
    box(supports,gold,0,4.812,-3.942,40,.033,.028)
  } else {
    for(const [y,h,d,z,m] of [
      [4.299,.104,.33,-4.104,iron],[4.378,.057,.344,-4.09,gold],
      [4.555,.3,.233,-4.105,oak],[4.698,.036,.262,-4.097,bronze],
      [4.762,.087,.329,-4.1,dark],[4.817,.055,.241,-4.066,gold]
    ]) box(deck,m,0,y,z,40,h,d)
    for(let x=-19.5;x<20;x+=1) {
      box(deck,bronze,x,4.543,-3.983,.104,.286,.072)
      disk(deck,gold,x,4.543,-3.938,.048,.035,.048,8).rotation.x=PI/2
    }
  }

  const front=-4.065
  const railRuns=terrace ? [[-19.875,-11.70,4],[-9.26,19.875,13]] : [[-19.875,-6.56,6],[-4.12,19.875,11]]
  for(const [l,r,n] of railRuns) {
    const w=(r-l)/n
    for(let i=0;i<=n;i++){
      const x=l+i*w
      standard(deck,new T.Vector3(x,LEVEL,front))
      if(i===n)break
      for(let k=1;k<7;k++)spindleAt(deck,{x:x+w*k/7,y:LEVEL+.159,z:front},.78)
      for(const [h,d,m] of [[.119,.12,oak],[.184,.026,bronze],[.912,.036,bronze],[.985,.127,handrail]]){
        box(deck,m,x+w*.5,LEVEL+h,front,w-.139,d,.126,d>.1?.023:0)
      }
    }
  }

  // Heraldry on folded cloth hangs in front of, not through, the pillars.
  const cloth=pennantGeometry()
  const flags=['#183e80','#972338'].map((c,i)=>new T.MeshStandardMaterial({
    map:pennantTexture(c,i===0),side:T.DoubleSide,roughness:.9
  }))
  const columns = [-18.7,-11.9,-3.4,3.4,11.9,18.7]
  if (terrace) {
    let index=0
    for (const [l,r,n] of railRuns) {
      for (let i=0;i<n;i+=2) {
        const x=l+(r-l)*(i+.5)/n, y=LEVEL+1.002
        rod(deck,gold,[x-.373,y,-3.965],[x+.373,y,-3.965],.027)
        mesh(deck,cloth,flags[index++%2],x,y-.01,-3.952).scale.set(.482,.25,.56)
      }
    }
  } else {
    for (const [i,x] of columns.entries()) {
      const y=4.91
      rod(deck,gold,[x-.64,y,-3.754],[x+.64,y,-3.754],.039)
      for(const dx of [-.65,.65]){
        mesh(deck,orb,gold,x+dx,y,-3.754).scale.setScalar(.073)
        rod(deck,bronze,[x+.73*dx,y,-4.08],[x+.73*dx,y,-3.752],.034)
      }
      mesh(deck,cloth,flags[i%2],x,y-.01,-3.753)
    }

    // The columns and cantilevered braces stay under the deck. No ground
    // supports obstruct the landing or the centre aisle.
    box(supports,dark,0,4.334,-4.423,40,.33,.622)
    for(let x=-19.25;x<=19.25;x+=1.75){
      box(supports,oak,x,4.417,-8.865,.176,.203,9.11)
      box(supports,bronze,x,4.301,-8.865,.209,.046,9.11)
    }
    for(const x of columns) {
      const z=-4.35
      shade(supports,x,.017,z,1.65,1.65,.8)
      const stem=disk(supports,oak,x,2.051,z,.31,3.765,.255,8)
      stem.rotation.y=PI/8
      for(let j=0;j<8;j++){
        const a=j*PI/4
        const at=r=>[x+r*cos(a),z+r*sin(a)]
        const [xb,zb]=at(.291),[xt,zt]=at(.245)
        rod(supports,bronze,[xb,.5,zb],[xt,3.91,zt],.021,6)
      }
      for(const [h,r,d,m] of [
        [.131,.498,.257,iron],[.315,.422,.132,bronze],[.456,.385,.15,dark],
        [.565,.38,.054,gold],[.703,.333,.08,iron],[3.28,.321,.11,iron],
        [3.396,.338,.049,gold],[3.721,.386,.144,bronze],[3.932,.429,.273,dark],
        [4.104,.525,.108,bronze]
      ]) disk(supports,m,x,h,z,r,d,r,8).rotation.y=PI/8
      for (const sign of [-1,1]){
        const reach=Math.min(1.65,19.87-sign*x)
        const brace=box(supports,dark,x+sign*reach*.5,3.559,z,Math.hypot(reach,1.42),.204,.268)
        brace.rotation.z=sign*Math.atan2(1.42,reach)
        const curve=[[.136,2.79],[.39,3.47],[.745,3.89],[1,4.042]]
        path(supports,bronze,curve.map(([k,h])=>[x+sign*k*reach,h,z+.126]),.052)
        for(const k of [.36,.815])disk(supports,gold,x+sign*k*reach,2.849+k*1.42,z+.148,.075,.059,.075,8).rotation.x=PI/2
      }
    }
  }

  // The runner and its inlaid edge are cut into each tapered tread.
  const section = terrace ? terraceSection : gallerySection
  const elevation = terrace ? terraceHeight : s=>s*RISE
  const span = loft.bind(null,section)
  const count = terrace ? 41 : STEPS
  const rise = terrace ? TERRACE_RISE : RISE
  const rail = terrace ? 1.005 : RAIL
  const width = terrace ? 1.05 : 1.14
  const stairPath = [terrace ? new T.Vector3(-6.2,0,0) : new T.Vector3(-10.16,0,2.55)]
  let fabric=0
  function runner(from,to,y,h,len){
    const {uv}=span(stairs,carpet,from,to,-.703,.703,y,y,h).geometry.attributes
    for(let k=0;k<uv.count;k++)uv.setY(k,(fabric+uv.getY(k)*len)/5.62)
    fabric+=len
  }
  for(let i=0;i<count;i++) {
    const y=elevation(i+1), landing=terrace && i>=18 && i<23
    stairPath.push(section(i+.5,0,y))
    span(stairs,dark,i,i+1,-width,width,y-.049,y-.049,i===0?rise-.049:rise+.074)
    span(stairs,i%2?cedar:oak,i,i+1,.001-width,width-.001,y,y,.053)
    if (!landing) runner(i-.012,i+.01,y+.002,rise,rise)
    runner(i,i+1,y+.008,.011,section(i,0,0).distanceTo(section(i+1,0,0)))
    for(const side of [-1,1]){
      const edge=.636*side
      span(stairs,gold,i,i+1,edge-.014,edge+.014,y+.011,y+.011,.005)
      const middle=(terrace ? .832 : .883)*side
      const half=terrace ? .102 : .124
      if (!landing) span(stairs,bronze,i,i+.106,middle-half-.027,middle+half+.027,y+.004,y+.004,.021)
    }
    if (!landing&&i%5===1) {
      const c=section(i+.51,0,y+.013)
      const pin=box(stairs,gold,c.x,c.y,c.z,.105,.004,.105)
      pin.rotation.y=PI/4
    }
  }
  stairPath.push(section(count,0,LEVEL))

  if (terrace) {
    // Faceted timber enclosure down to the hall floor. The landing rests
    // on this same structure, so there is no hollow seam between flights.
    for (let i=0;i<count;i++) {
      const start=Math.max(.028,elevation(i)-.114)
      const end=Math.max(.028,elevation(i+1)-.114)
      span(stairs,i%2?dark:oak,i,i+1,-.979,.979,start,end,start,end)
      span(stairs,iron,i,i+1,-1.013,1.013,.097,.097,.097)
      if (i>2) span(stairs,bronze,i,i+1,-1.015,1.015,.134,.134,.037)
      if(i>4 && i%3===0) for(const side of [-1,1]) {
        span(stairs,dark,i-.09,i+.09,side-.037,side+.037,start,start,start,start)
      }
    }
    const y=terraceHeight(18)+.014
    for(const r of [.451,.497]) {
      mesh(stairs,new T.TorusGeometry(r,.012,6,40),gold,-10.48,y,-5.505).rotation.x=PI/2
    }
    for(let i=0;i<8;i++){
      const a=i*PI/4
      const m=mesh(stairs,jewel,gold,-10.48+.203*sin(a),y,-5.505+.203*cos(a))
      m.scale.set(.684,.052,i%2?1.68:2.77)
      m.rotation.y=a
    }
  }

  for(const side of [-1,1]){
    // Hardwood stringers with a recessed brass seam and old rivets.
    const edge=rail*side
    for(let i=0;i<count;i++){
      for(const [height,thick,width,material] of [
        [.11,.493,.162,dark],[.127,.057,.18,bronze],
        [-.234,.027,.172,bronze],[-.348,.08,.19,iron]
      ]){
        const start=Math.max(.044,elevation(i)+height)
        const end=Math.max(.044,elevation(i+1)+height)
        span(stairs,material,i,i+1,edge-width/2,edge+width/2,start,end,Math.min(thick,start),Math.min(thick,end))
      }
      const p=section(i+.5,edge+side*.084,elevation(i+.5)-.062)
      if(i>0)mesh(stairs,orb,gold,p.x,p.y,p.z).scale.setScalar(.032)
    }
    for (const [h,radius,material] of [[.152,.039,bronze],[.928,.031,bronze],[.998,.073,handrail],[1.059,.019,gold]]){
      const points=[]
      for(let i=0;i<=count;i++){
        const d=i===count && !terrace ? 1.22 : rail
        points.push(section(i,d*side,elevation(i)+h).toArray())
      }
      const upper=path(stairs,material,points,radius)
      if(material===handrail){
        // Follow the curve with the grain rather than stretching it across
        // the entire staircase. The polished crown catches the lantern.
        const {uv}=upper.geometry.attributes
        for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*count/9,uv.getY(i)*.25)
      }
      if(terrace){
        // Close the short gap on the gallery side of the threshold only.
        rod(deck,material,[-10.48+edge,LEVEL+h,-4],[-10.48+side*1.22,LEVEL+h,front],radius)
      }
    }
    const newels=terrace ? [0,5,9,14,18,23,29,35,count] : [0,5,11,17,22,count]
    const bend=terrace ? 9 : 11
    for(let j=0;j<newels.length-1;j++){
      const from=newels[j],to=newels[j+1]
      standard(stairs,section(from,edge),side===1 && from===bend)
      const segments=Math.ceil((to-from)*(j<4 || terrace ? 1.5 : 1))
      for(let k=1;k<segments;k++){
        const t=from+(to-from)*k/segments
        spindleAt(stairs,section(t,edge,elevation(t)+.15),.786)
      }
    }
  }
  // A continuous soffit bridges the stringers above the floor.
  if(!terrace)for(let i=1;i<STEPS;i++){
    const a=Math.max(.043,RISE*i-.282),b=Math.max(.043,RISE*(i+1)-.282)
    span(stairs,oak,i,i+1,-1.086,1.086,a,b,.04)
  }
  for (const s of (terrace?[2,6,10,14,18,22,26,30,34,38]:[2,6,10,14,18,22,26])) {
    const p=section(s)
    shade(stairs,p.x,.014,p.z,terrace?2.36:3.2,3.2,terrace ? .56 : .6-s*.017)
  }
  for(const g of [deck,stairs,supports]) batch(g)
  stairs.localToWorld(stairLamp)
  return {deck,stairs,supports,stairPath,stairLamp}
}
