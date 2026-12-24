import {
  BufferGeometry,Color,DynamicDrawUsage,Float32BufferAttribute,MathUtils,Mesh,
  Sphere,Vector3
} from 'three'

const {smoothstep:smooth}=MathUtils
const tau=Math.PI*2, cols=21, rows=21, count=cols*rows
const pin=new Vector3(),point=new Vector3(),back=new Vector3(),side=new Vector3()
const up=new Vector3(),rel=new Vector3(),normal=new Vector3()

// One rib-length panel, one shoulder wrap, and one free back panel.
// These replace only the cloth attached to A1. All armour, the steel clasp,
// the rear bridge, and the crest are on their own bones in the 01A skin.
const bibRows=16, bibCount=cols*bibRows
const yokeWidth=10, yokeRows=9
const total=count+bibCount+yokeRows*yokeWidth
export function releaseOldMantle(asset){
  const g=asset.geometry,slot=asset.slots.get('A1_Mantle')
  const index=g.index.array,kept=[]
  for(let i=0;i<index.length;i+=3){
    if(g.attributes.skinIndex.getX(index[i])!==slot)kept.push(index[i],index[i+1],index[i+2])
  }
  g.setIndex(kept)
  return 2*((cols-1)*(rows+bibRows-2)+(yokeWidth-1)*(yokeRows-1))-(index.length-kept.length)/3
}

const yoke=[
  [.060,.149,.003,-.111],[.066,.168,.032,-.086],
  [.071,.179,.053,-.051],[.074,.181,.064,-.014],
  [.075,.184,.064,.030],[.070,.185,.052,.064],
  [.061,.179,.025,.094],[.052,.172,-.018,.111],
  [.045,.162,-.065,.126]
]

// Distances in model metres. X is the wearer's left, Y up, Z forward.
// The short right corner clears the stock. The left corner reaches the thigh.
const pattern=Array.from({length:cols},(_,i)=>{
  const u=i/(cols-1)
  const notch=[0,0,.011,0,.002,0,.026,.003,0,.007,0,.019,0,.001,.006,0,.003,0,.022,0,.004][i]
  return {
    u, x0:-.088+.212*u, x1:-.145+.492*u,
    length:.374+.363*smooth(u,-.08,.83)-.103*smooth(u,.83,1)-notch,
    pleat:tau*(3.63*u+.085*Math.sin(u*tau)),edge:Math.min(u,1-u)
  }
})
const weight=new Float32Array(count)
for(let i=0;i<count;i++)weight[i]=smooth(Math.floor(i/cols),.7,5)

// A flexible grid with a pinned yoke, warp/weft lengths, shear diagonals and
// softer two-edge bending constraints. The woven surface itself casts shadows.
export class HalfCape{
  constructor(view,material){
    this.bone=view.joints[view.asset.slots.get('A1_Mantle')]
    this.chest=view.chest
    this.stream=0
    this.geometry=new BufferGeometry()
    const uv=[],color=[],indices=[],c=new Color()
    this.pos=Array.from({length:count},()=>new Vector3())
    this.last=this.pos.map(p=>p.clone())
    this.target=this.pos.map(p=>p.clone())
    this.links=[]
    const add=(a,b,strength)=>{
      this.links.push({a,b,strength,rest:this.target[a].distanceTo(this.target[b])})
    }
    this.drape(0,0,0)
    for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
      const k=j*cols+i,t=j/(rows-1),{u,edge}=pattern[i]
      uv.push(u,t)
      const shade=.68+.32*smooth(t,0,.24)
      c.setScalar(shade*(.89+.11*smooth(edge,0,.11)))
      color.push(c.r,c.g,c.b)
      if(j)add(k,k-cols,.94)
      if(i)add(k,k-1,.75)
      if(i&&j){
        indices.push(k-cols-1,k-cols,k,k-cols-1,k,k-1)
        add(k,k-cols-1,.31)
        add(k-1,k-cols,.31)
      }
      if(j>1)add(k,k-2*cols,.28)
      if(i>1)add(k,k-2,.19)
    }
    // Keep front, shoulder and back in a single draw. The front hem is
    // relatively sheltered, so only the lower edge and folds can swing.
    const panel=(start,w,h,reverse)=>{
      for(let j=0;j<h;j++)for(let i=0;i<w;i++){
        const u=i/(w-1),v=j/(h-1),k=start+j*w+i
        uv.push(u,v)
        const shade=reverse?.79+.21*smooth(v,0,.3):.9
        color.push(shade,shade,shade)
        if(!i||!j)continue
        if(reverse)indices.push(k-w-1,k,k-w,k-w-1,k-1,k)
        else indices.push(k-w-1,k-w,k,k-w-1,k,k-1)
      }
    }
    panel(count,cols,bibRows,true)
    panel(count+bibCount,yokeWidth,yokeRows,false)
    const g=this.geometry
    g.setIndex(indices)
    g.setAttribute('uv',new Float32BufferAttribute(uv,2))
    g.setAttribute('color',new Float32BufferAttribute(color,3))
    g.setAttribute('position',new Float32BufferAttribute(new Float32Array(3*total),3).setUsage(DynamicDrawUsage))
    const bind=g.attributes.position
    for(let i=0;i<count;i++)bind.setXYZ(i,this.target[i].x,this.target[i].y,this.target[i].z)
    this.front(bind,0,0,0)
    g.setAttribute('suitBind',bind.clone())
    g.boundingSphere=new Sphere(new Vector3(0,.78,0),2.6)
    this.mesh=new Mesh(g,material)
    this.mesh.name='GhostHalfCape'
    this.mesh.castShadow=this.mesh.receiveShadow=true
    view.local.add(this.mesh)
  }

  front(a,phase,flow,prone){
    // Chest-space cut. Scoop out the stock side, overhang the left ribs,
    // and roll the outer edge behind the support arm.
    const joint=this.key==='death-blast'?this.bone:this.chest
    const put=(k,x,y,z)=>{
      point.set(x,y,z).applyQuaternion(joint.quaternion).add(joint.position)
      a.setXYZ(k,point.x,Math.max(.005,point.y),point.z)
    }
    for(let j=0;j<bibRows;j++){
      const t=j/(bibRows-1)
      for(let i=0;i<cols;i++){
        const u=i/(cols-1)
        const gust=flow*Math.sin(phase*tau*2-3.2*t+2*u)
        const hem=.142+.238*smooth(u,.01,.69)-.12*smooth(u,.70,1)-
          (i===5||i===16?.013:0)
        const top=-.032+.060*smooth(u,.52,.96)
        const x=-.079+.249*u+t*(.046-.028*u)+.009*gust*t*t
        const y=top*(1-t)-hem*t+.005*gust*t*t
        const bound=smooth(t,0,.21)
        const gather=.009*Math.sin(18*u-4*t+1.1*Math.sin(6*u)+.45*gust)+
          .005*Math.sin(31*u+1.8*t)+.005*Math.cos(29*t-7*u)
        const cut=.153-1.36*x*x-.038*smooth(x,.139,.2)-.102*Math.max(0,-y-.16)
        const z=(.116-.053*smooth(u,.65,1))*(1-bound)+bound*(
          cut+gather+.014*t*t*(1-prone)+.007*t*t*gust)
        put(count+j*cols+i,x,y,z)
      }
    }
    // The seam wraps over the clavicle under the blue pauldron.
    for(let j=0;j<yokeRows;j++){
      const [inner,outer,height,forward]=yoke[j]
      for(let i=0;i<yokeWidth;i++){
        const u=i/(yokeWidth-1)
        const ridge=.005*Math.sin(u*12+j*.54)
        put(count+bibCount+j*yokeWidth+i,inner+(outer-inner)*u,
          height-.018*u+ridge,forward-.018*u*u+ridge)
      }
    }
  }

  drape(phase,flow,prone){
    // Build a curved support surface along the current collar, never in
    // camera space. Air bends the cloth progressively away from the spine.
    const bone=this.bone
    this.prone=prone
    pin.copy(bone.position)
    side.set(1,0,0).applyQuaternion(bone.quaternion)
    up.set(0,1,0).applyQuaternion(bone.quaternion)
    back.set(0,0,-1).applyQuaternion(bone.quaternion)
    for(let i=0;i<cols;i++){
      const {u,x0,x1,length,pleat}=pattern[i]
      let drop=0,depth=.116-1.56*x0*x0,previous=0
      for(let j=0;j<rows;j++){
        const t=j/(rows-1),f=smooth(t,0,.47)
        const distance=t*(.54+(length-.54)*t)
        const air=flow*smooth(t,.05,.8)
        const ripple=Math.sin(tau*(2*phase-.92*t+.18*u))
        const sweep=Math.sin(tau*(phase-.58*t-.24*u))
        // Small cross-currents travel out to the two corners at different
        // times. They keep moving through a loop boundary, but stop on pause.
        const gust=Math.sin(this.stream*4.6-4.2*t+2.35*u)+.48*Math.sin(this.stream*7.7-5.6*t-3.78*u)
        const theta=.125*(1-f)+.146*prone*smooth(t,.25,.82)+
          air*(.64+.19*ripple+.115*sweep+.16*(u-.5)+.145*gust)
        drop+=(distance-previous)*Math.cos(theta)
        depth+=(distance-previous)*Math.sin(theta)
        previous=distance
        const fold=(.008+.017*t)*Math.sin(pleat+.86*t+air*(.43*sweep+.47*gust))+
          .006*Math.sin(2*pleat-2.3*t)
        const x=x0+(x1-x0)*(.25*t+.75*smooth(t,0,.96))+
          air*(.039*sweep+.012*ripple+.023*gust)*t
        const relief=depth+.028*smooth(t,0,.16)+fold*smooth(t,0,.22)
        this.target[j*cols+i].copy(pin).addScaledVector(side,x)
          .addScaledVector(up,.010-drop-.014*Math.pow(u,6))
          .addScaledVector(back,relief)
      }
    }
  }

  constrain(){
    const {pos,links,target}=this
    // Alternate the sweep to avoid pulling the long corner toward one side.
    for(let pass=0;pass<4;pass++){
      for(let n=0;n<links.length;n++){
        const {a,b,strength,rest}=links[pass%2?n:links.length-1-n]
        const w=weight[a]+weight[b]
        if(!w)continue
        rel.subVectors(pos[b],pos[a])
        const length=rel.length()
        if(length<.00001)continue
        const delta=(length-rest)*strength/(length*w)
        pos[a].addScaledVector(rel,delta*weight[a])
        pos[b].addScaledVector(rel,-delta*weight[b])
      }
      for(let k=0;k<count;k++){
        const p=pos[k]
        if(!weight[k])p.copy(target[k])
        else{
          rel.subVectors(p,pin)
          const lateral=rel.dot(side),down=-rel.dot(up)
          // Rounded back plate, belt and upper leg envelope.
          const radius=.133+.031*smooth(down,.29,.45)-.82*lateral*lateral-
            .046*this.prone*smooth(down,.31,.58)
          const penetration=radius-rel.dot(back)
          if(penetration>0&&down>0)p.addScaledVector(back,penetration*smooth(down,0,.052))
        }
        p.y=Math.max(.004,p.y)
      }
    }
  }

  step(h,flow){
    const {pos,last,target}=this
    const drag=Math.exp(-h*(8+2*flow))
    for(let k=0;k<count;k++){
      const p=pos[k],old=last[k]
      if(!weight[k]){old.copy(p);p.copy(target[k]);continue}
      const t=Math.floor(k/cols)/(rows-1)
      // Damped Verlet integration. The top seam is stiffer than the hem.
      rel.subVectors(p,old).multiplyScalar(drag)
      old.copy(p)
      normal.subVectors(target[k],p)
      const spring=175+535*(1-t)**2
      p.add(rel).addScaledVector(normal,Math.min(.85,h*h*spring))
      p.y-=9.81*h*h*weight[k]
      p.z-=flow*6.4*h*h*t
    }
    this.constrain()
  }

  sample(key,time,duration,phase,flow){
    const {pos,target,last}=this
    const prone=smooth(normal.set(0,0,-1).applyQuaternion(this.chest.quaternion).y,.45,.94)
    // Keep time tied to the display (pause, speed change and backwards scrub).
    let dt=time-this.time
    if(dt<0&&dt+duration<.115&&!key.startsWith('death-'))dt+=duration
    const reset=key!==this.key||!Number.isFinite(dt)||dt<0||dt>.115
    if(!reset&&dt===0)return
    this.stream=reset?time*flow:this.stream+dt*flow
    this.drape(phase,flow,prone)
    if(reset){
      for(let k=0;k<count;k++){
        pos[k].copy(target[k])
        last[k].copy(pos[k])
      }
      this.constrain()
    }else{
      const steps=Math.ceil(dt*90)
      for(let i=0;i<steps;i++)this.step(dt/steps,flow)
    }
    this.key=key
    this.time=time
    const g=this.geometry,a=g.attributes.position
    for(let i=0;i<count;i++)a.setXYZ(i,pos[i].x,pos[i].y,pos[i].z)
    this.front(a,phase,flow,prone)
    a.needsUpdate=true
    g.computeVertexNormals()
  }
  dispose(){
    this.mesh.removeFromParent()
    this.geometry.dispose()
  }
}
