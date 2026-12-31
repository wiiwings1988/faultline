// PLACEHOLDER_SC1. Lobby map preview only. Each pixel samples the selected
// public layout, never the region installed in a running match.
import {coastalWalkable,hasRelief,mapLayout,mapSize,stormRegion} from '../../../../domain/shared.ts'

const clamp = (x,a,b) => Math.min(b,Math.max(a,x))
const water = 0, rock = 1, ground = 2, ramp = 3
const background = '#091115'
const finishes = {
  chart:{base:'#0b0e14',rock:'#5b4d3e',grid:'238,215,143',dye:[0,0,0]},
  terran:{base:background,rock:'#243035',grid:'173,210,214',dye:[0,0,0]},
  zerg:{base:'#150e15',rock:'#30242d',grid:'224,178,176',dye:[24,-17,-9]},
  protoss:{base:'#0c1020',rock:'#252a41',grid:'221,205,159',dye:[0,-7,15]}
}

function relief(ctx,region,coastal,size,w,h,finish) {
  const img = ctx.createImageData(w,h), rgb = img.data
  const chart = finish===finishes.chart
  const z = new Float32Array(w*h), type = new Uint8Array(w*h)
  const dx = size.width/w, dy = size.height/h
  const [red,green,blue] = finish.dye
  for (let y=0; y<h; ++y) {
    const wz = (y+.5)*dy
    for (let x=0; x<w; ++x) {
      const wx = (x+.5)*dx, k = x+y*w, c = k*4
      const p = region?.fieldAt(wx,wz)
      const wet = p ? (p.flooded ?? p.bed<=p.water) : coastal && !coastalWalkable({x:wx,y:wz})
      // Planar layouts have no elevation layer. They keep their shore and
      // obstruction outlines without inferred slopes, contours or shadows.
      const elevation = z[k] = p ? (wet ? p.water : p.bed) : 0
      const land = type[k] = wet ? water : p && !p.walk ? rock : p?.ramp ? ramp : ground
      const level = clamp(elevation/144,0,1), grass = p?.grass ?? 0
      if (chart) {
        // Pigment and shading are derived from the same sampled ground as
        // the magnifier. A wash never changes a cliff, ramp or shoreline.
        const fibre = (Math.imul((x*1973)^(y*9277),0x45d9f3b)>>>27)-16
        const ridge = clamp(p?.rock ?? 0,0,1)
        const leaf = clamp(grass,0,1)
        if (land===water) {
          const shoal = p ? 1-clamp((p.water-p.bed)/44,0,1) : .35
          rgb[c]=12+20*shoal
          rgb[c+1]=66+67*shoal+fibre*.33
          rgb[c+2]=92+48*shoal+fibre*.33
        } else if (land===rock) {
          const high=level*37+ridge*6+fibre*.62
          rgb[c]=59+high;rgb[c+1]=56+high;rgb[c+2]=48+high*.86
        } else {
          const sun = level*31 + fibre*(.32+leaf*.42) + (land===ramp ? 34 : 0)
          rgb[c]=139-94*leaf+sun
          rgb[c+1]=127-37*leaf+sun*.92
          rgb[c+2]=72-29*leaf+sun*.48
        }
      } else if (land===water) {
        const shallow = p ? 1-clamp((p.water-p.bed)/43,0,1) : .28
        rgb[c] = 22+12*shallow; rgb[c+1] = 43+18*shallow; rgb[c+2] = 56+20*shallow
      } else if (land===rock) {
        rgb[c] = 33+17*level; rgb[c+1] = 45+20*level; rgb[c+2] = 48+18*level
      } else {
        const rise = level*28 + (land===ramp ? 14 : 0)
        rgb[c] = 60+rise+grass*6
        rgb[c+1] = 82+rise+grass*10
        rgb[c+2] = 79+rise*.72-grass*3
      }
      rgb[c+3] = 255
    }
  }

  // Northwest hillshade. Sweep the light horizon diagonally using world
  // distances, so a hill casts the same shadow at both preview resolutions.
  const horizon = new Float32Array(w).fill(-Infinity)
  const stride = Math.hypot(dx,dy), step = dx+dy, interval = dx>29 ? 36 : 18
  for (let y=0; y<h; ++y) {
    for (let x=w-1; x>=0; --x) {
      const k = y*w+x, c = k*4, height = z[k], band = type[k]
      const west = x ? k-1 : k, east = x+1<w ? k+1 : k
      const north = y ? k-w : k, south = y+1<h ? k+w : k
      const gx = z[east]-z[west], gy = z[south]-z[north]
      const slope2 = gx*gx+gy*gy
      const horizonZ = horizon[x] = x ? Math.max(height,horizon[x-1]-stride*.87) : height
      let light = -clamp((horizonZ-height)*.52,0,19)
      if (band!==water && slope2>0) {
        const sun = (.49*gx+.57*gy+.66*step)/Math.sqrt(slope2+step*step)
        light += 47*(sun-.66)
        // A half-interval offset keeps perfectly flat terraces unmarked.
        // Fade subpixel contour fields on steep cliffs to avoid aliasing.
        const slope = Math.sqrt(slope2)*.5
        const line = Math.floor(height/interval)
        const dist = Math.abs(height-(line+.5)*interval)
        const coverage = clamp(1-dist/(.73*slope+.01),0,1)
        light += coverage*clamp(1.45-slope/interval,0,1)*(line%4===0 ? 28 : 17)
      }
      const a = type[west], b = type[east], d = type[north], e = type[south]
      if (band!==a || band!==b || band!==d || band!==e) {
        if (band===water) light += 11
        else if (a===water || b===water || d===water || e===water) light += 28
        else if (band===rock) light -= 5
        else if (a===rock || b===rock || d===rock || e===rock) light += 15
      }
      // Colour grade the relief only. The radar symbols retain their palette.
      const tint = band===water ? .23 : band===rock ? .53 : 1
      if(chart)light=light*1.32-6
      const gild = finish===finishes.protoss ? Math.max(0,light)*.32 : 0
      rgb[c] += light+red*tint+gild
      rgb[c+1] += light+green*tint+gild*.6
      rgb[c+2] += light*.88+blue*tint-gild
    }
  }
  return img
}

function grid(ctx,w,h,scale,colour) {
  // Anchor the grid at world (0,0) and keep square cells on rectangular maps.
  const pitch = scale*2**Math.ceil(Math.log2(clamp(Math.min(w,h)*.07,23,45)/scale))
  const lines = new Path2D(), ticks = new Path2D()
  for (let x=pitch; x<w; x+=pitch) {
    const cx = Math.floor(x)+.5
    lines.moveTo(cx,0); lines.lineTo(cx,h)
    for (let y=pitch; y<h; y+=pitch) {
      const cy = Math.floor(y)+.5
      ticks.moveTo(cx-2,cy); ticks.lineTo(cx+2,cy)
      ticks.moveTo(cx,cy-2); ticks.lineTo(cx,cy+2)
    }
  }
  for (let y=pitch; y<h; y+=pitch) {
    const cy = Math.floor(y)+.5
    lines.moveTo(0,cy); lines.lineTo(w,cy)
  }
  ctx.lineWidth = 1
  ctx.strokeStyle = 'rgba('+colour+',.105)'; ctx.stroke(lines)
  ctx.strokeStyle = 'rgba('+colour+',.22)'; ctx.stroke(ticks)
}

// On a temporarily undersized room map, only list the seats that fit.
const pickOrder = (a,b)=>(a.pick??a.index)-(b.pick??b.index)||a.team-b.team
export function chartSeats(seats,starts) {
  if(seats.length<=starts)return seats
  return [...seats].sort(pickOrder).slice(0,starts).sort((a,b)=>a.camp-b.camp)
}

// Preserve world sides and use the same pick order as the chosen rules.
function allocate(starts,homes,seats) {
  const order = [...seats].sort(pickOrder)
  const assigned = new Map(), remaining = new Set(starts)
  for (const seat of order) {
    if (!remaining.size) break
    const side = seat.team
    const home = homes[side] ?? starts.find(s=>s.team===side) ?? starts[side] ?? starts[0]
    let nearest, best = Infinity
    for (const p of remaining) {
      const d = (p.x-home.x)**2 + (p.y-home.y)**2
      if (d<best) { best=d; nearest=p }
    }
    assigned.set(nearest,seat)
    remaining.delete(nearest)
  }
  return assigned
}

// The pole is anchored to the real spawn. Turn the cloth inward near
// an edge and leave room above the first rank of starts for the flag.
function flag(ctx,x,y,u,seat,w) {
  const sign=x>w*.8 ? -1 : 1
  const h=Math.min(27*u,Math.max(13*u,y-2*u))
  ctx.save()
  ctx.translate(x,y)
  ctx.fillStyle='#12090080'
  ctx.beginPath();ctx.ellipse(2*u,u,8*u,3.1*u,0,0,Math.PI*2);ctx.fill()
  ctx.fillStyle=seat.color
  ctx.strokeStyle='#ffdf96';ctx.lineWidth=u
  ctx.beginPath();ctx.ellipse(0,0,5.3*u,2.65*u,0,0,Math.PI*2);ctx.fill();ctx.stroke()
  ctx.strokeStyle='#422212';ctx.lineWidth=2.6*u
  ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(0,-h);ctx.stroke()
  ctx.strokeStyle='#ffdd8c';ctx.lineWidth=1.2*u;ctx.stroke()
  ctx.translate(0,-h)
  const l=22*u*sign
  ctx.fillStyle=seat.color;ctx.lineWidth=.9*u
  ctx.beginPath();ctx.moveTo(0,0)
  ctx.bezierCurveTo(.37*l,-2*u,l*.6,6*u,l,6*u)
  ctx.quadraticCurveTo(.7*l,12*u,0,14*u)
  ctx.closePath();ctx.fill();ctx.stroke()
  ctx.font='bold '+Math.round(10.5*u)+'px Arial, sans-serif'
  ctx.lineWidth=2*u;ctx.strokeStyle='#1b100d';ctx.fillStyle='#fff9df'
  ctx.strokeText(String(seat.camp),l*.33,7*u)
  ctx.fillText(String(seat.camp),l*.33,7*u)
  ctx.restore()
}

function symbols(ctx,layout,vents,sx,sy,u,seats,large,forest,chartWidth) {
  const tau = Math.PI*2
  const px = p => p.x*sx, py = p => p.y*sy
  const ores = new Path2D(), gas = new Path2D()
  const dot = forest ? Math.max(.6,12*sx) : clamp(29*sx,1.32*u,2.14*u)
  for (const p of layout.ores) {
    const x=px(p), y=py(p)
    ores.moveTo(x-dot,y); ores.lineTo(x,y-dot*1.13)
    ores.lineTo(x+dot,y); ores.lineTo(x,y+dot*1.13); ores.closePath()
  }
  for (const p of vents) gas.rect(px(p)-2.2*u,py(p)-2.2*u,4.4*u,4.4*u)
  ctx.strokeStyle = background
  ctx.lineJoin = 'round'; ctx.lineWidth = 1.55*u
  if (!forest) ctx.stroke(ores)
  ctx.fillStyle = forest ? '#608452' : chartWidth ? '#40e9ff' : '#99e1e0'; ctx.fill(ores)
  if(chartWidth && !forest) {
    ctx.fillStyle='#d0faff'
    for(const p of layout.ores)ctx.fillRect(px(p)-dot*.45,py(p)-dot*.75,dot*.6,dot*.94)
  }
  ctx.stroke(gas); ctx.fillStyle = forest ? '#f6ce66' : '#c4d999'; ctx.fill(gas)
  ctx.fillStyle = '#243327'
  for (const p of vents) ctx.fillRect(px(p)-u,py(p)-u,2*u,2*u)

  const starts = layout.starts.length>=2 ? layout.starts : layout.homes
  const assigned = allocate(starts,layout.homes,seats)
  // Only the independent multiplayer radar uses viewer-relative colours.
  const ally = seats.find(s=>s.role==='self')?.team ?? 0
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  for (const p of starts) {
    const seat = assigned.get(p), numbered = large && seat
    if(chartWidth && seat){
      flag(ctx,px(p),py(p),u,seat,chartWidth)
      continue
    }
    const ink = !seat ? '#ffffff' : seat.team===ally ? '#84cffa' : '#ffac72'
    const ring = new Path2D(), core = new Path2D()
    const r = numbered ? Math.max(10,7.6*u) : clamp(117*sx,5.25*u,7.4*u)*(seat ? 1 : .77)
    ring.arc(px(p),py(p),r,0,tau)
    core.arc(px(p),py(p),r*(numbered ? .79 : .52),0,tau)
    ctx.lineWidth = u*2.8; ctx.strokeStyle = '#091115d9'; ctx.stroke(ring)
    ctx.lineWidth = u*1.27; ctx.strokeStyle = ink; ctx.stroke(ring)
    ctx.lineWidth = u*1.8; ctx.strokeStyle = background; ctx.stroke(core)
    ctx.fillStyle = ink; ctx.fill(core)
    if (numbered) {
      ctx.fillStyle = background
      ctx.font = 'bold '+Math.round(1.13*r)+'px Arial, sans-serif'
      ctx.fillText(String(seat.index),px(p),py(p)+.055*r,1.22*r)
    }
  }
}

// Keep the chart and both radar sizes independent. Seat changes repaint only overlays.
const rasters = new WeakMap()
function paintTactical(canvas,{entry,region},seats,accent,large) {
  const id = entry.kind==='official' ? entry.officialMapId : 'local'
  if (id==='local' && !region) throw new Error('缺少地图预览数据')
  const field = id==='local' ? region : hasRelief(id) ? stormRegion(id) : undefined
  const size = field?.size ?? mapSize(id), layout = field?.layout ?? mapLayout(id)
  const ctx = canvas.getContext('2d'), cw = canvas.width, ch = canvas.height
  if (!ctx || !cw || !ch) return
  const u = clamp(Math.min(cw,ch)/300,1,1.9), pad = Math.round(5*u)
  const scale = Math.min((cw-2*pad)/size.width,(ch-2*pad)/size.height)
  if (scale<=0) return
  const w = Math.max(1,Math.round(size.width*scale)), h = Math.max(1,Math.round(size.height*scale))
  const x = Math.floor((cw-w)/2), y = Math.floor((ch-h)/2)
  const sx = w/size.width, sy = h/size.height
  const slot = (accent==='chart' ? 2 : 0) + (large ? 1 : 0)
  const finish = finishes[accent] ?? finishes.terran
  const cache = rasters.get(layout) ?? []
  const old = cache[slot]
  if (!old || old.w!==w || old.h!==h || old.finish!==finish) {
    cache[slot] = {w,h,finish,img:relief(ctx,field,id==='coastal',size,w,h,finish)}
    rasters.set(layout,cache)
  }
  ctx.save()
  ctx.fillStyle = finish.base; ctx.fillRect(0,0,cw,ch)
  ctx.putImageData(cache[slot].img,x,y)
  ctx.translate(x,y)
  ctx.save()
  const bounds = new Path2D(); bounds.rect(0,0,w,h); ctx.clip(bounds)
  for (const p of layout.rocks) {
    const disk = new Path2D()
    disk.arc(p.x*sx,p.y*sy,p.r*scale,0,Math.PI*2)
    ctx.fillStyle = finish.rock; ctx.fill(disk)
    ctx.strokeStyle = '#829d9b77'; ctx.lineWidth = .9*u; ctx.stroke(disk)
  }
  if(finish!==finishes.chart)grid(ctx,w,h,scale,finish.grid)
  ctx.restore()
  // Let edge markers extend into the margin, keeping their true centres.
  symbols(ctx,layout,field?.vents ?? [],sx,sy,u,seats,large || Math.min(cw,ch)>340,field?.crosscraft?.source==='warcraft',finish===finishes.chart?w:0)
  ctx.restore()
  return {width:w/cw,height:h/ch}
}

// Measure the unscaled CSS box. Wheel zoom transforms the canvas afterwards;
// using its transformed rectangle here would compound the zoom on resize.
export function drawRadar(canvas,model,seats=[],accent='terran',large=false) {
  const width=canvas.clientWidth,height=canvas.clientHeight
  if (!width || !height) return
  const factor=Math.min(large ? 1.6 : 1.5,(large ? 1200 : 800)/Math.max(width,height))
  const w=Math.round(width*factor),h=Math.round(height*factor)
  if(canvas.width!==w)canvas.width=w
  if(canvas.height!==h)canvas.height=h
  return paintTactical(canvas,model,seats,accent,large)
}
