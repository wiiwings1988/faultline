// node tools/art/marine/08/studio/field.mjs
// Optional --aim bakes the 40-degree attack pose without any gameplay or FX.
import {Matrix4, Vector3} from 'three'
import {createCanvas, ImageData} from '@napi-rs/canvas'
import {writeFile} from 'node:fs/promises'
import {Booth} from '../icons/studio.mjs'
import {buildActor} from '../model/actor.mjs'

const {min,max,cos,sin,PI,sqrt,floor,exp}=Math
const width=1920, height=1080
const aim=process.argv.includes('--aim')
const asset=buildActor(false)
if(aim)asset.pose(.184,'Basic')
else asset.pose(0,'Idle')
asset.root.updateMatrixWorld(true)
const meshes=[],lens=[]
asset.root.traverse(o=>{
  if(!o.isMesh)return
  ;(o.material.name==='visor'?lens:meshes).push(o)
})
const infantry=(aim?[
  {x:-1.44,z:.24,scale:1,yaw:.81,team:[.082,.394,.98]},
  {x:1.36,z:-.52,scale:1,yaw:-2.42,team:[.95,.18,.091]}
]:[
  {x:-1.02,z:.02,scale:1,yaw:-.35,team:[.082,.394,.98]},
  {x:1.095,z:-.78,scale:.935,yaw:-2.22,team:[.95,.18,.091]}
]).map(unit=>({...unit,world:new Matrix4().makeTranslation(unit.x,0,unit.z)
  .multiply(new Matrix4().makeRotationY(unit.yaw)).scale(new Vector3().setScalar(unit.scale))}))

// Each sample projects all the actual mesh triangles along a different ray
// from the key strip. Penumbrae grow wider above the deck but soles stay sharp.
function shadowMap(){
  const w=960,h=1024,s=168,samples=32
  const counts=new Uint8Array(w*h), mask=new Uint8Array(w*h)
  const geometry=[]
  for(const {world} of infantry)for(const mesh of meshes){
    const g=mesh.geometry
    const position=g.attributes.position.clone().applyMatrix4(new Matrix4().multiplyMatrices(world,mesh.matrixWorld))
    geometry.push({p:position.array,ix:g.index.array,a:new Float32Array(position.count*2)})
  }
  for(let sample=0;sample<samples;sample++){
    mask.fill(0)
    const r=sqrt((sample+.5)/samples),angle=sample*2.399963
    const dx=.33+.39*r*cos(angle),dz=-.52+.33*r*sin(angle)
    for(const {p,ix,a} of geometry){
      for(let i=0,j=0;i<p.length;i+=3,j+=2){
        a[j]=w*.5+s*(p[i]+p[i+1]*dx)
        a[j+1]=h*.69+s*(p[i+2]+p[i+1]*dz)
      }
      for(let i=0;i<ix.length;i+=3){
        const A=2*ix[i],B=2*ix[i+1],C=2*ix[i+2]
        const x=a[A],y=a[A+1],u=a[B]-x,v=a[B+1]-y,t=a[C]-x,q=a[C+1]-y
        const det=u*q-v*t
        if(Math.abs(det)<.00001)continue
        const left=max(0,Math.ceil(x+min(0,u,t))),right=min(w-1,floor(x+max(0,u,t)))
        const top=max(0,Math.ceil(y+min(0,v,q))),bottom=min(h-1,floor(y+max(0,v,q)))
        const du=q/det,dv=-v/det
        for(let j=top;j<=bottom;j++){
          let b=(left-x)*du-(j-y)*t/det,c=(left-x)*dv+(j-y)*u/det
          for(let k=j*w+left;k<=j*w+right;k++,b+=du,c+=dv)
            if(b>=0&&c>=0&&b+c<=1)mask[k]=1
        }
      }
    }
    for(let k=0;k<mask.length;k++)counts[k]+=mask[k]
  }
  return (x,z)=>{
    const u=x*s+w*.5,v=z*s+h*.69
    if(u<1||u>=w-1||v<1||v>=h-1)return 0
    const i=floor(u),j=floor(v),a=u-i,b=v-j,k=i+j*w
    return ((1-b)*((1-a)*counts[k]+a*counts[k+1])+b*((1-a)*counts[k+w]+a*counts[k+w+1]))/samples
  }
}

const shadow=shadowMap()
const cameraPitch=aim?.70:.204,scale=aim?649:760,centerY=1.122
const view=new Matrix4().makeRotationX(cameraPitch).multiply(new Matrix4().makeTranslation(0,-centerY,.22))
const booth=new Booth(width)
const crop=width-height
const sat=x=>max(0,min(1,x))
function deck(){
  const {w,rgb}=booth
  let seed=756
  for(let j=crop;j<crop+height*2;j++){
    const y=(width-j)/scale
    const z=(-y-centerY*cos(cameraPitch))/sin(cameraPitch)-.22
    const fade=sat((z+4.8)*.68)
    const seamZ=Math.abs((z+.33)/1.88-Math.round((z+.33)/1.88))*1.88
    for(let i=0;i<w;i++){
      const x=(i-width)/scale
      const k=(i+w*j)*3
      const glow=exp(-.27*(x+.76)**2-.65*(y-.06)**2)
      const warm=exp(-.47*(x-2.12)**2-1.06*(y+.19)**2)
      seed=(Math.imul(seed,1664525)+1013904223)>>>0
      const noise=(seed/4294967296-.5)*(4+fade*11)
      let r=10+glow*26+warm*25,g=12+glow*39+warm*14,b=17+glow*56+warm*9
      if(fade>0){
        const pool=exp(-.112*x*x-.114*(z+.68)**2)
        const seamX=Math.abs(x/1.956-Math.round(x/1.956))*1.956
        const seam=min(seamX,seamZ)
        const cut=seam<.004?.25:seam<.008?1.22:1
        const light=(21+49*pool+3*cos(x*3+z*4))*cut*(1-.84*shadow(x,z))
        const mark=Math.abs(x)>2.04&&Math.abs(x)<2.44&&Math.abs(z-.19)<.049&&
          (Math.abs(x)+z*.56)% .098<.064
        r+=(light*.822+warm*17+mark*74-r)*fade
        g+=(light*.90+warm*8+mark*39-g)*fade
        b+=(light*1.03+mark*9-b)*fade
      }
      rgb[k]=r+noise
      rgb[k+1]=g+noise
      rgb[k+2]=b+noise
    }
  }
}

booth.depth.fill(-Infinity)
deck()
for(const layer of [meshes,lens])for(const {world,team} of infantry){
  const m=new Matrix4().multiplyMatrices(view,world)
  for(const mesh of layer)booth.draw(mesh,m,scale,team,0,1)
}
// Resolve the cropped 16:9 region of the supersampled camera buffer.
const image=new ImageData(width,height)
const {w,rgb}=booth
for(let j=0;j<height;j++)for(let i=0;i<width;i++){
  const p=(j*width+i)*4,k=((crop+2*j)*w+2*i)*3
  for(let c=k;c<k+3;c++)image.data[p+c-k]=(rgb[c]+rgb[c+3]+rgb[c+3*w]+rgb[c+3*w+3])*.25
  image.data[p+3]=255
}
const canvas=createCanvas(width,height)
canvas.getContext('2d').putImageData(image,0,0)
const file=aim?'Marine-08-Aim.png':'Marine-08-Field.png'
await writeFile(new URL('../../../../../docs/units/marine/'+file,import.meta.url),canvas.encodeSync('png'))
