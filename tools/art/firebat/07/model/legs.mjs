// 07 lower suit. All shapes are built in boot/pelvis-local coordinates.
// Ground lies at y=0. No baked lighting, textures, cutouts, or external meshes.
import * as T from 'three'
import { group, mesh, loft, box, ball, cyl, rod, pipe, plate, surface } from './geo.mjs'

const tau=Math.PI*2, sp=(v,e)=>Math.sign(v)*Math.pow(Math.abs(v),e)

// Angular ring sweeps with variable section height. In particular the fronts of
// the greaves scoop around the kneepads while the rear edges wrap the calf.
function shell(g, mat, name, rows, sample, n=32){
  const body=surface(n,rows.length-1,(_u,_v,i,j)=>{
    const t=i*tau/n
    return sample(rows[j],Math.sin(t),Math.cos(t),t)
  },false,true)
  const xyz=Array.from(body.attributes.position.array)
  const uv=Array.from(body.attributes.uv.array)
  const normal=Array.from(body.attributes.normal.array)
  const ix=Array.from(body.index.array)
  for (const end of [0,1]){
    // Non-planar end rings are closed with a central fan rather than chords.
    const first=end*(rows.length-1)*(n+1), base=xyz.length/3
    let x=0,y=0,z=0
    for(let i=0;i<n;i++){
      const k=3*(first+i),t=i*tau/n
      x+=xyz[k];y+=xyz[k+1];z+=xyz[k+2]
      xyz.push(xyz[k],xyz[k+1],xyz[k+2])
      uv.push(.5+.5*Math.sin(t),.5+.5*Math.cos(t))
      normal.push(0,end*2-1,0)
      const a=base+i,b=base+(i+1)%n
      ix.push(base+n,end?a:b,end?b:a)
    }
    xyz.push(x/n,y/n,z/n); uv.push(.5,.5);normal.push(0,end*2-1,0)
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3))
  geo.setAttribute('normal',new T.Float32BufferAttribute(normal,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.setIndex(ix)
  return mesh(g,geo,mat,name)
}

function tread(g,m){
  // The flexible under-sole is narrower than the protective wraparound lip.
  loft(g,m.black,[
    [.000,.261,.399,0,.082],[.008,.276,.418,0,.082],
    [.069,.282,.422,0,.082],[.078,.274,.407,0,.081]
  ],32,2.85,'Sole • elastomer')
  loft(g,m.steel,[
    [.056,.276,.409,0,.082],[.060,.281,.421,0,.082],
    [.068,.284,.423,0,.082],[.103,.284,.419,0,.085],
    [.117,.277,.415,0,.085],[.119,.265,.405,0,.085]
  ],32,2.85,'Sole • polished rim')
  // Individual U-shaped traction lugs stand proud on the sidewall.
  for(let i=0;i<16;i++){
    const th=tau*(i+.5)/16, s=Math.sin(th), c=Math.cos(th)
    const x=.28*sp(s,.70),z=.419*sp(c,.70)
    const lug=group(g,'Tread lug',x,.0,z+.082)
    lug.rotation.y=Math.atan2(sp(s,1.3)/.28,sp(c,1.3)/.419)
    loft(lug,m.dark,[
      [.001,.031,.022],[.007,.034,.026],[.071,.033,.023],
      [.086,.028,.02],[.097,.021,.018],[.1,.015,.014]
    ],8,4,'Heel lug')
  }
  // Recessed black bars continue beneath the foot, including the heel.
  for(let i=-2;i<=2;i++){
    box(g,m.dark,[0,.0075,.08+i*.15],[Math.abs(i)===2 ? .358 : .48,.015,.074],.005,1)
  }
}

function boot(g,m){
  tread(g,m)
  // A single dark rounded boot last joins instep, heel and ankle.
  loft(g,m.black,[
    [.104,.267,.399,0,.083],
    [.136,.252,.293,0,.012],[.211,.237,.236,0,-.019],
    [.28,.204,.204,0,-.028],[.307,.187,.202,0,-.022],[.342,.166,.19,0,-.016]
  ],32,2.65,'Boot • flex membrane')
  loft(g,m.ivory,[
    [.108,.242,.142,0,-.18],[.129,.248,.148,0,-.182],
    [.178,.243,.147,0,-.182],[.194,.245,.144,0,-.18],[.205,.232,.133,0,-.18]
  ],24,3.05,'Heel cup')
  // A pair of forged ribs emerges from the canted toe. Build them into the
  // last so the reflections roll over the scalloped ends without floating seams.
  const ribs=[.106,.212,.306,.38,.45,.50,.55,.61,.66,.71,.78]
  const angles=[0,...ribs,...Array.from({length:23},(_,i)=>.89+(tau-1.78)*i/22),...ribs.map(v=>tau-v).reverse(),tau]

  const toe=([h,x,z,offset,slant,lift=0],_s,_c,t)=>{
    const a=angles[Math.round(t*(angles.length-1)/tau)]
    const d=Math.abs(Math.min(a,tau-a)-.58)
    const bump=d<.047?1:d<.110?.87:d<.15?-.15:0
    const push=bump*lift,s=Math.sin(a),c=Math.cos(a)
    return [(x+push*.35)*sp(s,.84)*(1-.056*c),h-slant*c+push,(z+push*.73)*sp(c,.79)+offset]
  }
  shell(g,m.steel,'Boot • cast toe',[
    [.108,.244,.163,.316,0],
    [.117,.252,.175,.32,.001],
    [.15,.251,.173,.319,.004,.003],
    [.18,.24,.167,.316,.015,.014],
    [.19,.235,.163,.313,.017,.015],
    [.198,.232,.159,.31,.019,.016],
    [.224,.214,.144,.301,.022,.017],
    [.241,.195,.129,.29,.022,.014],
    [.252,.165,.106,.287,.018,.009],
    [.261,.106,.066,.278,.011],
    [.265,.046,.036,.275,.006]
  ],toe,angles.length-1)
  // Two split sabatons tuck under the ankle opening.
  for(let i=0;i<2;i++){
    const seg=group(g,'Sabatons',0,.242+i*.056,.185-i*.049)
    seg.rotation.x=.312
    loft(seg,m.dark,[
      [-.016,.212,.152,0,0],[0,.218,.166,0,0],[.017,.218,.166,0,0],
      [.045,.194,.144,0,0],[.049,.19,.14,0,0]
    ],24,2.65,'Instep leaves')
    for(const s of [-1,1]){
      const runner=box(seg,m.badge,[s*.101,.022,.16],[.018,.062,.018],.004,1)
      runner.rotation.x=-.55
      runner.rotation.y=.16*s
    }
  }
  for(const s of [-1,1]){
    const p=group(g,'Sidewall',s*.255,.128,-.075)
    p.rotation.y=s*Math.PI/2
    plate(p,m.dark,[[-.157,.006],[.144,.006],[.126,.083],[.083,.116],[-.079,.116],[-.146,.064]],-.032,.037,.006)
    for(const sign of [-1,1])rod(p,m.steel,[sign*.089,.044,.006],[sign*.089,.044,.012],.011,6)
  }
}
function bearing(g,m,s,x,y,z,r){
  // Bearing flanges, oxided recess, polished plug, and recessed hex socket.
  function part(mat,start,end,rr,rr2=rr,n=20){
    return rod(g,mat,[s*(x+start*r),y,z],[s*(x+end*r),y,z],rr*r,n,rr2*r)
  }
  part(m.black,-.48,.02,1)
  part(m.steel,.02,.12,.96,.92)
  part(m.dark,.12,.167,.83)
  part(m.bronze,.16,.213,.50,.46)
  part(m.badge,.217,.241,.36,.33,10)
  part(m.black,.24,.26,.17,.17,6)
  for(let i=0;i<3;i++){
    const y0=y+Math.sin(i*tau/3)*r*.675,z0=z+Math.cos(i*tau/3)*r*.675
    rod(g,m.black,[s*(x+.163*r),y0,z0],[s*(x+.18*r),y0,z0],.084*r,6)
  }
}
function shin(g,m){
  // Recessed calf mechanics, visible between boot, shin and knee.
  loft(g,m.black,[
    [.253,.174,.203,0,-.026],[.307,.176,.205,0,-.032],
    [.44,.171,.167,0,-.013],[.618,.193,.202,0,.012],
    [.717,.176,.193,0,.05]
  ],24,2.2,'Shin • compression liner')
  const section=([h,x,z,offset,lift=0,scoop=0,peak=0],s,c)=>{
    const f=Math.max(0,c),b=Math.max(0,-c)
    const y=h+lift*(f*f-.13*b*b)-scoop*(f*f*f-.28*b)
    return [x*sp(s,.938),y,z*sp(c,.902)+offset+peak*f**10]
  }
  // Raised lower edge for toe clearance, waist at mid-shin, split upper cup.
  const profile=[
    [.22,.21,.246,-.035,.096],
    [.225,.244,.298,-.028,.125,0,.031],
    [.237,.251,.3,-.028,.126,0,.032],
    [.265,.247,.299,-.028,.125,0,.033],
    [.309,.238,.281,-.028,.122,0,.027],
    [.376,.201,.211,-.023,.09,0,.018],
    [.446,.178,.192,-.01,.066,0,.016],
    [.515,.186,.21,-.006,.045,0,.016],
    [.566,.2,.229,-.004,.034,0,.022],
    [.631,.222,.236,.002,0,.041,.029],
    [.699,.235,.25,.018,0,.098,.03],
    [.751,.232,.247,.026,0,.131,.026],
    [.768,.23,.241,.029,0,.137,.026],
    [.767,.22,.224,.03,0,.141,.024],
  ]
  shell(g,m.ivory,'Greave • shaped outer wrap',profile,section)
  // Profile-matched rolled shin flange. Its edge opens into a narrow gutter.
  // Ring coordinates follow the original bell curve instead of bridging it.
  const braceRows=[
    [1.85,.52,.004],[2.1,.60,.012],[2.36,.63,.020],
    [3,.635,.021],[4,.597,.019],[5,.567,.020],[6,.62,.022],
    [7,.62,.021],[8,.63,.019],[9,.67,.019],[9.45,.59,.01],[9.56,.55,.004]
  ]
  const crimp=[[-1,-.005],[-.983,.005],[-.95,.006],[-.875,.007],[-.835,.012],
    [-.775,.017],[-.72,.018],[-.36,.016],[0,.021],
    [.36,.016],[.72,.018],[.775,.017],[.835,.012],[.875,.007],[.95,.006],[.983,.005],[1,-.005]]
  function flange(i,j){
    const [t,w,d]=braceRows[j],a=Math.floor(t)
    const row=Array.from({length:7},(_,k)=>(profile[a][k]||0)*(1-t+a)+(profile[a+1][k]||0)*(t-a))
    const [u,h]=crimp[i],C=Math.cos(u*w),S=Math.sin(u*w)
    const [x,y,z]=section(row,S,C)
    const relief=d*(h/.02)
    return [x+S*relief,y,z+C*relief]
  }
  for(const [first,last,mat] of [[0,3,m.recess],[3,5,m.steel],[5,11,m.ivory],[11,13,m.steel],[13,16,m.recess]]){
    mesh(g,surface(last-first,braceRows.length-1,(_u,_v,i,j)=>flange(i+first,j)),mat,'Greave • folded face')
  }
  shell(g,m.dark,'Greave • folded boot edge',[
    [.208,.212,.261,-.034,.099],
    [.216,.241,.296,-.028,.118,0,.03],
    [.225,.243,.297,-.028,.125,0,.03],
    [.238,.238,.281,-.028,.124,0,.029]
  ],section)
  shell(g,m.steel,'Greave • upper rolled lip',[
    [.755,.23,.23,.03,0,.135,.02],
    [.765,.236,.24,.03,0,.137,.025],
    [.777,.235,.236,.03,0,.14,.024],
    [.781,.221,.225,.03,0,.139,.023]
  ],section)
  for(const s of [-1,1]){
    bearing(g,m,s,.239,.324,-.063,.098)
    // Two side reveals frame the exposed vertical suspension members.
    const exposed=group(g,'Calf recess',s*.187,.484,-.039)
    exposed.rotation.y=s*Math.PI/2
    exposed.rotation.x=-.055
    ball(exposed,m.black,[0,0,-.002],[.094,.159,.032],16)
    const plateEdge=[]
    for(let i=0;i<=20;i++){
      const a=i*tau/20
      plateEdge.push([Math.cos(a)*.088,Math.sin(a)*.157,.005+.025*Math.sin(a)**2])
    }
    pipe(exposed,m.bronze,plateEdge,.009,20,6)
    cyl(exposed,m.steel,[.007,0,.016],.042,.193,12)
    for(let i=0;i<2;i++){
      const sign=i===0?-1:1
      cyl(exposed,m.dark,[.007,.093*sign,.015],.056,.076,12)
      cyl(exposed,m.badge,[.007,.076*sign,.015],.059,.015,12)
    }
  }
  // Captured gaiter and a small back-of-calf service seam.
  const spine=group(g,'Achilles spine',0,0,0)
  spine.rotation.y=Math.PI
  const rearRows=[[.365,.073,.023,0,.238],[.38,.081,.027,0,.236],
      [.456,.058,.021,0,.203],[.503,.062,.025,0,.211],[.594,.072,.026,0,.23],
      [.648,.083,.025,0,.232],[.675,.074,.019,0,.224]]
  loft(spine,m.dark,rearRows,12,2.8,'Calf • seam')
  loft(spine,m.ivory,rearRows.map(([y,x,z,x0,z0])=>[.505+(y-.505)*.95,x*.85,z*.86,x0,z0+.011]),12,2.8,'Calf • cover')
  // Rear ankle gaiter and Achilles cap.
  loft(g,m.dark,[
    [.187,.174,.055,0,-.258],[.215,.176,.064,0,-.264],
    [.265,.165,.065,0,-.27],[.308,.117,.049,0,-.268]
  ],20,3,'Heel • bumper')
}
function kneepad(g,m){
  const joint=group(g,'Knee',0,.817,.037)
  ball(joint,m.black,[0,0,0],[.219,.199,.207],24)
  for(const side of [-1,1]){
    bearing(joint,m,side,.228,.002,.0,.102)
  }
  // Forward face: layered polygonal shell over a flexible under-cup.
  const cap=group(joint,'Patella',0,.002,.124)
  cap.rotation.x=Math.PI/2-.033
  const layer=(name,mat,rings)=>{
    const p=loft(cap,mat,rings,10,2.03,name)
    p.rotation.y=Math.PI/10
  }
  layer('Knee • seal',m.black,[
    [-.084,.181,.181],[.012,.207,.203],[.064,.203,.202],
    [.096,.195,.193],[.11,.19,.186]
  ])
  layer('Knee • metal bezel',m.steel,[
    [.041,.202,.199],[.05,.204,.204],[.072,.2,.2],[.103,.192,.191],
    [.106,.182,.181]
  ])
  layer('Knee • compressed rim',m.dark,[
    [.067,.201,.199],[.073,.206,.203],[.103,.195,.196],[.116,.185,.185]
  ])
  layer('Knee • edge',m.bronze,[[.109,.178,.177],[.116,.178,.177],[.12,.169,.169]])
  // A dark seat around a faceted, double-fluted patella. Local +Y faces
  // forward. The concave rows are cut into the face and end in radiused ramps.
  layer('Knee • deep seat',m.recess,[[.113,.174,.174],[.125,.174,.174],[.132,.163,.163]])
  const ribs=[
    [-.153,.032,.129],[-.144,.059,.146],[-.13,.079,.151],
    [-.096,.115,.16],[-.062,.138,.164],[-.052,.141,.166],
    [-.042,.143,.167,.010],[-.031,.145,.168,.014],[-.024,.145,.169,.011],
    [-.016,.146,.17],[.006,.146,.17],[.014,.146,.17,.010],
    [.024,.146,.17,.014],[.033,.145,.169,.01],[.042,.142,.168],
    [.066,.136,.166],[.101,.111,.159],[.129,.089,.15],[.138,.074,.144],[.147,.052,.129]
  ]
  const face=[[-1,.125],[-.96,.134],[-.90,.142],[-.83,.144],
    [-.74,.149],[-.695,.151],[-.525,.155],[0,.169],
    [.525,.155],[.695,.151],[.74,.149],[.83,.144],[.90,.142],[.96,.134],[1,.125]]
  function patch(i,j){
    const [h,rx,relief,gutter=0]=ribs[j], [u,depth]=face[i]
    const w=Math.abs(u),camber=(relief-.128)*Math.min(1,(1-w)*1.85)
    const capHeight=.126+camber*(1-.32*w)-gutter*Math.max(0,Math.min(1,(.77-w)*6))
    return [u*rx,Math.min(capHeight,depth+.005),-h]
  }
  for(const [first,last,mat] of [[0,1,m.dark],[1,2,m.edge],[2,12,m.cast],[12,13,m.edge],[13,14,m.dark]]){
    mesh(cap,surface(last-first,ribs.length-1,(_u,_v,i,j)=>patch(i+first,j)),mat,'Knee • press shield')
  }
  for(const x of [-1,1])for(const y of [-1,1]){
    const socket=group(cap,'Knee • countersunk bolt',x*.103,.143,y*.091)
    socket.rotation.z=-x*.19;socket.rotation.x=y*.19
    cyl(socket,m.recess,[0,0,0],.023,.014,10)
    cyl(socket,m.edge,[0,.009,0],.017,.006,10,.015)
    cyl(socket,m.recess,[0,.012,0],.009,.003,6)
  }
}

function thigh(g,m,s){
  // Taper into the hip, keeping the frontal edge just above the patella.
  const profile=([h,rx,rz,slant],a,b)=>{
    const f=Math.max(0,b), waist=Math.max(0,h-.9)
    return [rx*sp(a,.9)-s*(h-.8)*.212, h+slant*f*f*f-s*a*.044, rz*sp(b,.9)-.16*waist+.022]
  }
  shell(g,m.dark,'Thigh • joint sleeve',[
    [.811,.18,.179,.05],[.849,.21,.221,.062],
    [.919,.227,.239,.073],[1.031,.213,.228,.059],
    [1.219,.212,.212,.03],[1.299,.173,.178,.015]
  ],profile)
  shell(g,m.ivory,'Thigh • cuisse',[
    [.867,.218,.221,.128],[.876,.232,.243,.133],[.898,.235,.249,.133],
    [.969,.247,.257,.119],[1.06,.25,.259,.086],
    [1.17,.251,.256,.063],[1.254,.224,.224,.049],
    [1.289,.198,.216,.031],[1.3,.168,.179,.021]
  ],profile)
  shell(g,m.badge,'Thigh • beveled edging',[
    [.847,.219,.23,.121],[.855,.227,.236,.122],
    [.871,.234,.24,.13],[.878,.233,.238,.131]
  ],profile)
  shell(g,m.badge,'Thigh • hip collar',[
    [1.204,.236,.242,.039],[1.211,.247,.25,.044],
    [1.231,.234,.234,.04],[1.238,.228,.227,.036]
  ],profile)
  shell(g,m.ivory,'Thigh • hip cap',[
    [1.222,.24,.248,.039],[1.234,.247,.254,.038],
    [1.263,.244,.245,.036],[1.307,.211,.218,.027],[1.345,.177,.175,.017]
  ],profile)
  // Rear popliteal compression pads.
  for(let j=0;j<3;j++){
    const f=group(g,'Popliteal pad',-.007*s,.782+j*.052,-.163)
    loft(f,m.black,[[-.026,.124,.072],[-.016,.138,.085],[.016,.138,.082],[.024,.125,.073]],12,3.4)
  }
  ball(g,m.black,[-.141*s,1.28,-.051],[.167,.154,.165],18)
}
function beltHose(g,m,s){
  // Pivoting segments, each with a rounded outer face and a dark interstice.
  const points=[
    [.066,1.248,.265],[.138,1.279,.31],[.20,1.348,.30],
    [.31,1.409,.244],[.404,1.437,.147],[.435,1.435,.033],
    [.412,1.425,-.081],[.343,1.398,-.203],[.24,1.356,-.308],
    [.139,1.312,-.311]
  ].map(([x,y,z])=>new T.Vector3(x*s,y,z))
  const path=new T.CatmullRomCurve3(points)
  mesh(g,new T.TubeGeometry(path,32,.047,10,false),m.black,'Hip • flexible conduit')
  const up=new T.Vector3(0,1,0)
  for(let j=0;j<18;j++){
    const a=path.getPointAt(j/18),b=path.getPointAt((j+1)/18)
    const h=a.distanceTo(b)/2
    const sleeve=loft(g,j%6===0?m.badge:m.dark,[
      [-h*.965,.049,.049],[-h*.745,.055,.055],[h*.745,.055,.055],[h*.965,.049,.049]
    ],10,2,'Hip • segmented armor')
    sleeve.quaternion.setFromUnitVectors(up,b.clone().sub(a).normalize())
    sleeve.position.copy(a).lerp(b,.5)
  }
}
function pelvis(g,m){
  loft(g,m.black,[
    [1.134,.091,.163],[1.178,.187,.239],[1.243,.271,.267],
    [1.323,.367,.287],[1.387,.394,.298],[1.488,.427,.314],[1.546,.406,.307]
  ],28,2.35,'Pelvis • underbody')
  loft(g,m.dark,[
    [1.411,.359,.296],[1.439,.394,.309],[1.489,.423,.326],
    [1.503,.429,.326],[1.529,.412,.317],[1.553,.403,.313]
  ],28,2.4,'Waist • belt')
  loft(g,m.badge,[[1.494,.428,.33],[1.506,.438,.334],[1.524,.433,.328]],28,2.5,'Waist • seal')
  // Narrow, faceted groin guard and its inset buckle.
  loft(g,m.ivory,[
    [1.137,.067,.125,0,.063],[1.159,.082,.165,0,.071],[1.225,.097,.201,0,.079],
    [1.303,.121,.236,0,.096],[1.349,.141,.242,0,.089],[1.375,.123,.208,0,.084]
  ],10,3.1,'Pelvis • guard')
  plate(g,m.ivory,[[-.118,1.35],[-.065,1.196],[0,1.175],[.065,1.196],[.118,1.35]],.214,.117,.01)
  plate(g,m.dark,[[-.122,1.362],[-.088,1.272],[.088,1.272],[.122,1.362]],.29,.044,.009)
  plate(g,m.steel,[[-.10,1.35],[-.077,1.308],[.077,1.308],[.10,1.35]],.323,.024,.005)
  for(const side of [-1,1]){
    beltHose(g,m,side)
    rod(g,m.badge,[side*.061,1.328,.344],[side*.061,1.328,.35],.009,6)
  }
  const rear=group(g,'Rear waist plate',0,0,0); rear.rotation.y=Math.PI
  plate(rear,m.ivory,[[-.211,1.442],[-.24,1.395],[-.145,1.239],[-.07,1.205],[.07,1.205],[.145,1.239],[.24,1.395],[.211,1.442]],.224,.092,.017)
  plate(rear,m.dark,[[-.14,1.399],[-.102,1.325],[.102,1.325],[.14,1.399]],.312,.024,.008)
  plate(rear,m.ivory,[[-.12,1.389],[-.093,1.34],[.093,1.34],[.12,1.389]],.33,.017,.006)
}

export function buildLegs(parent,m){
  const base=group(parent,'07 • Lower suit')
  pelvis(group(base,'Pelvis'),m)
  for(const s of [-1,1]){
    const side=group(base,s<0?'Right leg':'Left leg',s*.463,0,s<0 ? .112 : -.114)
    side.rotation.y=s<0?-.095:.321
    const foot=group(side,'Gravity boot',s*.02,0,0)
    boot(foot,m)
    const leg=group(side,'Lower limb')
    leg.rotation.z=.049*s
    shin(leg,m)
    kneepad(leg,m)
    thigh(leg,m,s)
  }
  return base
}
