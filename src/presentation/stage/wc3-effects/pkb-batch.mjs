// PLACEHOLDER_WC3. Copies only the current visible sample into the field.
// Geometry and ribbon rules adapted from PkSpriteGeometry and PkImpostorBaker,
// W3ModelViewer 042f4c1a1a923b8446a9b4d0a5c2c1fbebeb8adb.
/*
MIT License

Copyright (c) 2026 Darithos

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
import {PkbQuadStore} from './pkb-batch-store.mjs'
import {PkbRibbon} from './pkb-batch-ribbon.mjs'

export class PkbBatch extends PkbQuadStore {
  constructor(T,scene,capacity) {
    super(T,scene,capacity)
    this.cameraRight=new T.Vector3()
    this.cameraUp=new T.Vector3()
    this.direction=new T.Vector3()
    this.normal=new T.Vector3()
    this.side=new T.Vector3()
    this.worldUp=new T.Vector3(0,1,0)
    this.localX=new T.Vector3(0,0,1)
    this.ribbon=new PkbRibbon()
    this.yaw=0
    this.c=1
    this.s=0
  }

  begin(camera) {
    this.resetCounts()
    this.ribbon.n=0
    if(camera?.matrixWorld){
      this.cameraRight.setFromMatrixColumn(camera.matrixWorld,0).normalize()
      this.cameraUp.setFromMatrixColumn(camera.matrixWorld,1).normalize()
    }else{
      this.cameraRight.set(1,0,0)
      this.cameraUp.set(0,.766,-.643).normalize()
    }
    this.look.crossVectors(this.cameraUp,this.cameraRight).normalize()
  }

  // The 20-float bridge record is borrowed. Never retain it: the player
  // can immediately reuse the scratch packet for another attachment.
  draw(page,f,i,origin,scale,yaw=0) {
    if(this.disposed)return false
    if(this.count>=this.capacity){this.dropped++;return false}
    const info=this.pageInfo(page)
    if(this.ribbon.n && this.ribbon.info!==info)this.endInstance()
    if(yaw!==this.yaw){
      this.c=Math.cos(yaw)
      this.s=Math.sin(yaw)
      this.yaw=yaw
      this.localX.set(this.s,0,this.c)
    }
    const c=this.c,s=this.s
    // Rotate in the raw Z-up frame, then permute (x,y,z) to (y,z,x).
    const x=origin.x+(s*f[i+2]+c*f[i+3])*scale
    const y=origin.y+f[i+4]*scale
    const z=origin.z+(c*f[i+2]-s*f[i+3])*scale
    const w=f[i+5]*scale,h=f[i+6]*scale
    let r=f[i+14],g=f[i+15],b=f[i+16],a=f[i+17]
    if(!Number.isFinite(x+y+z+w+h+r+g+b+a+f[i+18]+f[i+19])){
      this.invalid++
      return false
    }
    if(info.ribbon)return this.ribbon.add(this,info,f,i,x,y,z,scale)
    if(info.distort){
      // Distortion_Wave stores an opaque neutral vector field. The atlas
      // loader derives a coverage mask; use the viewer's low-energy fallback
      // rather than adding a second full-screen scene pass.
      r=g=b=1
      // In both local waves the animated strength peaks at 0.5.
      a=.15*Math.max(0,Math.min(1,a*2))
    }
    const mode=info.mode
    let side=this.cameraRight,axis=this.cameraUp
    let rx,ry,rz,ux,uy,uz
    if(mode>=2){
      side=this.side
      axis=this.direction.set(s*f[i+7]+c*f[i+8],f[i+9],c*f[i+7]-s*f[i+8])
      if(mode===5){
        const n=this.normal.set(s*f[i+10]+c*f[i+11],f[i+12],c*f[i+10]-s*f[i+11])
        if(n.lengthSq()<=1e-8)n.copy(this.worldUp)
        else n.normalize()
        axis.addScaledVector(n,-axis.dot(n))
        if(axis.lengthSq()<1e-8)axis.crossVectors(n,Math.abs(n.y)<.9?this.worldUp:this.localX)
        axis.normalize()
        side.crossVectors(axis,n).normalize()
      }else{
        // Axis is a full length, unlike Size which is a half extent.
        const length=axis.length()
        if(length>1e-5)axis.multiplyScalar(1/length)
        else axis.copy(this.worldUp)
        side.crossVectors(axis,this.look)
        if(side.lengthSq()<=1e-8)side.copy(this.cameraRight)
        else side.normalize()
        const half=.5*length*scale+(mode===2?0:w)
        rx=side.x*w;ry=side.y*w;rz=side.z*w
        ux=axis.x*half;uy=axis.y*half;uz=axis.z*half
      }
    }
    if(mode<=1 || mode===5){
      const angle=f[i+13],co=angle?Math.cos(angle):1,si=angle?Math.sin(angle):0
      rx=(side.x*co+axis.x*si)*w
      ry=(side.y*co+axis.y*si)*w
      rz=(side.z*co+axis.z*si)*w
      ux=(axis.x*co-side.x*si)*h
      uy=(axis.y*co-side.y*si)*h
      uz=(axis.z*co-side.z*si)*h
    }
    if(!Number.isFinite(rx+ry+rz+ux+uy+uz)){this.invalid++;return false}
    const k=this.reserve(info.group,x,y,z)
    if(k<0)return false
    let cell=Math.floor(f[i+18])%info.cells
    if(cell<0)cell+=info.cells
    const u=info.x+(cell%info.nx)*info.du, v=info.y+Math.floor(cell/info.nx)*info.dv
    const u1=u+info.width,v1=v+info.height
    this.vertex(k,  x-rx-ux,y-ry-uy,z-rz-uz,u, v1,r,g,b,a)
    this.vertex(k+9,x+rx-ux,y+ry-uy,z+rz-uz,u1,v1,r,g,b,a)
    this.vertex(k+18,x+rx+ux,y+ry+uy,z+rz+uz,u1,v,r,g,b,a)
    this.vertex(k+27,x-rx+ux,y-ry+uy,z-rz+uz,u, v,r,g,b,a)
    return true
  }

  endInstance() {
    if(this.ribbon.n)this.ribbon.flush(this)
  }

  finish() {
    if(this.disposed)return
    this.endInstance()
    this.submit()
  }
}
