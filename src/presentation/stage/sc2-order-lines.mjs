// PLACEHOLDER_SC2. One shared WayPointLine strip batch per mobility class.
// Moving ends follow interpolated render poses. Static tails reuse their fit.
import * as T from 'three'
import {SC2_SCALE} from '../../units/sc2-terran.ts'
import {applyTacticalGroundDepthBias} from './selection-rings.mjs'

function buffer(rows) {
  const g=new T.BufferGeometry()
  for (const [name,n] of [['position',3],['uv',2],['color',4]]) {
    g.setAttribute(name,new T.BufferAttribute(new Float32Array(rows*2*n),n).setUsage(T.DynamicDrawUsage))
  }
  const Index=rows*2>65535 ? Uint32Array : Uint16Array
  g.setIndex(new T.BufferAttribute(new Index(rows*6),1).setUsage(T.DynamicDrawUsage))
  g.setDrawRange(0,0)
  return g
}

function batch(material,route,colors,mobile) {
  const mesh=new T.Mesh(buffer(512),material)
  mesh.frustumCulled=false
  mesh.raycast=()=>{}
  mesh.renderOrder=5
  mesh.name=mobile?'SC2 order leaders':'SC2 order queue'
  const tile=route.length*SC2_SCALE,half=route.width*SC2_SCALE/2
  let lastLinks,lastHeight,lastTime
  const samples=[]
  return {mesh,fit(links,poses,time,heightAt) {
    if (!mobile && links===lastLinks && lastHeight===heightAt &&
        (!heightAt || time>=lastTime && time-lastTime<.25)) return
    lastLinks=links;lastHeight=heightAt;lastTime=time
    let total=0,used=0
    for (const {from,to,sharedStart} of links) {
      if ((from.follow!=null || to.follow!=null)!==mobile) continue
      const a=poses.get(from.follow) ?? from,b=poses.get(to.follow) ?? to
      const length=Math.hypot(b.x-a.x,b.y-a.y)
      if (length<1) continue
      const row=samples[used++] ??= {}
      row.a=a;row.b=b;row.length=length
      row.n=Math.max(3,Math.ceil(length/(heightAt?8:tile)))
      row.color=colors[to.style]
      row.fan=sharedStart
      total+=row.n+1
    }
    mesh.visible=used>0
    if (!used) return
    if (mesh.geometry.attributes.position.count<total*2) {
      mesh.geometry.dispose()
      mesh.geometry=buffer(T.MathUtils.ceilPowerOfTwo(total))
    }
    const g=mesh.geometry,{position,uv,color}=g.attributes
    const indices=g.index.array
    let k=0,at=0
    for (let s=0;s<used;s++) {
      const {a,b,length,n,color:tint,fan}=samples[s]
      const dx=(b.x-a.x)/length,dz=(b.y-a.y)/length
      const edge=Math.min(half*2,length/3)
      for (let i=0;i<=n;i++) {
        const d=i===0?0:i===n?length:edge+(length-2*edge)*(i-1)/(n-2)
        const fade=fan ? T.MathUtils.lerp(route.multiUnitFadeAlpha,1,
          T.MathUtils.smoothstep(d/length,route.multiUnitFadePoint,1)) : 1
        const opacity=i===0||i===n?0:tint.a*fade
        if (i) {
          indices[at++]=k-2;indices[at++]=k-1;indices[at++]=k
          indices[at++]=k-1;indices[at++]=k+1;indices[at++]=k
        }
        for (let j=0;j<2;j++,k++) {
          const offset=j?half:-half
          const x=a.x+dx*d-dz*offset,z=a.y+dz*d+dx*offset
          position.setXYZ(k,x,(heightAt?.(x,z) ?? 0)+1.1,z)
          uv.setXY(k,j,d/tile)
          color.setXYZW(k,tint.rgb.r,tint.rgb.g,tint.rgb.b,opacity)
        }
      }
    }
    g.setDrawRange(0,at)
    for (const attr of [position,uv,color,g.index]) {
      attr.clearUpdateRanges()
      attr.addUpdateRange(0,attr===g.index ? at : k*attr.itemSize)
      attr.needsUpdate=true
    }
  }}
}

export async function loadOrderLines(route) {
  const image=new Image()
  image.src=route.url
  await image.decode()
  const map=new T.Texture(image)
  map.flipY=false
  map.colorSpace=T.SRGBColorSpace
  map.wrapT=T.RepeatWrapping
  map.anisotropy=4
  map.needsUpdate=true
  const material=applyTacticalGroundDepthBias(new T.MeshBasicMaterial({
    map,transparent:true,vertexColors:true,side:T.DoubleSide,depthWrite:false,toneMapped:false,fog:false,
  }),6.8)
  material.forceSinglePass=true
  const colors={}
  for (const [kind,[a,r,g,b]] of Object.entries(route.colors)) {
    colors[kind]={rgb:new T.Color().setRGB(r/255,g/255,b/255,T.SRGBColorSpace),a:a/255}
  }
  const batches=[batch(material,route,colors,true),batch(material,route,colors,false)]
  return {map,meshes:batches.map(b=>b.mesh),
    draw(links,poses,time,heightAt) {
      map.offset.y=-(time%1)
      for (const b of batches) b.fit(links,poses,time,heightAt)
    },
    dispose() {
      for (const {mesh} of batches) {mesh.removeFromParent();mesh.geometry.dispose()}
      material.dispose()
      map.dispose()
    }}
}
