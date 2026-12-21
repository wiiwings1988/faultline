// Each aperture has a source rectangle in atlas pixels and a destination in
// unscaled HUD units. The live displays and the relief use the same edges.
// X is relative to the left edge for the map and the right for the advisor.
const chart = (l,t,r,b,north,south) => ({
  l,t,r,b, x:17, y:20, width:180, height:180,
  // The teeth belong to the lip. Keep all four corners of the actual
  // tactical chart inside the uninterrupted part of the opening.
  north,south,margin:9,
})
const portrait = (l,t,r,b,y,end) => ({l,t,r,b, x:-601, y, width:124, height:end-y})

export const windows = {
  zerg: {
    radar: chart(87,335,387,637,390,579),
    radio: portrait(1140,330,1304,632,18,205),
  },
  protoss: {
    radar: chart(63,329,353,617,350,596),
    radio: portrait(1116,307,1302,580,10,193),
  },
  terran: {
    radar: chart(87,342,343,606,361,588),
    radio: portrait(1164,360,1335,611,26,205),
  },
}

// Remap only the surrounding glass, never the canvas holding map coordinates.
export function glassOffset(box,y) {
  const {t,b,height,north,south,margin}=box
  if (!margin) return (y-t)*height/(b-t)
  if (y<north) return (y-t)*margin/(north-t)
  if (y>south) return height-(b-y)*margin/(b-south)
  return margin+(y-north)*(height-2*margin)/(south-north)
}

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
  if (box.margin) {
    const mask=document.createElement('canvas')
    mask.width=w
    mask.height=box.height*3
    const dst=mask.getContext('2d')
    const edges=[t,box.north,box.south,b]
    for(let i=1;i<edges.length;i++) {
      const start=edges[i-1], end=edges[i]
      const y=glassOffset(box,start)*3
      dst.drawImage(canvas,0,start-t,w,end-start,0,y,w,glassOffset(box,end)*3-y)
    }
    return 'url('+mask.toDataURL('image/png')+')'
  }
  return 'url('+canvas.toDataURL('image/png')+')'
}

export function windowStyles(race,image) {
  const vars={}
  for (const [name,box] of Object.entries(windows[race])) {
    const prefix='--well-'+name+'-'
    vars[prefix+'mask']=glassMask(image,box)
    if (box.margin) vars[prefix+'margin']=box.margin+'px'
    for (const key of ['x','y','width','height']) vars[prefix+key]=box[key]+'px'
  }
  return vars
}
