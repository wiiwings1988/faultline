import {dark,ease,mix,W} from './artwork.mjs'

// A square opening with a 9 texel radius admits an inset of three on
// all sides without clipping any of the four corners of the plotted map.
const mounts={
  terran:     [220,469,[139,141,137]],
  protoss:    [208,473,[226,169,92]],
  zerg:       [236,483,[160,79,107]],
  wc_human:   [207,605,[217,165,82]],
  wc_orc:     [215,611,[167,123,81]],
  wc_nightelf:[210,601,[148,119,182]],
  wc_undead:  [217,601,[143,160,165]],
}

function sample(a,x,y) {
  const u=Math.floor(x),v=Math.floor(y),i=v*W+u
  return mix(mix(a[i],a[i+1],x-u),mix(a[i+W],a[i+W+1],x-u),y-v)
}

// Set back the teeth into the carapace. Each point keeps a rigid core;
// blend out into the socket, leaving the long horns and the post alone.
function unhook(a,sacs) {
  const from=a.slice(),weights=sacs.slice()
  for(let y=211;y<696;y++) for(let x=25;x<388;x++) {
    const top=ease((y-211)/100)*ease((420-y)/65)
    const heel=ease((y-494)/84)*ease((688-y)/60)
    const west=ease((x-29)/58)*ease((151-x)/47)
    const east=ease((x-296)/73)*ease((388-x)/17)
    const dx=heel*(34*west*ease((638-y)/50)-27*east)
    const dy=top*(28*ease((x-42)/56)*ease((236-x)/68)+19*east)
      -heel*(20*ease((x-91)/40)*ease((293-x)/86)*ease((674-y)/49)+16*east)
    if(dx || dy){
      a[y*W+x]=sample(from,x+dx,y+dy)
      sacs[y*W+x]=weights[Math.round(y+dy)*W+Math.round(x+dx)]
    }
  }
}

// Set the metal / chitin lip down over the backing. Follow the original
// material right up to the four points, without rounding off the teeth.
function rebate(raw,p,d,tint) {
  const px=raw[p], value=Math.max(px&255,px>>>8&255,px>>>16&255)
  const k=.19+.04*Math.sin(d*.49)+.17*Math.exp(-((d-8)**2)/7)+.029*Math.cos(.119*(p%W)+.081*Math.floor(p/W))
  let liner=0xff000000
  for(let c=0;c<3;c++)liner|=Math.round(tint[c]*k)<<(8*c)
  return mix(liner,px,ease((value-4)/21))
}

export function squareRadar(src,out) {
  const {race,die}=src, [cx,cy,tint]=mounts[race]
  const half=Math.round(80/die.pitch)+3, radius=9
  const a=out.pixels
  if(race==='zerg')unhook(a,out.sacs)
  const raw=a.slice()
  // Trace each edge of the old recess radially. Resample only the inner
  // moulding. A continuous outer rim protects the silhouettes, animation
  // anchors, socket rail and upper owl face from this change.
  const count=2048,dist=new Float32Array(count)
  for(let j=0;j<count;j++){
    const angle=j*2*Math.PI/count,dx=Math.cos(angle),dy=Math.sin(angle)
    let n=half-68
    for(;n<half*1.65;n+=.5) {
      const x=Math.floor(cx+dx*n),y=Math.floor(cy+dy*n)
      if(!dark(raw[y*W+x])&&!dark(raw[Math.floor(cy+dy*(n+1))*W+Math.floor(cx+dx*(n+1))]))break
    }
    dist[j]=n
  }
  const limit=half+56,left=die.radarRail.slots.ping[0]-6
  for(let y=cy-limit;y<cy+limit;y++) for(let x=cx-limit;x<Math.min(left,cx+limit);x++){
    const u=x+.5-cx,v=y+.5-cy
    const dx=Math.abs(u)-half+radius,dy=Math.abs(v)-half+radius
    const d=Math.hypot(Math.max(dx,0),Math.max(dy,0))+Math.min(Math.max(dx,dy),0)-radius
    const p=y*W+x
    if(d<0){a[p]=0xff000000;continue}
    if(d>=52)continue
    const length=Math.hypot(u,v),cos=u/length,sin=v/length
    const angle=Math.atan2(v,u)*count/(2*Math.PI)+count
    const j=Math.floor(angle),offset=angle-j
    let old=0
    for(let k=-3;k<=3;k++)old+=((1-offset)*dist[(j+k)%count]+offset*dist[(j+k+1)%count])/7
    const delta=old-(length-d/Math.max(Math.abs(cos),Math.abs(sin)))
    const reach=Math.min(51,24+.96*Math.abs(delta))
    const shift=delta*(1-ease(d/reach))*ease((left-x)/15)
    let color=sample(raw,x+cos*shift,y+sin*shift)
    // Stay in material outside the glass edge. Small differences in the
    // original fillet radii are finished with a continuous bevel.
    if(race==='zerg' || race==='terran')color=rebate(raw,p,d,tint)
    const light=.65+.25*(.45*cos+sin)
    const shine=d<1?.22:d<2.4?light*1.34:d<4?light*.72:.22
    if(d<6){
      let metal=0xff000000
      for(let c=0;c<3;c++)metal|=Math.min(255,Math.round(tint[c]*shine))<<(8*c)
      color=mix(metal,color,ease((d-3.5)/2.5))
    }
    a[p]=mix(raw[p],color,ease((left-x)/6))
  }
  const box=h=>[cx-h,cy-h,cx+h,cy+h]
  return {radar:box(half),radarPlot:box(half-3),radarRadius:radius}
}
