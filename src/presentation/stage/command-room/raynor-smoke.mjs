// PLACEHOLDER_SC2. All distances here are in the seated model's stage units.
// The mouth turns with the head, but released smoke stays in the room.
import * as T from 'three'

const {sin,cos,PI}=Math
const smooth=(a,b,x)=>T.MathUtils.smoothstep(x,a,b)
const envelope=(t,a,b,c,d)=>smooth(a,b,t)*(1-smooth(c,d,t))

export function puff(t){
  const phase=t%11.8
  return {
    draw:envelope(phase,.55,1.96,2.32,2.93),
    hold:envelope(phase,1,2.12,2.78,4.56),
  }
}

function glowMap(){
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=64
  const ctx=canvas.getContext('2d')
  const falloff=ctx.createRadialGradient(32,32,0,32,32,32)
  falloff.addColorStop(0,'white')
  falloff.addColorStop(.4,'#ffffff62')
  falloff.addColorStop(1,'#ffffff00')
  ctx.fillStyle=falloff
  ctx.fillRect(0,0,64,64)
  return new T.CanvasTexture(canvas)
}

// A continuous filament leaves the ember, stays narrow at the base, then
// folds and thins out. Keep the tip's path in room space, independent of FPS.
function incense(room){
  const rate=24,rows=160,width=7
  const geometry=new T.BufferGeometry()
  const attr=(name,size)=>{
    const a=new T.BufferAttribute(new Float32Array(rows*width*size),size)
    a.setUsage(T.DynamicDrawUsage)
    geometry.setAttribute(name,a)
    return a
  }
  const positions=attr('position',3),colors=attr('color',4),indices=[]
  for(let j=1;j<rows;j++)for(let i=1;i<width;i++){
    const k=j*width+i
    indices.push(k-width-1,k-width,k,k-width-1,k,k-1)
  }
  geometry.setIndex(indices)
  const veil=new T.Mesh(geometry,new T.MeshBasicMaterial({
    vertexColors:true,transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
  }))
  veil.frustumCulled=false
  veil.renderOrder=6
  room.add(veil)
  const path=Array.from({length:rows},()=>new T.Vector3())
  const now=new T.Vector3(),last=new T.Vector3(),across=new T.Vector3()
  let previous=-1,head=0
  return (t,camera,tip,draw)=>{
    room.worldToLocal(tip.getWorldPosition(now))
    const tick=Math.floor(t*rate)
    const gap=t-previous
    if(previous<0||gap<0||gap>.25||last.distanceToSquared(now)>1){
      // Returning to this race must not connect distant samples across the bay.
      for(const point of path)point.copy(now)
    }else if(gap>0){
      for(let n=Math.floor(previous*rate)+1;n<=tick;n++){
        head=(head+1)%rows
        path[head].lerpVectors(last,now,(n/rate-previous)/gap)
      }
    }
    last.copy(now)
    previous=t
    across.set(1,0,0).applyQuaternion(camera.quaternion)
    for(let j=0;j<rows;j++){
      const age=j===0?0:t-(tick-j+1)/rate
      const start=j===0?now:path[(head-j+1+rows)%rows]
      const u=age*rate/(rows-1)
      const curl=smooth(.6,4.5,age)
      const flow=age*1.86-t*.92
      const x=start.x-.105*age+curl*(.29*sin(flow)+.13*sin(2.19*flow+.38*t))
      const z=start.z+.062*age+curl*.23*cos(flow*.89)
      const y=start.y+.64*age+.12*curl*sin(flow*1.65)
      const radius=.094+.038*age+curl*(.16+.095*sin(flow*1.22))
      const density=(.55-.12*draw)*(1-smooth(.18,1,u))*(.94+.06*sin(flow))
      for(let i=0;i<width;i++){
        const a=i*2/(width-1)-1
        const k=j*width+i
        const dx=a*radius
        positions.setXYZ(k,x+dx*across.x,y+dx*across.y,z+dx*across.z)
        colors.setXYZW(k,.65,.73,.85,density*(1-a*a)**3)
      }
    }
    positions.needsUpdate=colors.needsUpdate=true
  }
}

export function cigarette(room,lip){
  const stick=new T.Group()
  lip.add(stick)
  // These bones inherit the GLB's authoring scale. Work in deck coordinates.
  const scale=lip.getWorldScale(new T.Vector3()).x
  stick.scale.setScalar(1/scale)
  stick.position.set(.095,.016,.062).divideScalar(scale)
  function section(start,end,radius,material){
    const part=new T.Mesh(new T.CylinderGeometry(radius,radius,end-start,12),material)
    part.rotation.x=PI/2
    part.position.z=(start+end)*.5
    stick.add(part)
    return part
  }
  const solid=color=>new T.MeshStandardMaterial({color,roughness:.92})
  section(-.05,.31,.079,solid(0xc0864c))
  section(.31,.345,.08,solid(0x855634))
  section(.345,1.31,.078,solid(0xf3e6cb))
  section(1.31,1.37,.078,solid(0x64382b))
  const ember=new T.MeshBasicMaterial({color:0xff6e21})
  const tip=section(1.37,1.49,.077,ember)
  section(1.49,1.545,.073,solid(0x827068))
  section(1.545,1.553,.049,ember)
  const haze=new T.Sprite(new T.SpriteMaterial({
    map:glowMap(),blending:T.AdditiveBlending,transparent:true,
    color:0xff5420,depthWrite:false,
  }))
  stick.add(haze)
  haze.position.z=1.445
  const heat=new T.PointLight(0xff5921,0,2.8,1.6)
  heat.position.z=1.48
  stick.add(heat)
  const trail=incense(room)
  return (t,camera,{draw,hold})=>{
    stick.rotation.set(-.087-.034*draw+.008*sin(1.4*t),-.54-.017*hold,0,'YXZ')
    const fire=.19+draw*(.78+.035*sin(t*26))+.016*sin(9*t)
    ember.color.setRGB(fire*5.6,fire*(.27+draw*.84),.022+draw*.11)
    heat.intensity=fire*1.14
    haze.material.opacity=.27+.52*fire
    haze.scale.setScalar(.56+fire*.96)
    trail(t,camera,tip,draw)
  }
}
