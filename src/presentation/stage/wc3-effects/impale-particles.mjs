// PLACEHOLDER_WC3. Original HD CORN texture references, with the classic
// PRE2 emission windows. The compiled particle graphs are never executed.
import * as T from 'three'
import {RENDER_ORDER} from '../../render-order.mjs'

const clay=new T.Color(0x95785a),soil=new T.Color(0x675344)
const fluid=new T.Color(0x87213c),flash=new T.Color(0xffce81)
const hash=n=>{const v=Math.sin(n*113.27)*17351.11;return v-Math.floor(v)}
function envelope(values,u,middle){
  return u<middle?T.MathUtils.lerp(values[0],values[1],u/middle):
    T.MathUtils.lerp(values[1],values[2],(u-middle)/(1-middle))
}

export class ImpaleParticles {
  constructor(group,image,pages){
    this.pages=pages
    this.map=new T.Texture(image)
    this.map.flipY=false
    this.map.generateMipmaps=false
    this.map.minFilter=this.map.magFilter=T.LinearFilter
    this.map.needsUpdate=true
    const geometry=new T.BufferGeometry(),quads=768
    const array=size=>new T.BufferAttribute(new Float32Array(4*quads*size),size).setUsage(T.DynamicDrawUsage)
    geometry.setAttribute('position',this.pos=array(3))
    geometry.setAttribute('color',this.color=array(4))
    geometry.setAttribute('uv',this.uv=array(2))
    const indices=[]
    for(let i=0;i<4*quads;i+=4)indices.push(i,i+1,i+2,i,i+2,i+3)
    geometry.setIndex(indices)
    this.attributes=[this.pos,this.color,this.uv]
    const material=new T.MeshBasicMaterial({map:this.map,vertexColors:true,transparent:true,
      depthWrite:false,side:T.DoubleSide,toneMapped:false})
    material.forceSinglePass=true
    this.mesh=new T.Mesh(geometry,material)
    this.mesh.name='AUim · Impale dust and impact'
    this.mesh.renderOrder=RENDER_ORDER.VFX_SMOKE
    this.mesh.frustumCulled=false
    this.mesh.visible=false
    this.mesh.raycast=()=>{}
    group.add(this.mesh)
  }

  begin(){this.cursor=0}

  sprite(page,frame,x,y,z,width,height,angle,color,opacity){
    if(opacity<.01 || this.cursor>=this.pos.count)return
    const [px,py,cell,n]=this.pages[page]
    const col=px+(frame%n)*cell,row=py+Math.floor(frame/n)*cell
    const cos=Math.cos(angle),sin=Math.sin(angle)
    for(let i=0;i<4;i++) {
      const right=i===1||i===2,bottom=i>=2
      const dx=(right?.5:-.5)*width,dy=(bottom?-.5:.5)*height
      const h=dx*sin+dy*cos
      // Use the same fixed battle-camera basis as the common effect brush.
      this.pos.setXYZ(this.cursor,x+dx*cos-dy*sin,y+h*.766,z-h*.643)
      this.color.setXYZW(this.cursor,color.r,color.g,color.b,opacity)
      this.uv.setXY(this.cursor++,(col+(right?cell-.5:.5))/this.map.image.width,
        (row+(bottom?cell-.5:.5))/this.map.image.height)
    }
  }

  emit(event,layer,t,hit) {
    if(this.cursor>=this.pos.count)return
    const seed=event.x*.51+event.z*.69+event.born
    if(hit && t<.35) {
      this.sprite('flash',0,event.x,event.ground+18,event.z,24,48,0,flash,1-t/.35)
    }
    // Keep the leading and settling dust of each cluster without letting
    // the emitter consume the draw budget for the spikes themselves.
    for(let i=0;i<layer.births.length;i+=hit?2:3) {
      const [born,speed,lift]=layer.births[i]
      const age=t-born
      if(age<0)break
      if(age>=layer.life)continue
      const k=seed+i*11,u=age/layer.life
      const speed0=speed*(1+(hash(k)*2-1)*layer.variance)
      const a=event.yaw+hash(k+1)*Math.PI*2
      const d=layer.width*Math.sqrt(hash(k+2))*.5
      const angle=layer.spread*hash(k+3)
      const distance=d+Math.sin(angle)*speed0*age
      const x=event.x+Math.cos(a)*distance,z=event.z+Math.sin(a)*distance
      const y=event.ground+lift+Math.cos(angle)*speed0*age-layer.gravity*age*age*.5
      if(y<event.ground)continue
      const alpha=envelope(layer.alpha,u,layer.split)
      const size=envelope(layer.size,u,layer.split)
      if(hit) {
        this.sprite('liquid',Math.floor(hash(k+4)*4),x,y,z,size*2,size*3,a,fluid,alpha)
      }else{
        const wispy=i%2===1
        this.sprite(wispy?'wispy':'dust',Math.floor(u*(wispy?4:64)),x,y,z,
          size*1.65,size*1.36,a,wispy?soil:clay,alpha*.76)
      }
    }
  }

  end(){
    this.mesh.visible=this.cursor>0
    if(!this.cursor)return
    this.mesh.geometry.setDrawRange(0,this.cursor*1.5)
    for(const attr of this.attributes) {
      attr.clearUpdateRanges()
      attr.addUpdateRange(0,attr.itemSize*this.cursor)
      attr.needsUpdate=true
    }
  }

  dispose() {
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
