import * as T from 'three'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import {attribute,bumpMap,float,mix,positionWorld,smoothstep,texture,uniform,vec3,vec4} from 'three/tsl'
import {coastalWalkable,hasRelief} from '../../../domain/shared.ts'
import {saturate,seeded,smooth,wave} from './terrain/surface.ts'
import {envNoise21Tsl} from './tsl-material.mjs'

// Project the settled pose into the decal's local X,Z plane. All instances
// share this print and rotate it with the wreck, including detached parts.
function contacts({root,center},pixelsPerUnit){
  const points=[],p=new T.Vector3()
  root.updateMatrixWorld(true)
  root.traverse(mesh=>{
    if(!mesh.isMesh)return
    for(let i=0;i<mesh.geometry.attributes.position.count;i+=6){
      mesh.getVertexPosition(i,p).applyMatrix4(mesh.matrixWorld)
      if(p.y<=center.y)points.push([(p.x-center.x)*pixelsPerUnit,(p.z-center.z)*pixelsPerUnit])
    }
  })
  return points
}

// Local -Z is the approach. Two broken furrows deepen towards the belly,
// each with a narrow strip of displaced earth on its outside edge.
function skid(ctx,rand){
  const drift=(rand()-.5)*9
  for(const side of [-1,1]){
    const start=9+rand()*8
    for(let z=start;z<60;z++){
      const t=(z-start)/(60-start),width=(1.4+3*t)*(.72+rand()*.55)
      const x=64+side*(8+2*t)+drift*(1-t)**2+rand()-.5
      const pressure=smooth(0,.29,t)*(.4+.6*wave(17+side,z/4))
      ctx.fillStyle='rgba(42,24,15,'+pressure*.54+')'
      ctx.fillRect(x-width*1.7,z,3.4*width,2)
      ctx.fillStyle='rgba(12,8,7,'+pressure+')'
      ctx.fillRect(x-width*.65,z,1.3*width,2)
      ctx.fillStyle='rgba(137,91,53,'+pressure*.74+')'
      ctx.fillRect(x+side*width,z,1+rand()*1.6,1.5)
      if(rand()<.48)ctx.fillRect(x+side*(width+rand()*7),z,1+rand(),1+rand()*2)
    }
  }
}

function scorch(points,rand,burned,crash){
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=128
  const ctx=canvas.getContext('2d')
  if(crash)skid(ctx,rand)
  for(const [u,v] of points){
    const x=64+u,z=64+v,r=3+rand()*(burned?19:11)
    const dye=ctx.createRadialGradient(x,z,0,x,z,r)
    dye.addColorStop(0,'rgba(15,10,8,.32)')
    dye.addColorStop(1,'rgba(20,14,11,0)')
    ctx.fillStyle=dye
    ctx.fillRect(x-r,z-r,2*r,2*r)
  }
  const pixels=ctx.getImageData(0,0,128,128),data=pixels.data
  for(let z=0;z<128;z++)for(let x=0;x<128;x++){
    const i=(z*128+x)*4+3
    if(!data[i])continue
    const flakes=wave(23,x/8,z/9)*.62+wave(73,x/2,z/2)*.23+rand()*.15
    const a=data[i]/255
    data[i]=255*saturate(a*(.44+.92*flakes)-.26*(1-a))*smooth(0,7,Math.min(x,z,127-x,127-z))
  }
  ctx.putImageData(pixels,0,0)
  const tex=new T.CanvasTexture(canvas)
  tex.colorSpace=T.SRGBColorSpace
  return tex
}

// Fit the long axis to the lower hull, with the dense end at the impact.
// Distances are texels in a 192-square field spanning two body diagonals.
function fluid(points,rand,group){
  const infantry=group==='W05'
  const n=192,h=n/2,field=new Float32Array(n*n)
  function dab(x,z,rx,rz,angle,strength){
    const c=Math.cos(angle),s=Math.sin(angle),r=Math.max(rx,rz)
    x+=h;z+=h
    for(let j=Math.max(0,Math.floor(z-r));j<=Math.min(n-1,z+r);j++){
      for(let i=Math.max(0,Math.floor(x-r));i<=Math.min(n-1,x+r);i++){
        const a=((i-x)*c+(j-z)*s)/rx,b=((j-z)*c-(i-x)*s)/rz
        const d=1-a*a-b*b
        if(d>0)field[j*n+i]+=d*strength
      }
    }
  }
  let x=0,z=0,xx=0,xz=0,zz=0
  for(const [u,v] of points){
    x+=u;z+=v;xx+=u*u;xz+=u*v;zz+=v*v
    dab(u,v,infantry?4:7,infantry?4:7,0,infantry?.055:.11)
  }
  const contact=field.slice()
  const count=Math.max(1,points.length)
  x/=count;z/=count
  let angle=.5*Math.atan2(2*(xz-count*x*z),xx-zz-count*(x*x-z*z))
  if(x*Math.cos(angle)+z*Math.sin(angle)<0)angle+=Math.PI
  const c=Math.cos(angle),s=Math.sin(angle)
  function spill(a,b,rx,rz,tilt,strength){
    dab(a*c-b*s,a*s+b*c,rx,rz,angle+tilt,strength)
  }
  if(infantry){
    // A small, one-sided leak under the armour. Leave the dropped weapon dry.
    const side=rand()<.5?-1:1
    dab(x-s*14*side,z+c*14*side,23,15,angle,1.5)
    for(let i=0;i<9;i++)spill(rand()*33-15,side*(8+rand()*19),7+rand()*9,3+rand()*6,rand()-.5,.83)
    for(let i=0;i<3;i++)spill(-25,side*(10+i*3),13+rand()*9,1.3,.08,.63)
  }else{
    // A ruptured core, smaller pools at broken joints and scraped parallel trails.
    dab(x*.72,z*.72,33,22,angle,1.65)
    for(let i=0;i<21;i++){
      const [u,v]=points[Math.floor(rand()*points.length)]??[0,0]
      dab(u*.88+rand()*24-12,v*.88+rand()*28-14,7+rand()*13,4+rand()*10,angle+rand()*2,.78)
    }
    for(let i=-3;i<=3;i++){
      const half=19+rand()*18
      spill(-44+rand()*9,i*2.9,half,.7+rand()*1.7,.035+rand()*.09,.45+rand()*.54)
    }
  }
  // Keep the depth of the pool separate from new spatter. A small drop
  // can have a high rounded surface without turning as dark as the pool.
  const pool=group==='W02'?field.slice():null
  // Narrow jets break into elongated droplets and a fine, uneven spray.
  for(let i=0;i<(infantry?4:18);i++){
    const a=rand()*Math.PI*2,dx=Math.cos(a),dz=Math.sin(a)
    const reach=infantry?31+rand()*24:39+rand()*44
    if(!infantry&&i%4===0)dab(dx*reach*.52,dz*reach*.52,reach*.37,.6+rand()*1.2,a,.88)
    for(let j=0;j<(infantry?4:8);j++){
      const r=reach*(.54+.53*rand()),side=(rand()-.5)*24
      const w=.66+rand()**4*1.96
      dab(dx*r-dz*side,dz*r+dx*side,w*(1+rand()*.86),w,a,1.4)
    }
  }
  // R is relief, G is pooled depth, B is the wet lip and A is coverage.
  const pixels=new Uint8Array(n*n*4)
  function sample(data,base,a,b){
    return (data[base]*(1-a)+data[base+1]*a)*(1-b)+
      (data[base+n]*(1-a)+data[base+n+1]*a)*b
  }
  for(let j=0;j<n;j++)for(let i=0;i<n;i++){
    const grit=wave(41,i*.34,j*.34)-.5
    const u=i+8*(wave(19,i/14,j/14)-.5)+grit*2
    const v=j+8*(wave(29,i/14,j/14)-.5)+grit*2
    if(u<0||u>=n-1||v<0||v>=n-1)continue
    const base=Math.floor(v)*n+Math.floor(u),a=u%1,b=v%1
    const volume=sample(field,base,a,b)
    if(!volume)continue
    const vein=wave(89,i/6,j/7)-.5
    const d=volume*(1+vein*.55+grit*.52+rand()*.18)
    const rim=smooth(.22,.46,d)*(1-smooth(.46,.77,d))
    const k=((n-1-j)*n+i)*4
    pixels[k]=255*saturate(smooth(.15,.79,d)*.76+.18*rim+.13*grit+.09*vein)
    const depth=pool?d*smooth(0,.58,sample(pool,base,a,b)):d
    pixels[k+1]=255*saturate(.19+.62*smooth(.22,1.64,depth)+.38*vein+.21*grit+
      .32*smooth(0,.42,contact[j*n+i]))
    pixels[k+2]=255*rim
    pixels[k+3]=255*smooth(0,8,Math.min(i,j,n-1-i,n-1-j))*(.35*smooth(.01,.23,d)+.65*smooth(.17,.43,d))
  }
  const tex=new T.DataTexture(pixels,n,n)
  tex.minFilter=T.LinearMipmapLinearFilter
  tex.magFilter=T.LinearFilter
  tex.generateMipmaps=true
  tex.needsUpdate=true
  return tex
}

export function imprint(template,group,wet,snow){
  const {size}=template,blue=group==='W03',infantry=group==='W05',crash=group==='W06'
  const ichor=group==='W02',liquid=blue||ichor||infantry
  const width=liquid||crash?2*Math.hypot(size.x,size.z):Math.max(size.x,size.z)*1.7
  const points=contacts(template,(liquid?192:128)/width),rand=seeded(Math.round(width*91))
  const map=liquid?fluid(points,rand,group):scorch(points,rand,group==='W01'||crash,crash)
  const ink=texture(map)
  const material=new MeshStandardNodeMaterial({transparent:true,depthWrite:false,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2})
  const burial=uniform(0).onObjectUpdate(({object},u)=>{u.value=object.userData.burial??0})
  const bed=attribute('imprintGround','vec2')
  const rough=envNoise21Tsl(positionWorld.xz.mul(.23))
  const frost=smoothstep(rough.mul(.38),rough.mul(.38).add(.51),snow)
  const exposure=burial.oneMinus().mul(bed.x).mul(frost.oneMinus()).mul(float(1).sub(bed.y.mul(.09)))
  if(liquid){
    let body,rim
    if(ichor){
      // Linear reflectance. The cool dark body stands apart from grass.
      // Thin films run yellow-green, with specular highlights from the stage only.
      const film=mix(vec3(.22,.34,.025),vec3(.006,.072,.026),smoothstep(.12,.49,ink.g))
      body=mix(film,vec3(.001,.009,.004),smoothstep(.42,.8,ink.g))
      rim=vec3(.18,.24,.018)
    }else{
      const deep=blue?vec3(.001,.015,.093):vec3(.032,.0003,.0016)
      const thin=blue?vec3(.005,.159,.43):vec3(.226,.002,.006)
      body=mix(thin,deep,ink.g)
      rim=blue?vec3(.036,.23,.48):vec3(.136,.008,.005)
    }
    const dye=body.mul(rough.mul(.73).add(.57)).mul(infantry?.58:1)
    const lip=ink.b.mul(smoothstep(.39,.9,rough)).mul(rim)
    const soak=smoothstep(.02,.38,ink.a).mul(float(1).sub(smoothstep(.86,1,ink.g).mul(.48)))
    const color=dye.add(lip).mul(soak)
    material.envMapIntensity=ichor?.46:.32
    material.colorNode=vec4(color,ink.a)
    material.normalNode=bumpMap(ink.r,float(ichor?1.72:1.38))
    material.roughnessNode=ichor
      ?mix(float(.48),float(.135),smoothstep(.13,.8,ink.r)).sub(wet.mul(.055))
      :mix(float(.61),float(infantry?.28:.1),ink.r).sub(wet.mul(.09))
    material.opacityNode=exposure.mul(float(.99).sub(wet.mul(.11)))
    if(blue)material.emissiveNode=color.mul(.22)
  }else{
    material.colorNode=ink
    material.roughnessNode=float(.96).sub(wet.mul(.25))
    material.opacityNode=exposure.mul(crash?.81:group==='W01'?.63:.53)
  }
  return {material,width,map,liquid,crash}
}

// Fit the stamp to the permanent terrain, never to the transient top of
// a snow track. Fade the outlying spray at a drop, shore or raised ledge.
export function groundPrint(mark,order,env,site,scale=1){
  const {width,material}=mark,segments=site?14:1
  const g=new T.PlaneGeometry(width,width,segments,segments).rotateX(-Math.PI/2)
  const p=g.attributes.position,bed=new Float32Array(2*p.count)
  const relief=site&&hasRelief(env.map),snowBed=env?.themes?.active?.snowBed
  const c=Math.cos(site?.yaw??0)*scale,s=Math.sin(site?.yaw??0)*scale
  for(let i=0;i<p.count;i++){
    bed[i*2]=1
    if(!site)continue
    const x=site.x+c*p.getX(i)+s*p.getZ(i),z=site.z-s*p.getX(i)+c*p.getZ(i)
    const dy=relief?env.surfaceHeightAt(x,z)-site.y:0
    p.setY(i,(dy+.23)/scale)
    bed[i*2]=env.map==='coastal'&&!coastalWalkable({x,y:z})?0:1-smooth(1,6,Math.abs(dy))
    bed[i*2+1]=snowBed?.(x,z)?1:0
  }
  g.setAttribute('imprintGround',new T.BufferAttribute(bed,2))
  if(relief)g.computeVertexNormals()
  const mesh=new T.Mesh(g,material)
  mesh.name=mark.liquid?'aftermath.spill':'aftermath.scorch'
  mesh.receiveShadow=true
  mesh.renderOrder=order.GROUND_DECAL
  return mesh
}
