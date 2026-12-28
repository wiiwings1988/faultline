import * as T from 'three'

// Single post-process on the portrait renderer. The field is measured in
// the visible opening, with (0,0) at the top left. No battlefield sampling.
const vertexShader = /* glsl */`
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0., 1.);
  }
`

const fragmentShader = /* glsl */`
  uniform sampler2D uPortrait;
  uniform vec2 uSpan;
  uniform int uChannel;
  uniform vec3 uRelic;
  uniform float uClock, uAge, uVoice, uSpeech;
  varying vec2 vUv;

  vec2 bend = vec2(0.);
  vec3 emission = vec3(0.);
  vec3 transmit = vec3(1.);

  float hash(float x) {
    vec3 p = fract(vec3(x) * vec3(.1031,.11369,.13787));
    p += dot(p,p.yzx+19.19);
    return fract((p.x+p.y)*p.z);
  }
  float band(float d, float width) {
    return 1. - smoothstep(0., width, abs(d));
  }

  // Map the visible opening onto a convex tube. Horizontal deflection
  // increases towards its top and bottom, vertical deflection at the sides.
  // The raster and the phosphor marks must bow with the picture.
  vec2 tubeRaster(vec2 p) {
    vec2 q = 2.*p-1.;
    return .5+.5*q*(.986+vec2(.14,.105)*q.yx*q.yx);
  }

  const vec3 phosphor = vec3(.24,1.,.42);

  // Persistent line drift with a brief, stronger loss of sync on contact.
  // bend is in visible glass UVs. Keep the strongest motion off the eyes.
  void military(vec2 p, float rim) {
    float lock = 1. - smoothstep(.1,.52,uAge);
    float tick = mod(floor(60.*uClock),251.);
    float row = floor(p.y*58.);
    float tear = hash(row+tick*137.);
    float broken = lock*smoothstep(.78,.99,tear);
    float drift = p.y-(1.36*fract(uClock*.285)-.18);
    float slip = band(drift,.052)-.58*band(drift+.032,.026);
    float wobble = .0026*sin(21.*p.y+5.*uClock)+.0014*sin(47.*p.y-8.*uClock);
    bend.x = (.25+.75*rim)*(wobble+(.016+.01*uVoice)*slip+
      (tear-.88)*broken*.46+(tear-.5)*(.0018+.012*lock));
    bend.y = .0016*rim*sin(14.*uClock+7.*p.x)*(.32+lock);
    float snow = hash(row*73.+floor(p.x*16.)+tick*277.);
    // A full-height locking pass, then a quieter return on each reply.
    float scan = p.y - (uAge*1.93-.055);
    float reply = p.y - (1.1-uSpeech*2.1);
    float beam = .59*band(scan,.022)+.23*band(scan,.095)+.26*band(scan+.062,.009);
    beam += uVoice*(.37*band(reply,.018)+.17*band(reply,.08));
    float roll = band(drift,.085)+.5*band(drift+.048,.012);
    emission += phosphor*(beam*(.37+.63*rim)+broken*.55*snow*rim+roll*(.10+.12*rim));
    transmit *= 1.-(.13+.28*lock)*rim-.13*band(drift-.042,.024);
    // Corner ticks and a dark backing keep the live meter legible against
    // bright helmets and sky. Leave the central face area clear.
    vec2 inset = min(p,1.-p);
    float bracket = band(inset.x-.059,.012)*step(.045,inset.y)*step(inset.y,.149)
                  + band(inset.y-.051,.009)*step(.051,inset.x)*step(inset.x,.168);
    emission += phosphor*(.035+.35*bracket+.34*bracket*uVoice)*rim;
    vec2 lamp = (p-vec2(.121,.114))*vec2(1.,1.25);
    vec2 panel = abs(lamp-vec2(.078,0.));
    transmit *= 1.-.60*(1.-smoothstep(.0,.023,max(panel.x-.113,panel.y-.048)));
    float d = length(lamp);
    float led = band(d,.036) + .45*band(d,.066);
    float x = (lamp.x-.04)/.03;
    float slot = floor(x);
    float level = .55+.45*sin(2.3*slot+uSpeech*16.);
    float bars = band(fract(x)-.5,.49) * band(lamp.y,.016+uVoice*(.02+.049*level));
    bars *= step(0.,x)*(1.-step(5.,x));
    transmit *= 1.-.4*band(d,.037);
    emission += phosphor*((.42+.82*uVoice)*led+(.33+1.1*uVoice)*bars);
  }

  // Shape the electron beam in display space. 58 scan periods leave
  // roughly four source texels per line at the portrait's 240px height.
  vec3 tubeColor(vec3 rgb, vec2 p, vec2 sourceUv, float rim) {
    vec3 luminance = vec3(.24,.66,.10);
    float level = clamp((dot(rgb,luminance)-.035)*1.13,0.,1.);
    vec3 green = vec3(.005,.042,.014) + vec3(.21,1.24,.39)*level;
    green += vec3(.58,.13,.49)*smoothstep(.49,1.,level);
    // Retain some of the original red/blue paint in strongly coloured areas.
    float paint = smoothstep(.08,.37,max(rgb.b,rgb.r)-rgb.g);
    vec3 picture = mix(green, rgb, .14+.24*paint);

    // A short one-sided afterglow bleeds from bright features along the line.
    vec2 lag = vec2(2.5/192.,0.);
    float trail = dot(texture2D(uPortrait,sourceUv-lag).rgb,luminance);
    picture += phosphor*.12*max(0.,sqrt(max(0.,trail))-level*.42);
    float scan = .5+.5*cos(6.2831853*(58.*p.y+.055*sin(3.1*uClock)));
    float grille = .5+.5*cos(6.2831853*(53.*p.x));
    float frame = mod(floor(60.*uClock),257.);
    float grain = hash(dot(floor(gl_FragCoord.xy),vec2(1.,193.))+frame*61.)-.5;
    float lineNoise = hash(floor(58.*p.y)+frame*131.)-.5;
    float raster = (.58+.64*scan)*(.935+.095*grille);
    picture += phosphor*(.051*grain+.031*lineNoise);
    vec3 light = picture*transmit + emission*(.27+.73*rim);
    // Black shoulders beyond the curved glass prevent clamped edge streaks.
    vec2 edge = abs(p*2.-1.);
    float aperture = 1.-smoothstep(.972,1.003,max(edge.x,edge.y));
    return max(vec3(0.),light)*raster*aperture;
  }

  // The portrait texture holds the original, linear-lit model. Work in
  // that space for focus/refraction and convert just once for the display.
  vec3 develop(vec3 light) {
    #ifdef TONE_MAPPING
      light = toneMapping(light);
    #endif
    return linearToOutputTexel(vec4(light,1.)).rgb;
  }
  float seedAt(vec2 cell) {
    vec3 t = fract(cell.xyx * vec3(.1031,.1030,.0973));
    t += dot(t,t.yzx+33.33);
    return fract((t.x+t.y)*t.z);
  }
  float field(vec2 p) {
    vec2 i=floor(p), f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(seedAt(i),seedAt(i+vec2(1,0)),f.x),
               mix(seedAt(i+vec2(0,1)),seedAt(i+1.),f.x),f.y);
  }
  float brightness(vec3 c) { return dot(c,vec3(.25,.62,.13)); }

  // The colony sees through a contracting, translucent membrane. Two
  // unequal lids separate across the eye line, leaving a fluid film behind.
  vec3 hive(vec2 p, float rim) {
    float breath = sin(uClock*1.9);
    vec2 q = p-vec2(.49,.425);
    float openEye = smoothstep(.015,.765,uAge);
    float grain = field(p*vec2(12.,18.)+vec2(0.,.16*uClock));
    float fold = field(p*vec2(4.,6.)+vec2(.25*breath,-.24*uClock));
    float h = q.y+.085*q.x+.023*(fold-.5)+.009*(grain-.5);
    float width = 1.-1.58*q.x*q.x+.045*breath;
    float lid = max(-h-.55*openEye*width,h-.712*openEye*width);
    float tissue = smoothstep(-.015,.052,lid);
    float bead = band(lid+.004,.033);
    // Pressure leaves the throat, then crosses the lens. Vary its speed
    // with the folds instead of lighting the whole rim simultaneously.
    float range = length((p-vec2(.54,.74))*vec2(.77,1.))+.092*(fold-.5);
    float wave = uVoice*band(range-(1.18*fract(1.31*uSpeech)-.135),.18);
    float fluid = 5.2*fold+1.1*grain+.45*breath+wave;
    vec2 normal = vec2(sin(6.*p.x+fluid),cos(8.*p.y+fluid));
    vec2 shift = normal*(.002+.007*rim+.017*tissue+.013*wave);
    shift.y += sign(h)*(.017*bead+.008*wave);
    vec2 uv = vUv+uSpan*shift;

    // Defocus the real surface behind the wet lids. The centre resolves
    // first. The folded parts of the membrane remain translucent.
    float mist = max(1.-smoothstep(.04,.54,uAge),tissue);
    vec2 blur = (.009+.026*mist+.003*wave)*vec2(1.,.82);
    vec3 core = texture2D(uPortrait,uv).rgb;
    vec3 east = texture2D(uPortrait,uv+blur*vec2(.84,.48)).rgb;
    vec3 west = texture2D(uPortrait,uv-blur*vec2(.84,.48)).rgb;
    vec3 north = texture2D(uPortrait,uv+blur*vec2(-.42,.81)).rgb;
    vec3 south = texture2D(uPortrait,uv-blur*vec2(-.42,.81)).rgb;
    vec3 soft = east+west+north+south
              + texture2D(uPortrait,uv+blur*vec2(.27,-.28)).rgb
              + texture2D(uPortrait,uv-blur*vec2(.27,-.28)).rgb;
    vec3 rgb = develop(mix(core,soft/6.,.87*mist+.09));
    float value = brightness(rgb);
    // Let wet highlights follow the ridges of the moving carapace.
    vec2 slope = vec2(brightness(east-west),brightness(north-south));
    float sheenSlope = dot(slope,vec2(-.54,.85)+.29*normal);
    float spec = smoothstep(.018,.19,sheenSlope)*smoothstep(.05,.53,value);
    float gloss = smoothstep(.002,.077,brightness(core-soft/6.));
    vec3 color = rgb*vec3(1.14,.963,.855)+vec3(.036,.006,.014);
    color *= 1.-.23*rim;
    color += vec3(.48,.142,.035)*wave*(.23+value);
    color += vec3(1.,.91,.79)*(.34*spec+.23*gloss)*(.4+.82*grain+.61*wave)*(1.-mist);

    // Pigment and small vessels belong to the lid, sliding with it.
    float fibre = field(vec2(p.x*24.+3.*fold+grain,lid*10.));
    float vein = band(fibre-.46,.056)*smoothstep(.24,.73,grain);
    vec3 flesh = vec3(.108,.017,.047)+vec3(.25,.05,.025)*(fold+.45*fibre);
    flesh *= 1.-.49*vein;
    color = mix(color,flesh+.36*color,tissue*.92);
    color += vec3(.32,.103,.037)*bead*(grain+.28);
    color += vec3(.94,.74,.56)*band(lid-.003,.008)*smoothstep(.33,.82,grain);
    // Specular light refracted through the fluid and a moving softbox
    // reflection across the upper dome. Avoid outlining the viewport.
    vec2 lens = q+normal*(.014+.008*wave);
    float sheen = lens.y+.294-.55*lens.x*lens.x+.043*breath;
    float glint = band(sheen,.021)*band(lens.x+.22,.238);
    float haze = band(sheen+.03,.115)*band(lens.x+.19,.385);
    color += vec3(.98,.88,.72)*(.37*glint+.115*haze);
    return color;
  }

  // Each point has a target on the actual portrait. Invert the expansion
  // of two moving point clouds to gather them onto the same face.
  vec3 motes(vec2 p, vec2 grid, float loose, float layer) {
    vec2 origin = vec2(.49,.41);
    vec2 local = (p-origin-loose*vec2(.13*layer,-.14))/(1.+.63*loose)+origin;
    vec2 cell = floor(local*grid);
    float s = seedAt(cell);
    vec2 center = .06+.88*vec2(s,seedAt(cell+17.));
    vec2 pos = fract(local*grid)-center;
    float kernel = band(length(pos),.245+.09*s)+.22*band(length(pos),.51);
    vec2 dest = (cell+center)/grid;
    vec3 source = texture2D(uPortrait,.5+uSpan*(dest-.5)*vec2(1.,-1.)).rgb;
    float energy = clamp(sqrt(max(0.,brightness(source)))*1.85,.08,1.);
    float twinkle = .66+.34*sin(7.*uClock+38.*s);
    return mix(vec3(.14,.78,1.),vec3(1.,.89,.53),smoothstep(.85,.99,s))
           * kernel*energy*twinkle;
  }

  // The projection builds from the face outward. Light adheres to brows,
  // armour and silhouette discontinuities, with no frame-space gold rails.
  vec4 psionic(vec2 p) {
    vec2 q = (p-vec2(.49,.41))*vec2(.86,1.);
    float form = smoothstep(0.,.86,uAge);
    float distanceToFace = length(q);
    float cells = field(p*vec2(13.,16.));
    float front = .97*form-.105-distanceToFace+.20*(cells-.5);
    float matter = smoothstep(-.135,.095,front);
    float assembling = band(front,.173);
    float voice = uVoice*band(distanceToFace-(.96*fract(1.29*uSpeech)-.115),.20);
    float surge = voice+.9*assembling;
    float drift = sin(6.*q.x+4.*q.y-uClock*2.3);
    float phase = .5+.5*sin(8.*distanceToFace-2.9*uClock+drift);
    vec2 dispersion = (.0017+.003*phase+.011*surge)*normalize(q+vec2(.001,.002));
    vec2 uv = vUv+vec2(drift,-.36*drift)*(.001+.004*surge);
    vec4 base = texture2D(uPortrait,uv);
    vec3 left = texture2D(uPortrait,uv-dispersion).rgb;
    vec3 right = texture2D(uPortrait,uv+dispersion).rgb;
    vec3 split = vec3(left.r,base.g,right.b);
    vec3 rgb = develop(mix(base.rgb,split,.44+.33*surge));
    float edge = smoothstep(.019,.30,length(right-left));
    float luma = brightness(rgb);
    vec3 cyan = vec3(.19,.80,1.);
    vec3 tint = vec3(.014,.071,.16) + vec3(.23,1.02,1.32)*luma;
    tint += vec3(.62,.23,.10)*smoothstep(.48,.92,luma);
    float metal = smoothstep(.018,.18,rgb.r-rgb.b);
    vec3 body = mix(tint,rgb,.29+.39*metal);
    float pulse = .84+.11*phase+.18*voice;
    vec3 light = body*pulse + cyan*edge*(.28+.42*surge);
    light += vec3(1.,.77,.33)*metal*edge*(.39+.44*phase);
    // Attenuate unformed regions to leave a constellation, not a ghost
    // copy of the solid head. Points persist on the bright contours.
    float loose = (1.-form)*(1.-form);
    vec3 points = motes(p,vec2(48.,58.),loose,1.)
                + motes(p,vec2(30.,36.),loose,-1.);
    float illuminate = .18+.82*smoothstep(0.,.30,uAge);
    vec3 energy = points*(.065+.22*edge+.64*voice+1.65*assembling+
                  (1.-matter)*1.08)*illuminate;
    energy += cyan*(.08+.43*luma+.30*edge)*surge;
    vec3 aura = vec3(.012,.046,.105)*(.34+.66*phase);
    float opacity = (.72+.19*luma+.08*voice)*matter*base.a;
    vec3 result = aura+light*opacity+energy;
    return vec4(result,clamp(max(.32+.67*opacity,max(result.r,max(result.g,result.b))),0.,1.));
  }

  void main() {
    vec2 p = (vUv-.5)/uSpan+.5;
    p.y = 1.-p.y;
    float radius = length((p-vec2(.5,.45))*vec2(2.,1.82));
    float rim = smoothstep(.48,.88,radius);
    if (uChannel == 3) {
      // Keep the original face and background in full colour. A brief rim
      // catches the connection, then responds to the actual voice channel.
      vec4 portrait = texture2D(uPortrait,vUv);
      float contact = 1.-smoothstep(0.,.36,uAge);
      float reply = uVoice*(.55+.16*sin(6.*uSpeech));
      float halo = pow(rim,2.)*(.035+.17*contact+.10*reply);
      vec3 backdrop = vec3(.008,.012,.018)+uRelic*.052*(1.-rim);
      vec3 rgb = portrait.rgb+(1.-portrait.a)*backdrop;
      gl_FragColor = vec4(rgb*(1.-.25*rim)+uRelic*halo,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    } else if (uChannel == 1) {
      gl_FragColor = vec4(hive(p,rim),1.);
    } else if (uChannel == 2) {
      gl_FragColor = psionic(p);
    } else {
      p = tubeRaster(p);
      military(p,rim);
      vec2 sourceUv = .5+uSpan*(vec2(p.x-.5,.5-p.y)+bend);
      gl_FragColor = texture2D(uPortrait,sourceUv);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      gl_FragColor = vec4(tubeColor(gl_FragColor.rgb,p,sourceUv,rim),1.);
    }
  }
`

const relicColors = {
  wc_human:0xffcf79, wc_orc:0xff7533, wc_undead:0x50dfff, wc_nightelf:0xbd89ff,
}

export class RadioGlass {
  constructor(renderer) {
    const hdr = renderer.extensions.has('EXT_color_buffer_float')
    this.target = new T.WebGLRenderTarget(192,240,{
      type: hdr ? T.HalfFloatType : T.UnsignedByteType,
      samples: Math.min(2,renderer.capabilities.maxSamples),
    })
    this.uniforms = {
      uPortrait:{value:this.target.texture}, uSpan:{value:new T.Vector2(1,1)},
      uRelic:{value:new T.Color()}, uChannel:{value:0}, uClock:{value:0}, uAge:{value:0}, uVoice:{value:0}, uSpeech:{value:0},
    }
    this.material = new T.ShaderMaterial({
      vertexShader, fragmentShader, uniforms:this.uniforms,
      depthTest:false, depthWrite:false, blending:T.NoBlending,
    })
    this.camera = new T.OrthographicCamera(-1,1,1,-1,0,1)
    this.screen = new T.Mesh(new T.PlaneGeometry(2,2),this.material)
    this.screen.frustumCulled = false
  }

  present(renderer, paint, race, aspect, clock, age, speaking, speech) {
    const u = this.uniforms
    const relic = relicColors[race]
    u.uChannel.value = relic ? 3 : race === 'terran' ? 0 : race === 'zerg' ? 1 : 2
    if (relic) u.uRelic.value.setHex(relic)
    u.uSpan.value.set(Math.min(1,aspect/.8),Math.min(1,.8/aspect))
    u.uClock.value = clock
    u.uAge.value = age
    u.uVoice.value = speaking ? 1 : 0
    u.uSpeech.value = speech
    const previous = renderer.getRenderTarget()
    try {
      renderer.setRenderTarget(this.target)
      if (!this.ready) {
        const gl = renderer.getContext()
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
          throw new Error('通讯玻璃颜色缓冲不可用')
        }
      }
      paint()
    } finally {
      renderer.setRenderTarget(previous)
    }
    if (this.ready) return renderer.render(this.screen,this.camera)
    // Three normally logs a link failure and continues with a blank frame.
    // Keep error handling local to this pass and let render finish unwinding.
    const prior = renderer.debug.onShaderError
    let failure
    renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
      failure = new Error([gl.getProgramInfoLog(program), gl.getShaderInfoLog(vertex),
        gl.getShaderInfoLog(fragment)].join('\n'))
      prior?.(gl,program,vertex,fragment)
    }
    try {
      renderer.render(this.screen,this.camera)
      if (failure) throw failure
      this.ready = true
    } finally {
      renderer.debug.onShaderError = prior
    }
  }

  dispose() {
    this.target.dispose()
    this.screen.geometry.dispose()
    this.material.dispose()
  }
}
