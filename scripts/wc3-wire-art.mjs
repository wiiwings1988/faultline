// PLACEHOLDER_WC3. Offline HUD silhouettes only. No new field materials,
// render passes, animation state or HUD canvases are created at runtime.
import {createCanvas,loadImage} from '@napi-rs/canvas'

const tau=Math.PI*2
const frac=x=>x-Math.floor(x)
const byte=n=>Math.max(0,Math.min(255,Math.round(n)))
const gray=(v,a=1)=>'rgba('+byte(v)+','+byte(v)+','+byte(v)+','+a+')'

// Read the embedded diffuse mask before GLTFLoader replaces the materials.
// The colour itself never goes to the status panel. Cut-out quads on bows,
// feathers, pennants and tree crowns must not become solid rectangles.
export async function readWireSurfaces(parser) {
  const file=parser.json
  const images=new Map()
  const surfaces=new Map()
  async function decode(i){
    const view=file.images?.[i]?.bufferView
    if(view==null)return
    const image=await loadImage(Buffer.from(await parser.getDependency('bufferView',view)))
    const w=image.width,h=image.height
    const ctx=createCanvas(w,h).getContext('2d')
    ctx.drawImage(image,0,0)
    const pixels=ctx.getImageData(0,0,w,h).data
    const light=new Uint8Array(w*h),alpha=new Uint8Array(w*h)
    for(let p=0;p<w*h;p++){
      const off=p*4
      light[p]=(pixels[off]*3+pixels[off+1]*6+pixels[off+2])/10
      alpha[p]=pixels[off+3]
    }
    return {w,h,light,alpha}
  }
  for(const m of file.materials) {
    const idx=m.pbrMetallicRoughness?.baseColorTexture?.index
    const source=file.textures?.[idx]?.source
    if(source==null)continue
    if(!images.has(source))images.set(source,await decode(source))
    const map=images.get(source)
    if(!map)continue
    const cut=m.alphaMode==='MASK' ? Math.round((m.alphaCutoff??.5)*255) : m.alphaMode==='BLEND'?52:0
    surfaces.set(m.name,{...map,cut})
  }
  return surfaces
}

export function prepareWireMesh(o,surfaces) {
  const {uv}=o.geometry.attributes
  const map=surfaces.get(o.material.name)
  const trim=/weapon|helm|shield|sword|quiver|pauldron|horn|blade|staff|bow|hammer|axe|claw|spear|arrow|wing|rider/i.test(o.name)
  if(!uv || !map)return
  const {w,h,light,alpha,cut}=map
  const idx=o.geometry.index.array
  const du=Math.max(1,Math.round(w/128)),dv=Math.max(1,Math.round(h/128))
  // Orthographic barycentric texture sampling, with the same wrapping and
  // top-left image convention as a GLB. Use fine relief sparingly at 96px.
  o.userData.wireSample=(i,a,b,c)=>{
    const x=idx[i],y=idx[i+1],z=idx[i+2]
    const u=Math.floor(frac(uv.getX(x)*a+uv.getX(y)*b+uv.getX(z)*c)*w)
    const v=Math.floor(frac(uv.getY(x)*a+uv.getY(y)*b+uv.getY(z)*c)*h)
    const k=v*w+u
    if(alpha[k]<cut)return
    const px=light[k]
    const dx=light[v*w+Math.min(w-1,u+du)]-light[v*w+Math.max(0,u-du)]
    const dy=light[Math.min(h-1,v+dv)*w+u]-light[Math.max(0,v-dv)*w+u]
    const groove=Math.min(38,Math.max(0,Math.abs(dx)+Math.abs(dy)-35)*.23)
    return groove+(px-95)*.105+(trim?15:0)
  }
}

export function wireCamera(spec,form='') {
  const k=spec.rawcode
  const big=spec.building || spec.hero || spec.flying || spec.r>=20
  const wide=['esen','Udea','Hamg','Emoo','Ofar','hkni','orai','okod','uabo','umtw','otau','hgry','earc','edry','ugho'].includes(k)
  const turn=({hfoo:-24,ogru:30,earc:16,esen:-48,Obla:-33,Hpal:-13,Hmkg:-24,
    Ewar:-38,Edem:-35,ugho:-32,uaco:-12,hmpr:-34,hrif:-10,oshm:-40,unec:-39,
    hpea:-34,opeo:-40,emtg:-25,etol:-26,etoa:-26,etoe:-26,otau:-46,Udea:-45,osw1:-51,osw2:-51,osw3:-51})[k]
  return {size:big||wide?140:96,span:spec.building?85:spec.flying?84:83,
    turn:form==='guard'?-22:form==='club'?-44:form==='avatar'?27:turn??(spec.building?-38:wide?-52:-32),
    tilt:spec.flying?38:spec.building?32:wide?23:21,
    detail:spec.building?.82:.94,fill:6,rim:1.15}
}

function dot(ctx,x,y,r,v=250){
  const g=ctx.createRadialGradient(x,y,r*.12,x,y,r)
  g.addColorStop(0,gray(v));g.addColorStop(.34,gray(v*.9,.83));g.addColorStop(1,gray(v*.45,0))
  ctx.fillStyle=g
  ctx.fillRect(x-r,y-r,r*2,r*2)
}

// A Wisp and the Tornado have a pSphere carrier in the mesh export. Show
// the worker's core plus eight orbiting motes and the funnel's winding bands,
// all in grey so the live life-colour filter remains the sole tint source.
export function particleWire(code,active=false){
  const canvas=createCanvas(140,140),g=canvas.getContext('2d')
  g.scale(140/96,140/96)
  g.lineCap='round'
  const path=(knots,width,value,alpha=1)=>{
    g.beginPath()
    for(let i=0;i<knots.length;i++)g[i?'lineTo':'moveTo'](...knots[i])
    g.strokeStyle=gray(value,alpha);g.lineWidth=width;g.stroke()
  }
  if(code==='ewsp'){
    dot(g,48,48,39,96)
    for(let i=0;i<8;i++){
      const phase=1.69-i*.73
      const node=(q)=>{
        const a=phase-q
        const r=active?25+i*1.53:26+4*Math.cos(i*1.41)
        const x=Math.sin(a)*r, y=Math.cos(a)*r*.65-Math.cos(a*1.3)*16
        return [48+x*.92-y*.33,48+y*.92+x*.33]
      }
      for(let j=1;j<=12;j++)path([node(j*.087),node((j-1)*.087)],2-j*.13,224,1-j*.07)
      const [x,y]=node(0)
      dot(g,x,y,7.5-.4*i)
      path([[x-2,y],[x+2,y]],.85,255)
      path([[x,y-3.2],[x,y+3.2]],1.1,255)
    }
    const core=active?16:13
    dot(g,48,48,core*1.35)
    for(const [r,w,val] of [[core+2,3,56],[core,1.35,244],[core*.7,.65,255]]){
      const ring=Array.from({length:65},(_,i)=>[48+Math.cos(i*tau/64)*r,48+Math.sin(i*tau/64)*r])
      path(ring,w,val)
    }
    for(let i=0;i<4;i++){
      const a=i*Math.PI/2+.25
      const t=Array.from({length:21},(_,j)=>[48+(2+j*.98)*Math.cos(a+j*.04),48+(2+j*.98)*Math.sin(a+j*.04)])
      path(t,1.25,255,.87)
    }
    dot(g,47,47,7)
  }else if(code==='ntor'){
    for(let i=0;i<10;i++){
      const ring=Array.from({length:43},(_,j)=>{
        const t=(i+j/42)/10, r=4+31*t**1.18,a=j/42*tau+i*.8
        return [47+Math.sin(7*t)*7+r*Math.cos(a),86-69*t+Math.sin(a)*r*.245]
      })
      path(ring,6,52,.84)
      path(ring,1.35,212,.94)
      path(ring.slice(5,17),.9,255)
    }
    for(let i=0;i<12;i++)dot(g,46+Math.sin(i*4.41)*(12+2.18*i),87-6*i,2+i%3)
  }else throw Error('Missing field particle profile '+code)
  return canvas.toBuffer('image/png')
}
