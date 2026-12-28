import * as T from 'three'
import {wave,seeded} from '../terrain/surface.ts'
import {industrialStrata} from './industrial-strata.mjs'
import {dressBed,findToe,ridgeAt} from './natural-strata.mjs'
import {addWarcraftCliffs} from './warcraft-cliff.mjs'

const tau=Math.PI*2
class StoneFaces {
  p=[];c=[];ix=[];overhang=[]
  point(x,y,z,light,stain){
    this.p.push(x,y,z)
    this.c.push(light*(1+.23*stain),light*(1+.02*stain),light*(1-.20*stain))
  }
  face(points,light,stain=0){
    const offset=this.p.length/3
    for(const point of points){
      this.p.push(...point)
      this.c.push(light*(1+.23*stain),light*(1+.02*stain),light*(1-.20*stain))
    }
    for(let j=2;j<points.length;j++)this.ix.push(offset,offset+j-1,offset+j)
  }
  mesh(parent,material,name,shadow){
    if(!this.ix.length&&!this.overhang.length)return
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(this.p,3))
    g.setAttribute('color',new T.Float32BufferAttribute(this.c,3))
    g.setIndex(this.overhang.length?this.ix.concat(this.overhang):this.ix)
    if(this.overhang.length)g.userData.seatedCount=this.ix.length
    g.computeVertexNormals()
    g.computeBoundingSphere()
    const mesh=new T.Mesh(g,material)
    mesh.name=name
    mesh.castShadow=shadow
    mesh.receiveShadow=true
    if(!shadow)mesh.userData.skipFieldDepth=true
    mesh.matrixAutoUpdate=false
    mesh.updateMatrix()
    parent.add(mesh)
    return mesh
  }
}

// A principal fracture direction runs through each family of outcrops. Tilted
// bedding and a chipped shoulder catch the 03.3 grazing light in thin bands.
function fragment(b,r,x,z,radius,yaw,aspect,rise,fieldAt,ridge){
  const s=fieldAt(x,z)
  if(s.ramp||s.walk||s.bed+rise<s.water+.5)return false
  const n=5+Math.floor(3*r()),ca=Math.cos(yaw),sa=Math.sin(yaw)
  const ring=[],start=tau*r(),tilt=r()*.5-.25
  const first=b.ix.length
  for(let j=0;j<n;j++){
    const a=start+tau*(j+r()*.24)/n,u=Math.cos(a)*radius*(.72+r()*.28),v=Math.sin(a)*radius*aspect*(.65+r()*.32)
    const dx=u*ca-v*sa,dz=u*sa+v*ca
    const X=x+dx,Z=z+dz,q=fieldAt(X,Z)
    if(q.walk||q.ramp)return false
    ring.push({dx,dz,foot:q.bed,cap:rise*(.78+r()*.19)+tilt*u})
  }
  const crown=.42+r()*.39,drift=(r()-.5)*.22*radius
  const tone=.81+.29*r(),stain=r()**3,split=radius>13&&r()>.54
  const levels=split?[[0,1,.74],[.36,.91,.97],[.412,.84,.58],[.46,.9,1.18],[.80,.83,1],[1,crown,1.14]]
                    :[[0,1,.7],[.67,.85,.96],[1,crown,1.12]]
  if(ridge)dressBed(ring,s.bed,x,z,radius,rise,ridge,levels)
  // A continuous ring gives adjoining faces a common normal. Each rock
  // still owns its outline. Only split the vertex row at the deep joint
  // so the shadow under the broken lip does not wash into the upper bed.
  let previous=-1
  for(let i=0;i<levels.length;i++){
    const [f,k,gain]=levels[i],row=b.p.length/3
    for(let j=0;j<n;j++){
      const {dx,dz,foot,cap,recess}=ring[j]
      const width=ridge?k*(1-f*recess):k
      const y=i===0?Math.min(s.bed-rise*.39,foot-radius*.18):s.bed+cap*f
      const light=tone*gain*(i===0?1:.93+.13*r())
      b.point(x+width*dx+ca*drift*f,y,z+width*dz+sa*drift*f,light,stain)
      if(i){
        const h=(j+1)%n
        b.ix.push(previous+j,row+j,row+h,previous+j,row+h,previous+h)
      }
    }
    previous=row
    if(split&&i===2){
      previous=row+n
      for(let j=row*3;j<(row+n)*3;j++){
        b.p.push(b.p[j])
        b.c.push(b.c[j])
      }
    }
  }
  const crest=b.p.length/3,top=s.bed+rise*(.95+.11*r())
  let highlight=0
  for(let j=0;j<n;j++){
    // Keep the seeded sequence for subsequent rocks and talus fans.
    highlight+=1.02+.2*r()
    b.ix.push(crest,previous[(j+1)%n],previous[j])
  }
  b.point(x+ca*drift,top,z+sa*drift,tone*highlight/n,stain*.5)
  // Keep the original set for the base map. A split over the lip can
  // span a full height level and cut through the fitted forest wall.
  if(ring.some(v=>Math.abs(v.foot-s.bed)>Math.max(9,radius*.76))){
    b.overhang.push(...b.ix.splice(first))
  }
  return true
}

function chip(b,r,x,z,heightAt,fanScale=0){
  const radius=(.46+r()**2*2.55)*(fanScale||1)
  const a=r()*tau,dx=Math.cos(a)*radius,dz=Math.sin(a)*radius
  const root=(u,v)=>{
    const X=x+dx*u-dz*v,Z=z+dz*u+dx*v
    return [X,heightAt(X,Z)-.09,Z]
  }
  const lift=radius*(.14+.27*r())
  const peak=[x,heightAt(x,z)+(fanScale?Math.min(.6,lift):lift),z]
  const left=root(-.81,-.29),right=root(.86,-.55),toe=root(.13,.78)
  const tone=.81+.41*r()
  b.face([left,peak,right],tone)
  b.face([right,peak,toe],tone*.81)
  b.face([toe,peak,left],tone*.93)
}

/** Tall masses only occur off the navigation surface. Loose chips on the
 * walking surface are sub-ankle detail, and each foot follows its triangle. */
export function* rockLayers(root,material,tile,sample){
  const {x,z,width,height,seed,budget}=tile,r=seeded(seed^0x67cfe91)
  const {fieldAt,heightAt}=tile.region
  const rocks=new StoneFaces(),chips=new StoneFaces()
  if(tile.industrialFloor){
    const counts=yield* industrialStrata(rocks,chips,tile,sample)
    yield
    rocks.mesh(root,material,'storm.ridge.ironstone',true)
    yield
    const talus=chips.mesh(root,material,'storm.ridge.talus',false)
    return {...counts,talus}
  }
  let outcrops=tile.warcraft?addWarcraftCliffs(rocks,tile,tile.cliffSite):0,scree=0,fan=null
  for(let j=0;j<width*height*budget/1300;j++){
    const X=x+r()*width,Z=z+r()*height,s=sample(X,Z)
    if(!s||s.ramp)continue
    if(s.walk){
      if(r()>.28+s.rock*.63-.21*s.grass)continue
      const angle=r()*tau,dx=Math.cos(angle),dz=Math.sin(angle),n=1+Math.floor(5*r())
      for(let i=0;i<n;i++){
        const u=(r()-.5)*31,v=(r()-.5)*10
        let px=X+dx*u-dz*v,pz=Z+dz*u+dx*v,scale=0
        if(fan){
          // Divert a loose cluster into the preceding scarp's apron.
          // Spread and sort the same chips, preserving the seeded stream.
          const t=(i+.5)/n,along=fan.reach*t+v,across=u*(.33+t)
          const ax=fan.x+fan.nx*along-fan.nz*across,az=fan.z+fan.nz*along+fan.nx*across
          const q=sample(ax,az)
          if(q&&!q.ramp&&q.bed>q.water+1&&ax>x+5&&ax<x+width-5&&az>z+5&&az<z+height-5){
            px=ax;pz=az;scale=1.48-.84*t
          }
        }
        chip(chips,r,px,pz,heightAt,scale)
        scree++
      }
      fan=null
      continue
    }
    if(tile.warcraft||s.rock<.28||s.bed<s.water-17)continue
    const angle=wave(75,X/284,Z/319)*tau+.31*(r()-.5)
    const shore=s.bed<s.water+21
    const max=shore?15:31
    const radius=5+max*r()**1.57
    const thickness=radius*(.55+(shore ? .9 : 1.39)*r())
    const ridge=tile.bedding?ridgeAt(tile.bedding,heightAt,X,Z,angle):null
    if(!fragment(rocks,r,X,Z,radius,angle,.51+.41*r(),thickness,fieldAt,ridge))continue
    if(ridge&&!fan)fan=findToe(ridge,heightAt,X,Z,radius)
    outcrops++
    const n=Math.floor(1+4*r())
    for(let i=0;i<n;i++){
      const a=angle+(r()-.5)*2.8+(r()>.5?Math.PI:0),d=radius*(.67+.82*r())
      const sx=X+Math.cos(a)*d,sz=Z+Math.sin(a)*d
      if(!sample(sx,sz))continue
      const scale=.12+.51*r()
      if(fragment(rocks,r,sx,sz,radius*scale,angle+.57*(r()-.5),.38+.62*r(),thickness*scale,fieldAt,ridge))outcrops++
    }
  }
  rocks.mesh(root,material,'storm.ridge.exposed-basalt',true)
  const fine=chips.mesh(root,material,'storm.ridge.scree',false)
  return {outcrops,scree,fine}
}
