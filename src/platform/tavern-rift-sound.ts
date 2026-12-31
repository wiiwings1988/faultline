const CLOSURE = .68

/** The field and the lift share only the immutable white-noise buffer and master volume. */
export function createTavernRiftSound(ctx: AudioContext, master: GainNode, noise: AudioBuffer) {
  const out = ctx.createGain()
  const air = ctx.createBufferSource()
  air.buffer = noise
  air.loop = true

  function band(q: number) {
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.Q.value = q
    const level = ctx.createGain()
    level.gain.value = 0
    const pan = ctx.createStereoPanner?.()
    air.connect(filter)
    filter.connect(level)
    level.connect(pan ?? out)
    pan?.connect(out)
    return {frequency: filter.frequency, gain: level.gain, pan: pan?.pan}
  }
  const wind = band(.76)
  const whistle = band(10)

  // Two quiet, dark wall reflections without a feedback loop.
  const wall = ctx.createBiquadFilter()
  wall.type = 'lowpass'
  wall.frequency.value = 1450
  out.connect(wall)
  const mix = ctx.createGain()
  out.connect(mix)
  for (const [seconds, gain] of [[.052, .18], [.123, .09]]) {
    const echo = ctx.createDelay(.15)
    echo.delayTime.value = seconds
    const level = ctx.createGain()
    level.gain.value = gain
    wall.connect(echo)
    echo.connect(level)
    level.connect(mix)
  }

  let pulse: OscillatorNode | undefined
  function close(t: number) {
    const bass = ctx.createOscillator()
    const level = ctx.createGain()
    bass.frequency.setValueAtTime(136, t)
    bass.frequency.exponentialRampToValueAtTime(46, t + .125)
    level.gain.setValueAtTime(0, t)
    level.gain.linearRampToValueAtTime(.085, t + .008)
    level.gain.exponentialRampToValueAtTime(.0001, t + .235)
    bass.connect(level)
    level.connect(mix)
    bass.start(t)
    pulse = bass
    bass.stop(t + .24)
  }

  mix.connect(master)
  air.start(ctx.currentTime, .37)
  return {
    sync(progress: number, duration: number) {
      // The renderer limits dt on slow frames. Follow its actual position
      // so a hitch cannot fire the closing pulse ahead of the glass.
      const t = ctx.currentTime
      const u = Math.min(1, progress / CLOSURE)
      const angle = Math.PI * (u + 2 * u * u)
      const tail = Math.max(0, progress - CLOSURE) * duration
      const sweep = u * u * Math.exp(-tail * 13)
      const level = Math.min(1, u * 5) * (.2 + .8 * u) * Math.exp(-tail * 9)
      const pan = Math.sin(angle)
      wind.pan?.setTargetAtTime(.74 * pan, t, .02)
      wind.frequency.setTargetAtTime(185 + 1020 * sweep, t, .015)
      wind.gain.setTargetAtTime(.23 * level * (.91 - .09 * Math.cos(angle)), t, .012)
      whistle.pan?.setTargetAtTime(-.57 * pan, t, .023)
      whistle.frequency.setTargetAtTime(340 + 1510 * sweep, t, .015)
      whistle.gain.setTargetAtTime(.43 * level * u * u, t, .012)
      if (progress >= CLOSURE && !pulse && tail < .12) close(t)
    },
    stop() {
      mix.disconnect()
      air.stop()
      pulse?.stop()
    },
  }
}
