import {units} from './catalog.mjs'
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n))

export function resetCamera(s){
  const shot=s.id==='firebat'&&[2,3].includes(s.clip)
  const burst=s.id==='marine'&&s.clip===2
  const vent=s.id==='firebat'&&s.clip===4
  const unit=units[s.id]
  const part=unit.parts?.[s.part]
  s.angle=s.field?.38:shot?1.13:burst?.84:vent?.7:(part?.angle??unit.angle)
  s.elevation=s.field?.83:shot?.35:burst?.28:vent?.45:(part?.elevation??unit.elevation)
  s.zoom=1;s.spin=false
}

export function resize(stage,s){
  const host=stage.canvas.parentElement
  const w=host.clientWidth,h=host.clientHeight
  s.compact=innerWidth<=900||w/h<1.1
  const small=innerWidth<=715||innerWidth/innerHeight<=.8
  const top=small?98:h<=585?51:Math.max(70,h*.095)
  const bottom=small?115:h<=585?83:Math.max(116,h*.14)
  s.fit=clamp((h-top-bottom)/(.764*h),.41,1)
  s.rise=clamp((bottom-top)*.5/h,-.08,.09)
  if(units[s.id].still&&s.reference){
    const crop=document.querySelector('#art .artcrop').getBoundingClientRect()
    const panel=host.getBoundingClientRect()
    if(crop.height&&panel.height){
      s.fit=crop.height/panel.height
      s.rise=.5-(crop.top-panel.top+crop.height/2)/panel.height
    }
  }
  const scale=Math.min(devicePixelRatio||1,Math.sqrt((s.field?2220000:3800000)/(w*h)),2.2)
  stage.resize(Math.max(2,Math.round(w*scale)),Math.max(2,Math.round(h*scale)))
}

export function cameraControls(host,s,refresh){
  const pointers=new Map()
  function zoom(mult){s.zoom=clamp(s.zoom*mult,.49,3.6);refresh()}
  function spin(on){s.spin=on;refresh()}
  const distance=()=>{
    const [a,b]=pointers.values()
    return Math.max(5,Math.hypot(a.x-b.x,a.y-b.y))
  }
  host.addEventListener('wheel',e=>{
    e.preventDefault()
    zoom(Math.exp(-clamp(e.deltaY*(e.deltaMode?14:1),-160,160)*.00165))
  },{passive:false})
  host.onpointerdown=e=>{
    if(e.button!==0)return
    host.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId,e)
    spin(false)
  }
  host.onpointermove=e=>{
    const last=pointers.get(e.pointerId)
    if(!last)return
    const dist=pointers.size>1?distance():0
    pointers.set(e.pointerId,e)
    if(dist){zoom(distance()/dist);return}
    const gain=4.5/Math.max(480,Math.min(innerWidth,innerHeight))
    s.angle-=(e.x-last.x)*gain
    s.elevation=clamp(s.elevation+(e.y-last.y)*gain,Math.min(.035,units[s.id].elevation),1.5)
    refresh()
  }
  host.onpointerup=host.onpointercancel=host.onlostpointercapture=e=>pointers.delete(e.pointerId)
  host.ondblclick=()=>{resetCamera(s);refresh()}
  return {
    spin:()=>spin(!s.spin),zoomIn:()=>zoom(1.2),zoomOut:()=>zoom(1/1.2),
    reset:host.ondblclick,
    orbit:()=>{s.elevation=40*Math.PI/180;s.angle=.71;s.zoom=1;spin(false)}
  }
}
