// Synthesized one-shots. Only a user gesture should wake the audio graph.
export function createDoorSound() {
  let enabled = true, ctx, output, air, current;
  let lastHover = -Infinity;

  function fadeOut(bus) {
    if (!bus) return;
    const t = ctx.currentTime;
    bus.gain.setTargetAtTime(0, t, .009);
    bus.gain.setValueAtTime(0, t + .065);
  }

  function enable(on, unlock=false) {
    enabled = Boolean(on);
    if (!enabled) {
      fadeOut(current);
      current = null;
      return;
    }
    if (!unlock) return;
    if (!ctx) {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      try { ctx = new Audio(); } catch { return; }
      output = ctx.createGain();
      output.gain.value = .36;
      output.connect(ctx.destination);
      air = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 1.6), ctx.sampleRate);
      const samples = air.getChannelData(0);
      for (let i = 0; i < samples.length; ++i) samples[i] = Math.random() * 2 - 1;
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  }

  function play(kind, index) {
    if (!enabled) return;
    const hover = kind === 'hover';
    if (!hover && ctx?.state !== 'running') enable(true,true);
    if (!ctx || (hover && ctx.state !== 'running')) return;
    const now = ctx.currentTime;
    if (hover && now - lastHover < .14) return;
    if (!hover) fadeOut(current);
    lastHover = now + (hover ? 0 : .29);
    if (!hover || !current) {
      current = ctx.createGain();
      current.connect(output);
    }

    // A short attack and damped tail keep even overlapping latches click-free.
    function voice(src, node, pitch, delay, length, from, to, gain, attack) {
      const start = now + .006 + delay, end = start + length;
      const env = ctx.createGain();
      pitch.setValueAtTime(from, start);
      pitch.exponentialRampToValueAtTime(to, end);
      env.gain.setValueAtTime(0, start);
      env.gain.linearRampToValueAtTime(gain, start + attack);
      env.gain.exponentialRampToValueAtTime(gain * .001, end);
      env.gain.linearRampToValueAtTime(0, end + .005);
      node.connect(env).connect(current);
      if (src.buffer) src.start(start, Math.random() * .3);
      else src.start(start);
      src.stop(end + .01);
    }
    function note(d, len, a, b, level, attack = .005, type = 'sine') {
      const src = ctx.createOscillator();
      src.type = type;
      voice(src, src, src.frequency, d, len, a, b, level, attack);
    }
    function rush(d, len, a, b, level, attack = .005, q = .9) {
      const src = ctx.createBufferSource(), filter = ctx.createBiquadFilter();
      src.buffer = air;
      filter.type = 'bandpass';
      filter.Q.value = q;
      src.connect(filter);
      voice(src, filter, filter.frequency, d, len, a, b, level, attack);
    }
    function bolt(d, f, v) {
      rush(d, .11, 4100, 780, .53 * v);
      note(d, .21, f * 1.56, f, .35 * v, .003, 'triangle');
      note(d + .008, .17, f * 5.81, f * 5.73, .087 * v);
    }
    function shell(d, f, v) {
      rush(d, .09, 2250, 450, .55 * v, .003, 2);
      note(d + .007, .115, f, f * .35, .19 * v, .009);
    }
    function ring(d, f, v) {
      note(d, .9, f, f, .19 * v, .021);
      note(d, .49, f * 2.013, f * 2.006, .066 * v, .007);
      note(d, .23, f * 3.96, f * 3.96, .025 * v);
    }

    if (hover) {
      if (index === 0) bolt(0, 185, .34);
      else if (index === 1) shell(0, 610, .44);
      else ring(0, 784, .3);
    } else if (kind === 'open') {
      if (index === 0) {
        // Latch pair, compressed gas, motor winding down at the end stop.
        bolt(0, 128, .85);
        bolt(.092, 96, .65);
        rush(.115, .64, 4600, 860, .38, .046);
        rush(.18, .73, 290, 1200, .51, .31);
        note(.155, .65, 84, 48, .32, .19, 'triangle');
        bolt(.744, 72, 1);
        note(.753, .32, 112, 43, .47);
        bolt(.821, 166, .24);
      } else if (index === 1) {
        // Muscle tension, successive overlapping plates, low release.
        note(0, .49, 66, 126, .31, .12, 'triangle');
        rush(.04, .74, 380, 2400, .65, .21, 1.6);
        [0, .055, .135, .235, .31, .355, .48, .625].forEach((d, i) =>
          shell(d, 350 + (137 * i) % 293, .52 + .17 * (i % 3)));
        rush(.42, .62, 1300, 180, .65, .068);
        note(.47, .58, 161, 44, .43, .038);
      } else {
        // Rising partials resolve into a sustained open fifth.
        rush(0, 1.07, 520, 5400, .21, .37);
        note(0, .95, 147, 147, .21, .14);
        ring(.015, 294, .93);
        ring(.155, 441, .76);
        ring(.305, 588, .68);
        ring(.51, 882, .45);
      }
    } else {
      const back = kind === 'back';
      if (index === 0) bolt(0, back ? 94 : 155, .68);
      else if (index === 1) shell(0, back ? 260 : 445, .92);
      else ring(0, back ? 392 : 588, .65);
      note(.04, .42, back ? 196 : 98, back ? 73 : 196, .24, .036);
      rush(.018, .41, back ? 2400 : 420, back ? 320 : 2400, .22, .073);
    }
  }

  function dispose(){
    enable(false);
    if(ctx && ctx.state !== 'closed')void ctx.close();
    ctx=output=air=null;
  }
  return {enable,play,dispose};
}
