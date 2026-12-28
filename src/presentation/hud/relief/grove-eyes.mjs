// Both eyes look at one target. Their apertures differ because the little
// carving is seen in three-quarter view. Dimensions are baked atlas texels.
export const groveEyes = /* glsl */`
  float glance(float t, float start, float endTime) {
    return smoothstep(start,start+.19,t)*(1.-smoothstep(endTime,endTime+.24,t));
  }

  float blink(float elapsed) {
    return smoothstep(0.,.097,elapsed)*(1.-smoothstep(.14,.29,elapsed));
  }

  vec3 owlEye(vec3 col, vec2 p) {
    bool left=p.x<226.;
    vec2 local=p-(left ? vec2(188.9,390.) : vec2(263.1,389.));
    vec2 q=local/(left ? vec2(15.8,15.7) : vec2(13.5,13.2));
    float rr=dot(q,q);
    // The carved brow casts a fixed upper shadow over each cornea.
    float brow=left ? -.28+.35*q.x+.23*q.x*q.x : -.04-.88*q.x+.19*q.x*q.x;
    float aperture=(1.-smoothstep(.84,1.10,rr))*smoothstep(-.10,.055,q.y-brow);
    if (aperture<.001) return col;

    float t=mod(uTime,18.6);
    vec2 look=vec2(.27,.10)*glance(t,.75,2.18)+vec2(-.265,.045)*glance(t,4.1,5.45)
             +vec2(.13,.19)*glance(t,8.56,10.1)+vec2(-.20,.12)*glance(t,13.25,14.65);
    float closeLid=blink(t-2.11)+blink(t-6.36)+blink(t-6.77)+blink(t-11.24)+blink(t-16.57);
    // Rotate the pupil on a sphere under a fixed corneal reflection.
    vec3 axis=normalize(vec3(look+vec2(left ? .07 : -.09,-.05),1.));
    vec3 globe=vec3(q,sqrt(max(0.,1.-rr)));
    vec3 radial=cross(globe,axis);
    float r=length(radial);
    float pupil=.425+.024*sin(2.4*uTime)-.055*uPulse;
    float fibers=sin(23.*atan(radial.y,radial.x+.0001)+5.*r);
    float glow=clamp(.34+.64*q.y-.19*q.x+.06*fibers,0.,1.);
    vec3 iris=mix(vec3(.22,.085,.57),vec3(.84,.56,1.),glow);
    iris+=vec3(.35,.39,.16)*exp(-60.*(r-.75)*(r-.75))*glow;
    iris*=1.-.66*smoothstep(.84,1.01,sqrt(rr));
    vec3 eye=mix(vec3(.042,.024,.105),iris,smoothstep(pupil-.055,pupil+.08,r));
    eye*=.48+.52*smoothstep(.00,.49,q.y-brow);
    vec2 spot=q-vec2(-.27,-.13);
    eye+=vec3(.86,.84,1.)*exp(-52.*dot(spot,spot));
    spot=q-vec2(.37,.08);
    eye+=vec3(.44,.43,.85)*exp(-105.*dot(spot,spot));

    // Close from both margins, with a dark feathered crease between them.
    float rim=sqrt(max(0.,1.-q.x*q.x));
    float seam=mix(brow,rim,.68);
    float top=mix(brow,seam+.08,closeLid);
    float bottom=mix(rim+.1,seam-.08,closeLid);
    float openEye=smoothstep(-.06,.08,min(q.y-top,bottom-q.y));
    float ridge=abs(q.y-seam);
    vec3 lid=vec3(.055,.034,.09)+vec3(.22,.16,.28)*smoothstep(.025,.20,ridge)
             *(.74+.19*cos(18.*q.x+5.*q.y))*(1.-.5*rr);
    return mix(col,mix(lid,eye,openEye),aperture);
  }
`
