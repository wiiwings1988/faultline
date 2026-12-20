// SCV 01 crawler. Both LODs have exactly the same live joints. Static parts
// are combined against the nearest joint by the shared 07 surface finisher.
import * as T from 'three'
import {box,cyl,group,mesh,plate,rod} from '../../firebat/07/model/geo.mjs'
import {trackSpec,poseTracks} from '../../../../src/presentation/models/scv/tracks.mjs'

const tau=Math.PI*2

// Closed strips of chamfered sections along the longitudinal axis.
// The hard normals make the folded steel facets read at battlefield scale.
function folded(parent,mat,rows){
  const verts=[]
  let last
  for(const [z,w,b,t,c,h=c] of rows){
    const ring=[[-w+c,b,z],[w-c,b,z],[w,b+c,z],[w,t-h,z],
      [w-h,t,z],[-w+h,t,z],[-w,t-h,z],[-w,b+c,z]]
    if(!last){
      for(let i=1;i<7;i++)verts.push(...ring[0],...ring[i+1],...ring[i])
    }else{
      for(let i=0;i<8;i++){
        const j=(i+1)%8
        verts.push(...last[i],...last[j],...ring[j],...last[i],...ring[j],...ring[i])
      }
    }
    last=ring
  }
  for(let i=1;i<7;i++)verts.push(...last[0],...last[i],...last[i+1])
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(verts,3))
  geo.computeVertexNormals()
  return mesh(parent,geo,mat)
}

// Cross section is [forward, height]. Extrude across the width of the pod.
function cheek(parent,mat,x,w,profile,r=0){
  const ob=plate(parent,mat,profile.map(([z,y])=>[-z,y]),x-w/2,w,r)
  ob.rotation.y=Math.PI/2
  return ob
}

function wheelPart(parent,mat,side,x,d,r,n,r2=r){
  const part=cyl(parent,mat,[side*x,0,0],r,d,n,r2)
  part.rotation.z=-side*Math.PI/2
  return part
}

function roadWheel(j,m,side,guide,high){
  const r=guide?.115:.178
  const n=high?32:12
  wheelPart(j,m.black,side,0,.398,r,n)
  wheelPart(j,m.cast,side,.204,.035,r*.88,n,r*.81)
  wheelPart(j,m.steel,side,.224,.017,r*.70,n,r*.66)
  wheelPart(j,m.dark,side,.236,.029,r*.325,high?20:8,r*.28)
  wheelPart(j,m.badge,side,.254,.011,r*.178,6)
  // A single exposed key breaks radial symmetry at either level.
  box(j,m.bronze,[side*.235,r*.512,0],[.008,r*.232,r*.09],0)
  if(!high)return
  for(const k of [1,-1]){
    wheelPart(j,m.tile,k,.185,.013,r*1.003,32,r*.968)
    wheelPart(j,m.bronze,k,.212,.006,r*.872,32,r*.838)
  }
  wheelPart(j,m.dark,side,.234,.004,r*.638,32)
  wheelPart(j,m.cast,side,.237,.005,r*.58,32)
  wheelPart(j,m.steel,side,.244,.009,r*.316,20,r*.28)
  wheelPart(j,m.recess,side,.251,.004,r*.224,12)
  for(let i=0;i<8;i++){
    const a=i*tau/8,y=r*.744*Math.cos(a),z=r*.744*Math.sin(a)
    rod(j,m.badge,[side*.219,y,z],[side*.227,y,z],.007,6)
    const spoke=box(j,i===0?m.bronze:m.tile,
      [side*.241,r*.455*Math.cos(a),r*.455*Math.sin(a)],[.005,.038,.012],0)
    spoke.rotation.x=a
  }
  // Recessed inboard covers are visible across the open gap at the nose.
  wheelPart(j,m.dark,-side,.205,.023,r*.79,20)
  wheelPart(j,m.cast,-side,.221,.012,r*.33,12)
}

function treadPlate(j,m,high){
  // At the small idler the hinge closes through about 60 degrees. Taper
  // both ends of the inner link and keep the raised pad on the outside.
  const half=trackSpec.pitch*.477
  cheek(j,m.black,0,.462,[[-.058,-.02],[.058,-.02],[half,.023],[-half,.023]],high?.003:0)
  // The full-width hinge is dark. A narrow worn transverse edge stands
  // proud of the dark pad, keeping the pitches visible from either end.
  cheek(j,m.dark,0,.423,[[-.055,.019],[.056,.019],[.047,.047],[-.048,.047]],high?.003:0)
  box(j,m.steel,[0,.050,.030],[.362,.016,.029],0)
  for(const s of [-1,1]){
    const x=s*.204
    if(!high){
      // The rolled lip is only visible from the outside of the link.
      const g=new T.PlaneGeometry(.041,.088)
      g.rotateX(-Math.PI/2)
      g.translate(x,.049,0)
      mesh(j,g,m.cast)
      continue
    }
    box(j,m.cast,[x,.037,0],[.041,.030,.093],.003,1)
    rod(j,m.dark,[x,.002,.063],[s*.24,.002,.063],.015,8)
    rod(j,m.bronze,[s*.239,.002,.063],[s*.244,.002,.063],.009,8)
    cyl(j,m.bronze,[x,.052,-.013],.010,.006,6)
  }
  if(high)box(j,m.tile,[0,.048,-.016],[.341,.008,.041],0)
}

function hardware(g,m,sign,z,y,x,high){
  const depth=sign*z
  // Recessed lamp with a separate bezel. Front and rear lenses differ.
  const frame=group(g,'',x,y,depth)
  if(sign<0)frame.rotation.y=Math.PI
  folded(frame,m.dark,[[-.092,.174,-.072,.072,.018],[0,.15,-.072,.062,.015]])
  box(frame,m.recess,[0,-.005,.01],[.26,.10,.026],0)
  box(frame,sign>0?m.glow:m.beacon,[0,-.005,.026],[sign>0?.196:.15,.061,.018],high?.006:0,1)
  if(high){
    box(frame,m.steel,[0,.048,.008],[.264,.012,.041],0)
    box(frame,m.steel,[0,-.058,.008],[.264,.012,.041],0)
    for(const i of [-1,1]){
      box(frame,m.cast,[i*.124,-.005,.025],[.018,.092,.024],0)
      rod(frame,m.edge,[i*.128,-.005,.033],[i*.128,-.005,.045],.006,6)
    }
  }
}

function fender(g,m,side,high){
  // Wide folded cap over the return run. The dark seam and sloping sides
  // remain three-dimensional in low LOD even in a rear three-quarter shot.
  folded(g,m.dark,[[-.846,.283,.516,.602,.017,.052],[-.635,.299,.519,.632,.014,.065],
    [.608,.299,.519,.632,.014,.065],[.818,.283,.518,.58,.015,.044]])
  const rear=[-.665,.303,.532,.727,.022,.098], mid=[-.227,.304,.532,.787,.023,.107]
  const peak=[.229,.304,.532,.798,.023,.108], lip=[.647,.302,.532,.748,.025,.092]
  folded(g,m.team,[[-.828,.285,.524,.609,.021,.044],rear,mid])
  // Keep the short aft panel in team paint. The long leading cap separates
  // the tread from the coloured shoulder in the 40-degree battlefield view.
  folded(g,m.ivory,[[-.216,...mid.slice(1)],peak,lip,[.805,.288,.521,.637,.023,.064]])
  // End returns wrap over the sprockets, leaving their tread paths open.
  for(const s of [-1,1]){
    const length=s>0?.957:.947
    const rim=group(g)
    if(s<0)rim.rotation.y=Math.PI
    folded(rim,m.ivory,[[.776,.285,.519,.599,.012,.021],[.858,.287,.515,.577,.012,.021]])
    for(const k of [-1,1]){
      const guard=cheek(rim,m.ivory,k*.275,.053,
        [[.703,.559],[.854,.577],[length,.487],[length,.338],[.903,.335],[.713,.459]],high?.005:0)
      guard.name='End guard'
      if(high){
        for(const [z,y] of [[.806,.508],[.923,.36],[.915,.47]]){
          rod(rim,m.cast,[k*.296,y,z],[k*.307,y,z],.013,6)
          rod(rim,m.dark,[k*.307,y,z],[k*.31,y,z],.006,6)
        }
      }
    }
  }
  hardware(g,m,1,.805,.667,0,high)
  hardware(g,m,-1,.839,.650,0,high)
  // Shuttered intake and rolled steel lower lip.
  const outside=side*.304
  cheek(g,m.recess,side*.306,.012,[[-.611,.553],[-.531,.658],[-.252,.658],[-.252,.553]])
  for(let i=0;i<3;i++){
    const vane=box(g,m.cast,[side*.316,.564+i*.032,-.427+i*.012],[.021,.012,.328-i*.024],0)
    vane.rotation.z=side*.37
  }
  box(g,m.steel,[outside,.53,.027],[.017,.018,1.32],0)
  // Top service panel set behind an interrupted team-colour band.
  const grille=group(g,'',0,.763,-.417)
  grille.rotation.x=-.133
  box(grille,m.recess,[0,0,0],[.263,.012,.24],0)
  for(let i=0;i<(high?9:4);i++){
    const dz=.219/(high?9:4)
    box(grille,m.tile,[0,.012,-.1095+(i+.5)*dz],[.23,.016,dz*.48],0)
  }
  if(!high)return
  for(const z of [-.21,.226,.634]){
    const h=z<0?.78:z<.6?.792:.745
    folded(g,m.dark,[[z-.004,.305,.539,h,.014,.098],[z+.004,.305,.539,h,.014,.098]])
  }
  for(const z of [-.661,-.533,-.256,-.174,.173,.268,.607]){
    for(const k of [1,-1]){
      const x=k*.144,h=z<-.227?.787+(z+.227)*.137:z<.229?.787+(z+.227)*.024:.798-(z-.229)*.12
      cyl(g,m.steel,[x,h+.003,z],.016,.008,8)
      cyl(g,m.recess,[x,h+.008,z],.008,.004,6)
      rod(g,m.cast,[.301*k,.574,z],[.313*k,.574,z],.013,6)
    }
  }
  for(const z of [-.56,.31]){
    const rail=group(g,'',side*.202,.725,z)
    rail.rotation.z=-side*.78
    box(rail,m.steel,[0,0,0],[.036,.023,.085],.005,1)
  }
  for(let i=0;i<6;i++){
    const z=-.16+i*.12
    rod(g,m.tile,[side*.301,.625,z],[side*.311,.625,z],.012,6)
  }
}

function turntable(g,m,high){
  // The mating cab journal measures R=.365 m. Leave a 5 mm radial
  // clearance above y=.98, all the way through the retaining collar.
  const n=high?64:24
  cyl(g,m.recess,[0,.822,0],.427,.107,n,.445)
  cyl(g,m.cast,[0,.899,0],.432,.073,n,.421)
  cyl(g,m.dark,[0,.945,0],.414,.036,n)
  const race=high?[
    [.37,.96],[.423,.96],[.434,.966],[.434,.982],[.428,.986],
    [.428,1.026],[.424,1.032],[.377,1.032],[.37,1.025],[.37,.96]
  ]:[[.37,.959],[.43,.959],[.43,1.033],[.37,1.033],[.37,.959]]
  mesh(g,new T.LatheGeometry(race.map(([r,y])=>new T.Vector2(r,y)),n),m.steel)
  for(let i=0;i<(high?32:16);i++){
    const a=i*tau/(high?32:16),x=Math.sin(a),z=Math.cos(a)
    const dog=box(g,m.cast,[.431*x,.897,.431*z],[high?.039:.068,.055,.023],0)
    dog.rotation.y=a
    if(high){
      const band=box(g,i%2?m.steel:m.cast,[.429*x,1.004,.429*z],[.079,.047,.022],0)
      band.rotation.y=a
      if(i%2===0){
        rod(g,m.dark,[.435*x,1.002,.435*z],[.444*x,1.002,.444*z],.011,6)
        cyl(g,m.tile,[.399*x,1.037,.399*z],.014,.012,6)
      }
    }
  }
  if(high){
    cyl(g,m.edge,[0,.85,0],.437,.015,64)
    cyl(g,m.bronze,[0,.933,0],.421,.01,64)
    for(const x of [-1,1])for(const z of [-1,1]){
      box(g,m.cast,[x*.323,.793,z*.356],[.119,.054,.119],.008,1)
      cyl(g,m.steel,[x*.323,.831,z*.356],.036,.023,6)
      cyl(g,m.dark,[x*.323,.845,z*.356],.017,.008,6)
    }
  }
}

function bumper(parent,m,s,high){
  const g=group(parent,'',0,.361,s*.784)
  if(s<0)g.rotation.y=Math.PI
  folded(g,m.dark,[[-.137,.306,-.139,.127,.042],[.081,.306,-.129,.127,.041],[.116,.278,-.109,.098,.029]])
  box(g,m.black,[0,0,.122],[.457,.134,.028],0)
  for(const x of [-.142,0,.142]){
    plate(g,m.yellow,[[x-.079,-.056],[x-.006,-.056],[x+.079,.056],[x+.006,.056]],.1365,.003,0)
  }
  for(const k of [-1,1]){
    const clevis=folded(g,m.steel,[
      [-.027,.044,-.135,.137,.017],[.098,.044,-.135,.137,.017],[.147,.042,-.089,.093,.014]
    ])
    clevis.position.x=k*.274
    rod(g,m.cast,[k*.31,.004,.046],[k*.35,.004,.046],.052,high?16:8)
    if(high){
      rod(g,m.bronze,[k*.349,.004,.046],[k*.365,.004,.046],.031,6)
      for(const h of [-.058,.058])
        rod(g,m.dark,[k*.273,h,.145],[k*.273,h,.155],.012,6)
    }
  }
}

function chassis(g,m,high){
  // Short central belly, recessed equipment bay, upper transmission case.
  folded(g,m.black,[[-.752,.359,.177,.556,.059],[-.451,.397,.132,.687,.076],
    [.438,.397,.132,.687,.076],[.734,.359,.182,.544,.063]])
  folded(g,m.cast,[[-.794,.262,.385,.547,.044],[-.54,.367,.366,.742,.038],
    [.445,.367,.366,.742,.038],[.767,.264,.383,.538,.037]])
  folded(g,m.dark,[[-.574,.34,.576,.713,.024],[-.382,.386,.572,.804,.03],
    [.394,.386,.572,.804,.03],[.61,.31,.57,.719,.024]])
  for(const s of [-1,1]){
    const end=group(g)
    if(s<0)end.rotation.y=Math.PI
    bumper(g,m,s,high)
    box(end,m.recess,[0,.642,.613],[.402,.114,.028],0)
    for(let i=-1;i<=1;i++)box(end,m.tile,[0,.643+i*.033,.63],[.372,.014,.022],0)
    for(const side of [-1,1]){
      box(end,m.cast,[side*.298,.581,.573],[.076,.124,.098],0)
      if(high){
        for(const y of [.539,.608])rod(end,m.bronze,[side*.297,y,.621],[side*.297,y,.635],.016,6)
        // Bolted coupling around the end of each drive shaft.
        const boss=group(end,'',0,.443,.407)
        wheelPart(boss,m.steel,side,.388,.092,.094,20)
        wheelPart(boss,m.dark,side,.45,.04,.083,16)
        wheelPart(boss,m.bronze,side,.477,.014,.069,16)
      }
    }
  }
  turntable(g,m,high)
}

export function buildTracks(parent,m,high,bones){
  chassis(parent,m,high)
  for(const [side,label] of [[-1,'R'],[1,'L']]){
    const pod=group(parent,'Track_'+label,side*trackSpec.offset,0,0)
    bones.push(pod)
    // A narrow inner bogie behind the road wheels. The wheels, raised
    // front idler and links remain in independent local joint spaces.
    cheek(pod,m.recess,0,.236,[[-.735,.158],[.567,.158],[.779,.299],[.736,.398],[-.735,.398]])
    box(pod,m.tile,[0,.363,-.02],[.339,.139,1.203],0)
    fender(pod,m,side,high)
    for(const [i,z] of trackSpec.axles.entries()){
      const guide=i===trackSpec.axles.length-1
      const wheel=group(pod,'Wheel_'+label+'_'+i,0,trackSpec.axle+(guide?trackSpec.rise:0),z)
      bones.push(wheel)
      roadWheel(wheel,m,side,guide,high)
    }
    for(let i=0;i<trackSpec.count;i++){
      const link=group(pod,'Shoe_'+label+'_'+i)
      bones.push(link)
      treadPlate(link,m,high)
    }
  }
  poseTracks(parent,0,0)
}
