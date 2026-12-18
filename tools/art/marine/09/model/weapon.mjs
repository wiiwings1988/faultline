import * as T from 'three'
import {box,group,loft,mesh,rod} from '../../../firebat/07/model/geo.mjs'
import {grips} from './rig.mjs'

// XY plates face +Z. Rifle cheeks use a (forward, up) drawing instead.
// Single-cut chamfers keep large planes flat between the hard highlights.
function plate(p,mat,outline,z,d,b=0,holes=[]){
  const path=(points,cw)=>{
    const v=points.map(([x,y])=>new T.Vector2(x,y))
    return T.ShapeUtils.isClockWise(v)===cw?v:v.reverse()
  }
  const shape=new T.Shape(path(outline,true))
  shape.holes=holes.map(h=>new T.Path(path(h,false)))
  const g=new T.ExtrudeGeometry(shape,{depth:d-2*b,bevelEnabled:b>0,
    bevelThickness:b,bevelSize:b,bevelSegments:1,steps:1,curveSegments:1})
  g.translate(0,0,z+b)
  g.setIndex(Array.from({length:g.attributes.position.count},(_,i)=>i))
  return mesh(p,g,mat)
}
function cheek(p,mat,points,x,w,b=0,holes=[]){
  const piece=plate(p,mat,points,-x-w/2,w,b,holes)
  piece.geometry.rotateY(-Math.PI/2)
  return piece
}
function octagon(x,y,w,h,r){
  return [[x-w+r,y-h],[x+w-r,y-h],[x+w,y-h+r],[x+w,y+h-r],
    [x+w-r,y+h],[x-w+r,y+h],[x-w,y+h-r],[x-w,y-h+r]]
}
function bolt(p,m,s,x,y,z,r){
  rod(p,m.ink,[s*(x-.004),y,z],[s*(x+.002),y,z],r,10)
  rod(p,m.steel,[s*(x+.001),y,z],[s*(x+.005),y,z],r*.72,6,r*.62)
  rod(p,m.iron,[s*(x+.004),y,z],[s*(x+.006),y,z],r*.35,6)
}

function action(p,m,high){
  // The butt stops behind the palm. The full width of the receiver only
  // starts above the index finger, leaving the grip and guard separate.
  cheek(p,m.iron,[[-.365,.007],[-.365,.186],[-.332,.212],[-.188,.212],
    [-.142,.146],[.024,.09],[.012,.036],[-.227,.036],[-.29,-.029],[-.344,-.029]],0,.18,high?.009:0)
  cheek(p,m.rubber,[[-.375,.006],[-.375,.188],[-.351,.201],[-.34,.19],
    [-.34,-.02],[-.36,-.019]],0,.197,.005)
  cheek(p,m.iron,[[-.285,.043],[-.285,.187],[1.112,.182],[1.112,-.065],
    [.697,-.062],[.665,-.039],[.434,-.039],[.398,.01],[.161,.026],[.102,.044]],0,.181,high?.005:0)
  // The narrower top spine is visible at RTS camera angles.
  cheek(p,m.steel,[[-.306,.155],[-.294,.218],[1.094,.218],[1.115,.198],[1.115,.156]],0,.172,.006)
  cheek(p,m.iron,[[.027,.217],[.087,.25],[.139,.265],[.341,.265],
    [.395,.233],[.394,.217]],0,.128,high?.007:0)
  if(high){
    for(const z of [.136,.171,.206]){
      cheek(p,m.rubber,[[z,.24],[z+.009,.269],[z+.024,.269],[z+.015,.24]],0,.143,.001)
    }
    cheek(p,m.iron,[[.25,.218],[.256,.27],[.338,.27],[.392,.235],[.38,.222]],0,.151,.003)
    for(const s of [-1,1]){
      bolt(p,m,s,.076,.244,.321,.009)
      cheek(p,m.steel,[[-.327,.011],[-.31,.038],[-.2,.038],[-.257,.011]],s*.093,.013,.003)
    }
  }

  // Grip, open finger guard, trigger. A short tapered magazine ends just
  // above the heel of the trigger hand.
  cheek(p,m.rubber,[[-.046,.056],[.041,.055],[.012,-.205],
    [-.066,-.214],[-.086,-.19]],0,.083,high?.006:0)
  cheek(p,m.iron,[[.022,-.05],[.131,-.057],[.151,.04],[.172,.042],
    [.151,-.08],[.023,-.074]],0,.042,high?.003:0)
  if(high){
    cheek(p,m.steel,[[.077,.051],[.084,.037],[.067,-.006],
      [.074,-.028],[.06,-.02],[.055,-.007]],0,.024,.002)
  }
  cheek(p,m.iron,[[.155,.038],[.463,.035],[.384,-.196],
    [.248,-.196],[.219,-.163]],0,.18,.008)
  cheek(p,m.rubber,[[.22,-.164],[.402,-.164],[.383,-.212],[.241,-.212]],0,.172,high?.004:0)
  for(const s of [-1,1]){
    const pocket=[[.225,-.033],[.391,-.033],[.369,-.128],[.257,-.128]]
    cheek(p,m.ink,pocket,s*.092,.009,high?.003:0)
    if(high){
      for(const z of [.248,.316]){
        cheek(p,m.iron,[[z,-.045],[z+.056,-.045],[z+.048,-.112],
          [z+.013,-.112]],s*.098,.01,.002)
      }
      cheek(p,m.iron,[[.161,.038],[.459,.038],[.437,-.001],
        [.2,.003],[.171,.011]],s*.095,.036,.004)
      bolt(p,m,s,.113,.022,.186,.008)
    }
  }
}

function jacket(p,m,high){
  // Three open diagonal notches in each cheek. Their floors, side walls
  // and visible inner sleeve give independent highlights and occlusion.
  const shell=[[-.306,.078],[-.309,.192],[-.289,.211]]
  for(const z of [.739,.84,.941]){
    shell.push([z+.068,.211],[z,.124],[z+.043,.124],[z+.112,.211])
  }
  shell.push([1.098,.211],[1.115,.185],[1.115,.017],[1.062,.017],
    [1.044,.002],[.696,.002],[.667,.066],[-.279,.066])
  for(const s of [-1,1]){
    cheek(p,m.ink,[[.716,.112],[.79,.215],[1.069,.215],[1.069,.11]],s*.088,.017)
    cheek(p,m.receiver,shell,s*.114,.051,high?.005:.003)
    cheek(p,m.iron,[[.428,.028],[.669,.028],[.703,-.048],
      [.468,-.048],[.418,-.013]],s*.098,.021,high?.004:0)
    if(!high)continue
    // Recessed charging slot, return lip and the catch below the vents.
    cheek(p,m.ink,[[.089,.063],[.659,.062],[.67,.035],[.098,.035]],s*.101,.018,.002)
    cheek(p,m.steel,[[.452,.048],[.665,.047],[.666,.04],[.442,.04]],s*.111,.009,.001)
    cheek(p,m.iron,[[1.056,.001],[1.073,.061],[1.116,.061],
      [1.116,.007]],s*.14,.015,.003)
    bolt(p,m,s,.148,.031,1.093,.016)
    for(const [y,z] of [[.092,-.241],[.086,.155],[.029,.71],[.188,1.081]]){
      bolt(p,m,s,.139,y,z,.008)
    }
  }
  // The support glove wraps under this narrower section between the
  // magazine and the projecting front belly of the cooling jacket.
  cheek(p,m.rubber,[[.438,-.011],[.706,-.011],[.723,-.061],
    [.682,-.075],[.466,-.075],[.429,-.05]],0,.186,high?.004:0)
  cheek(p,m.iron,[[.679,.007],[1.116,.007],[1.136,-.028],
    [1.108,-.111],[.739,-.111]],0,.244,.008)
  if(high){
    for(const s of [-1,1]){
      cheek(p,m.ink,[[.707,-.017],[1.011,-.017],[1.031,-.084],
        [.749,-.084]],s*.122,.01,.002)
      cheek(p,m.iron,[[.738,-.031],[.997,-.031],[1.009,-.071],
        [.76,-.071]],s*.129,.009,.002)
      bolt(p,m,s,.122,-.059,1.071,.011)
    }
    for(const z of [.475,.519,.563,.607,.651]){
      box(p,m.iron,[0,-.072,z],[.18,.013,.022],0)
    }
  }
}

function nose(p,m,high){
  // Square stepped ferrule with a *hollow* annular insert. No metal cap
  // covers the bore. The actor carries the FX socket just past the lip.
  const y=.105,n=high?28:12
  const circle=r=>Array.from({length:n},(_,i)=>{
    const a=i*2*Math.PI/n
    return [r*Math.cos(a),y+r*Math.sin(a)]
  })
  plate(p,m.iron,octagon(0,.085,.134,.124,.026),1.105,.044,high?.007:0,[circle(.071)])
  plate(p,m.steel,octagon(0,y,.105,.101,.018),1.143,.057,high?.005:.003,[circle(.073)])
  const section=high?[[.077,1.134],[.077,1.192],[.072,1.198],[.063,1.198],
    [.057,1.191],[.057,1.165],[.06,1.16],[.06,1.139]]:[[.076,1.196],[.058,1.196],[.058,1.14]]
  const tube=new T.LatheGeometry(section.map(q=>new T.Vector2(...q)),n)
  mesh(p,tube.rotateX(Math.PI/2).translate(0,y,0),m.iron)
  rod(p,m.ink,[0,y,1.106],[0,y,1.143],.074,n)
  if(high){
    for(const s of [-1,1]){
      for(const t of [-1,1]){
        rod(p,m.ink,[s*.08,y+t*.078,1.196],[s*.08,y+t*.078,1.2005],.008,6)
      }
    }
    plate(p,m.ink,octagon(0,-.069,.086,.026,.01),1.119,.01,.002)
  }
}

export function rifle(parent,m,high){
  action(parent,m,high)
  jacket(parent,m,high)
  nose(parent,m,high)
}

// Gloves are drawn in the neutral gun frame to keep the contacts explicit.
// Each becomes a separate, wrist-local assembly when its hand releases.
function digit(p,m,high,points,r){
  // Continuous flexor underneath, with a small gap between hard phalanges.
  for(let i=1;i<points.length;i++){
    const a=new T.Vector3(...points[i-1]),b=new T.Vector3(...points[i])
    const axis=b.clone().sub(a),length=axis.length()
    const radius=r*(1-.07*(i-1))
    const at=length/2,cap=Math.min(at*.44,.009)
    const rows=high?[
      [-at-.003,radius*.78,radius*.76],[-at+cap,radius*1.06,radius],
      [at-cap,radius,radius*.98],[at+.002,radius*.78,radius*.72]
    ]:[[-at-.004,radius,radius],[at+.004,radius*.95,radius*.95]]
    const pad=loft(p,i===1?m.iron:m.rubber,rows,high?10:6,3.5)
    pad.position.copy(a).lerp(b,.5)
    pad.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),axis.normalize())
    if(high&&i>1){
      const plate=loft(p,m.iron,[[-at+cap,radius*1.02,radius*1.02],
        [at-cap,radius*1.04,radius],[at-.002,radius*.92,radius*.91]],8,3.7)
      plate.position.copy(pad.position)
      plate.quaternion.copy(pad.quaternion)
    }
  }
}

function triggerHand(p,m,high){
  cheek(p,m.rubber,[[-.127,-.115],[-.131,.014],[-.086,.056],
    [.011,.021],[.01,-.144],[-.061,-.178]],-.103,.122,high?.013:0)
  // Broad cuff and metacarpal armour. The oblique front edge sits behind
  // the first row of knuckles rather than burying them inside a mitten.
  cheek(p,m.steel,[[-.143,-.09],[-.139,.006],[-.104,.064],
    [-.056,.043],[-.052,-.018],[-.086,-.146],[-.119,-.132]],-.168,.046,.007)
  cheek(p,m.iron,[[-.075,-.126],[-.043,.031],[.021,.013],
    [.013,-.122],[-.033,-.165]],-.151,.036,high?.009:0)
  // Index reaches through the guard. Each lower finger curls around a
  // progressively narrower part of the raked grip.
  digit(p,m,high,[[-.127,.009,-.016],[-.115,.002,.059],[-.051,-.005,.099],
    [.009,-.011,.092]],.031)
  for(let i=0;i<3;i++){
    const y=-.047-i*.057,z=.057-i*.009
    digit(p,m,high,[[-.132,y,-.037],[-.106,y-.009,z-.007],
      [-.039,y-.016,z+.013],[.032,y-.014,z+.005]],.031-i*.0015)
    if(high){
      cheek(p,m.steel,[[-.041,y+.018],[.012,y+.013],[.021,y-.019],
        [-.034,y-.024]],-.167,.015,.003)
    }
  }
  digit(p,m,high,[[-.094,.019,-.101],[-.024,.013,-.099],
    [.045,.002,-.062],[.062,-.024,-.007]],.036)
  if(high){
    bolt(p,m,-1,.191,-.089,-.116,.009)
    bolt(p,m,-1,.191,.012,-.098,.008)
  }
}

function supportHand(p,m,high){
  cheek(p,m.rubber,[[.455,-.129],[.47,-.081],[.65,-.081],
    [.675,-.111],[.629,-.163],[.493,-.178]],.033,.218,high?.007:0)
  cheek(p,m.iron,[[.461,-.115],[.492,-.059],[.64,-.062],
    [.663,-.121],[.622,-.177],[.49,-.172]],.131,.059,high?.009:0)
  for(let i=0;i<4;i++){
    const z=.486+i*.056,h=[-.033,-.016,-.014,-.022][i]
    digit(p,m,high,[[.018,-.146,z],[-.065,-.15,z-.004],
      [-.125,-.106,z-.009],[-.137,h,z-.016]],i===0?.027:.029)
    if(high){
      cheek(p,m.steel,[[z-.034,h-.009],[z+.001,h-.003],
        [z+.007,-.095],[z-.026,-.099]],-.161,.01,.003)
    }
  }
  digit(p,m,high,[[.136,-.09,.488],[.151,-.027,.506],
    [.158,.029,.553],[.175,.059,.608]],.035)
  if(high){
    cheek(p,m.steel,[[.482,-.132],[.507,-.085],[.613,-.089],
      [.633,-.12],[.611,-.153],[.51,-.157]],.162,.021,.005)
    bolt(p,m,1,.173,-.122,.541,.011)
  }
}

export function glove(parent,m,high,s){
  const {x,y,z}=s<0?grips.R:grips.L
  const p=group(parent,'',-x,-y,-z)
  if(s<0)triggerHand(p,m,high)
  else supportHand(p,m,high)
}

// Split the planar stock before bending. Triangulating each laminate
// across a bend by a different diagonal would expose the backing.
function crease(g){
  const points=[],uv=[]
  function bend(tri){
    for(const {x,y,z} of tri){
      const setback=Math.max(0,y-.222)*.32+Math.max(0,-y-.308)*.29
      points.push(x,y,z-setback)
      uv.push(x*2+.5,y+.5)
    }
  }
  const {position}=g.attributes
  for(let i=0;i<position.count;i+=3){
    let panels=[[0,1,2].map(k=>new T.Vector3().fromBufferAttribute(position,i+k))]
    for(const y of [Math.fround(-.308),Math.fround(.222)]){
      const next=[]
      for(const poly of panels){
        if(poly.every(v=>v.y<=y)||poly.every(v=>v.y>=y)){
          next.push(poly)
          continue
        }
        const lo=[],hi=[]
        for(let j=0;j<poly.length;j++){
          const a=poly[j],b=poly[(j+1)%poly.length]
          if(a.y<=y)lo.push(a)
          if(a.y>=y)hi.push(a)
          if((a.y-y)*(b.y-y)<0){
            const edge=a.clone().lerp(b,(y-a.y)/(b.y-a.y))
            lo.push(edge)
            hi.push(edge)
          }
        }
        if(lo.length>2)next.push(lo)
        if(hi.length>2)next.push(hi)
      }
      panels=next
    }
    for(const poly of panels)for(let j=2;j<poly.length;j++)bend([poly[0],poly[j-1],poly[j]])
  }
  g.setAttribute('position',new T.Float32BufferAttribute(points,3))
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  g.deleteAttribute('normal')
  g.clearGroups()
  g.setIndex(Array.from({length:points.length/3},(_,i)=>i))
  g.computeVertexNormals()
}

export function shield(parent,m,high){
  // Chamfered impact rim, folded brow and heel. The outside bends back
  // toward the forearm. Every laminate shares the same fold coordinates.
  const shape=[[-.24,-.308],[-.24,.222],[-.202,.306],[-.163,.475],
    [.132,.475],[.211,.374],[.24,.228],[.24,-.311],
    [.181,-.418],[.107,-.475],[-.119,-.475],[-.207,-.386]]
  const scale=(u,v)=>shape.map(([x,y])=>[x*u,y*v])
  function fold(mat,points,z,d,b=0,holes=[]){
    crease(plate(parent,mat,points,z,d,b,holes).geometry)
  }
  fold(m.iron,scale(.985,.994),-.062,.073,high?.005:0)
  fold(m.navy,shape,-.033,.058,.005)
  fold(m.team,scale(.989,.996),.016,.042,high?.005:0,[scale(.818,.874)])
  fold(m.steel,scale(.815,.871),.019,.025,high?.004:0)
  fold(m.team,scale(.714,.812),.039,.029,high?.005:0)
  // Projecting crown and central raised rib break up the flat frontal
  // silhouette while leaving the inside edge clear of the helmet.
  fold(m.team,[[-.23,.233],[-.193,.308],[-.157,.469],[.128,.469],
    [.205,.371],[.23,.233],[.169,.267],[-.146,.267]],.042,.037,high?.004:0)
  fold(m.navy,[[-.121,.174],[-.077,.228],[.107,.228],[.119,-.197],
    [.041,-.326],[-.052,-.326],[-.121,-.207]],.064,.019,high?.003:0)
  fold(m.team,[[-.093,.151],[-.059,.197],[.078,.197],[.084,-.184],
    [.022,-.285],[-.028,-.285],[-.093,-.194]],.08,.027,high?.004:0)
  // The pivot sits on the lower third of the tall plate. The outer sleeve
  // stays seated on the forearm when the carrying hand turns palm up.
  plate(parent,m.rubber,octagon(0,-.25,.129,.139,.031),-.131,.079,high?.008:0)
  plate(parent,m.iron,octagon(0,-.298,.102,.081,.023),-.164,.039,high?.007:0)
  rod(parent,m.ink,[0,-.298,-.16],[0,-.298,-.201],.069,high?20:8)
  for(const s of [-1,1]){
    box(parent,m.iron,[s*.111,-.238,-.114],[.041,.202,.065],0)
    if(!high)continue
    for(const y of [-.248,.173]){
      rod(parent,m.iron,[s*.212,y,.052],[s*.212,y,.062],.014,10)
      rod(parent,m.steel,[s*.212,y,.06],[s*.212,y,.066],.009,6)
    }
    for(const y of [-.131,.065]){
      rod(parent,m.steel,[s*.113,y,-.132],[s*.113,y,-.146],.018,8)
      rod(parent,m.ink,[s*.113,y,-.145],[s*.113,y,-.148],.009,6)
    }
    fold(m.iron,[[s*.14,-.236],[s*.176,-.211],[s*.176,.157],
      [s*.138,.185]],.043,.024,.003)
  }
  if(high){
    fold(m.navy,[[-.138,.297],[-.102,.407],[.082,.407],
      [.143,.323],[.127,.297]],.075,.012,.002)
    fold(m.steel,[[-.122,-.392],[-.051,-.424],[.077,-.424],
      [.132,-.368],[.094,-.445],[-.099,-.445]],.047,.021,.003)
  }
}
