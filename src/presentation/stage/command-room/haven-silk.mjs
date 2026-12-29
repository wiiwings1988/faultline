// Extra loose panels on Hjai's existing belt and sleeve seams. Work in
// world space so turning the base cannot reverse the wind on the cloth.
import * as T from 'three'

const {sin,cos,PI}=Math
const {smoothstep}=T.MathUtils
const along=28
// Narrow raised piping is part of the surface, including its shadow.
const cross=[-1,-.93,-.84,-.78,-.61,-.4,-.2,0,.2,.4,.61,.78,.84,.93,1]

// These two panels hang in front of the hips. Use the front envelope of
// both posed legs, so a large gust cannot send the cloth through a thigh
// and leave it stuck on the far side. All projections are in figure space.
function legClearance(root,pos) {
  const links=[]
  for(const side of ['L','R']){
    const hip=root.getObjectByName(side+'_leg_01_bind_jnt')
    const knee=root.getObjectByName(side+'_leg_02_bind_jnt')
    const boot=root.getObjectByName(side==='L'?'bone_leg_left':'bone_leg_right')
    for(const [a,b,r0,r1] of [[hip,knee,7.9,7.1],[knee,boot,7.1,5.35]]){
      links.push({a,b,r0,r1,origin:new T.Vector3()})
    }
  }
  const point=new T.Vector3(),d=new T.Vector3()
  const clearance=new Float32Array(along+1)
  let unit
  return {
    sample(lateral,front){
      unit=.375*root.getWorldScale(d).y
      for(const link of links){
        link.a.getWorldPosition(link.origin)
        link.b.getWorldPosition(d).sub(link.origin)
        link.x=d.dot(lateral)
        link.y=d.y
        link.z=d.dot(front)
        link.span=Math.max(.001,link.x**2+link.y**2)
        link.depth=Math.sqrt(1+link.z**2/link.span)
      }
    },
    drape(start,lateral,front,length){
      const cols=cross.length
      clearance.fill(0)
      for(let j=1;j<=along;j++)for(let k=0;k<cols;k++){
        point.fromBufferAttribute(pos,start+j*cols+k)
        for(const link of links){
          d.subVectors(point,link.origin)
          const x=d.dot(lateral),y=d.y
          const f=T.MathUtils.clamp((x*link.x+y*link.y)/link.span,0,1)
          const r=T.MathUtils.lerp(link.r0,link.r1,f)*unit+.14
          const span=(x-link.x*f)**2+(y-link.y*f)**2
          if(span>(r+.38)**2)continue
          const depth=link.z*f+Math.sqrt(Math.max(0,r*r-span))*link.depth
          const push=(depth-d.dot(front))*(1-smoothstep(span,r*r,(r+.38)**2))
          clearance[j]=Math.max(clearance[j],push)
        }
      }
      // Carry local pressure into neighbouring folds, leaving the belt
      // pinned and the width and piping of each cross-section unchanged.
      const slope=length/along*.64
      for(let j=along-1;j>0;j--)clearance[j]=Math.max(clearance[j],clearance[j+1]-slope)
      for(let j=1;j<=along;j++){
        clearance[j]=Math.max(clearance[j],clearance[j-1]-slope)
        const offset=clearance[j]*smoothstep(j,0,3)
        if(offset<=0)continue
        for(let k=0;k<cols;k++){
          const i=start+j*cols+k
          point.fromBufferAttribute(pos,i).addScaledVector(front,offset)
          pos.setXYZ(i,point.x,point.y,point.z)
        }
      }
    },
  }
}

export function robePanels(scene,root,wind) {
  const panels=[],colors=[],indices=[]
  const cols=cross.length
  for(const side of [-1,1])for(const cuff of [false,true]){
    const prefix=side<0?'R_':'L_'
    const anchor=root.getObjectByName(prefix+(cuff?'lwr_arm_twist_01_bind_jnt':'skirt_A_01_bind_jnt'))
    const start=colors.length/3
    panels.push({anchor,cuff,side,length:cuff ? 3.35:8.85,phase:(side<0 ? .61:2.3)+(cuff?1.8:0)})
    const silk=new T.Color(cuff?0xc0d6ef:0x453397)
    const braid=new T.Color(0xe8b864)
    const line=new T.Color(cuff?0x53439b:0x9a8bc9)
    for(let j=0;j<=along;j++)for(let k=0;k<cols;k++){
      const u=Math.abs(cross[k]),f=j/along
      const gold=u>=.84 || j===along-2
      const pigment=gold ? braid : (u>.74 || j===along-4) ? line : silk
      const shade=(.6+.4*smoothstep(f,0,.23))*(.95+.12*cos(u*PI*3.3))
      colors.push(pigment.r*shade,pigment.g*shade,pigment.b*shade)
      if(k===cols-1||j===along)continue
      const a=start+j*cols+k
      indices.push(a,a+cols,a+1,a+1,a+cols,a+cols+1)
    }
  }
  const geometry=new T.BufferGeometry()
  const pos=new T.BufferAttribute(new Float32Array(colors.length),3).setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('position',pos)
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geometry.setIndex(indices)
  const robe=new T.Mesh(geometry,new T.MeshStandardMaterial({
    vertexColors:true,side:T.DoubleSide,roughness:.57,metalness:.085,
  }))
  robe.frustumCulled=false
  robe.castShadow=robe.receiveShadow=true
  scene.add(robe)

  const lateral=new T.Vector3(),front=new T.Vector3(),centre=new T.Vector3()
  const tangent=new T.Vector3(),across=new T.Vector3(),normal=new T.Vector3(),v=new T.Vector3()
  const q=new T.Quaternion()
  const legs=legClearance(root,pos)
  return t=>{
    root.getWorldQuaternion(q)
    lateral.set(1,0,0).applyQuaternion(q)
    front.set(0,0,1).applyQuaternion(q)
    legs.sample(lateral,front)
    const breeze=wind(t)
    let cursor=0
    for(const {anchor,side,cuff,length,phase} of panels){
      const start=cursor
      anchor.getWorldPosition(centre)
      if(cuff) centre.y-=.33
      else centre.addScaledVector(front,.56).addScaledVector(lateral,side*.085)
      const lee=smoothstep((lateral.x*breeze.x+lateral.z*breeze.z)*side,-.52,.52)
      // Send the free edge outside the skirt on the leeward hip. On the
      // other side let the silk pass in front of the leg before it sweeps left.
      for(let j=0;j<=along;j++){
        const f=j/along,time=t-(cuff ? .3:.58)*f
        const flow=wind(time)
        const wave=sin(3.8*time+phase-5*f)+.32*sin(7*time-9*f+phase)
        const drag=smoothstep(f,0,.68-.32*lee)
        const pressure=(cuff?1.05:1.24)*drag+.19
        tangent.copy(lateral).multiplyScalar(side*(cuff ? .06:.32)*(1-drag))
          .addScaledVector(front,(1-lee)*(cuff ? .09:.48)-lee*.31+.21*wave*drag)
        tangent.y=-1+drag*(.22*wave-.33*flow.x)
        tangent.x+=flow.x*pressure
        tangent.z+=flow.z*pressure
        tangent.normalize()
        if(j)centre.addScaledVector(tangent,length/along)
        if(!j)across.copy(lateral)
        // Parallel transport avoids flips when the edge becomes horizontal.
        across.addScaledVector(tangent,-across.dot(tangent)).normalize()
        normal.crossVectors(tangent,across)
        const twist=.36*wave*drag+side*(cuff ? .25:.56)*(1-f)
        const hem=smoothstep(f,.76,1)
        const width=(cuff ? .54:.94)*(.69+.31*smoothstep(f,0,.23))*(1-.75*hem)
        for(const u of cross){
          const fold=.105*sin(PI*2.2*u+wave*.65+2.5*f)*(.25+.75*drag)
          const piping=Math.abs(u)===.93 ? .025:0
          const x=u*width,z=(fold+piping)*(cuff ? .68:1)
          v.copy(centre).addScaledVector(across,x*cos(twist)-z*sin(twist))
            .addScaledVector(normal,x*sin(twist)+z*cos(twist))
            .addScaledVector(tangent,-hem*(cuff ? .31:.57)*u*u)
          pos.setXYZ(cursor++,v.x,v.y,v.z)
        }
      }
      if(!cuff)legs.drape(start,lateral,front,length)
    }
    pos.needsUpdate=true
    geometry.computeVertexNormals()
  }
}
