// Paired contoured dorsal shells. All dimensions are in suit-local space.
import {group,mesh,loft,surface,ring,plate,rod,box} from './geo.mjs'

const {PI,sin,cos,abs}=Math
const TAU=2*PI
const angles=n=>Array.from({length:n+1},(_,i)=>TAU*i/n)

// A closed section is sampled by polar angle. The skirt can change
// curvature and its lower/upper trim line independently, at every section.
function shroud(parent,mat,side,name,rows,cut,ts,flutes){
  const wall=surface(ts.length-1,rows.length-1,(_u,_v,i,j)=>{
    const t=ts[i], a=sin(t),b=cos(t)
    const [y,rx,rz,weight=0,exp=2.2,rib=0]=rows[j]
    const depth=flutes ? flutes(t)*rib : 0
    const rho=(abs(a)**exp+abs(b)**exp)**(-1/exp)
    return [a*(rx*rho-depth),y+weight*cut(a*side,b),b*(rz*rho-depth)]
  },false,true)
  // Maintain continuous cylindrical mapping across locally refined flutes.
  const uv=wall.attributes.uv
  for(let i=0;i<uv.count;i++)uv.setX(i,ts[i%ts.length]/TAU)
  return mesh(parent,wall,mat,name)
}

// The pressed brow is divided into a central casting and two lateral
// shoulders. Each joint has a slanted return at the top and a dark rebate.
function shellJoints(g,m,side,rows,arc){
  const profile=[[-.035,.0005],[-.024,.004],[-.016,.006],
    [-.011,.0025],[.011,.0025],[.016,.006],[.024,.004],[.035,.0005]]
  const point=(u,j,dr=0)=>{
    const [h,rx,rz,w]=rows[j],a=sin(u),b=cos(u)
    const r=(abs(a)**2.2+abs(b)**2.2)**(-1/2.2)
    return [a*(rx*r+dr),h+w*arc(a*side,b),b*(rz*r+dr)]
  }
  for(const s of [1,-1]){
    const forward=s===1
    const pos=(forward?0:PI)+s*side*.872
    const tilt=[0,0,0,0,0,0,0,0,.10,.22,.23,.24]
    for(const [i,k,mat] of [[0,2,m.ivory],[2,5,m.recess],[5,7,m.ivory]]){
      const seam=surface(k-i,9,(u,v,x,y)=>{
        const [du,dr]=profile[x+i],j=y+2
        return point(pos+du+s*side*tilt[j],j,dr)
      })
      mesh(g,seam,mat,'Brow • folded joint')
    }
    // Fit the two fasteners to the actual sweep, clear of the joint.
    for(const at of [.13,1.01]){
      const u=(forward?0:PI)+s*side*at
      const [x,y,z]=point(u,5,-.001)
      const screw=group(g,'Dorsal shield fastener',x,y-.011,z)
      screw.rotation.y=u
      rod(screw,m.recess,[0,0,-.005],[0,0,.006],.021,12)
      rod(screw,m.steel,[0,0,.006],[0,0,.011],.016,10,.013)
      rod(screw,m.recess,[0,0,.01],[0,0,.012],.008,6)
    }
  }
}

// The lid is a lathed section with a real sunken center and six
// chamfered wrench flats breaking the reflection on its rim.
function lid(g,m,side){
  const profile=[
    [3.172,.185],[3.185,.185],[3.189,.175],[3.193,.179],
    [3.226,.179],[3.239,.175],[3.245,.16],[3.244,.142],
    [3.236,.132],[3.203,.132],[3.20,.12],[3.20,.002]
  ]
  const ticks=[0,.215,.24,.292,.31,.5,.69,.708,.76,.785]
  const N=ticks.length*6
  for(const [start,end,material] of [[0,2,m.recess],[2,5,m.cast],[5,6,m.edge],
      [6,7,m.steel],[7,8,m.dark],[8,11,m.recess]]){
    const wall=surface(N,end-start,(_u,_v,i,j)=>{
      const q=ticks[i%ticks.length],angle=(Math.floor(i/ticks.length)+q)*TAU/6+side*.12
      const k=start+j,[h,r]=profile[k]
      const cut=(q<.24||q>.76)?0:(q<.31||q>.69)?.011:.017
      const d=k>1&&k<7?cut:0
      return [sin(angle)*(r-d),h,cos(angle)*(r-d)]
    },false,true)
    mesh(g,wall,material,'Recessed cap • collar')
  }
  loft(g,m.dark,[[3.197,.104,.104],[3.211,.104,.104],[3.218,.094,.094]],24,2,'Turn plate')
  const key=group(g,'Bridge key')
  key.rotation.y=side*.36
  loft(key,m.badge,[[3.21,.038,.109],[3.245,.034,.106],[3.254,.027,.097]],8,4,'Keeper')
  for(let j=0;j<6;j++){
    const t=j*TAU/6+side*.12
    const x=sin(t)*.211,z=cos(t)*.211
    rod(g,m.recess,[x,3.175,z],[x,3.18,z],.021,10)
    rod(g,m.edge,[x,3.178,z],[x,3.186,z],.014,6)
  }
}

function pod(parent,m,side){
  const g=group(parent,side<0?'Pack.R':'Pack.L',side*.367,0,0)
  const regular=angles(56)
  loft(g,m.tile,[
    [1.548,.238,.207],[1.595,.273,.234],[1.655,.281,.250],
    [2.032,.313,.293],[2.12,.327,.301],[2.395,.331,.31],
    [2.72,.33,.307],[2.88,.307,.291],[3.04,.249,.238]
  ],52,2.25,'Carbon belly')

  // The crest climbs over the outer third, dropping into the centre support.
  const arc=(u,v)=>v*v*(.114+.214*u)
  shroud(g,m.black,side,'Overhang rebate',[
    [2.548,.302,.28,1],[2.528,.331,.311,1],
    [2.531,.342,.321,1],[2.545,.344,.323,1],[2.573,.342,.319,1]
  ],arc,regular)
  // Metal reinforcement follows the undulating hem.
  shroud(g,m.steel,side,'Brow • return',[
    [2.538,.344,.322,1],[2.544,.352,.331,1],[2.553,.353,.332,1]
  ],arc,regular)
  const brow=[
    [2.571,.314,.287,1],[2.55,.336,.312,1],[2.55,.352,.332,1],
    [2.561,.36,.339,1],[2.584,.361,.34,1],[2.655,.361,.34,.92],
    [2.763,.36,.34,.68],[2.849,.356,.336,.4],
    [2.932,.338,.322,.118],[2.996,.316,.302,.026],
    [3.023,.306,.292,0],[3.029,.301,.287,0]
  ]
  shroud(g,m.ivory,side,'Swept tank brow',brow,arc,regular)
  shellJoints(g,m,side,brow,arc)
  loft(g,m.dark,[[3.014,.296,.286],[3.048,.299,.283]],52,2.18,'Hairline')
  loft(g,m.ivory,[
    [3.033,.299,.286],[3.041,.298,.284],
    [3.079,.261,.256],[3.088,.248,.243],[3.09,.236,.232]
  ],52,2.15,'Shoulder bevel')

  // Continuous vertical fluting on the lower wrap. Chamfer stops are inserted
  // directly in the surface to make the recesses readable at grazing angles.
  const centres=[-.329,.023,.375].map(t=>PI+t*side)
  const ts=regular.filter(t=>centres.every(c=>abs(t-c)>.127))
  for(const c of centres)for(const d of [-.115,-.094,-.073,-.054,-.036,.036,.054,.073,.094,.115])ts.push(c+d)
  ts.sort((a,b)=>a-b)
  function rib(t){
    const d=Math.min(...centres.map(c=>abs(t-c)))
    return d>.1?0:d>.081?.0006:d>.062?.006:d>.045?.023:.026
  }
  const rise=(u,v)=>.035*u-.038*v*v
  shroud(g,m.ivory,side,'Fluted undertray',[
    [1.548,.215,.2,0,2.65],[1.553,.236,.212,.05,2.75],
    [1.61,.285,.257,.26,3.0],[1.637,.307,.281,.36,3.2],
    [1.65,.313,.288,.38,3.2],[1.686,.318,.294,.42,3.15],
    [1.723,.321,.297,.45,3.12],[1.733,.322,.298,.46,3.11,.04],
    [1.74,.323,.299,.46,3.1,.32],[1.75,.324,.3,.47,3.09,.95],
    [1.755,.324,.3,.47,3.09,1],
    [2.021,.349,.326,.77,2.47,1],[2.029,.349,.326,.78,2.46,.97],
    [2.04,.35,.327,.8,2.44,.2],[2.045,.35,.327,.81,2.44,.012],
    [2.055,.351,.328,.81,2.43],[2.127,.356,.335,.95,2.3],
    [2.147,.356,.335,1,2.28],[2.155,.35,.329,1,2.28],
    [2.157,.327,.3,1,2.28],[2.144,.305,.286,1,2.28]
  ],rise,ts,rib)
  shroud(g,m.black,side,'Lower jacket gasket',[
    [2.146,.344,.321,1,2.27],[2.164,.339,.317,1,2.27],
    [2.167,.332,.304,1,2.27],[2.167,.313,.29,1,2.27]
  ],rise,regular)

  // Concentric recessed crown, built as a stepped bevel profile.
  loft(g,m.black,[[3.084,.243,.243],[3.101,.245,.245]],48,2,'Cap seat')
  loft(g,m.dark,[
    [3.094,.226,.226],[3.099,.239,.239],[3.105,.242,.242],
    [3.166,.242,.242],[3.174,.238,.238],[3.177,.229,.229]
  ],48,2,'Outer cap')
  ring(g,m.steel,[0,3.172,0],.239,.0026,48,5)
  lid(g,m,side)
  // A single contoured band around the dark jacket catches light at
  // grazing angles. Its upper and lower edges sit in thin shadow lines.
  loft(g,m.recess,[[2.248,.332,.31],[2.258,.344,.32],[2.356,.345,.321],[2.364,.332,.31]],32,2.25,'Saddle • gasket')
  loft(g,m.cast,[[2.272,.345,.32],[2.278,.352,.328],[2.334,.353,.33],[2.34,.346,.322]],32,2.25,'Saddle • band')
  const catchPlate=group(g,'Band • clasp',side*.091,2.304,-.329)
  catchPlate.rotation.y=PI-side*.208
  plate(catchPlate,m.dark,[[-.067,.032],[-.054,.057],[.064,.057],[.064,-.057],[-.054,-.057],[-.067,-.032]],-.02,.028,.006)
  for(const s of [-1,1]){
    rod(catchPlate,m.steel,[s*.036,0,.007],[s*.036,0,.019],.017,6)
    rod(catchPlate,m.recess,[s*.036,0,.018],[s*.036,0,.021],.008,6)
  }
  // Attachment hub for the animated hose.
  const axis=(a,b,r,t,n=32)=>rod(g,t,[side*a,2.08,0],[side*b,2.08,0],r,n)
  axis(.30,.361,.154,m.black)
  axis(.352,.368,.139,m.badge)
  axis(.367,.393,.127,m.dark)
  axis(.379,.388,.129,m.steel)
  axis(.387,.411,.112,m.black)
}

function bridge(g,m){
  // The central spine is one bent casting. The two paint stripes follow the
  // curved top and taper toward one another down both faces of the bridge.
  const yz=[
    [-.225,1.635],[.197,1.635],[.29,1.733],[.29,2.87],
    [.265,2.96],[.195,3.017],[-.196,3.017],[-.256,2.969],
    [-.284,2.906],[-.284,1.696]
  ]
  // local x runs towards world -Z
  const beam=plate(g,m.dark,yz.map(([z,y])=>[-z,y]),-.095,.19,.02)
  beam.rotateY(PI/2)
  beam.name='Dorsal keel'
  const crown=[
    [.323,2.706],[.323,2.869],[.32,2.889],[.296,2.978],
    [.286,2.991],[.21,3.049],[.199,3.052],[-.204,3.052],
    [-.216,3.048],[-.284,2.993],[-.294,2.98],[-.316,2.922],
    [-.318,2.904],[-.318,2.706]
  ]
  function finish(mat,start,end){
    const strip=surface(1,crown.length-1,(u,v,i,j)=>{
      const [z,y]=crown[j],x=i?end:start
      const corners=j===0||j===crown.length-1
      return [x,y-(corners ? .024*(1-abs(x)/.06) : 0),z*1.009]
    })
    // The profile travels from front (+Z), over the top, toward the back.
    mesh(g,strip,mat,'Keel enamel')
  }
  finish(m.team,-.057,-.019)
  finish(m.ivory,-.019,.019)
  finish(m.team,.019,.057)
  // continuous casing immediately below the shaped paint stripes
  const shell=plate(g,m.dark,crown.map(([z,y])=>[-z,y-.006]).concat([[.271,2.664],[-.279,2.664]]),-.094,.188,.002)
  shell.rotateY(PI/2)
  shell.name='Upper spine'
  loft(g,m.ivory,[
    [1.49,.42,.215],[1.506,.446,.224],
    [1.597,.522,.245],[1.653,.5,.248],[1.761,.438,.22]
  ],32,4.8,'Contoured lumbar support')
  box(g,m.dark,[0,1.562,.08],[.474,.138,.51],.032,2)
  for(const s of [-1,1]){
    const mount=plate(g,m.tile,[
      [.061,1.593],[.343,1.597],[.387,1.724],
      [.336,2.66],[.263,2.723],[.117,2.558]
    ],-.09,.18,.016)
    mount.rotation.y=-PI/2
    mount.position.x=.295*s
    mount.name='Carrier stays'
  }
}

export function buildPack(parent,m){
  const g=group(parent,'Twin saddle',0,0,-.55)
  for (const side of [-1,1])pod(g,m,side)
  bridge(g,m)
  return g
}
