// Independent WebAssembly/desktop parity check. The renderer never receives
// native particle frames. Read the native reference only after the scene run.
export function compare(base64) {
  const vm=window.bladeStage.vm
  const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(base64):Uint8Array.from(atob(base64),c=>c.charCodeAt(0))
  const data=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
  vm.reset(117)
  const maxima=new Array(20).fill(0)
  let offset=0,count=0,first=-1,last=-1,peak=0
  const costs=[]
  for(let i=0;i<540;i++){
    const n=data.getUint32(offset,true)
    offset+=4
    const t=performance.now()
    const frame=vm.step(i<420)
    costs.push(performance.now()-t)
    if(frame.byteLength!==n || n%80)throw Error('Particle count mismatch at '+i)
    const expected=new Float32Array(bytes.buffer,bytes.byteOffset+offset,n/4)
    offset+=n
    for(let j=0;j<frame.length;j++){
      const delta=Math.abs(frame[j]-expected[j])
      if(!(delta<.0001) || (j%20<=1 && delta!==0))throw Error('VM mismatch at '+i+' / '+j+' ('+delta+')')
      maxima[j%20]=Math.max(maxima[j%20],delta)
    }
    if(frame.length){
      if(first===-1)first=i
      last=i
      count+=frame.length/20
      peak=Math.max(peak,frame.length/20)
    }
  }
  if(offset!==bytes.length || peak===0 || last>=539)throw Error('Reference or trail incomplete')
  costs.sort((a,b)=>a-b)
  return {steps:540,count,first,last,peak,maxima,cpuMedian:costs[270],cpuP95:costs[513]}
}
