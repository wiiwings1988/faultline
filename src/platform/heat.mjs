// Voices follow the simulation and the remaining smoke. No separate timers.
export function createSound() {
  let context, bus, noise
  let pushing = 0, firing = 0, venting = 0
  let lastClick = -Infinity, lastBurst = -Infinity

  // A short stereo noise bed with slow turbulent fluctuations. An integer number
  // of cycles per loop keeps the amplitude envelope continuous across the seam.
  function makeNoise(c) {
    const buffer = c.createBuffer(2, c.sampleRate * 3, c.sampleRate)
    for (let channel = 0; channel < 2; channel++) {
      const samples = buffer.getChannelData(channel)
      for (let i = 0; i < samples.length; i++) {
        const t = i * Math.PI * 2 / samples.length
        const envelope = .72 + .14 * Math.sin(7*t) + .09 * Math.sin(19*t+channel) + .05 * Math.sin(41*t)
        samples[i] = (Math.random() * 2 - 1) * envelope
      }
    }
    return buffer
  }

  // One shared voice for each spectral band. Retire silent sources even if
  // animation frames stop arriving (e.g. the player switches tabs).
  function layer(type, resonance, offset) {
    let voice
    return (level, frequency, fade = .045) => {
      const t = context.currentTime
      if (!level) {
        if (!voice) return
        voice.gain.gain.setTargetAtTime(0, t, .012)
        voice.source.stop(t + .09)
        voice = undefined
        return
      }
      if (!voice) {
        const source = context.createBufferSource()
        const filter = context.createBiquadFilter()
        const gain = context.createGain()
        source.buffer = noise
        source.loop = true
        filter.type = type
        filter.Q.value = resonance
        filter.frequency.value = frequency
        gain.gain.value = 0
        source.connect(filter).connect(gain).connect(bus)
        source.onended = () => gain.disconnect()
        source.start(t, offset)
        voice = {source, filter, gain}
      }
      voice.filter.frequency.setTargetAtTime(frequency, t, .05)
      voice.gain.gain.setTargetAtTime(level, t, fade)
    }
  }
  const body = layer('lowpass', 1.3, 0)
  const jet = layer('bandpass', .82, .72)
  const steam = layer('bandpass', 1.1, 1.52)

  function quiet() {
    if (!context || context.state === 'closed') return
    body(0)
    jet(0)
    steam(0)
  }

  function unlock() {
    const Audio = globalThis.AudioContext || globalThis.webkitAudioContext
    if (!Audio) return
    try {
      if (!context) {
        context = new Audio({latencyHint:'interactive'})
        noise = makeNoise(context)
        bus = context.createDynamicsCompressor()
        bus.threshold.value = -15
        bus.knee.value = 8
        bus.ratio.value = 4
        bus.connect(context.destination)
        globalThis.document?.addEventListener('visibilitychange', () => {
          if (document.hidden) quiet()
        })
      }
      if (context.state !== 'running') void context.resume().catch(() => {})
    } catch { /* A disabled output device must not block input. */ }
  }

  function tick(from, to, peak, duration, delay = 0) {
    const t = context.currentTime + delay
    const tone = context.createOscillator(), gain = context.createGain()
    tone.type = 'triangle'
    tone.frequency.setValueAtTime(from, t)
    tone.frequency.exponentialRampToValueAtTime(to, t + duration)
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(peak, t + .004)
    gain.gain.exponentialRampToValueAtTime(.0001, t + duration)
    tone.connect(gain).connect(bus)
    tone.onended = () => gain.disconnect()
    tone.start(t)
    tone.stop(t + duration)
  }

  function click() {
    if (!bus || context.currentTime - lastClick < .055) return
    lastClick = context.currentTime
    tick(1280, 730, .07, .06)
    tick(340, 159, .09, .07, .017)
  }

  function update(group, paused, ventTail = 0) {
    if (!bus || context.state === 'closed') return
    if (paused || globalThis.document?.hidden) {
      quiet()
      return
    }
    let push = 0, basic = 0, vent = 0, heat = 0, pressure = 0
    for (const unit of group) {
      if (unit.mode === 'push') {
        push++
        heat = Math.max(heat, unit.heat)
      } else if (unit.mode === 'basic') basic++
      else if (unit.mode === 'vent') {
        vent++
        pressure = Math.max(pressure, unit.heat)
      }
    }
    const now = context.currentTime
    if (push > pushing) tick(157, 38, .24, .28)
    if (basic > firing && now - lastBurst > .08) {
      tick(202, 68, .12, .14)
      lastBurst = now
    }
    if (vent > venting) tick(620, 186, .09, .095)
    pushing = push
    firing = basic
    venting = vent
    // Additional soldiers add some weight without multiplying peak loudness.
    const weight = 1 + .1 * Math.min(3, Math.max(0, push + basic - 1))
    const level = weight * (push ? .86 + .32 * heat : basic ? .52 : 0)
    body(level, 280 + 185 * heat, .028)
    jet(level * (.21 + .06 * heat), 820 + 980 * heat, .018)
    // Continue the existing voice without retriggering the opening sound.
    // The renderer supplies the fraction of life left in the newest puff.
    const fade = ventTail * ventTail * (3 - 2 * ventTail)
    steam(vent ? .05 + .22 * pressure : .05 * fade, 1400 + 2500 * pressure, .012)
  }

  return {unlock, update, click}
}
