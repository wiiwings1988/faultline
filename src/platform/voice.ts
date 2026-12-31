type Playback = {owner:number, priority:number, node?:AudioBufferSourceNode}

// The offline build supplies base64 data URLs. Never resolve paths or contact
// a provider from the game, even when an asset is missing or misconfigured.
const embedded = /^data:(?:audio\/[\w.+-]+|application\/(?:octet-stream|ogg));base64,/i
const inactive = () => globalThis.document?.hidden || globalThis.document?.hasFocus?.() === false

function audioOffset(source:string | Uint8Array):number {
  if (source instanceof Uint8Array) return source.byteLength ? 0 : -1
  const header=embedded.exec(source)
  return header && source.length>header[0].length ? header[0].length : -1
}

/** One squad radio channel, sharing the game's unlocked audio device. */
export class VoiceChannel {
  private ctx?: AudioContext
  private output?: GainNode
  private current?: Playback
  private muted = false
  private clips?: Map<string | Uint8Array, AudioBuffer>
  private readonly decoding = new Map<string | Uint8Array, Promise<AudioBuffer>>()

  /** A queued decode has no speaker until its audio source actually starts. */
  get speakingOwner(): number | undefined {
    return this.current?.node && this.ctx?.state === 'running' ? this.current.owner : undefined
  }

  bind(ctx:AudioContext, output:GainNode):void {
    this.dispose()
    this.ctx = ctx
    this.output = output
  }

  mute(muted:boolean):void {
    this.muted = muted
    if (muted) this.stop()
  }

  play(owner:number, source:string | Uint8Array, priority:number):boolean {
    const ctx = this.ctx, output = this.output
    if (!ctx || !output || ctx.state !== 'running' || this.muted || inactive()) return false
    if (this.current && this.current.priority >= priority) return false
    const offset=audioOffset(source)
    if (offset<0) return false
    this.stop()
    const clip = {owner, priority}
    this.current = clip
    void this.start(clip, ctx, output, source, offset)
    return true
  }

  // Reuse the already unlocked device. No source, speaker or playback
  // priority exists until play() receives a real, audible game event.
  prepare(clips:readonly (string | Uint8Array)[]):void {
    const ctx=this.ctx
    if (!ctx || ctx.state!=='running' || this.muted || inactive()) return
    for (const source of clips) {
      const offset=audioOffset(source)
      if (offset<0 || this.clips?.has(source) || this.decoding.has(source)) continue
      void this.decode(ctx,source,offset).catch(error=>console.warn('单位语音预解码失败，保留按需播放',error))
    }
  }

  private decode(ctx:AudioContext, source:string | Uint8Array, offset:number):Promise<AudioBuffer> {
    const pending=this.decoding.get(source)
    if (pending) return pending
    const job:Promise<AudioBuffer> = this.readClip(ctx,source,offset).then(buffer=>{
      if (this.decoding.get(source)===job) {
        const clips = this.clips ??= new Map<string | Uint8Array, AudioBuffer>()
        if (clips.size >= 192) clips.delete(clips.keys().next().value!)
        clips.set(source,buffer)
      }
      return buffer
    }).finally(()=>{
      if (this.decoding.get(source)===job) this.decoding.delete(source)
    })
    this.decoding.set(source,job)
    return job
  }

  private async readClip(ctx:AudioContext, source:string | Uint8Array, offset:number) {
    if (source instanceof Uint8Array) return ctx.decodeAudioData(new Uint8Array(source).buffer)
    const binary = atob(source.slice(offset))
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i)
    return ctx.decodeAudioData(bytes.buffer)
  }

  private async start(clip:Playback, ctx:AudioContext, output:GainNode, source:string | Uint8Array, offset:number) {
    try {
      let buffer = this.clips?.get(source)
      if (!buffer) {
        buffer = await this.decode(ctx,source,offset)
        // A stop or higher priority line cancels playback even on a shared decode.
        if (this.current !== clip) return
      }
      if (ctx.state !== 'running' || inactive()) return this.stop()
      const node = ctx.createBufferSource()
      node.buffer = buffer
      node.onended = () => {
        node.disconnect()
        if (this.current === clip) this.current = undefined
      }
      clip.node = node
      node.connect(output)
      node.start()
    } catch (error) {
      clip.node?.disconnect()
      if (this.current === clip) this.current = undefined
      console.warn('无法播放本地单位语音', error)
    }
  }

  stop(owner?:number):void {
    const clip = this.current
    if (!clip || (owner !== undefined && clip.owner !== owner)) return
    this.current = undefined
    if (clip.node) {
      clip.node.onended = null
      clip.node.stop()
      clip.node.disconnect()
    }
  }

  clearClips():void {
    this.stop()
    this.decoding.clear()
    this.clips?.clear()
  }

  dispose():void {
    this.clearClips()
    this.clips = undefined
    this.ctx = undefined
    this.output = undefined
  }
}
