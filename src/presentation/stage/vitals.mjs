import {Matrix4,Vector3} from 'three'
import {D} from '../../domain/shared.ts'
import {healthColor} from '../health.ts'
import {heatBar, isRedHot} from '../firebat-heat.ts'
import {elevation} from './camera.mjs'

const point=new Vector3(),view=new Matrix4()
const profiles=new WeakMap()
const roofs=new WeakMap()
const suitTop=new Set(['Chassis','Helmet','Cobalt_shell','Cast_iron_shell','Shoulder_L','Shoulder_R'])

// Project onto the camera's up axis. Translation doesn't affect the local
// maximum, so static roofs and moving parts only rescan on rotation or scale.
function roof(mesh,m) {
  const last=roofs.get(mesh)
  if(last && last.x===m[1] && last.y===m[5] && last.z===m[9]) return m[13]+last.top
  const a=mesh.geometry.attributes.position.array
  let top=-Infinity
  for(let i=0;i<a.length;i+=3) top=Math.max(top,m[1]*a[i]+m[5]*a[i+1]+m[9]*a[i+2])
  roofs.set(mesh,{x:m[1],y:m[5],z:m[9],top})
  return m[13]+top
}

// Keep just the upper suit silhouette points for the field's 40° view. Cache
// vertex IDs, not posed coordinates, so all clones still use their own pose.
function profile(mesh) {
  const {geometry}=mesh
  if(profiles.has(geometry)) return profiles.get(geometry)
  const {position,skinIndex}=geometry.attributes
  const suit=mesh.skeleton?.getBoneByName('Helmet')
  const directions=Array.from({length:24},(_,i)=>{
    const a=i*Math.PI/12
    return new Vector3(Math.cos(a),1/Math.tan(elevation),Math.sin(a))
  })
  const best=directions.map(()=>-Infinity),ids=[]
  for(let i=0;i<position.count;i++) {
    // Exclude swinging arms and jets from the head line.
    if(suit && !suitTop.has(mesh.skeleton.bones[skinIndex.getX(i)].name)) continue
    mesh.getVertexPosition(i,point)
    for(let j=0;j<directions.length;j++){
      const d=point.dot(directions[j])
      if(d>best[j]) {best[j]=d;ids[j]=i}
    }
  }
  const indices=[...new Set(ids)]
  profiles.set(geometry,indices)
  return indices
}

// Called after the WebGL pass. Use the same interpolated world transforms
// and detached skeleton as the visible model. Labels are local to the canvas.
export function overhead(camera,root) {
  const {width,height}=camera.rect
  let center=point.setFromMatrixPosition(root.matrixWorld).applyMatrix4(camera.camera.matrixWorldInverse).x
  let top=-Infinity
  root.traverseVisible(mesh=>{
    if(!mesh.isMesh || mesh.material.transparent) return
    view.multiplyMatrices(camera.camera.matrixWorldInverse,mesh.matrixWorld)
    if(!mesh.isSkinnedMesh){
      top=Math.max(top,roof(mesh,view.elements))
      return
    }
    const helmet=mesh.skeleton?.getBoneByName('Helmet')
    if(helmet) center=point.setFromMatrixPosition(helmet.matrixWorld).applyMatrix4(view).x
    for(const i of profile(mesh)) {
      top=Math.max(top,mesh.getVertexPosition(i,point).applyMatrix4(view).y)
    }
  })
  return {x:width/2+center*camera.scale,y:height/2-top*camera.scale}
}

export class Vitals {
  constructor(canvas) {
    this.canvas=canvas
    this.g=canvas.getContext('2d')
  }
  resize({width,height},ratio) {
    this.canvas.width=Math.round(width*ratio)
    this.canvas.height=Math.round(height*ratio)
  }
  draw(camera,actors,selection) {
    // Pixel-align the dividers even with fractional browser/device scaling.
    const {width,height}=this.canvas
    const sx=width/camera.rect.width,sy=height/camera.rect.height
    const px=Math.max(1,Math.round(sx))
    const bar=Math.round(sy*(camera.scale<1?3:camera.scale<2.5?4:5))
    const gap=Math.round(sy*Math.min(5,Math.max(2,camera.scale*1.65)))
    const second=px+Math.round(2*sy)
    this.g.clearRect(0,0,width,height)
    const marks=[]
    for(const {body,e} of actors) {
      const stat=D[e.kind],selected=selection.has(e.id)
      if(e.kind==='ore' || e.hp<=0) continue
      if(!selected && !e.team && e.hp===stat.hp && !e.firing && !e.queue?.length && e.firebat?.mode!=='vent') continue
      const p=overhead(camera,body.root)
      const w=Math.round(sx*Math.min(96,Math.max(24,stat.r*1.45*camera.scale)))
      const value=e.firebat ? heatBar(e.firebat) : ((e.build??1)<1?e.build:e.progress) || 0
      // Heat and production grow into the reserved gap, never moving health.
      const reserve=e.firebat || stat.building ? second : 0
      const h=bar+2*px+(value?second:0)
      const x=Math.round(p.x*sx-w/2),y=Math.round(p.y*sy)-gap-bar-2*px-reserve
      if(y+h<=0 || y>=height || x+w<=0 || x>=width) continue
      const life=e.hp/stat.hp
      const cells=Math.min(16,Math.max(4,Math.ceil(stat.hp/30)),Math.floor(w/(4*sx)))
      marks.push({x,y,w,h,life,cells,value,e,priority:(selected?2:0)+1-life})
    }
    // Keep contested labels on their own model. Prefer selection, then wounds.
    const placed=[]
    for(const m of marks.sort((a,b)=>b.priority-a.priority)){
      if(placed.some(b=>m.x<b.x+b.w+px && b.x<m.x+m.w+px && m.y<b.y+b.h+px && b.y<m.y+m.h+px)) continue
      placed.push(m)
      this.paint(m,px,bar)
    }
  }
  paint({x,y,w,h,life,cells,value,e},px,bar) {
    const g=this.g
    const fill=(color,x,y,w,h)=>{g.fillStyle=color;g.fillRect(x,y,w,h)}
    const edge='#040605',inner=w-2*px
    fill(edge,x,y,w,h)
    x+=px;y+=px
    fill('#29312b',x,y,inner,bar)
    const hp=Math.max(1,Math.round(inner*life))
    fill(healthColor(life),x,y,hp,bar)
    fill('#ffffff47',x,y,hp,px)
    fill('#00200044',x,y+bar-px,hp,px)
    for(let i=1;i<cells;i++) fill(edge,x+Math.round((inner+px)*i/cells)-px,y,px,bar)
    if(e.team) {
      fill('#ff4322',x-2*px,y,px,bar)
      fill('#ff4322',x+inner+px,y,px,bar)
    }
    if(value) {
      const color=!e.firebat ? '#65cbff' : isRedHot(e.firebat.heat) ? '#ff3928'
        : e.firebat.mode==='vent' ? '#ff572a' : '#ffb51d'
      fill('#242d36',x,y+bar+px,inner,h-bar-3*px)
      fill(color,x,y+bar+px,Math.round(inner*value),h-bar-3*px)
    }
  }
}
