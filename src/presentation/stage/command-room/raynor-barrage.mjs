// World-space artillery beyond the open bay. The same shot controls the
// incoming trail, impact, ejecta, lingering smoke and light on the armour.
import * as T from 'three'
import {streaks} from './raynor-streaks.mjs'

const {sin,cos,PI}=Math
const vec=(x=0,y=0,z=0)=>new T.Vector3(x,y,z)
const hash=n=>T.MathUtils.euclideanModulo(sin(n*73.19+13.83)*4578.547,1)
const fade=(a,b,x)=>T.MathUtils.smoothstep(x,a,b)

// Both textures use camera-facing quads at real depths. A single vertex
// buffer per sheet avoids a material per blast and per smoke particle.
function sprites(root,map,limit,additive){
  const geometry=new T.BufferGeometry(),indices=[]
  const attr=(name,n)=>{
    const a=new T.BufferAttribute(new Float32Array(limit*4*n),n)
    a.setUsage(T.DynamicDrawUsage)
    geometry.setAttribute(name,a)
    return a
  }
  const position=attr('position',3),color=attr('color',4),uv=attr('uv',2)
  for(let i=0;i<limit*4;i+=4)indices.push(i,i+1,i+2,i,i+2,i+3)
  geometry.setIndex(indices)
  const mesh=new T.Mesh(geometry,new T.MeshBasicMaterial({
    map,transparent:true,depthWrite:false,vertexColors:true,fog:false,
    blending:additive?T.AdditiveBlending:T.NormalBlending,
  }))
  mesh.renderOrder=additive?2:1
  mesh.frustumCulled=false
  root.add(mesh)
  const right=vec(),up=vec()
  let cursor=0
  return {
    begin(camera){
      cursor=0
      right.set(1,0,0).applyQuaternion(camera.quaternion)
      up.set(0,1,0).applyQuaternion(camera.quaternion)
    },
    draw(p,size,rotation,r,g,b,alpha,frame=0){
      const c=cos(rotation)*size*.5,s=sin(rotation)*size*.5
      const cols=additive?8:1,rows=additive?4:1
      for(let i=0;i<4;i++){
        const u=i===1||i===2?1:-1,v=i>=2?1:-1
        const x=c*u-s*v,y=c*v+s*u
        position.setXYZ(cursor,p.x+right.x*x+up.x*y,p.y+right.y*x+up.y*y,p.z+right.z*x+up.z*y)
        color.setXYZW(cursor,r,g,b,alpha)
        uv.setXY(cursor++,(frame%cols+.5+u*.494)/cols,1-(Math.floor(frame/cols)+.5-v*.494)/rows)
      }
    },
    end(){
      mesh.visible=cursor>0
      geometry.setDrawRange(0,cursor/4*6)
      if(cursor)position.needsUpdate=color.needsUpdate=uv.needsUpdate=true
    },
  }
}

// Six independent firing lanes, crossing above and to either side of the
// face. The near batteries fire short salvos and the far line returns fire.
const lanes=[
  [-17,13,-38,4.31,.33,1.1],[16,15,-42,3.73,1.63,1.28],
  [-9,21,-46,5.82,2.85,.78],[11,18,-34,4.89,3.87,.85],
  [-21,14,-49,3.83,2.07,1.28],[21,12,-46,5.47,.12,.95],
]

export function barrage(room,{blast,plume}){
  const billows=sprites(room,plume,112,false)
  const explosions=sprites(room,blast,8,true)
  const lines=streaks(room,384,3)
  const a=vec(),b=vec(),p=vec(),at=vec()
  const left=new T.PointLight(0xff661b,0,36,1.7)
  const right=new T.PointLight(0xff8837,0,36,1.7)
  left.position.set(-12,19,-10)
  right.position.set(12,21,-8)
  room.add(left,right)

  function shell(u,side,seed){
    // The shell follows a parabolic arc. The tail samples the same path.
    const k=1-u
    return p.set(at.x-side*(45+hash(seed)*16)*k,
      at.y+(9+hash(seed+1)*8)*k+11*k*u,at.z+(hash(seed+2)-.5)*18*k)
  }

  function impact(age,seed,size){
    const flash=(1-fade(.025,.32,age))*size
    const burn=(1-fade(.12,1.65,age))*size
    if(age<1.2){
      const frame=Math.min(31,Math.floor(32*age/1.2))
      p.copy(at);p.y+=size*(.74+age*2.96)
      explosions.draw(p,(8.6+6.5*age)*size,(hash(seed)-.5)*.65,1.65,1.04,.68,1-fade(.56,1.2,age),frame)
    }
    if(burn>0){
      lines.quad(at,at,size*10,1.2,.14,.014,burn*.34+flash*.82)
      lines.quad(at,at,size*2.75,5,1.5,.24,flash+.13*burn)
      a.copy(at);b.copy(at)
      a.x-=9*size;b.x+=9*size
      lines.quad(a,b,.29,2,.42,.055,flash*.7)
    }
    for(let j=0;j<4;j++){
      const u=age-.1*j
      if(u<0||u>3.05)continue
      const h=seed+31*j
      p.copy(at)
      p.x+=size*((hash(h)-.5)*3+u*(1+hash(h+1)))
      p.y+=size*(.55+u*(2.6+hash(h+2)*1.5))
      p.z-=1.5+hash(h+3)
      const glow=burn*(.9+.6*hash(h))
      billows.draw(p,size*(3.5+3.9*u),h+.34*u,.06+glow*.78,.071+glow*.17,.084+glow*.031,
        fade(0,.24,u)*(1-fade(.8,3.05,u))*.80)
    }
    if(age<1.25)for(let j=0;j<17;j++){
      const h=seed+5*j,u=age-.12*hash(h)
      if(u<0)continue
      const dx=(hash(h+1)-.5)*14,dy=3+hash(h+2)*10,dz=(hash(h+3)-.5)*9
      a.set(dx*u,u*(dy-8*u),dz*u).multiplyScalar(size).add(at)
      const delay=Math.min(.046,u)
      b.set(dx,dy-16*u,dz).multiplyScalar(-delay*size).add(a)
      const power=(1-fade(.25,.58+.65*hash(h+4),u))
      if(power>0)lines.quad(b,a,.065,4.3,1.24,.19,power,.09)
    }
    return flash*1.45+burn*.12
  }

  return (t,camera)=>{
    lines.begin(camera)
    billows.begin(camera)
    explosions.begin(camera)
    let port=0,starboard=0
    // Smoke and firelight rise from the two fires in the city below.
    for(const side of [-1,1]){
      const heat=.24+.043*sin(6*t+side)+.038*sin(11.2*t-side)
      p.set(side<0?-22.5:19.5,14,-51)
      lines.quad(p,p,7.9,1.04,.17,.016,heat)
      for(let j=0;j<6;j++){
        const u=(j/6+t*.107)%1
        const k=.3+side*.2
        a.copy(p);a.x+=u*5+sin(j+side)*2;a.y+=14*u;a.z+=j*.24
        billows.draw(a,10+11*u,j+u*.82,.064+k*(1-u)*.52,.058+(1-u)*.052,.058,.54*sin(PI*u))
      }
    }
    for(let i=0;i<lanes.length;i++){
      const [x,y,z,period,offset,s]=lanes[i],clock=t+offset
      const cycle=Math.floor(clock/period),age=clock-cycle*period
      const seed=i*263+cycle*57,side=Math.sign(x)
      at.set(x+4*(hash(seed)-.5),y+3*(hash(seed+1)-.5),z)
      const size=s*(.8+.39*hash(seed+2))
      const light=impact(age,seed,size)
      if(x<0)port+=light
      else starboard+=light
      const next=seed+57,travel=1.05+.59*hash(next+4)
      if(age>period-travel){
        at.set(x+4*(hash(next)-.5),y+3*(hash(next+1)-.5),z)
        const u=1-(period-age)/travel
        a.copy(shell(u,side,next))
        b.copy(shell(Math.max(0,u-.16),side,next))
        lines.quad(b,a,.23,1.4,.27,.035,1,.01)
        lines.quad(b,a,.082,6,2.7,.75,1,.025)
        lines.quad(a,a,.16,4.5,2.75,1.1,1)
        b.copy(shell(Math.max(0,u-.025),side,next))
        lines.quad(b,a,.118,4.9,2.25,.65,.95,.14)
        for(let j=0;j<8;j++){
          const v=u-.025-j*.026
          if(v<0)break
          b.copy(shell(v,side,next));b.y+=.12*sin(3*j+t)
          billows.draw(b,.51+j*.132,j+u,.33,.24,.18,.27*(1-j/8))
        }
      }
    }
    // Smaller tracer bursts lower in the valley alternate with high flak.
    for(let i=0;i<8;i++){
      const phase=t*(.61+.11*hash(i))+i*.73+.34
      const side=i%2?1:-1
      const height=10+hash(i+15)*9
      for(let j=0;j<3;j++){
        const u=((phase%1)-j*.046)*1.85
        if(u<0||u>1)continue
        a.set(side*(u*70-35),height+(i%3-1)*5*u,-31-2.25*i)
        b.copy(a);b.x-=side*(2.4+j*.36);b.y-=(i%3-1)*.16
        lines.quad(b,a,.064,4.6,1.47,.31,.92,.035)
      }
    }
    // Fast counter-battery fire above the skyline. Two or three rounds in
    // succession, then a localized flak burst at the end of the same path.
    for(let i=0;i<3;i++){
      const period=2.8+i*.48,clock=t+i*1.26,cycle=Math.floor(clock/period)
      const seed=cycle*7+i*109,side=(cycle+i)%2?1:-1
      const origin=side*(16+hash(seed+4)*9)
      const dx=-side*(25+hash(seed+11)*17)
      const top=19+hash(seed+10)*7
      const speed=.62+hash(seed+21)*.23
      const z=-28-i*7
      for(let j=0;j<3;j++){
        const u=(clock%period-.092*j)/speed
        if(u<0||u>1)continue
        a.set(origin+dx*u,11+(top-11)*u+u*(1-u)*5+j*.41,z)
        b.set(a.x-dx*.12,a.y-(top-6-10*u)*.12,z)
        const cool=i===1
        lines.quad(b,a,.162,cool?.16:1.25,cool?.65:.28,cool?1.3:.035,.88,.02)
        lines.quad(b,a,.061,cool?1.8:5.1,cool?3.6:2.5,cool?5:.65,1,.02)
      }
      const age=clock%period-speed-.092
      if(age<=0||age>.89)continue
      at.set(origin+dx,top+.4,z)
      const flash=1-fade(0,.24,age)
      lines.quad(at,at,1.47,3.4,1.13,.32,flash)
      p.copy(at);p.y+=age*.89
      billows.draw(p,1.8+age*3.4,seed+age,.035+.48*flash,.042+.16*flash,.059,.81*(1-fade(.21,.89,age)))
      for(let j=0;j<10;j++){
        const angle=j*2.4+seed,spread=4+hash(seed+j)*8
        const range=age*spread*(1-age*.52)
        a.set(at.x+cos(angle)*range,at.y+sin(angle)*range-4*age*age,z+.3)
        b.copy(a);b.lerp(at,.21)
        lines.quad(b,a,.064,4.4,1.36,.26,1-fade(.04,.36+hash(j+seed)*.25,age),.04)
      }
    }
    left.intensity=48+6*sin(t*3.6)+port*240
    right.intensity=43+5*cos(t*4.3)+starboard*252
    lines.finish()
    billows.end()
    explosions.end()
  }
}
