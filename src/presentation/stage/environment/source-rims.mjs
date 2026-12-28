import * as T from 'three'
import {MeshStandardNodeMaterial} from 'three/webgpu'
import {
  Fn,abs,attribute,cameraViewMatrix,clamp,dot,float,fract,mix,normalize,normalWorld,normalWorldGeometry,
  output,positionWorld,smoothstep,transformNormalByInverseViewMatrix,transformNormalByViewMatrix,vec3,vec4,
} from 'three/tsl'
import {STAGE_LIGHT_UNIFORMS,asTextureNode,asUniformNode,captureEnvShadowMask} from './tsl-material.mjs'

// One mesh per visible sector. The survey and its collision surface stay
// authoritative. Rock cuts only dress blocked faces, never the ramp itself.
const span=512,step=16
// Map the seven shoulder samples to the six outer crown samples once.
// Rotation preserves their angular jitter without another trig pair per vertex.
const crownTurns=Array.from({length:7},(_,i)=>{
  const delta=(i-3.5)*Math.PI/21
  return {cos:Math.cos(delta),sin:Math.sin(delta)}
})
const tones=[
  [.34,.235,.16],null,null,[.235,.178,.156],[.215,.191,.162],
  [.405,.289,.189],[.293,.341,.383],[.261,.212,.29],
]
function rind(uniforms){
  const mat=new MeshStandardNodeMaterial({roughness:.84})
  mat.name='source.broken-stone'
  if(!uniforms?.noiseMap){mat.vertexColors=true;return mat}
  const noise=asTextureNode(uniforms.noiseMap)
  const wet=asUniformNode(uniforms.terrainWet),snow=asUniformNode(uniforms.coastalSnow)
  // One bedding field across the outcrop, with a second, finer sample
  // cutting through the bed. Both are also used by the wet coat and relief.
  const p=positionWorld,n=normalWorldGeometry
  const uv=p.xz.add(p.y.mul(.79)).add(p.zx.mul(.26))
  const grain=noise.sample(uv.mul(.41/256)).level(0).r
  const vein=noise.sample(p.xz.mul(.034).add(p.y.mul(.095)).div(256)).level(0).r
  const dip=p.y.mul(.085).add(p.x.mul(.008)).sub(p.z.mul(.006))
  const seam=abs(fract(dip.add(vein.mul(.47)).add(grain.mul(.075))).sub(.5))
  const wall=smoothstep(.24,.85,n.y).oneMinus()
  const cut=smoothstep(.022,.135,seam).oneMinus().mul(wall).mul(smoothstep(.15,.64,vein))
  // The crown holds a film and the leeward wall dries in streaks.
  const bead=smoothstep(.265,.73,grain.mul(.62).add(vein.mul(.38)))
  const coat=wet.mul(bead.mul(.75).add(.25)).mul(smoothstep(-.26,.82,n.y).mul(.62).add(.38))
  const frost=snow.mul(smoothstep(.35,.94,n.y)).mul(grain.mul(.33).add(.65))
  mat.colorNode=Fn(()=>{
    const value=grain.mul(.56).add(.45).add(vein.mul(.39)).sub(cut.mul(.34))
    const albedo=attribute('color','vec3').mul(value)
    return mix(albedo.mul(float(1).sub(coat.mul(.35))),vec3(.71,.8,.88),frost)
  })()
  mat.normalNode=Fn(()=>{
    const relief=vec3(grain.sub(.5).mul(.245),vein.sub(.5).mul(.18).sub(cut.mul(.21)),vein.sub(grain).mul(.16))
    const normal=normalize(n.add(relief.mul(frost.oneMinus())))
    return transformNormalByViewMatrix(normal,cameraViewMatrix)
  })()
  const shadow=captureEnvShadowMask(mat)
  mat.roughnessNode=mix(float(.84),float(.235),smoothstep(.09,.81,coat).mul(frost.oneMinus()))
  mat.outputNode=Fn(()=>{
    const {sunDir,sunColor,sunIntensity,rimDir,rimColor,rimIntensity}=STAGE_LIGHT_UNIFORMS
    const eye=transformNormalByInverseViewMatrix(vec3(0,0,1),cameraViewMatrix)
    const face=normalWorld
    const facing=clamp(dot(eye,face),0,1)
    const reflectedY=facing.mul(face.y).mul(2).sub(eye.y)
    const horizon=smoothstep(-.22,.16,reflectedY).mul(smoothstep(.17,.53,reflectedY).oneMinus())
    const crest=smoothstep(.925,.999,dot(face,normalize(rimDir.add(eye))))
    const key=smoothstep(.936,.999,dot(face,normalize(sunDir.add(eye))))
    const accent=rimColor.mul(rimIntensity).mul(crest.mul(crest)).mul(.138)
      .add(sunColor.mul(sunIntensity).mul(key.mul(key)).mul(shadow).mul(.082))
    const reach=smoothstep(.055,.19,attribute('color','vec3').r).mul(frost.oneMinus())
    const sky=vec3(.45,.71,.95).mul(horizon.mul(.078).add(facing.oneMinus().mul(.037)))
      .mul(smoothstep(.01,.52,face.y)).mul(shadow.mul(.58).add(.42))
    const reflected=accent.mul(coat.add(.092)).add(sky.mul(coat)).mul(grain.mul(.92).add(.37)).mul(cut.mul(.67).oneMinus())
    return vec4(output.rgb.add(reflected.mul(reach)),output.a)
  })()
  return mat
}

// The contact mask and visible geometry must follow exactly the same
// side of the scarp, including inside corners and rectangular map edges.
function cutAt(x,z,w,h,at){
  const a=at(x,z),b=at(x+step,z),c=at(x,z+step),d=at(x+step,z+step)
  const low=Math.min(a,b,c,d),high=Math.max(a,b,c,d),drop=high-low
  if(drop<22)return null
  const dx=a+c-b-d,dz=a+b-c-d,len=Math.hypot(dx,dz)
  if(len<18)return null
  // The lip follows neighbouring slope directions through a grid corner.
  // Never sample beyond the fitted region or move any survey vertices.
  const cx=x+8,cz=z+8
  const ax=dx+.61*(at(Math.max(0,cx-24),cz)-at(Math.min(w*step,cx+24),cz))
  const az=dz+.61*(at(cx,Math.max(0,cz-24))-at(cx,Math.min(h*step,cz+24)))
  const length=Math.hypot(ax,az)
  const nx=length>1?ax/length:dx/len,nz=length>1?az/length:dz/len
  const mass=.5+.5*Math.sin(x*.042+z*.029+Math.sin(x*.015-z*.017)*2)
  return {low,high,drop,nx,nz,cx,cz,mass}
}

function quarry(layout,region,left,top,guards){
  const pos=[],normal=[],color=[],indices=[],tone=tones[layout.era]
  const w=layout.width*4,h=layout.height*4,at=region.heightAt
  const water=region.fieldAt(0,0).water
  let seed=1
  const roll=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  function vertex(x,y,z,t,dye,sx,sy,sz){
    pos.push(x,y,z)
    color.push(t*dye[0],t*dye[1],t*dye[2])
    const inv=1/Math.sqrt(sx*sx+sy*sy+sz*sz)
    normal.push(sx*inv,sy*inv,sz*inv)
  }

  // Keep 21 vertices per large stone. The old fan started at a rim corner
  // and exposed long triangular planes. Reuse that vertex for a weathered
  // high point and let the remaining six trace the crown. Interpolate
  // normals through each shoulder but keep separate beds discontinuous.
  function flake(x,z,nx,nz,r,d,lo,hi,shade,cap,small=false){
    const drift=roll()-.5,shift=drift*r*.48,height=hi-lo
    const shear=(roll()-.5)*.58,tx=nz+nx*shear,tz=-nx+nz*shear
    const n=small?5:7,start=pos.length/3,rows=small?2:3
    const along=.087*nz+.055*nx,across=.087*nx-.055*nz
    const lift=Math.min(height*.20,r*.34,d*.44)
    const tiltA=along*lift*6/r,tiltB=across*lift*6/d
    const upX=nx*tiltB+nz*(tiltA-shear*tiltB),upZ=nz*tiltB-nx*(tiltA-shear*tiltB)
    const tilt=drift*.32
    for(let i=0;i<n;i++){
      const phase=(roll()-.5)*.32+tilt,theta=(i+phase)*2*Math.PI/n
      const ca=Math.cos(theta),sa=Math.sin(theta)
      const spread=.92+roll()*.17,bevel=.63+roll()*.22
      const value=shade*(.86+roll()*.24)
      const a=ca*r*spread,b=-sa*d*spread
      const dx=a*tx+b*nx,dz=a*tz+b*nz
      // Gradient of the sheared elliptical section. A little local relief
      // follows the windward planes without rounding the whole cliff.
      const tangent=ca*d+sa*r*shear,face=-sa*r
      const inv=1/Math.sqrt(tangent*tangent+face*face)
      const rx=(nz*tangent+nx*face)*inv,rz=(-nx*tangent+nz*face)*inv
      const lip=a*tiltA+b*tiltB
      vertex(x+dx*1.09,lo-lift*roll(),z+dz*1.09,.36*value,tone,rx,.12,rz)
      if(small){
        vertex(x+dx*bevel+tx*shift,hi+lip*bevel-lift*.6*roll(),z+dz*bevel+tz*shift,
          value*1.08,cap,rx*.48-upX,1,rz*.48-upZ)
        continue
      }
      const notch=roll()
      vertex(x+dx+tx*shift,hi+lip-height*(.24+.15*notch),z+dz+tz*shift,
        value,tone,rx,.3+.16*notch,rz)
      const loss=roll()
      if(!i){
        vertex(x+shift*tx,hi+lift*.12,z+shift*tz,shade*1.09,cap,-upX,1,-upZ)
        continue
      }
      const turn=crownTurns[i]
      const u=(ca*turn.cos-sa*turn.sin)*r*bevel,v=-(sa*turn.cos+ca*turn.sin)*d*bevel
      vertex(x+u*tx+v*nx+tx*shift,hi+u*tiltA+v*tiltB-lift*(.22+.38*loss),z+u*tz+v*nz+tz*shift,
        value*1.12,cap,.42*rx-upX,1,.42*rz-upZ)
    }
    for(let i=0;i<n;i++){
      const a=start+i*rows,b=start+(i+1)%n*rows
      indices.push(a,b,b+1,a,b+1,a+1)
      if(small){
        if(i>0&&i<n-1)indices.push(start+1,a+1,b+1)
        continue
      }
      // Slot zero owns the summit. The closing edge joins crown 6
      // to crown 1 across the extra shoulder, without an overlapping cap.
      const top=a+2,next=i===n-1?start+5:b+2
      if(i===0)indices.push(a+1,b+1,next)
      else{
        indices.push(a+1,b+1,top,top,b+1,next,top,next,start+2)
      }
    }
  }
  const endX=Math.min(w,(left+span)/step),endZ=Math.min(h,(top+span)/step)
  for(let j=top/step;j<endZ;j++)for(let i=left/step;i<endX;i++){
    const k=j*w+i
    if(layout.walk[k]||guards[k])continue
    const x=i*step,z=j*step
    const profile=cutAt(x,z,w,h,at)
    if(!profile)continue
    const {low,high,drop,nx,nz,mass}=profile,shore=low<=water+3
    seed=Math.imul(i+52,73856093)^Math.imul(j+19,19349663)
    const offset=(roll()-.5)*10,ox=x+8+nz*offset,oz=z+8-nx*offset
    const reach=shore?6+roll()*13:3+mass*5
    const width=12+roll()*17+mass*9
    const moss=layout.era===4&&roll()<.32?[.132,.14,.067]:tone
    const shade=.65+roll()*.49
    // Stagger the vertical joints, some faces expose a single monolith.
    const count=shore?1:2+Math.floor(roll()*2.4)
    const pitch=Math.sin(x*.022-z*.016)*.093
    let bottom=low-5
    for(let m=0;m<count;m++){
      const last=m===count-1,t=last?1:(m+.92+roll()*.16)/count+pitch
      const crest=last?high+mass*roll()*12:low+t*drop
      const f=reach*(1-t)-5*t
      flake(ox+nx*f,oz+nz*f,nx,nz,width*(.65+roll()*.71),reach+6+roll()*5,
        bottom,crest,shade*(.7+roll()*.45),last?moss:tone)
      bottom=crest-4
    }
    // Long, oblique outcrops run across the smaller joints. Let the
    // moisture line snake in and out under the face instead of laying
    // a regular row of identical stones on top of every dry cell.
    if(!shore&&roll()<.64){
      const rise=drop*(.14+mass*.43+roll()*.16)
      flake(ox+nx*6,oz+nz*6,nx,nz,width*1.13,6+mass*7,low-3,low+rise,shade*.77,tone)
    }
    if(roll()<.7){
      const cut=high-3-roll()*7
      flake(ox-nx*8,oz-nz*8,nx,nz,width*1.16,10+roll()*8,cut-8,high+roll()*6,shade*.83,moss)
    }
    // Low broken shale sinks through the waterline or into the toe.
    const chips=Math.floor(roll()*4)+2
    for(let m=0;m<chips;m++){
      let size=1.3+roll()**2*(shore?12:8)
      const s=(roll()-.5)*35
      const dist=shore?9+roll()*24:9+roll()*16
      const px=ox+nx*dist+nz*s,pz=oz+nz*dist-nx*s
      const cell=Math.floor(pz/step)*w+Math.floor(px/step)
      if(guards[cell]||px<0||pz<0||px>=w*step||pz>=h*step)continue
      const floor=at(px,pz)
      if(floor>low+6)continue
      if(layout.walk[cell])size=Math.min(size,3.7)
      flake(px,pz,nx,nz,size*1.37,size,floor-3,floor+size*(.36+roll()*.63),shade*.84,tone,true)
    }
  }
  if(!pos.length)return null
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('color',new T.Float32BufferAttribute(color,3))
  g.setIndex(indices)
  g.setAttribute('normal',new T.Float32BufferAttribute(normal,3))
  g.computeBoundingSphere()
  return g
}

export class SourceRims {
  cache=new Map()
  constructor(root,layout,region,uniforms,items=[]){
    this.layout=layout
    this.region=region
    this.root=root
    if(!tones[layout.era]||!layout.elevation)return
    this.material=rind(uniforms)
    const w=layout.width*4,h=layout.height*4
    this.guards=new Uint8Array(w*h)
    const fitted=new Map(items.filter(i=>i.wall?.mount||(i.id==='D24-02'&&i.crossing))
      .map(i=>[i.x+','+i.z+','+i.id,i]))
    for(const a of layout.anchors){
      const panel=fitted.get(a.x+','+a.z+','+a.id)
      if(panel?.id==='D24-02'){
        // The stair brush includes a wide skirt of perfectly solid cliff.
        // Reserve the surveyed, rotated pass plus both broken shoulders.
        // Keep real ramps clear even where their landing spans the brush.
        const c=Math.cos(panel.yaw),s=Math.sin(panel.yaw)
        const halfWidth=panel.width*.535+Math.min(45,panel.width*.31)*.60+24
        const halfLength=panel.length*.5+34
        const centerX=a.x+c*panel.u+s*panel.v,centerZ=a.z-s*panel.u+c*panel.v
        const reach=Math.hypot(halfWidth,halfLength)
        const left=Math.max(0,Math.floor((centerX-reach)/step)),right=Math.min(w,Math.ceil((centerX+reach)/step))
        const top=Math.max(0,Math.floor((centerZ-reach)/step)),bottom=Math.min(h,Math.ceil((centerZ+reach)/step))
        for(let j=top;j<bottom;j++)for(let i=left;i<right;i++){
          const x=(i+.5)*step,z=(j+.5)*step,dx=x-centerX,dz=z-centerZ
          if((Math.abs(c*dx-s*dz)<=halfWidth&&Math.abs(s*dx+c*dz)<=halfLength)||
             region.fieldAt(x,z).ramp)this.guards[j*w+i]=1
        }
        continue
      }
      if(panel){
        // The brush includes terrain on both sides of the wall. Reserve
        // the actual mounted frame and its recess, not the entire brush.
        const {width,v,mount}=panel.wall,s=Math.sin(panel.yaw),c=Math.cos(panel.yaw)
        for(let dz=-36;dz<=28;dz+=4)for(let dx=-width/2-14;dx<=width/2+14;dx+=4){
          const i=Math.floor((a.x+c*(mount.u+dx)+s*(v+dz))/step)
          const j=Math.floor((a.z-s*(mount.u+dx)+c*(v+dz))/step)
          if(i>=0&&j>=0&&i<w&&j<h)this.guards[j*w+i]=1
        }
        continue
      }
      const x0=Math.max(0,Math.floor(a.x/step-a.w*2)),x1=Math.min(w,Math.ceil(a.x/step+a.w*2))
      const z0=Math.max(0,Math.floor(a.z/step-a.h*2)),z1=Math.min(h,Math.ceil(a.z/step+a.h*2))
      for(let j=z0;j<z1;j++)this.guards.fill(1,j*w+x0,j*w+x1)
    }
  }
  drop(key,mesh){
    if(mesh){mesh.removeFromParent();mesh.geometry.dispose()}
    this.cache.delete(key)
  }
  // Project a continuous strip down the low side of each dressed scarp.
  // Use the fitted lattice, not the camera's temporary quarry meshes. Only
  // the fixed-prop channel is touched; existing equipment soles win by max.
  async shadeFeet(data,width,height,pitch,yieldFrame,shouldYield){
    const {layout,region,guards}=this
    const w=layout.width*4,h=layout.height*4,at=region.heightAt
    const water=region.fieldAt(0,0).water
    // Cache the survey flags only for cells reached by a shadow. Ramps
    // remain walkable so the walk mask alone cannot identify them.
    const receivers=new Uint8Array(w*h)
    const smooth=T.MathUtils.smoothstep
    function receives(col,row){
      if(col<0||row<0||col>=w||row>=h)return false
      const cell=row*w+col
      if(!receivers[cell]){
        const q=region.fieldAt(col*step+8,row*step+8)
        receivers[cell]=layout.water?.[cell]||q.flooded||q.ramp?1:2
      }
      return receivers[cell]===2
    }
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){
      if((i&63)===0&&shouldYield?.())await yieldFrame()
      const k=j*w+i
      if(layout.walk[k]||guards[k]||layout.water?.[k])continue
      const x=i*step,z=j*step
      const profile=cutAt(x,z,w,h,at)
      if(!profile||profile.low<=water+3)continue
      const {low,drop:rise,nx,nz,cx,cz,mass}=profile
      const occlusion=smooth(rise,18,76)
      const toe=10+mass*6,reach=toe+19+occlusion*21
      const extent=27+mass*7,strength=(86+occlusion*100)*(.89+.11*mass)
      const l=Math.max(0,Math.floor((cx+Math.min(0,nx*reach)-Math.abs(nz)*extent)/pitch))
      const r=Math.min(width-1,Math.floor((cx+Math.max(0,nx*reach)+Math.abs(nz)*extent)/pitch))
      const t=Math.max(0,Math.floor((cz+Math.min(0,nz*reach)-Math.abs(nx)*extent)/pitch))
      const btm=Math.min(height-1,Math.floor((cz+Math.max(0,nz*reach)+Math.abs(nx)*extent)/pitch))
      for(let v=t;v<=btm;v++)for(let u=l;u<=r;u++){
        const px=(u+.5)*pitch,pz=(v+.5)*pitch
        const across=(px-cx)*nx+(pz-cz)*nz
        if(across<0||across>=reach)continue
        const along=Math.abs((px-cx)*nz-(pz-cz)*nx)
        if(along>=extent)continue
        const index=2*(v*width+u)
        const shade=strength*smooth(across,0,8)*(1-smooth(across,toe,reach))*(1-smooth(along,9,extent))
        if(shade<=data[index])continue
        const col=Math.floor(px/step),row=Math.floor(pz/step)
        if(!receives(col,row))continue
        // Drop out before reaching a higher bench or a second, lower
        // terrace. The height gate also feathers the base of irregular cuts.
        const y=at(px,pz),gap=Math.abs(y-low)
        if(gap>=12||y<=water+3)continue
        let value=shade*(1-smooth(gap,2,12))
        // Keep the linear filter footprint away from ramp and water cells.
        const sx=px-col*step-8,sz=pz-row*step-8
        if(Math.abs(sx)>1&&!receives(col+Math.sign(sx),row))value*=smooth(8-Math.abs(sx),pitch*.5,7)
        if(Math.abs(sz)>1&&!receives(col,row+Math.sign(sz)))value*=smooth(8-Math.abs(sz),pitch*.5,7)
        if(value>data[index])data[index]=Math.round(value)
      }
    }
  }
  async prepare(bounds,yieldFrame,shouldYield){
    // Only invoked on a detached style. The current window may move
    // while compilation is pending, so update() still checks its bounds.
    if(!bounds)return
    for(const _ of this.sectors(bounds,1))if(shouldYield())await yieldFrame()
  }
  update(bounds,factor){
    for(const _ of this.sectors(bounds,factor)){ /* visible camera update */ }
  }
  *sectors({x,y,w,h},factor){

    if(!this.material)return
    const from=v=>Math.max(0,Math.floor(v/span)*span)
    const right=Math.min(x+w+60,this.layout.width*64),end=Math.min(y+h+245,this.layout.height*64)
    const stamp=factor<.35?'off':[from(x-60),from(y-95),Math.ceil(right/span),Math.ceil(end/span)].join(',')
    if(stamp===this.stamp)return
    for(const mesh of this.cache.values())if(mesh)mesh.visible=false
    if(factor<.35){this.stamp=stamp;return}
    for(let z=from(y-95);z<end;z+=span)for(let u=from(x-60);u<right;u+=span){
      const key=z+','+u
      let mesh=this.cache.get(key)
      if(mesh===undefined){
        const g=quarry(this.layout,this.region,u,z,this.guards)
        mesh=g&&new T.Mesh(g,this.material)
        if(mesh){
          mesh.name='source.rim'
          mesh.castShadow=mesh.receiveShadow=true
          this.root.add(mesh)
        }
      }else this.cache.delete(key)
      this.cache.set(key,mesh)
      if(mesh)mesh.visible=true
      yield
    }
    this.stamp=stamp
    for(const [k,m] of this.cache){
      if(this.cache.size<=24||m?.visible)break
      this.drop(k,m)
    }
  }
  reset(){
    for(const [k,m] of this.cache)this.drop(k,m)
    this.stamp=null
  }
  dispose(){this.reset();this.material?.dispose()}
}
