import {Vector3} from 'three'

// Both suits have rigid meshes with identity inverse binds. The origins
// of those matrices do not coincide with the anatomical knee and ankle.
function outline(rig,legs,toes){
  const at=name=>rig.getObjectByName(name).getWorldPosition(new Vector3())
  const pelvis=legs[0].hip.clone().lerp(legs[1].hip,.5),chest=at('Chassis')
  const spans=[['#ffffff',[pelvis,chest,at('Helmet')]]]
  for(const [i,side] of ['R','L'].entries()){
    const leg=legs[i],tint=i?'#62f2dd':'#ffc16b'
    spans.push([tint,[pelvis,leg.hip,leg.knee,leg.ankle]])
    if(toes)spans.push([tint,[leg.ankle,toes[side].pivot,toes[side].tip]])
    spans.push([tint,[chest,at('Upper_'+side),at('Elbow_'+side),at('Flare_'+side)]])
  }
  return spans
}
export class FirebatGuide {
  canvas=document.createElement('canvas')
  constructor(original,trial){
    this.canvas.hidden=true
    this.canvas.setAttribute('aria-hidden','true')
    this.canvas.style.pointerEvents='none'
    this.original=()=>outline(original.rig,original.march.legs)
    this.trial=()=>outline(trial.rig,trial.legs.map(s=>s.leg),trial.toeInfo)
  }
  draw(state,camera,screen){
    const c=this.canvas
    c.hidden=!state.bones
    if(c.hidden)return
    if(c.width!==screen.width||c.height!==screen.height){
      c.width=screen.width;c.height=screen.height
    }
    const g=c.getContext('2d')
    const w=c.width/(state.solo?1:2),h=c.height,dpr=c.width/Math.max(1,screen.clientWidth)
    g.clearRect(0,0,c.width,h)
    const columns=state.solo?[this.trial]:[this.original,this.trial]
    for(const [col,get] of columns.entries()){
      g.save()
      g.translate(col*w,0)
      g.beginPath();g.rect(0,0,w,h);g.clip()
      g.lineJoin=g.lineCap='round'
      for(const [color,points] of get()){
        const projected=points.map(p=>p.clone().project(camera)).map(p=>[(p.x+1)*w/2,(1-p.y)*h/2])
        g.beginPath()
        projected.forEach((p,i)=>i?g.lineTo(...p):g.moveTo(...p))
        g.lineWidth=4*dpr;g.strokeStyle='#06101edb';g.stroke()
        g.lineWidth=1.65*dpr;g.strokeStyle=color;g.stroke()
        for(const [x,y] of projected){
          g.beginPath();g.arc(x,y,dpr*3.2,0,2*Math.PI)
          g.fillStyle=color;g.fill();g.lineWidth=dpr;g.strokeStyle='#0c151e';g.stroke()
        }
      }
      g.restore()
    }
  }
}
