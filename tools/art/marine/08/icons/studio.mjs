// The portrait booth draws the actual high-model triangles on the CPU.
// No WebGL context, screen captures, or external reference images are used.
import {Matrix3,Matrix4,Vector3} from 'three'
import {ImageData} from '@napi-rs/canvas'

const {sin,cos,min,max,exp}=Math
const stride=9
const axis=(yaw,pitch)=>new Matrix4().makeRotationX(pitch).multiply(new Matrix4().makeRotationY(-yaw))

export class Booth {
  constructor(edge) {
    this.edge=edge
    this.w=edge*2
    this.depth=new Float32Array(this.w*this.w)
    this.rgb=new Float32Array(3*this.w*this.w)
    this.projected=new Float32Array()
  }

  shoot(actor,{center,width,yaw,pitch,team,flash=0,blink=1}) {
    const {w,depth,rgb,edge}=this
    const [x,y,z]=center
    const view=axis(yaw,pitch).multiply(new Matrix4().makeTranslation(-x,-y,-z))
    depth.fill(-Infinity)
    for(let row=0;row<w;row++)for(let col=0;col<w;col++){
      const d=((col/w-.35)**2+(row/w-.32)**2)*4
      const p=(row*w+col)*3,glow=exp(-d)
      rgb[p]=4+32*glow
      rgb[p+1]=8+54*glow
      rgb[p+2]=14+78*glow
    }
    actor.root.updateMatrixWorld()
    const draw=mesh=>this.draw(mesh,view,w/width,team,flash,blink)
    let glass
    actor.root.traverse(mesh=>{
      if(!mesh.isMesh)return
      if(mesh.material.name==='visor')glass=mesh
      else draw(mesh)
    })
    draw(glass)
    // Resolve four subpixel samples into each opaque HUD pixel.
    const image=new ImageData(edge,edge)
    for(let j=0;j<edge;j++)for(let i=0;i<edge;i++){
      const p=(j*edge+i)*4,k=(2*j*w+2*i)*3
      for(let c=k;c<k+3;c++)image.data[p+c-k]=(rgb[c]+rgb[c+3]+rgb[c+3*w]+rgb[c+3*w+3])*.25
      image.data[p+3]=255
    }
    return image
  }

  draw(mesh,view,scale,team,flash,blink) {
    const mat=mesh.material,g=mesh.geometry
    const {position,normal,color,uv}=g.attributes
    const viewModel=new Matrix4().multiplyMatrices(view,mesh.matrixWorld)
    const nm=new Matrix3().getNormalMatrix(viewModel)
    const lens=mat.name==='visor',eye=/^Pilot(Iris|Sclera|Lashes)$/.test(mat.name)
    const lamp=mat.name==='worklight'
    const base=mat.name==='team'||lens ? team : mat.color.clone().convertLinearToSRGB().toArray()
    const metal=mat.metalness
    const point=new Vector3(),n=new Vector3()
    if(this.projected.length<position.count*stride)this.projected=new Float32Array(position.count*stride)
    const a=this.projected,w=this.w
    let xmin=w,xmax=0,ymin=w,ymax=0
    for(let i=0,h=0;i<position.count;i++,h+=stride) {
      point.fromBufferAttribute(position,i)
      if(eye&&point.y>0)point.y=.010+(point.y-.010)*blink
      point.applyMatrix4(viewModel)
      const sx=a[h]=w*.5+point.x*scale,sy=a[h+1]=w*.5-point.y*scale
      xmin=min(xmin,sx);xmax=max(xmax,sx);ymin=min(ymin,sy);ymax=max(ymax,sy)
      a[h+2]=point.z
      n.fromBufferAttribute(normal,i).applyNormalMatrix(nm)
      const {x,y,z}=n
      const ao=color.getX(i)
      const key=max(0,-.54*x+.6*y+.59*z)
      const blue=max(0,.89*x+.31*y-.31*z)**4
      const warm=max(0,-.88*x+.34*y-.34*z)**5
      const spec=max(0,-.31*x+.34*y+.887*z)**39
      const power=(.38+.11*y+.82*key)*ao
      const bounce=flash*max(0,.5*x-.52*y+.69*z)*ao
      const edge=1-min(1,max(0,z))
      // Keep softbox reflections above the visible eyes even at the ends of the scan.
      const reflection=lens ? 139*max(0,-.51*x+.625*y+.591*z)**81+85*max(0,.65*x+.35*y+.674*z)**64 : 0
      const alloy=ao*(.1+metal)
      for(let c=0;c<3;c++){
        const shine=alloy*(spec*131+blue*(c===0?49:c===1?125:210)+warm*(c===0?209:c===1?143:88))
        const flare=bounce*(c===0?112:c===1?67:23)
        const tint=mat.name.startsWith('Pilot')?Math.sqrt(color.getComponent(i,c)/Math.max(.01,ao)):1
        const paint=base[c]*255*tint
        a[h+3+c]=lamp ? [341,237,142][c] : lens ? paint*(.64+edge*.65)+reflection*2.6+flare :
          paint*power*(c===0?1.03:c===1?.97:.94)+shine+flare
      }
      a[h+6]=lens?min(.94,.16+.76*edge**1.65+reflection/540):1
      a[h+7]=uv.getX(i)
      a[h+8]=uv.getY(i)
    }
    if(ymin>=w||ymax<0||xmin>=w||xmax<0)return
    const ix=g.index.array,texture=mat.map?.image
    const {depth,rgb}=this
    for(let i=0;i<ix.length;i+=3){
      const b=ix[i]*stride,c=ix[i+1]*stride,d=ix[i+2]*stride
      const x=a[b],y=a[b+1],cx=a[c]-x,cy=a[c+1]-y,dx=a[d]-x,dy=a[d+1]-y
      const det=cx*dy-cy*dx
      if(Math.abs(det)<1e-7||(lens&&det>0))continue
      const lo=max(0,Math.ceil(x+min(0,cx,dx))),hi=min(w-1,Math.floor(x+max(0,cx,dx)))
      const top=max(0,Math.ceil(y+min(0,cy,dy))),bottom=min(w-1,Math.floor(y+max(0,cy,dy)))
      if(lo>hi||top>bottom)continue
      const ux=dy/det,uy=-dx/det,vx=-cy/det,vy=cx/det
      for(let j=top;j<=bottom;j++){
        let u=ux*(lo-x)+uy*(j-y),v=vx*(lo-x)+vy*(j-y)
        for(let k=j*w+lo;k<=j*w+hi;k++,u+=ux,v+=vx){
          const t=1-u-v
          if(t<0||u<0||v<0)continue
          const z=t*a[b+2]+u*a[c+2]+v*a[d+2]
          if(z<=depth[k])continue
          depth[k]=z
          const alpha=t*a[b+6]+u*a[c+6]+v*a[d+6]
          let wear=1
          if(texture){
            const tx=t*a[b+7]+u*a[c+7]+v*a[d+7],ty=t*a[b+8]+u*a[c+8]+v*a[d+8]
            const at=Math.floor((tx-Math.floor(tx))*texture.width)+texture.width*Math.floor((ty-Math.floor(ty))*texture.height)
            wear=texture.data[4*at]/235
          }
          for(let ch=0;ch<3;ch++){
            const p=k*3+ch,r=3+ch
            rgb[p]=rgb[p]*(1-alpha)+(t*a[b+r]+u*a[c+r]+v*a[d+r])*alpha*wear
          }
        }
      }
    }
  }
}
