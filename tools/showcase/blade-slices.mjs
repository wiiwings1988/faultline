// Match acoustic accents to the two actual sweeps. A source recording may
// already contain both strokes. Find its short energy peaks only once, while
// decoding, then separate them at the intervening quiet point.
export function bladeSlices(buffer){
  const rate=buffer.sampleRate
  const step=Math.max(1,Math.round(rate*.01))
  const samples=buffer.getChannelData(0)
  const energy=new Float64Array(Math.ceil(samples.length/step))
  for(let i=0;i<samples.length;i++)energy[Math.floor(i/step)]+=samples[i]**2
  const smoothed=energy.map((e,i)=>.5*e+.25*((energy[i-1]??0)+(energy[i+1]??0)))
  const maxIndex=(a,b,accept=()=>true)=>{
    let best=-1
    for(let i=a;i<b;i++)if(accept(i)&&(best<0||smoothed[i]>smoothed[best]))best=i
    return best
  }
  const peak=maxIndex(0,energy.length)
  const other=maxIndex(0,energy.length,i=>Math.abs(i-peak)>=14)
  const slice=(from,to,mark)=>{
    const center=(mark+.5)*step/rate
    const start=Math.max(from,center-.085)
    return {buffer,start,length:Math.min(to,center+.29)-start,lead:center-start}
  }
  if(other>=0&&smoothed[other]>.18*smoothed[peak]){
    const a=Math.min(peak,other),b=Math.max(peak,other)
    let valley=a+3
    for(let i=a+4;i<=b-3;i++)if(smoothed[i]<smoothed[valley])valley=i
    if(smoothed[valley]<.2*smoothed[other]){
      const split=(valley+.5)*step/rate
      return [slice(0,split,a),slice(split,buffer.duration,b)]
    }
  }
  return [slice(0,buffer.duration,peak)]
}
