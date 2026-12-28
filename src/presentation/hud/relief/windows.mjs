import {instruments} from './layout.mjs'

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
  // Maximum centred unobstructed square. A bone tooth can overhang the
  // surround, never the playable map. Work in source pixels at native aspect.
  let half=Math.min(w,h)/2
  for (let y=0;y<h;y++) for(let x=0;x<w;x++) {
    if (!rgba[4*(y*w+x)+3]) {
      half=Math.min(half,Math.max(Math.abs(x+.5-w/2),Math.abs(y+.5-h/2)))
    }
  }
  return {mask:'url('+canvas.toDataURL('image/png')+')', side:Math.floor((2*half-2)*box.width/w)}
}

export function windowStyles(race,image) {
  const {radar,radio,unit,selection,selectionEnd,skills,orders,top,cutoff}=instruments(race)
  const vars={}
  // Reuse the decoded die for the council's crowns, rails and posts.
  if (race.startsWith('wc_')) vars['--council-atlas']='url("'+image.src+'")'
  for (const [name,box] of Object.entries({radar,radio})) {
    const prefix='--well-'+name+'-'
    const {mask,side}=glassMask(image,box)
    vars[prefix+'mask']=mask
    if (name==='radar') {
      vars[prefix+'inset']=(box.height-side)/2+'px '+(box.width-side)/2+'px'
    }
    for (const key of ['x','y','width','height']) vars[prefix+key]=box[key]+'px'
  }
  for (const [name,v] of Object.entries({unit,selection,selectionEnd,skills,orders,top,cutoff})) {
    vars['--socket-'+name]=v+'px'
  }
  return vars
}
