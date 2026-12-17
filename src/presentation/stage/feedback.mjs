import * as T from 'three'
import {D,siteAllowed,hasRelief} from '../../domain/shared.ts'
import {PushGuide} from './push-guide.mjs'

function ribbon(a,b,r,color) {
  const d=b.clone().sub(a)
  const mesh=new T.Mesh(new T.CylinderGeometry(r,r,d.length(),6),new T.MeshBasicMaterial({color}))
  mesh.position.lerpVectors(a,b,.5)
  mesh.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),d.normalize())
  return mesh
}
function release(node) {
  node.removeFromParent()
  node.geometry.dispose()
  node.material.dispose()
}

// RingGeometry lies in XY and the preview is rotated -90° about X.
// Its local Z is therefore the ground offset before the radial scale.
function fitRing(mesh,heightAt) {
  const {x,z}=mesh.position,r=mesh.scale.x,h=heightAt(x,z)
  const p=mesh.geometry.attributes.position
  for(let i=0;i<p.count;i++) {
    const y=heightAt(x+p.getX(i)*r,z-p.getY(i)*r)
    p.setZ(i,(y-h)/r)
  }
  p.needsUpdate=true
  mesh.geometry.computeBoundingSphere()
}

/** Short-lived combat visuals are anchored in space and aged in match time. */
export class Effects {
  active=[]
  constructor(scene,groundHeightAt=()=>0){this.scene=scene;this.groundHeightAt=groundHeightAt}
  add(f,t) {
    if(f.type==='hurt') return
    const mine=f.type==='mine', blast=f.type==='blast', ready=f.type==='ready'
    const floor=this.groundHeightAt(f.x,f.y)
    let mesh
    if (f.tx!==undefined) {
      const a=new T.Vector3(f.x,floor+(mine?11:20),f.y)
      const b=new T.Vector3(f.tx,this.groundHeightAt(f.tx,f.ty)+15,f.ty)
      mesh=ribbon(a,b,mine?.85:1.5,mine?0x42d6ff:f.team?0xff421d:0xffb93b)
    } else {
      mesh=new T.Mesh(ready?new T.RingGeometry(.93,1,32):new T.IcosahedronGeometry(1,1),
        new T.MeshBasicMaterial({color:ready?0x3caeff:blast?0xff6e22:0xffd152}))
      mesh.position.set(f.x,floor+(ready?2:16),f.y)
      if (ready) mesh.rotation.x=-Math.PI/2
    }
    mesh.material.transparent=true
    mesh.material.depthWrite=false
    this.active.push({mesh,t,ready,life:blast?.48:ready?.5:mine?.22:.14,size:f.tx!==undefined?0:blast?28:ready?58:8})
    this.scene.add(mesh)
  }
  draw(time) {
    this.active=this.active.filter(({mesh,t,life,size,ready})=>{
      const u=Math.max(0,(time-t)/life)
      if (u>=1) {release(mesh);return false}
      mesh.material.opacity=1-u*u
      if(size) mesh.scale.setScalar(size*(.2+u))
      if(ready) fitRing(mesh,this.groundHeightAt)
      return true
    })
  }
  reset(){ this.active.forEach(a=>release(a.mesh));this.active=[] }
}

/** Footprints and directions use the same data and ground axes as the rules. */
export class Guides {
  lines=new T.Group()
  constructor(scene){
    this.push=new PushGuide(scene)
    scene.add(this.lines)
    this.disc=new T.Mesh(new T.RingGeometry(.09,1,48,10),new T.MeshBasicMaterial({transparent:true,opacity:.42,depthWrite:false}))
    this.disc.rotation.x=-Math.PI/2
    scene.add(this.disc)
  }
  line(points,color) {
    let line=this.lines.children[this.n++]
    if(!line) {
      const geo=new T.BufferGeometry()
      geo.setAttribute('position',new T.BufferAttribute(new Float32Array(3*66),3))
      line=new T.Line(geo,new T.LineBasicMaterial())
      line.frustumCulled=false
      this.lines.add(line)
    }
    if(line.geometry.attributes.position.count<points.length) {
      line.geometry.dispose()
      line.geometry=new T.BufferGeometry()
      const capacity=T.MathUtils.ceilPowerOfTwo(points.length)
      line.geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(3*capacity),3))
    }
    const attr=line.geometry.attributes.position
    points.forEach(([x,y],i)=>attr.setXYZ(i,x,1.3+(this.heightAt?.(x,y)??0),y))
    attr.needsUpdate=true
    line.geometry.setDrawRange(0,points.length)
    line.material.color.setHex(color)
    line.visible=true
  }
  circle(p,r,color) {
    const n=this.relief?Math.max(64,Math.ceil(Math.PI*r/4)):64
    this.line(Array.from({length:n+1},(_,i)=>[p.x+r*Math.cos(i*2*Math.PI/n),p.y+r*Math.sin(i*2*Math.PI/n)]),color)
  }
  draw({mode,cursor,selection,frame},ping,heightAt,time) {
    this.heightAt=heightAt
    this.relief=hasRelief(frame.map)
    this.n=0
    this.disc.visible=false
    for(const e of selection) if(e.rally) {
      const dx=e.rally.x-e.x,dz=e.rally.y-e.y
      const n=this.relief?Math.max(1,Math.ceil(Math.hypot(dx,dz)/8)):1
      this.line(Array.from({length:n+1},(_,i)=>[e.x+dx*i/n,e.y+dz*i/n]),0x2f87bf)
      this.circle(e.rally,12,0x137cc3)
    }
    if(ping) this.circle(ping,7+28*ping.age,ping.bad?0xf44923:0x088954)
    if (cursor && mode.startsWith('build:')) {
      const kind=mode.slice(6),r=D[kind].r
      const color=siteAllowed(kind,cursor,frame.entities,0,frame.map)?0x098758:0xcf2a19
      this.disc.visible=true
      this.disc.position.set(cursor.x,1+(this.heightAt?.(cursor.x,cursor.y)??0),cursor.y)
      this.disc.scale.setScalar(r)
      if(this.relief || this.discRaised) fitRing(this.disc,this.relief?heightAt:()=>0)
      this.discRaised=this.relief
      this.disc.material.color.setHex(color)
      this.circle(cursor,r,color)
      if(kind==='turret')this.circle(cursor,D[kind].range,color)
    }
    this.push.draw(selection,mode==='push'?cursor:null,time,heightAt)
    for(const line of this.lines.children.slice(this.n)) line.visible=false
  }
  dispose() {
    this.push.dispose()
    release(this.disc)
    for(const line of [...this.lines.children]) release(line)
    this.lines.removeFromParent()
  }
}
