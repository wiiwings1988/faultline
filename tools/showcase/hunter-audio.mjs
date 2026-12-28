// PLACEHOLDER_WC3. Cues come from the same bone samples as the visible arcs.
// Only advance() can start a sound. Drawing a pose, dragging the slider,
// switching motion sources, and resuming late audio decoding stay silent.
import {bladeSlices} from './blade-slices.mjs'

export class HunterAudio {
  playing = new Set()
  enabled = false
  constructor(bytes,meter) { this.bytes = bytes; this.meter = meter }
  updateLevel(){
    if(!this.enabled||!this.analyser||!this.meter||!this.playing.size)return
    this.analyser.getFloatTimeDomainData(this.samples)
    let peak=0
    for(const value of this.samples)peak=Math.max(peak,Math.abs(value))
    this.meter(Math.min(100,Math.round(peak*240)))
  }
  async enable(){
    const Audio = window.AudioContext ?? window.webkitAudioContext
    if(!Audio)throw Error('浏览器不支持 Web Audio')
    const ctx = this.context ??= new Audio({latencyHint:'interactive'})
    await ctx.resume()
    if(ctx.state!=='running')throw Error('浏览器尚未允许播放声音')
    this.bank ??= await this.decode(ctx)
    if(!this.analyser){
      this.analyser=ctx.createAnalyser()
      this.analyser.fftSize=512
      this.samples=new Float32Array(this.analyser.fftSize)
      this.analyser.connect(ctx.destination)
    }
    this.enabled=true
  }
  async decode(ctx){
    const raw=await this.bytes('wc3-edem','sfx')
    const bank=JSON.parse(new TextDecoder().decode(raw))
    const groups=await Promise.all(['blade1','blade2','edem1','edem2'].map(async key=>{
      const clips=bank[key]
      if (!clips?.length)throw Error('缺少本地挥刀音效 '+key)
      const decoded=await Promise.all(clips.map(uri=>{
        const bin=atob(uri.slice(uri.indexOf(',')+1))
        return ctx.decodeAudioData(Uint8Array.from(bin,c=>c.charCodeAt(0)).buffer)
      }))
      if(key.startsWith('edem'))return decoded.map(buffer=>({
        buffer,start:0,length:buffer.duration,lead:0,
      }))
      return decoded.flatMap(bladeSlices)
    }))
    return groups
  }
  stop(){
    for(const source of this.playing)source.stop()
    this.playing.clear()
    this.meter?.(0)
  }
  disable(){
    this.enabled=false
    this.stop()
  }
  dispose(){
    this.disable()
    if(this.context && this.context.state!=='closed')void this.context.close()
    this.analyser?.disconnect()
    this.context=this.bank=this.analyser=undefined
  }
  advance(pair,classic,phase,delta,rate){
    const ctx=this.context
    if(!this.enabled || !this.bank || !ctx || ctx.state!=='running' || document.hidden || !(delta>0))return
    const take=classic?'classic':'reforged'
    const cues=pair.cues?.[take]
    if(!cues?.length || (pair.key!=='attack' && pair.key!=='attack2'))return
    const index=pair.key==='attack'?0:1
    const clips=this.bank[index]
    const duration=pair[take].duration
    // KDH1/KDH2 are indivisible efforts, not material contacts. Keep the
    // authored trigger (corrected for removed lead silence) once per take.
    const effort=this.bank[2+index]?.[0]
    if(effort)this.playPart(effort,(classic||index?0:.266)+(index ? .090 : .002),.22,phase,delta,duration,rate)
    for(const [i,second] of cues.entries()){
      this.playPart(clips[i%clips.length],second,.46,phase,delta,duration,rate)
    }
  }
  playPart(part,second,volume,phase,delta,duration,rate){
    const ctx=this.context
    // Place the sound's peak at the angular-speed peak, even in slow
    // motion. A slow frame skips elapsed samples instead of replaying them.
    const at=Math.max(0,second-part.lead)
    const u=at/duration
    const ahead=u>=phase ? u-phase : 1+u-phase
    if(ahead>=delta)return
    const late=(delta-ahead)*duration
    const skip=Math.max(0,part.lead-second)+late
    const length=part.length-skip
    if(length<=.005)return
    const src=ctx.createBufferSource(), gain=ctx.createGain()
    src.buffer=part.buffer
    src.playbackRate.value=rate
    const now=ctx.currentTime,end=now+length/rate
    gain.gain.setValueAtTime(0,now)
    gain.gain.linearRampToValueAtTime(volume,now+Math.min(.004,(end-now)*.2))
    gain.gain.setValueAtTime(volume,end-Math.min(.024,(end-now)*.35))
    gain.gain.linearRampToValueAtTime(0,end)
    src.connect(gain).connect(this.analyser??ctx.destination)
    src.onended=()=>{
      src.disconnect();gain.disconnect()
      if(this.playing.delete(src)&&!this.playing.size)this.meter?.(0)
    }
    this.playing.add(src)
    src.start(now,part.start+skip,length)
  }
}
