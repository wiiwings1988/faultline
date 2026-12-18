import {RIFLE_PULSES} from '../models/marine/flash.mjs'

// Local presentation clock in seconds. No callbacks into unit commands or audio.
export const COMMS_DURATIONS=Object.freeze({
  demo:10.8,idle:4.6,select:1.55,ack:1.5,fire:1.95,stim:1.45,critical:1.8,lost:1.65
})
const reel=[
  [0,'idle'],[1,'select'],[2.55,'ack'],[4.05,'fire'],
  [6,'stim'],[7.45,'critical'],[9.25,'lost']
]
const scene=time=>reel.findLast(([start])=>time>=start)
export const commsMode=time=>scene(time)[1]
const clamp=x=>Math.max(0,Math.min(1,x))
const peak=(t,at,width)=>Math.exp(-(((t-at)/width)**2))

// Row-major cels in one colour bank. Each change of angle, gaze, mouth shape
// and expression is hand-timed. The helmet remains rigid during the nod.
const keys={
  idle:[[0,0],[.54,1],[.65,0],[1.68,2],[1.97,10],[2.65,0],[3.72,1],[3.82,9]],
  select:[[0,0],[.07,10],[.155,11],[.205,12],[.25,13],[.305,14],
    [.64,15],[.695,16],[.75,17],[.83,16],[.89,15],[.95,14],
    [1.22,13],[1.27,12],[1.315,11],[1.37,10],[1.45,2]],
  ack:[[0,2],[.13,3],[.21,5],[.31,3],[.38,0],[.49,3],[.56,4],[.65,3],
    [.745,5],[.8,0],[1.02,1],[1.11,0]],
  fire:[[0,0],[.075,6],[.78,0],[.89,6],[1.64,3],[1.78,0]],
  stim:[[0,0],[.12,8],[.26,6],[.415,4],[.56,3],[.66,6],[.87,0],
    [.94,10],[1.01,11],[1.06,12],[1.125,13],[1.18,14],[1.27,15],[1.33,16]],
  critical:[[0,16],[.095,17],[.21,8],[.42,6],[.58,3],[.87,0],[1.01,1],
    [1.18,3],[1.42,6],[1.68,3]],
  lost:[[0,3],[.105,8],[.29,1]]
}

function exposure(mode,t){
  if(mode!=='fire')return 0
  const age=(t-.10)%.85
  if(t<.08||t>1.64)return 0
  return Math.max(...RIFLE_PULSES.map(at=>peak(age,at,age<at?.018:.047)))
}

// A fixed focal plane. Crop into the overscan for tiny suit movement and
// damped recoil, always preserving the actual drawing's aspect ratio.
function portrait(ctx,image,team,index,flash,time,mode,t){
  const tile=image.width/6
  const kick=mode==='critical'?peak(t,.22,.095):mode==='lost'?peak(t,.1,.065):0
  const breathing=Math.sin(time*2.52-.68)+.23*Math.sin(time*5.04)
  const x=-6+1.05*Math.sin(3.19*time)+flash*2.6-kick*3.8
  const y=-6+2.0*breathing-flash*3.2+kick*3
  const bank=team==='red'?3:0
  const paint=frame=>ctx.drawImage(image,
    (bank+frame%3)*tile+2,Math.floor(frame/3)*tile+2,tile-4,tile-4,x,y,396,396)
  paint(index)
  if(flash>.003&&index===6){
    ctx.globalAlpha=flash
    paint(7)
    ctx.globalAlpha=1
  }
}

function glow(ctx,x,y,r,color,intensity){
  if(intensity<.002)return
  const gradient=ctx.createRadialGradient(x,y,0,x,y,r)
  gradient.addColorStop(0,'rgba('+color+','+intensity+')')
  gradient.addColorStop(1,'rgba('+color+',0)')
  ctx.fillStyle=gradient
  ctx.fillRect(x-r,y-r,r*2,r*2)
}

function visor(ctx,team,mode,t,clock,flash){
  const tint=team==='red'?'255,55,26':'44,132,255'
  const led=mode==='ack'&&t>.125&&t<.82?.65+.25*Math.sin(t*36):.16
  ctx.save()
  ctx.beginPath()
  ctx.ellipse(181,131,183,190,-.1,0,Math.PI*2)
  ctx.clip()
  ctx.globalCompositeOperation='screen'
  glow(ctx,28+11*Math.sin(clock*1.63),76,134,tint,.16)
  glow(ctx,316,219,32,tint,led)
  glow(ctx,285,50+18*Math.cos(clock*1.2),172,tint,.085)
  if(flash)glow(ctx,20,145,235,'255,148,51',.31*flash)
  if(mode==='stim'){
    const lift=peak(t,.2,.15)+.38*peak(t,.57,.27)
    glow(ctx,144,307,257,'123,252,173',.42*lift)
  }
  if(mode==='critical'||mode==='lost'){
    const alarm=mode==='lost'?peak(t,.13,.24):peak(t,.20,.18)+.64*peak(t,1.08,.25)
    glow(ctx,275,23,314,'255,44,11',alarm*.56)
  }
  ctx.restore()
}

function crt(ctx,time){
  const falloff=ctx.createRadialGradient(187,168,109,187,168,283)
  falloff.addColorStop(0,'rgba(0,5,9,0)')
  falloff.addColorStop(1,'rgba(0,5,9,.71)')
  ctx.fillStyle=falloff
  ctx.fillRect(0,0,384,384)
  ctx.fillStyle='rgba(3,11,15,.13)'
  for(let y=1;y<384;y+=3)ctx.fillRect(0,y,384,1)
  const y=(time*68)%510-64
  const sweep=ctx.createLinearGradient(0,y-54,0,y+54)
  sweep.addColorStop(0,'rgba(121,197,219,0)')
  sweep.addColorStop(.5,'rgba(121,197,219,.043)')
  sweep.addColorStop(1,'rgba(121,197,219,0)')
  ctx.fillStyle=sweep
  ctx.fillRect(0,y-54,384,108)
}

function signalLoss(ctx,t){
  if(t<.18)return
  // Time-seeded analogue noise keeps paused frames and timeline scrubbing stable.
  let seed=1+Math.floor(t*29)
  const noise=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
  const dropout=clamp((t-.38)/.19)
  ctx.fillStyle='rgba(2,8,11,'+dropout+')'
  ctx.fillRect(0,0,384,384)
  const scatter=.58*peak(t,.5,.26)+.085
  for(let i=0;i<100;i++){
    ctx.fillStyle='rgba(150,186,189,'+(noise()*scatter)+')'
    ctx.fillRect(noise()*508-140,Math.floor(noise()*384),noise()*209,noise()*2)
  }
  const width=384*clamp((.99-t)/.31)
  ctx.fillStyle='rgba(201,252,255,'+peak(t,.59,.12)+')'
  ctx.fillRect((384-width)/2,191,width,2)
  glow(ctx,192,192,84,'141,221,235',.35*peak(t,.63,.12))
}

export function drawComms(ctx,image,{time,mode,team,clock=time,screen=true}){
  const [start,action]=mode==='demo'?scene(time):[0,mode]
  const t=time-start
  const index=keys[action].findLast(([at])=>t>=at)[1]
  const flash=exposure(action,t)
  ctx.save()
  ctx.setTransform(ctx.canvas.width/384,0,0,ctx.canvas.height/384,0,0)
  portrait(ctx,image,team,index,flash,clock,action,t)
  visor(ctx,team,action,t,clock,flash)
  if(action==='lost')signalLoss(ctx,t)
  // The in-game console already has its own glass and scan-line treatment.
  if(screen)crt(ctx,clock)
  ctx.restore()
}
