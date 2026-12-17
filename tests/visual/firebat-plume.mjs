import {OrthographicCamera, Scene, WebGLRenderer, WebGLRenderTarget} from 'three'

// The crop starts beyond both raised arms. Armour lights cannot satisfy the
// colour checks, and the idle frame must be empty. Read linear RGBA8 values.
const width=160, height=96
function measure(pixels) {
  let core=0, blue=0, red=0, lit=0
  for(let i=0;i<pixels.length;i+=4){
    const x=(i/4)%width, r=pixels[i], g=pixels[i+1], b=pixels[i+2]
    if(Math.max(r,g,b)>64)lit++
    if(x<40 && r>155 && g>85 && b+50<r)core++
    if(x>=50 && b>110 && b>r+60)blue++
    if(x>=50 && r>110 && r>b+60 && r>g+35)red++
  }
  return {core,blue,red,lit}
}

// Measure the signed midpoint offset from the chord across 60 px of the
// continuous plume, excluding detached tips. Alpha ignores colour changes.
function bend(pixels) {
  function centre(x) {
    let mass=0, moment=0
    for(let col=x-5;col<=x+5;col++){
      let weight=0, sum=0
      for(let y=0;y<height;y++){
        const a=pixels[(y*width+col)*4+3]
        weight+=a
        sum+=a*y
      }
      if(!weight)throw Error('Missing plume at column '+col)
      moment+=sum/weight
      mass++
    }
    return moment/mass
  }
  return centre(40)-(centre(10)+centre(70))/2
}

export async function checkPlumes(factory) {
  const renderer=new WebGLRenderer()
  renderer.setClearAlpha(0)
  const target=new WebGLRenderTarget(width,height)
  const camera=new OrthographicCamera(32,32+width,height/2,-height/2,1,500)
  camera.position.set(0,20+200*Math.sin(.7),200*Math.cos(.7))
  camera.lookAt(0,20,0)
  renderer.setRenderTarget(target)
  const scene=new Scene(), result={}
  function capture(){
    renderer.render(scene,camera)
    const pixels=new Uint8Array(width*height*4)
    return renderer.readRenderTargetPixelsAsync(target,0,0,width,height,pixels)
  }
  try {
    for(const team of [0,1]){
      const unit=factory.create('firebat',team)
      unit.root.rotation.y=Math.PI/2
      scene.add(unit.root)
      try {
        const pose=(mode,t,heat=0)=>unit.update({
          id:42,x:0,y:0,angle:0,moving:false,firebat:{mode,heat,timer:0}
        },t)
        const plume=side=>unit.root.getObjectByName('Plume_'+side)
        const release=async (mode,t)=>{
          pose('idle',t)
          for(const side of ['L','R']){
            const embers=unit.root.getObjectByName('Embers_'+side)
            if(plume(side).visible || !!embers?.visible!==(side==='L'||mode==='push'))
              throw Error(mode+' must disconnect the active outlets and leave only residual flames')
          }
          if(!measure(await capture()).lit)throw Error(mode+' flame vanished instantly')
          pose('idle',t+.10)
          const residual=await capture()
          if(!measure(residual).lit || residual.some((v,i)=>i%4<3 && (i>>2)%width<8 && v>64))
            throw Error(mode+' residual failed to separate from the outlet')
          pose('idle',t+(mode==='basic' ? .21 : .30))
          if(measure(await capture()).lit)throw Error(mode+' residual did not fade out')
        }
        pose('basic',0)
        pose('basic',.181)
        if(plume('L').material.uniforms.head.value<1)throw Error('Basic front late at 180 ms')
        pose('basic',.5)
        const basic=measure(await capture())
        await release('basic',.55)
        pose('push',1)
        pose('push',1.231,.231/6)
        if(['L','R'].some(s=>plume(s).material.uniforms.head.value<1))throw Error('Push front late at 230 ms')
        pose('push',1.3,.05)
        const cold=measure(await capture())
        pose('push',7,1)
        const pixels=await capture(), hot=measure(pixels)
        pose('push',7,1)
        const paused=await capture()
        if(!pixels.every((v,i)=>v===paused[i]))throw Error('Paused flame changed')
        const frames={team,basic,cold,hot}
        const own=team?'red':'blue', other=team?'blue':'red'
        for(const [mode,frame] of Object.entries({basic,cold,hot})){
          if(frame.core<15 || frame[own]<150 || frame[own]<=frame[other])
            throw Error('Missing fire core or team colour '+JSON.stringify(frames))
          result[own+'-'+mode]=frame
        }
        if(hot.lit<cold.lit*1.2 || hot.core<=cold.core)
          throw Error('No visible heat growth '+JSON.stringify(frames))
        // Hold heat and team fixed. Translation, tilt and a static arc all
        // leave the bend unchanged. Require motion beyond pixel jitter.
        for(const [mode,heat,start] of [['push',1,7],['basic',0,8]]){
          if(mode==='basic')pose(mode,start-.2)
          const offsets=[]
          for(let i=0;i<=6;i++){
            pose(mode,start+i/10,heat)
            offsets.push(bend(await capture()))
          }
          const mean=offsets.reduce((s,v)=>s+v,0)/offsets.length
          const rms=Math.sqrt(offsets.reduce((s,v)=>s+(v-mean)**2,0)/offsets.length)
          if(rms<1.5)throw Error('Insufficient plume curvature '+JSON.stringify({team,mode,rms,offsets}))
        }
        // Voluntary release while warm, distinct from the full-heat vent.
        pose('push',9)
        pose('push',12,.5)
        await release('push',12.05)
      } finally {unit.dispose()}
    }
    // Keep the field's 40-degree view at one pixel per battlefield unit.
    // Move the suit outside the crop after venting so only free smoke can
    // contribute. Box endpoints alone cannot tell if a shader is visible.
    camera.left=-width/2
    camera.right=width/2
    camera.updateProjectionMatrix()
    async function trail(direction){
      const unit=factory.create('firebat',0)
      scene.add(unit.root)
      try {
        const air=()=>({x:direction,z:0,gust:direction ? .585 : 0})
        const e={id:42,x:0,y:0,angle:Math.PI/2,moving:false}
        for(let step=0;step<20;step++){
          const t=step/20
          unit.update({...e,firebat:{mode:'vent',heat:(1-t)/2,timer:1-t}},t,air)
        }
        unit.root.position.x=250
        unit.root.rotation.y=Math.PI
        const idle={...e,x:250,angle:-Math.PI/2,firebat:{mode:'idle',heat:0,timer:0}}
        unit.update(idle,1.12,air)
        const pixels=await capture()
        let weight=0,sum=0
        for(let i=3;i<pixels.length;i+=4){
          weight+=pixels[i]
          sum+=pixels[i]*((i>>2)%width+.5-width/2)
        }
        if(!direction && weight)throw Error('Detached drift in still air')
        if(direction && weight<255*10)throw Error('No visible detached smoke')
        unit.update(idle,2.1,air)
        if((await capture()).some((v,i)=>i%4===3 && v))throw Error('Smoke did not dissipate')
        return weight ? sum/weight : 0
      } finally {unit.dispose()}
    }
    await trail(0)
    const left=await trail(-1), right=await trail(1)
    if(left>=-8 || right<=8)throw Error('No readable crosswind drift '+JSON.stringify({left,right}))
    result.ventDriftPixels={left,right}
    return result
  } finally {target.dispose();renderer.dispose()}
}
