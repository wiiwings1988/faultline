import {dieFor, instruments} from './layout.mjs'

// The masters have black instrument cutouts. Only the connected interior is
// glass: excluded shadows in the shell must never turn into extra pinholes.
// Computed once per decoded race, never from the map or portrait frames.
function glassMask(image, box) {
  const {l,t,r,b}=box
  const w=r-l,h=b-t
  const canvas=document.createElement('canvas')
  canvas.width=w
  canvas.height=h
  const ctx=canvas.getContext('2d')
  ctx.drawImage(image,l,t,w,h,0,0,w,h)
  const pixels=ctx.getImageData(0,0,w,h)
  const rgba=pixels.data
  const seen=new Uint8Array(w*h)
  const queue=new Uint32Array(w*h)
  let head=0,tail=0
  function visit(p) {
    if (seen[p]) return
    seen[p]=1
    const i=p*4
    if (rgba[i+3]>200 && Math.max(rgba[i],rgba[i+1],rgba[i+2])<16) queue[tail++]=p
  }
  visit(Math.floor(h/2)*w+Math.floor(w/2))
  while (head<tail) {
    const i=queue[head++]
    if (i%w>0) visit(i-1)
    if (i%w<w-1) visit(i+1)
    if (i>=w) visit(i-w)
    if (i<w*(h-1)) visit(i+w)
  }
  rgba.fill(0)
  for (let j=0;j<tail;j++) rgba[4*queue[j]+3]=255
  ctx.putImageData(pixels,0,0)
  return 'url('+canvas.toDataURL('image/png')+')'
}

export function windowStyles(race,image,cover,rules) {
  const {
    radar,radarPlot,radio,inventory,railSlots,radarIconSize,side,gapX,gapY,
    inspectorLeft,inspectorRight,inspectorTop,inspectorBottom,
    selection,selectionEnd,invRight,invTop,invBottom,invWidth,invHeight,
    cardRight,cardTop,cardBottom,cardWidth,cardHeight,top,cutoff,
  }=instruments(race,rules)
  const vars={}
  // Reuse the decoded die for the council's crowns, rails and posts.
  if (race.startsWith('wc_')) {
    vars['--council-atlas']='url("'+image.src+'")'
    vars['--council-crown-x']=String(116+(dieFor(race,rules).portraitShiftDx??0))
  }
  for (const [name,box] of Object.entries({radar,radio,...(inventory?{inventory}:{})})) {
    const prefix='--well-'+name+'-'
    vars[prefix+'mask']=glassMask(image,box)
    if (name==='radar') {
      vars[prefix+'inset']=(radarPlot.y-radar.y)+'px '+(radarPlot.x-radar.x)+'px'
    }
    for (const key of ['x','y','width','height']) vars[prefix+key]=box[key]+'px'
  }
  if (radio.x>=0) {
    vars['--well-radio-left']=radio.x+'px'
    vars['--well-radio-right']='auto'
  } else {
    vars['--well-radio-left']='auto'
    vars['--well-radio-right']=(-radio.x-radio.width)+'px'
  }
  if (inventory) {
    vars['--well-inventory-right']=(-inventory.x-inventory.width)+'px'
    vars['--well-inventory-cover']=cover ? 'url("'+cover+'")' : 'none'
  } else {
    vars['--well-inventory-right']='auto'
    vars['--well-inventory-cover']='none'
  }
  vars['--rail-icon-size']=radarIconSize+'px'
  for (const [slotName,box] of Object.entries(railSlots)) {
    const p='--rail-'+slotName+'-'
    vars[p+'x']=box.x+'px'
    vars[p+'y']=box.y+'px'
    vars[p+'w']=box.width+'px'
    vars[p+'h']=box.height+'px'
  }
  for (const [name,v] of Object.entries({
    side,gapX,gapY,
    inspectorLeft,inspectorRight,inspectorTop,inspectorBottom,
    selection,selectionEnd,
    ...(invRight!==undefined ? {invRight,invTop,invBottom,invWidth,invHeight} : {}),
    cardRight,cardTop,cardBottom,cardWidth,cardHeight,top,cutoff,
  })) {
    vars['--socket-'+name]=v+'px'
  }
  return vars
}
