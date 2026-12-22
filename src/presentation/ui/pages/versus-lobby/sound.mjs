// Each side owns a mechanical/organic cue and a separate, quiet UI channel.
export function createSound() {
  let enabled = true, ctx, master, noise, throat;
  const bus = [], hoverAt = [-1, -1];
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
      throat = ctx.createPeriodicWave(new Float32Array(10),
        Float32Array.of(0, .76, .11, .28, .07, .23, .14, .09, .03, .05));
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  }

  function play(kind, side=0, race='terran') {
    if (!enabled) return;
    const hover = kind==='hover', launch = kind==='launch';
    if (!hover && ctx?.state !== 'running') enable(true,true);
    if (!ctx || (hover && ctx.state !== 'running')) return;
    const now = ctx.currentTime;
    if (hover && now-hoverAt[side]<.12) return;
    if (launch && now-launchAt<.25) return;
    if (launch) launchAt = now;
    hoverAt[side] = now + (hover ? 0 : .16);
    const channel = launch ? 4 : kind==='switch' ? side : side+2;
    stop(channel);
    const out = bus[channel] = ctx.createGain();
    const pan = ctx.createStereoPanner();
    pan.pan.value = launch ? 0 : side ? .33 : -.33;
    out.connect(pan).connect(master);
    let remaining = 0;
    function finish() {
      if (--remaining) return;
      out.disconnect(); pan.disconnect();
      if (bus[channel]===out) bus[channel] = null;
    }

    // A numeric colour is a filtered noise band with that Q. Pitched voices
    // use an oscillator or a custom throat waveform with a rough pitch contour.
    function sound(delay, length, from, to, level, colour='sine', attack=.005, hold=0) {
      const t = now+.006+delay, end = t+length;
      const air = typeof colour==='number';
      const source = air ? ctx.createBufferSource() : ctx.createOscillator();
      const node = air ? ctx.createBiquadFilter() : source;
      if (air) {
        source.buffer = noise;
        node.type = 'bandpass'; node.Q.value = colour;
        source.connect(node);
      } else if (colour===throat) {
        source.setPeriodicWave(throat);
        for (let n=0; n<15; ++n)
          source.detune.linearRampToValueAtTime(51*Math.sin(n*2.74)+18*Math.sin(n*1.54),t+n*length/15);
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
    } else if (kind!=='switch') {
      const v = hover ? .3 : .69;
      if (race==='protoss') crystal(0,hover?784:523,.22*v,.43);
      else if (race==='zerg') {
        sound(0,.085,2310,326,.49*v,1.1);
        sound(.012,.14,358,141,.23*v);
      } else lock(0,v);
    } else if (race==='terran') {
      const brake = 1.48*.74;
      lock(0,.76); lock(.079,.48);
      sound(.09,.81,4100,710,.37,.8,.039,.12);
      sound(.13,1.01,53,97,.23,'triangle',.26,.47);
      sound(.19,.94,280,1240,.49,1.8,.28,.38);
      lock(brake,1); lock(brake+.087,.38);
      sound(brake,.38,119,39,.61,'sine',.008,.026);
      sound(brake+.015,.35,1570,180,.4,.66);
    } else if (race==='zerg') {
      const tear = 1.48*.32;
      sound(0,.57,62,127,.25,'triangle',.19,.16);
      sound(.09,.58,420,1780,.54,1.2,.29);
      for (const d of [-.12,-.051,0,.045,.119,.165]) {
        sound(tear+d,.11,2450,290,.44,1.2,.004);
        sound(tear+d+.006,.135,422+d*610,109,.135);
      }
      sound(tear,.82,1510,190,.61,.84,.051,.11);
      sound(tear+.036,.96,106,43,.37,throat,.105,.21);
      sound(tear+.069,.85,78,38,.29,'sine',.14);
    } else {
      const lift = 1.48*.18, travel = 1.48*(.72-.18);
      crystal(0,196,.17,.8);
      sound(lift,.99,301,3600,.24,.86,.35,.21);
      sound(lift,travel+.21,98,392,.17,'sine',.22,.25);
      [196,294,392,588,784].forEach((f,j)=>{
        const t = lift+travel*j/4;
        crystal(t,f,.152-j*.017,1.48-t);
      });
      sound(lift+travel,.4,147,147,.19);
    }
  }
  function dispose(){
    enable(false)
    if (ctx && ctx.state !== 'closed') void ctx.close()
    ctx=master=noise=throat=undefined
  }
  return {enable,play,dispose};
}
