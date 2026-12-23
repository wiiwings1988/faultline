// A brief faction cue and an independent deployment preview channel.
export function createSound() {
  let enabled = true, ctx, master, noise;
  const bus = [];
  let launchAt = -1;
  function stop(channel) {
    if (!bus[channel]) return;
    const gain = bus[channel].gain, t = ctx.currentTime;
    gain.setTargetAtTime(0, t, .008);
    gain.setValueAtTime(0, t + .065);
    bus[channel] = null;
  }
  function enable(on,unlock=false) {
    enabled = Boolean(on);
    if (!enabled) { bus.forEach((_, i) => stop(i)); return; }
    if (!unlock || navigator.userActivation?.hasBeenActive === false) return;
    if (!ctx) {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      try { ctx = new Audio(); } catch { return; }
      master = ctx.createGain();
      master.gain.value = .34;
      const guard = ctx.createDynamicsCompressor();
      guard.threshold.value = -10;
      guard.knee.value = 6;
      guard.ratio.value = 5;
      master.connect(guard).connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i=0; i<data.length; ++i) data[i] = 2*Math.random()-1;
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  }

  function play(kind, race='terran') {
    if (!enabled) return;
    if (ctx?.state !== 'running') enable(true,true);
    if (!ctx) return;
    const launch = kind==='launch';
    const now = ctx.currentTime;
    if (launch && now-launchAt<.25) return;
    if (launch) launchAt = now;
    const channel = launch ? 1 : 0;
    stop(channel);
    const out = bus[channel] = ctx.createGain();
    const pan = ctx.createStereoPanner();
    pan.pan.value = launch ? 0 : -.33;
    out.connect(pan).connect(master);
    let remaining = 0;
    function finish() {
      if (--remaining) return;
      out.disconnect(); pan.disconnect();
      if (bus[channel]===out) bus[channel] = null;
    }

    // Numeric colour selects a noise band with the given Q.
    function sound(delay, length, from, to, level, colour='sine', attack=.005, hold=0) {
      const t = now+.006+delay, end = t+length;
      const air = typeof colour==='number';
      const source = air ? ctx.createBufferSource() : ctx.createOscillator();
      const node = air ? ctx.createBiquadFilter() : source;
      if (air) {
        source.buffer = noise;
        node.type = 'bandpass'; node.Q.value = colour;
        source.connect(node);
      } else source.type = colour;
      node.frequency.setValueAtTime(from,t);
      node.frequency.exponentialRampToValueAtTime(to,end);
      const env = ctx.createGain();
      env.gain.setValueAtTime(0,t);
      env.gain.linearRampToValueAtTime(level,t+attack);
      if (hold) env.gain.linearRampToValueAtTime(.78*level,t+attack+hold);
      env.gain.exponentialRampToValueAtTime(.001*level,end);
      node.connect(env).connect(out);
      ++remaining;
      source.onended = finish;
      if (air) source.start(t,Math.random()*.28);
      else source.start(t);
      source.stop(end+.003);
    }
    function lock(t,v) {
      sound(t,.12,3700,810,.47*v,1);
      sound(t,.21,208,117,.27*v,'triangle');
      sound(t+.007,.19,728,699,.071*v);
    }
    function crystal(t,f,v,len) {
      sound(t,len,f,f,v,'sine',.019);
      sound(t,len*.66,f*2.013,f*2.002,.32*v);
    }

    if (launch) {
      lock(0,.84);
      sound(.02,.49,113,43,.48);
      sound(.09,1.37,212,3260,.42,.77,.65,.11);
      sound(.05,1.24,38,109,.32,'triangle',.44,.31);
      sound(.94,.58,3120,194,.47,.71,.027);
      sound(.94,.66,138,33,.62,'sine',.011,.066);
      sound(.95,.56,222,66,.24,'triangle');
    } else if (race==='protoss') {
      crystal(0,523,.15,.32);
    } else if (race==='zerg') {
      sound(0,.085,2310,326,.34,1.1);
      sound(.012,.14,358,141,.16);
    } else {
      lock(0,.69);
    }
  }
  function dispose(){
    enable(false)
    if (ctx && ctx.state !== 'closed') void ctx.close()
    ctx=master=noise=undefined
  }
  return {enable,play,dispose};
}
