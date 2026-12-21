// 01B3 lower assembly. Bind space +Y up, +Z forward, -X on the wearer's right.
// Extend the castings OUTBOARD of the old axes, not into the opposite boot.
import {BufferGeometry,Float32BufferAttribute,MathUtils} from 'three'

const legs=[
  {id:'R',side:-1,x:-.12349,z:-.00152,toeZ:.14129,knee:[-.12505,.34980,.12179],hip:[-.12374,.56570,-.00175]},
  {id:'L',side:1,x:.12625,z:-.00402,toeZ:.13882,knee:[.12605,.34914,.12063],hip:[.12586,.56570,-.00175]},
]

function skirts(s,{id,side,hip,knee}){
  const b='BoneLeg'+id,x=hip[0]
  s.tube(b,'joint',hip,knee,.082,.077,10)
  s.loft(b,'steel',[
    [.397,x+side*.015,.088,.184,.195,.048],
    [.421,x+side*.019,.075,.218,.231,.057],
    [.511,x+side*.012,.023,.227,.225,.043],
  ])
  // The front fauld sweeps out from the belt, then overlaps a wider flank
  // plate on a separate mounting pad. Leave the inside seam at the groin.
  s.loft(b,'plate',[
    [.423,x+side*.025,.089,.215,.227,.047],
    [.442,x+side*.024,.079,.241,.256,.049],
    [.517,x+side*.017,.036,.236,.245,.057],
    [.567,x+side*.014,.003,.204,.198,.041],
  ])
  s.loft(b,'light',[
    [.442,x+side*.026,.181,.127,.067,.016],
    [.457,x+side*.029,.170,.158,.086,.020],
    [.533,x+side*.022,.120,.140,.084,.020],
    [.548,x+side*.021,.113,.104,.063,.012],
  ])
  s.loft(b,'joint',[
    [.446,x+side*.105,.007,.106,.234,.031],
    [.482,x+side*.095,.007,.114,.248,.039],
    [.565,x+side*.062,-.018,.085,.149,.023],
  ])
  s.loft(b,'plate',[
    [.452,x+side*.121,.006,.116,.263,.036],
    [.467,x+side*.123,.004,.132,.289,.038],
    [.548,x+side*.091,-.009,.100,.232,.042],
    [.581,x+side*.075,-.013,.074,.183,.031],
  ])
  for(const sign of [-1,1]){
    const px=x+side*.029+sign*.051
    s.tube(b,'bolt',[px,.465,.203],[px,.467,.214],.005,.005,6)
  }
}

function knees(s,{id,knee,side}){
  const b='BoneCalf'+id,[x,y,z]=knee
  const pin=(paint,a,c,r0,r1,n=10)=>s.tube(b,paint,
    [x+a*side,y,z],[x+c*side,y,z],r0,r1,n)
  pin('rubber',-.091,.097,.080,.082)
  pin('steel',-.101,.111,.065,.065)
  pin('brass',-.106,.118,.047,.047,12)
  pin('bolt',.118,.124,.040,.037)
  pin('brass',.124,.129,.033,.029)
  s.box(b,'joint',[x,y,z+.058],[.161,.153,.089],.018,[.15,0,0])
  s.loft(b,'plate',[
    [y-.069,x,z+.083,.100,.057,.015],
    [y-.053,x,z+.103,.148,.072,.020],
    [y+.036,x,z+.111,.144,.090,.021],
    [y+.065,x,z+.100,.124,.081,.019],
    [y+.073,x,z+.094,.098,.047,.011],
  ])
  for(const sign of [-1,1]){
    const px=x+sign*.043
    s.tube(b,'bolt',[px,y+.026,z+.150],[px,y+.026,z+.158],.006,.005,6)
  }
}

// Corresponding stations around each shell. The two upper shoulders
// of the arch are higher than the cheeks, revealing the floating toe cap.
// At the rear the upper edge drops around an exposed hydraulic return.
function bell(s,b,paint,rings){
  const edges=rings.map(([x,y,z,w,d,cut,arch,notch])=>{
    const h=w*.5,l=d*.5
    return [[cut-h,.29*arch,l],[-.55*h,arch,l],[.55*h,arch,l],[h-cut,.29*arch,l],
      [h,0,l-cut],[h,0,cut-l],[h-cut,0,-l],[.045,-notch,-l+.015],
      [-.045,-notch,-l+.015],[cut-h,0,-l],[-h,0,cut-l],[-h,0,l-cut]]
      .map(([dx,dy,dz])=>[dx+x,dy+y,dz+z])
  })
  const points=[],index=[]
  function face(vertices){
    const start=points.length/3
    for(const p of vertices)points.push(...p)
    for(let j=1;j+1<vertices.length;j++)index.push(start,start+j,start+j+1)
  }
  for(let k=1;k<edges.length;k++){
    const a=edges[k-1],c=edges[k]
    for(let i=0;i<a.length;i++){
      const j=(i+1)%a.length
      face([a[i],a[j],c[j],c[i]])
    }
  }
  for(const k of [0,edges.length-1]){
    const rim=edges[k],[x,y,z]=rings[k]
    for(let i=0;i<rim.length;i++){
      const j=(i+1)%rim.length
      face(k===0?[[x,y,z],rim[j],rim[i]]:[[x,y,z],rim[i],rim[j]])
    }
  }
  const geo=new BufferGeometry().setAttribute('position',new Float32BufferAttribute(points,3))
  geo.setIndex(index)
  geo.computeVertexNormals()
  s.add(b,paint,geo)
}

function greave(s,{id,side,x,z,knee}){
  const shin='BoneCalf'+id,foot='BoneFoot'+id
  const mount=p=>[shin,foot,.91*(1-MathUtils.smoothstep(p.y,.094,.270))]
  const ankle=[x,.1165,z]
  s.tube(shin,'rubber',ankle,knee,.078,.077,10)
  const centre=x+side*.054
  // The last two values are the rises of the instep and the piston recess.
  bell(s,mount,'joint',[
    [centre,.068,z+.028,.332,.301,.059,.058,0],
    [centre,.102,z+.028,.339,.322,.062,.059,0],
  ])
  bell(s,mount,'plate',[
    [centre,.082,z+.029,.346,.324,.060,.059,0],
    [centre,.105,z+.028,.356,.342,.061,.054,0],
    [x+side*.022,.262,z+.066,.244,.269,.045,.009,.043],
    [x+side*.016,.291,z+.070,.201,.227,.036,0,.051],
  ])
  // Vent cassette lies on the inclined outboard plane. Its four horizontal
  // vanes stay with the casting, even as the ankle rolls relative to the shin.
  s.local([x+side*.196,.178,z+.046],[0,0,side*.511],()=>{
    s.box(mount,'steel',[0,0,0],[.031,.163,.148],.011)
    s.box(mount,'slot',[side*.014,0,0],[.017,.143,.125],.007)
    for(const y of [-.049,-.016,.017,.050]){
      s.box(mount,'bolt',[side*.025,y,0],[.016,.014,.100],0,[0,0,-side*.20])
    }
  })
  for(const dir of [-1,1]){
    s.tube(mount,'bolt',[x+side*.033+dir*.061,.185,z+.191],
      [x+side*.033+dir*.061,.186,z+.205],.006,.006,6)
  }
  // The lower clevis rides the heel while the upper sleeve follows the
  // knee. Project each ring back onto the ram axis for a uniform weight.
  const rear=x+side*.03
  s.loft(foot,'joint',[
    [.083,rear,z-.097,.125,.107,.021],
    [.148,rear,z-.121,.120,.090,.015],
    [.171,rear,z-.127,.090,.068,.012],
  ])
  s.tube(foot,'bolt',[rear-.058,.151,z-.136],[rear+.058,.151,z-.136],.032,.032,9)
  const base=t=>[rear,.152+.185*t,z-.143+.189*t]
  const bridge=p=>{
    const t=((p.y-.152)*.185+(p.z-z+.143)*.189)/(.185**2+.189**2)
    return [foot,shin,MathUtils.smoothstep(t,.1,.9)]
  }
  s.tube(bridge,'rubber',base(.37),base(1),.037,.040,10)
  s.tube(bridge,'edge',base(0),base(.44),.021,.022,10)
  s.tube(bridge,'brass',base(.09),base(.16),.030,.030,10)
  s.tube(bridge,'brass',base(.37),base(.43),.041,.041,10)
}

function boots(s,{id,side,x,z,toeZ}){
  const foot='BoneFoot'+id,toe='BoneToe'+id
  const cx=x+side*.060
  for(const [b,back,front,c,n] of [[foot,z-.154,toeZ+.003,.041,5],[toe,toeZ-.006,toeZ+.123,.036,2]]){
    const mid=.5*(back+front),d=front-back
    s.loft(b,'rubber',[
      [.003,cx,mid,.348,d-.004,c],
      [.039,cx,mid,.354,d,c],
      [.050,cx,mid,.341,d-.004,c],
    ])
    const pitch=(d-2*c)/n
    for(const sign of [-1,1])for(let i=0;i<n;i++){
      s.box(b,'joint',[cx+sign*.168,.021,back+c+(i+.5)*pitch],[.026,.042,pitch*.68],0)
    }
    const end=b===toe?front-.007:back+.007
    for(const dx of [-.110,-.055,0,.055,.110]){
      s.box(b,'joint',[cx+dx,.023,end],[.041,.046,.026],0)
    }
  }
  s.loft(foot,'steel',[
    [.045,cx,z-.016,.337,.271,.043],
    [.067,cx,z-.015,.337,.268,.045],
    [.105,cx,z,.299,.225,.053],
  ])
  s.loft(foot,'plate',[
    [.050,cx,z-.078,.278,.145,.042],
    [.084,cx,z-.084,.266,.128,.036],
    [.125,cx,z-.069,.223,.093,.026],
  ])
  s.loft(foot,'joint',[
    [.052,cx,z+.105,.283,.131,.036],
    [.119,cx,z+.089,.248,.114,.034],
    [.154,cx,z+.078,.196,.092,.028],
  ])
  s.loft(toe,'light',[
    [.046,cx,toeZ+.047,.313,.148,.041],
    [.064,cx,toeZ+.047,.316,.145,.038],
    [.108,cx,toeZ+.033,.261,.115,.035],
    [.129,cx,toeZ+.007,.193,.088,.024],
  ])
  s.box(toe,'steel',[cx,.075,toeZ+.110],[.157,.046,.017],.008,[-.55,0,0])
  s.box(toe,'plate',[cx,.073,toeZ+.117],[.132,.034,.012],.004,[-.55,0,0])
  for(const dx of [-.103,.103])s.tube(toe,'bolt',[cx+dx,.076,toeZ+.103],[cx+dx,.077,toeZ+.116],.006,.005,6)
}

export function heavyLegs(s){
  for(const limb of legs){
    skirts(s,limb)
    knees(s,limb)
    greave(s,limb)
    boots(s,limb)
  }
}
