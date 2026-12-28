import * as T from 'three'

// Same sources for the surfaces and the character shaders. Coordinates
// live in the room, so light stays attached while the camera follows.
export function taproomSources(venue,stage){
  const flames=[0,1].map(i=>stage.getObjectByName('Tavern candle '+i))
  const step=stage.getObjectByName('Stair lantern')
  const fixtures=[...flames,step,stage.getObjectByName('Map case'),stage.getObjectByName('Campaign shelf')]
  const world=new T.Vector3()
  const points=fixtures.map(()=>new T.Vector4())
  const hub=venue.atlas.root
  const rim=new T.Vector4()
  const uniforms={innFixtures:{value:points},innHub:{value:rim}}
  return {uniforms,update(){
    hub.getWorldPosition(world)
    rim.set(world.x,world.z,3.05,venue.atlas.energy)
    for(let i=0;i<fixtures.length;i++){
      const light=fixtures[i]
      light.getWorldPosition(world)
      points[i].set(world.x,world.y,world.z,light.intensity)
    }
  }}
}

const sourceUniforms=`
  uniform vec4 innHub;
  uniform vec4 innFixtures[5];
`

// Soft, elongated specular lobes for small emitters that are only a
// pixel wide or hidden behind furniture in the screen-space reflection.
// Project the reflected light onto the horizontal floor in world metres.
export const polishedFloor=sourceUniforms+`
  float innLobe(vec2 delta,vec2 axis,float width,float lengthwise){
    vec2 q=vec2(dot(delta,vec2(-axis.y,axis.x))/width,dot(delta,axis)/lengthwise);
    float d=1.+dot(q,q);
    return 1./(d*d);
  }
  vec3 innPolish(vec3 viewer,float gloss,float rough){
    vec2 p=innWorld.xz;
    vec2 axis=normalize(viewer.xz);
    vec2 slope=viewer.xz/max(viewer.y,.36);
    float trail=innNoise(p*vec2(6.2,38.)+rough);
    float shimmer=mix(.12,1.56,smoothstep(.16,.88,.72*trail+.28*rough));
    float mask=shimmer*(.47+.53*gloss);
    vec2 groove=vec2(-axis.y,axis.x)*(.13*(trail-.5)+.075*(rough-.5));
    vec3 result=vec3(0.);
    for(int i=0;i<5;i++){
      vec4 lamp=innFixtures[i];
      vec2 delta=p-lamp.xz;
      if(dot(delta,delta)>125.)continue;
      float h=lamp.y-innWorld.y;
      vec2 d=delta-slope*h+groove;
      float bright=innLobe(d,axis,.16+h*.046,2.5+.48*h);
      float broad=innLobe(d,axis,1.09,4.32);
      float visible=smoothstep(-.15,1.,dot(delta,axis));
      float gain=i==2 ? .09 : i==3 ? .05 : .39;
      result+=vec3(1.,.32,.048)*(bright+.137*broad)*gain*lamp.w*visible;
      // Light also bounces off the counter's front and brass foot rail.
      if(i<2){
        float side=dot(d,vec2(-axis.y,axis.x));
        float flutes=.52+.48*cos(side*5.6+1.1*trail);
        result+=vec3(1.,.3,.058)*lamp.w*.078*flutes*innLobe(d,axis,2.45,3.8)*visible;
      }
    }
    // Glancing silver from the three panes of the lounge bay, broken by
    // their mullions. The long tails diffuse into the outer steel aisle.
    vec2 bay=p-vec2(-15.48,-12.99)-slope*3.06+groove;
    if(abs(bay.x)<8.&&abs(bay.y)<15.){
      vec3 silver=vec3(.366,.639,1.);
      for(int i=-1;i<=1;i++){
        vec2 pane=bay-vec2(float(i)*2.54,0.);
        result+=silver*(.83*innLobe(pane,axis,.30,7.27)+.045*innLobe(pane,axis,1.46,6.9));
      }
    }
    // The near half of the blue arc is reflected towards the viewer.
    vec2 q=p-innHub.xy;
    float r=length(q);
    if(r<8.2&&r>2.94){
      vec2 arc=q-.71*slope+groove;
      float projected=length(arc)-innHub.z;
      float facing=smoothstep(-.23,.8,dot(q/r,axis));
      float joint=abs(sin(6.*atan(arc.x,arc.y)));
      float energy=innHub.w*(.37+.63*smoothstep(.025,.48,joint));
      float pool=1./(1.+projected*projected*1.75);
      result+=vec3(.002,.61,1.)*energy*facing*(.062*pool+.143*pool*pool*pool);
      // Each lit panel has its own narrow streak between the feet of
      // the onlookers. Metal and waxed oak break it up differently.
      // Project the panel positions on the axis transverse to the
      // camera, so the highlights move with the physical rim during orbit.
      vec2 front=vec2(-axis.y,axis.x);
      float x=clamp(dot(q+groove,front)/innHub.z,-.999,.999);
      float arcAngle=atan(axis.x,axis.y)-asin(x);
      float streak=pow(abs(sin(6.*arcAngle)),12.);
      float fade=(1.-smoothstep(4.81,7.58,r))*(1.-smoothstep(.79,1.,abs(x)));
      result+=vec3(.008,.82,1.27)*innHub.w*facing*fade*(.018+.89*streak);
      result+=vec3(.002,.059,.092)*innHub.w*(1.-smoothstep(3.,4.3,r));
    }
    vec2 shard=p-vec2(3.25,7.78)-.92*slope+groove;
    result+=vec3(.014,.36,.54)*innLobe(shard,axis,.29,1.74);
    return result*mask;
  }
`

// A continuous emitter on the edge of the display. Only the surfaces
// turned towards it catch the blue light. Armour picks up a tight glint.
export const spectatorLight=sourceUniforms+`
  vec3 innSpectator(vec3 n,vec3 eye,vec3 base,float gloss){
    // Warm edges on silhouettes catch the same tapers as the floor.
    float rim=pow(1.-clamp(dot(eye,n),0.,1.),2.);
    vec3 warm=vec3(0.);
    for(int i=0;i<5;i++){
      vec4 bulb=innFixtures[i];
      vec3 toBulb=bulb.xyz-innWorld;
      float dist2=dot(toBulb,toBulb);
      if(dist2>53.)continue;
      vec3 lightDir=toBulb*inversesqrt(max(dist2,.001));
      float faced=max(0.,dot(n,lightDir));
      float glint=pow(max(dot(n,normalize(eye+lightDir)),0.),23.);
      float att=bulb.w*(1.-smoothstep(12.,53.,dist2))/(1.2+dist2);
      warm+=vec3(1.,.43,.091)*att*(1.05*glint+faced*(.059+1.18*rim));
    }
    // The high transom grazes upper edges of armour and hair. Below
    // the waist the curved display is the main source of bounced light.
    float top=clamp(.32+n.y,0.,1.);
    vec3 transom=mix(vec3(.21,.53,.97),vec3(1.,.59,.29),smoothstep(-13.,-4.,innWorld.x));
    warm+=transom*top*(.24*rim+.15*pow(max(0.,dot(n,normalize(vec3(-.26,.89,.21)))),15.));
    vec2 d=innWorld.xz-innHub.xy;
    float r=length(d);
    float energy=(1.-smoothstep(3.51,5.72,r))*(1.-smoothstep(1.66,2.92,innWorld.y))*innHub.w;
    if(energy<.001)return warm;
    vec2 toTable=-d/max(r,.001);
    vec3 L=normalize(vec3(toTable.x,clamp((.96-innWorld.y)*1.18,-.83,.84),toTable.y));
    float facing=max(0.,(dot(n,L)+.19)/1.19);
    float spec=pow(max(dot(n,normalize(L+eye)),0.),mix(9.,34.,gloss));
    float grey=dot(base,vec3(.26,.57,.17));
    vec3 response=mix(base,vec3(grey),.69);
    float wrap=rim*rim;
    return warm+energy*vec3(.012,.735,1.)*((.095+response*1.09+.41*rim)*facing+.74*spec+.73*wrap);
  }
`
