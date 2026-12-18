import {Vector3} from 'three'

// Compare anatomical landmarks, not the raw bone hierarchy: the two suits
// attach the backpack, shield, gun and armour to different sets of helpers.
function joints(root,original){
  const point=(name,offset=0)=>({node:root.getObjectByName(name),offset,p:new Vector3()})
  const pelvis=point(original?'Root':'Pelvis')
  const head=point(original?'BoneHead':'Helmet')
  const limbs=['R','L'].map(side=>{
    if(original)return [
      point('BoneLeg'+side),point('BoneCalf'+side),point('BoneFoot'+side),
      point('BoneArm'+side),point('BoneForeArm'+side),point('BoneHand'+side)
    ]
    // A3's forearm spans 0.5 local metres, scaled by the hand IK solver.
    return [
      point('Thigh_'+side),point('Shin_'+side),point('Boot_'+side),
      point('Upper_'+side),point('Forearm_'+side),point('Forearm_'+side,-.5)
    ]
  })
  const spine=original?[point('BoneSpine01'),point('BoneSpine02'),point('BoneShoulderR')]:[]
  const muzzle=root.getObjectByName('Muzzle')?point('Muzzle'):null
  return {pelvis,head,limbs,spine,muzzle,all:[pelvis,head,...limbs.flat(),...spine,...(muzzle?[muzzle]:[])]}
}

export class JointOverlay {
  canvas=document.createElement('canvas')
  constructor(reference,marine,rebound){
    this.canvas.setAttribute('aria-hidden','true')
    this.canvas.style.pointerEvents='none'
    this.canvas.hidden=true
    this.live=joints(reference.live.root,true)
    this.fall=joints(reference.fall.root,true)
    this.marine=marine?joints(marine.rig,marine.rig.name==='Root'):null
    this.rebound=rebound.sharedSkeleton?null:joints(rebound.rig,true)
  }
  draw(state,camera,screen,toes){
    const canvas=this.canvas
    canvas.hidden=!state.bones
    if(!state.bones)return
    if(canvas.width!==screen.width||canvas.height!==screen.height){
      canvas.width=screen.width
      canvas.height=screen.height
    }
    const ctx=canvas.getContext('2d')
    const w=canvas.width/(state.solo?1:2),h=canvas.height,px=canvas.width/Math.max(1,screen.clientWidth)
    ctx.clearRect(0,0,canvas.width,h)
    ctx.save()
    const source=state.clip===3?this.fall:this.live
    if(!state.solo){
      this.drawRig(ctx,camera,source,w,h,px)
      ctx.translate(w,0)
    }
    this.drawRig(ctx,camera,state.drive==='full'||!this.marine?(this.rebound??source):this.marine,w,h,px,toes)
    ctx.restore()
  }
  drawRig(ctx,camera,rig,w,h,px,toes){
    ctx.save()
    ctx.beginPath();ctx.rect(0,0,w,h);ctx.clip()
    const {pelvis,head,limbs,spine,muzzle}=rig
    for(const {node,p,offset} of rig.all){
      p.set(0,offset,0).applyMatrix4(node.matrixWorld).project(camera)
      p.x=(1+p.x)*w/2
      p.y=(1-p.y)*h/2
    }
    ctx.lineJoin=ctx.lineCap='round'
    function path(color,...points){
      ctx.beginPath()
      ctx.moveTo(points[0].p.x,points[0].p.y)
      for(let i=1;i<points.length;i++)ctx.lineTo(points[i].p.x,points[i].p.y)
      ctx.strokeStyle='#06101cdc';ctx.lineWidth=4*px;ctx.stroke()
      ctx.strokeStyle=color;ctx.lineWidth=1.8*px;ctx.stroke()
      for(const {p} of points){
        ctx.beginPath();ctx.arc(p.x,p.y,px*3,0,Math.PI*2)
        ctx.fillStyle=color;ctx.fill()
        ctx.strokeStyle='#07121e';ctx.lineWidth=1.2*px;ctx.stroke()
      }
    }
    const chest=spine.at(-1)??{p:new Vector3().lerpVectors(limbs[0][3].p,limbs[1][3].p,.5)}
    for(const [i,[hip,knee,foot,shoulder,elbow,hand]] of limbs.entries()){
      const color=i?'#62f2dd':'#ffc16b'
      path(color,pelvis,hip,knee,foot)
      if(toes){
        const toe=toes[i?'L':'R']
        const marker=point=>{
          const p=point.clone().project(camera)
          p.x=(1+p.x)*w/2
          p.y=(1-p.y)*h/2
          return {p}
        }
        path(color,foot,marker(toe.pivot),marker(toe.tip))
      }
      path(color,chest,shoulder,elbow,hand)
    }
    path('#fff',pelvis,...(spine.length?spine:[chest]),head)
    if(muzzle)path('#f29c7e',limbs[0][5],muzzle)
    ctx.restore()
  }
}
