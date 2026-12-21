type Playback = {owner:number, priority:number, node?:AudioBufferSourceNode}

// The offline build supplies base64 data URLs. Never resolve paths or contact
// a provider from the game, even when an asset is missing or misconfigured.
const embedded = /^data:(?:audio\/[\w.+-]+|application\/(?:octet-stream|ogg));base64,/i
const inactive = () => globalThis.document?.hidden || globalThis.document?.hasFocus?.() === false

/** One squad radio channel, sharing the game's unlocked audio device. */
export class VoiceChannel {
  private ctx?: AudioContext
  private output?: GainNode
  private current?: Playback
  private muted = false
  private clips?: Map<string, AudioBuffer>

  bind(ctx:AudioContext, output:GainNode):void {
    this.dispose()
    this.ctx = ctx
    this.output = output
  }

  mute(muted:boolean):void {
    this.muted = muted
    if (muted) this.stop()
  }

  play(owner:number, source:string, priority:number):boolean {
    const ctx = this.ctx, output = this.output
    if (!ctx || !output || ctx.state !== 'running' || this.muted || inactive()) return false
    if (this.current && this.current.priority >= priority) return false
    const header = embedded.exec(source)
    if (!header || source.length === header[0].length) return false
    this.stop()
    const clip = {owner, priority}
    this.current = clip
    void this.start(clip, ctx, output, source, header[0].length)
    return true
  }

  private async start(clip:Playback, ctx:AudioContext, output:GainNode, source:string, offset:number) {
    try {
      let buffer = this.clips?.get(source)
      if (!buffer) {
        const binary = atob(source.slice(offset))
        const bytes = new Uint8Array(binary.length)
        for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i)
        buffer = await ctx.decodeAudioData(bytes.buffer)
        // A stop or a higher priority line also cancels a pending decode.
        if (this.current !== clip) return
        const clips = this.clips ??= new Map<string, AudioBuffer>()
        if (clips.size >= 24) clips.delete(clips.keys().next().value!)
        clips.set(source, buffer)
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
    this.clips?.clear()
  }

  dispose():void {
    this.stop()
    this.clips = undefined
    this.ctx = undefined
    this.output = undefined
  }
}
