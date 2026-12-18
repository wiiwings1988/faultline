import * as T from 'three'
import {elevation} from './camera.mjs'
import {mapSize,sightRadius,stormRegion,hasRelief} from '../../domain/shared.ts'

function sheet(width,height) {
  const canvas=document.createElement('canvas')
  canvas.width=width
  canvas.height=height
  return canvas.getContext('2d')
}
/** An explored floor is remembered. Only the worker can reveal a hidden unit. */
export class Visibility {
  constructor(scene) {
    this.mesh=new T.Mesh(new T.BufferGeometry(),
      new T.MeshBasicMaterial({color:0x172332,transparent:true,depthWrite:false}))
    this.mesh.rotation.x=-Math.PI/2
    this.mesh.renderOrder=12
    this.setMap('training')
    scene.add(this.mesh)
  }
  setMap(map) {
    const region=hasRelief(map)?stormRegion(map):undefined
    if(this.map===map&&this.region===region) return
    this.region=region
    this.map=map
    const {width,height}=mapSize(map), relief=!!region
    // Keep the exploration texture bounded on the large battlefield.
    this.resolution=relief?8:4
    this.ink=sheet(width/this.resolution,height/this.resolution)
    this.history=sheet(width/this.resolution,height/this.resolution)
    const mask=new T.CanvasTexture(this.ink.canvas)
    mask.generateMipmaps=false
    mask.minFilter=T.LinearFilter
    const mesh=this.mesh
    mesh.material.map?.dispose()
    mesh.material.map=mask
    mesh.material.needsUpdate=true
    mesh.geometry.dispose()
    const geometry=mesh.geometry=new T.PlaneGeometry(width,height,relief?width/16:1,relief?height/16:1)
    if(relief) {
      const p=geometry.attributes.position
      for(let i=0;i<p.count;i++)
        p.setZ(i,region.heightAt(width/2+p.getX(i),height/2-p.getY(i)))
    }
    // Offset along the camera ray so the mask covers roofs and foliage,
    // while its UVs stay registered to the actual ground below each unit.
    const lift=156
    mesh.position.set(width/2,lift,height/2+lift/Math.tan(elevation))
  }
  dispose(){
    const mesh=this.mesh
    if(!mesh) return
    this.mesh=null
    mesh.removeFromParent()
    mesh.material.map.dispose()
    mesh.material.dispose()
    mesh.geometry.dispose()
  }
  update(f) {
    this.setMap(f.map??'training')
    const g=this.ink, old=this.history, {width:w,height:h}=g.canvas
    if(f.tick===0) old.clearRect(0,0,w,h)
    g.clearRect(0,0,w,h)
    g.fillStyle='rgba(255,255,255,.89)'
    g.fillRect(0,0,w,h)
    g.globalCompositeOperation='destination-out'
    g.globalAlpha=.48
    g.drawImage(old.canvas,0,0)
    g.globalAlpha=1
    for(const e of f.entities) {
      if(e.team!==0) continue
      const r=sightRadius(e)/this.resolution, x=e.x/this.resolution, y=e.y/this.resolution
      if(!r) continue
      const fade=g.createRadialGradient(x,y,r*.87,x,y,r*1.075)
      fade.addColorStop(0,'white')
      fade.addColorStop(1,'rgba(255,255,255,0)')
      g.fillStyle=fade
      g.fillRect(x-r*1.1,y-r*1.1,r*2.2,r*2.2)
      old.fillStyle='white'
      old.beginPath()
      old.arc(x,y,r,0,Math.PI*2)
      old.fill()
    }
    if(f.sweeps) {
      for(const s of f.sweeps) {
        if(s.team!==0) continue
        const r=s.r/this.resolution, x=s.x/this.resolution, y=s.y/this.resolution
        const fade=g.createRadialGradient(x,y,r*.87,x,y,r*1.075)
        fade.addColorStop(0,'white')
        fade.addColorStop(1,'rgba(255,255,255,0)')
        g.fillStyle=fade
        g.fillRect(x-r*1.1,y-r*1.1,r*2.2,r*2.2)
        old.fillStyle='white'
        old.beginPath()
        old.arc(x,y,r,0,Math.PI*2)
        old.fill()
      }
    }
    g.globalCompositeOperation='source-over'
    this.mesh.material.map.needsUpdate=true
  }
}

