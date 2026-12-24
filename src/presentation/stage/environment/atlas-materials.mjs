import {Vector3,Vector4} from 'three'
import {BIOMES} from './atlas-biomes.mjs'
import {sourceTexture,sourceSampling} from './source-ground.mjs'
import {placeUnderSnow} from './storm/snowdrift.mjs'

// Row-major order of tools/art/environment/atlas/surfaces/items.json.
export const surfaceIds=Object.freeze([
  'G01-01','G02-01','G03-01','G03-02','G04-01','G05-01',
  'G05-02','G06-01','G06-02','G07-01','G08-01','G09-01',
  'G10-01','G11-01','G11-02','G12-01','G13-01','G14-01',
  'G15-01','G16-01','G17-01','G18-01','G19-01','G19-02',
  'G20-01','G20-02','G21-01','G22-01','G22-02','G23-01',
  'G24-01','G25-01','G26-01','G26-02','G27-01','G28-01',
])
function slot(id){
  const n=surfaceIds.indexOf(id)
  if(n<0)throw Error('未知地表款号 '+id)
  return n
}

// World width per 496-texel repeat. Independent spans and a continuous
// blend field keep the contacts off the UV seams.
const dimensions={
  jungle:[436,269,353],
  badlands:[367,279,247],orbital:[296,314,372],facility:[249,346,281],
  volcanic:[534,346,305],desert:[623,359,438],glacier:[393,497,297],twilight:[535,479,324],
}

// Colours are sRGB pigment values. The normal and mask never receive an
// sRGB transfer. Clamp derivatives to the last fully padded mip, and use
// the unwrapped derivative across each tile edge.
const sampling=`
uniform sampler2D atlasColor,atlasNormal,atlasMask;
uniform sampler2D propContact;
uniform vec3 propArea;
float seatShade(vec2 worldXZ){
  vec2 st=worldXZ/propArea.xy;
  vec2 shade=texture2D(propContact,st).rg;
  if(any(lessThan(st,vec2(0.)))||any(greaterThan(st,vec2(1.))))return 1.;
  return 1.-.33*max(shade.x,shade.y*propArea.z);
}
uniform sampler2D sourceGrid;
uniform bool sourceEnabled;
uniform float atlasWaterLevel;
uniform float waterDamp;
uniform vec4 atlasSlots;
uniform vec3 atlasSpan;
int sourceAt(ivec2 cell){
  ivec2 size=textureSize(sourceGrid,0);
  if(any(lessThan(cell,ivec2(0)))||any(greaterThanEqual(cell,size)))return 255;
  return int(texelFetch(sourceGrid,cell,0).r*255.+.5);
}
bool sourceLiquid(int id){
  return id==${slot('G03-01')}||id==${slot('G03-02')}||id==${slot('G24-01')};
}
bool sourceBasin(int id){
  return sourceLiquid(id)||id==${slot('G08-01')}||id==${slot('G14-01')}||id==${slot('G15-01')};
}
struct BedSample {vec3 pigment;vec3 gradient;vec3 surface;};
// The ordinary soil chart uses xz + y * (.44, -.61). Its X and Z
// components also carry the unrotated UV slope for water and cliff reads.
vec3 bedGradientXZ(vec2 slope){
  return vec3(slope.x,dot(slope,vec2(.44,-.61)),slope.y);
}
vec2 atlasDifferential(vec2 delta){
  return clamp(delta*496.,vec2(-7.5),vec2(7.5))/3072.;
}
BedSample bedGradient(float id,vec2 coord,vec2 dx,vec2 dy){
  vec2 tile=vec2(mod(id,6.),floor(id/6.));
  vec2 uv=(tile*512.+8.+fract(coord)*496.)/3072.;
  dx=atlasDifferential(dx);
  dy=atlasDifferential(dy);
  vec3 pigment=textureGrad(atlasColor,uv,dx,dy).rgb;
  vec2 slope=textureGrad(atlasNormal,uv,dx,dy).rg*2.-1.;
  vec3 surface=textureGrad(atlasMask,uv,dx,dy).rgb;
  surface.b=max(0.,surface.b-.025);
  return BedSample(pigment,bedGradientXZ(slope),surface);
}
BedSample bedRead(float id,vec2 coord){
  return bedGradient(id,coord,dFdx(coord),dFdy(coord));
}
float bedLuma(vec3 c){return dot(c,vec3(.24,.67,.09));}
`

const land=`
BedSample bedMix(BedSample a,BedSample b,float t){
  return BedSample(mix(a.pigment,b.pigment,t),mix(a.gradient,b.gradient,t),mix(a.surface,b.surface,t));
}
#ifdef ATLAS_GROUND
${sourceSampling(slot)}
#endif
// The same cliff material must work on a horizontal cap, a vertical cut
// and a diagonal ridge. Compute derivatives before choosing any projection.
// The smooth normal blends the corners. The triangle normal rules out an
// edge-on projection even at a sharp lip with interpolated vertex normals.
BedSample atlasRock(vec3 world,vec3 n,vec3 face,float cliff,vec2 shift){
  vec3 pos=(world+vec3(shift.x,shift.y,.6*shift.y-.8*shift.x))/atlasSpan.z;
  vec3 dx=dFdx(pos),dy=dFdy(pos);
  BedSample rock=BedSample(vec3(0.),vec3(0.),vec3(0.));
  if(cliff<=0.)return rock;
  vec3 w=clamp(abs(n),.4*face,2.*face);
  w*=w;
  // Remove negligible lobes so flat caps and axis-aligned cliffs need
  // just one set of colour, normal and surface samples.
  w=max(w*w-.001,vec3(0.));
  w/=max(dot(w,vec3(1.)),1e-6);
  // U and V are the two sampled coordinates. Lift each tangent slope
  // into world space before blending, including the top projection.
  if(w.x>0.){
    BedSample side=bedGradient(atlasSlots.z,pos.zy,dx.zy,dy.zy);
    rock.pigment+=w.x*side.pigment;
    rock.surface+=w.x*side.surface;
    rock.gradient.yz+=w.x*side.gradient.zx;
  }
  if(w.y>0.){
    BedSample cap=bedGradient(atlasSlots.z,pos.xz,dx.xz,dy.xz);
    rock.pigment+=w.y*cap.pigment;
    rock.surface+=w.y*cap.surface;
    rock.gradient.xz+=w.y*cap.gradient.xz;
  }
  if(w.z>0.){
    BedSample front=bedGradient(atlasSlots.z,pos.xy,dx.xy,dy.xy);
    rock.pigment+=w.z*front.pigment;
    rock.surface+=w.z*front.surface;
    rock.gradient.xy+=w.z*front.gradient.xz;
  }
  return rock;
}
BedSample atlasLand(vec3 world,vec3 n,float cliff,float compact){
  vec3 area=abs(cross(dFdx(world),dFdy(world)));
  float magnitude=length(area);
  vec3 face=magnitude>1e-8?area/magnitude:abs(n);
  vec2 p=world.xz+world.y*vec2(.44,-.61);
  vec2 span=vec2(wetNoise(p*.0023+13.76),wetNoise(p*.0049-19.49))-.5;
  vec2 patchUv=p+span*61.;
  float drift=wetNoise(patchUv*.00635+3.132);
  float grain=wetNoise(p*.247);
  float breakUp=.56*drift+.25*wetNoise(patchUv*.021)+.13*wetNoise(p*.068)+.06*grain;
  vec2 warp=vec2(wetNoise(p*.011),wetNoise(p*.019+.41*span))-.5;
  vec2 mainUV=(patchUv+warp*7.)/atlasSpan.x;
  // G10 has drains and fasteners. Sample only a bounded, unmachined
  // patch at the centre of the first sheet. No road or paving is drawn.
  bool powder=atlasSlots.x==${slot('G10-01')}.;
  if(powder){
    mainUV=vec2(.25,.125)+vec2(.143,.071)*sin(mainUV*6.283+span*2.);
  }
  BedSample a=bedRead(atlasSlots.x,mainUV);
  mat2 turn=mat2(.8,-.6,.6,.8);
  BedSample b=bedRead(atlasSlots.y,turn*(p-25.*span+warp*3.)/atlasSpan.y);
  b.gradient=bedGradientXZ(transpose(turn)*b.gradient.xz);
  BedSample wall=atlasRock(world,n,face,cliff,span*26.+warp*3.);
  float blend=smoothstep(.409,.708,breakUp+.17*(bedLuma(b.pigment)-.33)-.107*compact);
  if(powder){
    float stain=clamp(.62*(a.pigment.r-a.pigment.b)+.7*a.surface.r,0.,1.);
    float flakes=.43*grain+.34*wetNoise(p*.091)+.23*wetNoise(p*.356);
    float dust=.54*flakes+.25*drift+.21*stain;
    if(atlasSlots.w==${slot('G08-01')}.){
      a.pigment=mix(vec3(.125,.153,.203),vec3(.364,.436,.513),dust);
      b.pigment=vec3(.66,.823,1.)*bedLuma(b.pigment);
      wall.pigment*=vec3(.66,.79,1.03);
    }else{
      a.pigment=mix(vec3(.194,.152,.128),vec3(.422,.367,.309),dust);
      a.pigment=mix(a.pigment,vec3(.521,.25,.125),.7*smoothstep(.55,.75,stain+.25*span.x));
      b.pigment*=vec3(.97,.83,.73);
      wall.pigment*=vec3(.83,.738,.68);
    }
    a.surface.g=.28+.26*flakes;
    a.surface.r=.46+.32*stain;
    blend=.09+.41*blend;
  }else if(atlasSlots.w==${slot('G03-01')}.){
    // Wet silt survives dry weather. Break the canopy carpet into broad
    // banks, with smaller exposed roots along compacted approaches.
    float lowland=1.-smoothstep(-14.,29.,world.y);
    float fray=.22*(wetNoise(p*.071+warp*.3)-.5)+.12*(grain-.5);
    float cover=.54*drift+.46*breakUp+fray-.17*compact-.082*lowland;
    blend=smoothstep(.297,.546,cover+.063*(bedLuma(b.pigment)-.34));
    a.pigment*=vec3(.89,.891,.785);
    a.surface.r=min(a.surface.r,.59-.18*lowland);
    b.pigment*=vec3(.65,.84,.73);
    wall.pigment=mix(wall.pigment*vec3(.74,.84,.80),b.pigment,.32*blend);
  }else if(atlasSlots.w==${slot('G15-01')}.){
    // Cool crust stays darker than flowing lava in the impassable trough.
    float heat=a.surface.b*(.78+.12*sin(terrainTime*1.39+drift*4.));
    a.pigment=mix(a.pigment*vec3(.94,.878,.94),vec3(.72,.216,.047),heat*.72);
    a.surface.b=.29*heat;
    b.pigment*=vec3(.73,.66,.69);
    wall.pigment*=vec3(.645,.617,.711);
  }else if(atlasSlots.w==${slot('G25-01')}.){
    // Permanent frost stays below the independent transient snow layer.
    a.pigment*=vec3(.74,.825,.87);
    b.pigment*=vec3(.78,.85,.88);
    wall.pigment=mix(wall.pigment*vec3(.74,.93,1.21),a.pigment,.37*drift);
  }else if(atlasSlots.w==${slot('G27-01')}.){
    b.pigment*=vec3(.89,.96,1.16);
    wall.pigment*=vec3(.76,.69,.914);
    a.surface.b*=.56+.19*sin(terrainTime*.86+drift*5.);
  }else if(atlasSlots.w==${slot('G24-01')}.){
    // Fine deposits collect at dune feet. Keep a broad variation on
    // level legacy maps too, without carving depressions in navigation.
    float hollow=.47*wetNoise(p*.00192+span*.58)+.28*(1.-drift)
                 +.25*(1.-smoothstep(-12.,55.,world.y));
    BedSample fines=bedRead(${slot(BIOMES.desert.deposits)}.,(patchUv+13.*warp)/423.);
    a=bedMix(a,fines,smoothstep(.46,.67,hollow+.05*(grain-.5)));
    a.pigment*=vec3(.90,.873,.81);
    b.pigment*=vec3(.88,.81,.75);
  }else{
    a.pigment*=vec3(1.024,.936,.84);
    b.pigment*=vec3(.94,.87,.76);
  }
  BedSample soil=bedMix(a,b,blend);
  soil.pigment*=.88+.16*breakUp+.094*grain;
  #ifdef ATLAS_GROUND
  if(sourceEnabled){
    return sourceLand(world,p+span*31.+warp*7.,warp,.62*breakUp+.38*grain,cliff,face.y,soil,wall);
  }
  if(atlasSlots.w==${slot('G25-01')}.)atlasPowder=1.-cliff;
  #endif
  return bedMix(soil,wall,cliff);
}
vec3 bedBump(vec3 n,vec3 grad){
  return normalize(n+.84*(grad-n*dot(n,grad)));
}
`

// Stay upstream of the existing snow pack, footprint and shoreline passes.
const surveyed=`
  {
    float cliffMask=clamp(slope,0.,1.);
    #ifdef ATLAS_GROUND
      // A flat blocked cell under a tree is not a rock face. The original
      // slope also includes the generic collision-map rock coefficient.
      if(sourceEnabled)cliffMask=1.-smoothstep(.55,.955,N.y);
      #ifdef SOURCE_SURVEY
        // On a sloped walkable pass the original brush continues uphill.
        // Alpha 115/255 marks a ramp. Its two shoulders retain rock faces.
        if(sourceEnabled){
          float ramp=smoothstep(.07,.41,field.a)*(1.-smoothstep(.49,.64,field.a));
          cliffMask*=1.-.89*ramp;
        }
      #endif
    #endif
    BedSample floorTex=atlasLand(world,N,cliffMask,road);
    vec3 facetN=bedBump(N,floorTex.gradient);
    float incidence=max(0.,dot(light,facetN));
    float polished=mix(floorTex.surface.r,.21,film*.84);
    float metal=floorTex.surface.g;
    vec3 fill=mix(vec3(.64,.706,.79),vec3(.57,.673,.806),rainy);
    vec3 key=mix(vec3(1.12,1.016,.889),vec3(.875,.935,1.04),rainy);
    float sheen=pow(max(0.,dot(facetN,H)),mix(67.,9.,polished));
    vec3 pigment=floorTex.pigment;
    vec3 lit=pigment*(fill*(.71+.15*sky)+key*rockLit*incidence*(.42+.39*sun));
    lit*=.77+.23*rockLit;
    lit*=1.-.12*rainy-.11*film;
    lit+=vec3(.134,.171,.217)*sheen*rockLit*(.11+.48*metal+.41*film);
    lit*=seatShade(world.xz);
    lit+=floorTex.surface.b*pigment*.69;
    // Preserve a little of the original reflected sky in the wet film.
    colour=max(film,pool)>.001?mix(colour,lit,.963-.17*film-.49*pool):lit;
  }
`
const training=`
  {
    vec3 up=inverseTransformDirection(normal,viewMatrix);
    float cliffMask=max(1.-smoothstep(.45,.93,up.y),smoothstep(1.7,24.,abs(terrainWorld.y)));
    BedSample floorTex=atlasLand(terrainWorld,up,cliffMask,max(site.r,site.a));
    vec3 pigment=pow(max(vec3(.003),floorTex.pigment*seatShade(terrainWorld.xz)),vec3(2.2));
    #ifdef USE_COLOR
      pigment*=vColor.rgb;
    #endif
    diffuseColor.rgb=mix(diffuseColor.rgb,pigment*(1.-.19*terrainWet),.974-.43*puddle);
    roughnessFactor=mix(floorTex.surface.r,roughnessFactor,max(terrainWet*.52,puddle));
    metalnessFactor=floorTex.surface.g;
    totalEmissiveRadiance+=floorTex.surface.b*pigment;
    normal=normalize(mat3(viewMatrix)*bedBump(up,floorTex.gradient));
  }
`

// Keep the actual channel/ocean meshes, wave displacement, depth and wind.
// Only the colour of their existing fragments is replaced. The starfield and
// maintenance void use camera parallax; nothing follows the pointer.
const liquid=`
// Keep derivatives outside material-dependent control flow. Animated ripples
// and parallax affect sample positions, not the texel density of a basin.
BedSample basinRead(float id,vec2 pos,float span,vec2 dx,vec2 dy){
  return bedGradient(id,pos/span,dx/span,dy/span);
}
vec3 atlasChannel(float id,vec2 pos,float t,float shoreAmount,float shadowAmount,vec3 old,vec2 running,vec2 dx,vec2 dy){
  vec2 edge=vec2(sin(pos.y*.046+pos.x*.017+t*.63),sin(pos.x*.025-pos.y*.027+t*.84));
  vec2 ripple=vec2(sin(pos.x*.097+edge.y-t*.44),cos(pos.y*.061+.67*edge.x+t*.58));
  vec2 driftUV=pos+edge*5.2+ripple*1.7;
  float damping=1.-.14*waterDamp;
  if(id==${slot('G03-01')}.){
    BedSample lagoon=basinRead(id,(pos+edge*1.77+ripple*.52),488.,dx,dy);
    vec3 n=normalize(vec3(lagoon.gradient.x+.038*edge.x,1.,lagoon.gradient.z+.046*ripple.y));
    float glint=pow(max(0.,dot(n,normalize(vec3(-.17,1.,.09)))),84.);
    vec3 still=lagoon.pigment*vec3(.79,.98,.85)*(.64+.36*shadowAmount);
    still+=vec3(.084,.135,.13)*glint*shadowAmount;
    if(sourceEnabled){
      vec3 deep=atlasSlots.w==${slot('G27-01')}.?vec3(.056,.065,.125):vec3(.125,.155,.263);
      return deep*(.72+.44*bedLuma(still)+.31*shadowAmount)+vec3(.076,.091,.134)*glint+
        vec3(.06,.074,.126)*shoreAmount+.12*old;
    }
    return mix(old,still,(.72-.26*shoreAmount)*damping);
  }
  // During a pan the distant layer travels a smaller fraction of the
  // screen than the nearby lip. The camera's fixed offset is immaterial.
  vec2 parallax=cameraPosition.xz;
  if(id==${slot('G08-01')}.){
    BedSample space=basinRead(id,(pos-.54*parallax),889.,dx,dy);
    BedSample dust=basinRead(id,(pos-.18*parallax+vec2(.49*t,.12*t)),674.,dx,dy);
    vec3 field=space.pigment*(.78+.29*space.surface.b);
    field+=dust.pigment*(.23+.77*dust.surface.b);
    return field+vec3(.033,.064,.113)*shoreAmount;
  }
  if(id==${slot('G14-01')}.){
    vec2 shaft=pos-.029*parallax;
    BedSample pipes=basinRead(id,shaft,416.,dx,dy);
    BedSample works=basinRead(id,(shaft.yx-.052*parallax.yx+103.),517.,dx,dy);
    float aperture=smoothstep(.087,.44,pipes.surface.g);
    float lift=clamp(1.+dot(pipes.gradient.xz,vec2(-.53,-.35)),.54,1.39);
    vec3 base=mix(works.pigment*.27,pipes.pigment*.67*lift,aperture);
    float beacon=.91+.09*sin(t*1.9+floor(shaft.y/166.));
    return base*(.57+.43*shadowAmount)*damping+beacon*pipes.pigment*pipes.surface.b;
  }
  if(id==${slot('G25-01')}.){
    BedSample ice=basinRead(id,pos,467.,dx,dy);
    BedSample below=basinRead(id,(pos-.012*parallax+ice.gradient.xz*7.),791.,dx,dy);
    vec3 floe=mix(ice.pigment,below.pigment,.19);
    float glint=pow(clamp(.63+.26*ripple.x+.67*ice.gradient.z,0.,1.),8.);
    floe=floe*vec3(.56,.71,.86)+vec3(.06,.12,.15)*glint;
    floe+=vec3(.13,.19,.22)*shoreAmount;
    return floe*(.65+.35*shadowAmount)*damping;
  }
  if(id==${slot('G15-01')}.){
    BedSample melt=basinRead(id,(driftUV+vec2(-1.9,4.3)*t+running*6.),472.,dx,dy);
    BedSample vents=basinRead(id,(driftUV.yx+vec2(2.9,-1.7)*t),849.,dx,dy);
    float heat=smoothstep(.08,.83,melt.surface.b*.86+vents.surface.b*.42+.12*edge.y);
    if(sourceEnabled){
      float glow=pow(heat,4.)*smoothstep(.25,.94,vents.surface.b+.29*melt.surface.b);
      vec3 ash=melt.pigment*vec3(.14,.094,.098)+vec3(.056,.035,.038);
      return ash+vec3(.71,.092,.012)*glow+vec3(.14,.136,.028)*pow(glow,7.);
    }
    vec3 base=mix(melt.pigment*.71,vec3(1.,.23,.026),heat);
    base+=vec3(.32,.39,.17)*heat*heat*(.82+.17*ripple.y);
    return base*(1.-shoreAmount*.31)*(.83+.17*max(shadowAmount,heat));
  }
  if(id==${slot('G24-01')}.){
    BedSample pool=basinRead(id,(pos+.52*edge+running*2.5+vec2(-.42,.58)*t),386.,dx,dy);
    vec3 n=normalize(vec3(pool.gradient.x+.04*edge.y,1.,pool.gradient.z+.04*ripple.x));
    float glint=pow(max(0.,dot(n,normalize(vec3(-.14,1.,.12)))),91.);
    vec3 oil=pool.pigment*vec3(.69,.72,.81);
    oil+=vec3(.136,.159,.223)*glint*(.51+.39*ripple.y)*shadowAmount;
    return oil*(1.-shoreAmount*.36)+vec3(.052,.041,.053)*shoreAmount;
  }
  if(id==${slot('G27-01')}.){
    BedSample abyss=basinRead(id,(pos-.047*parallax+edge*2.3),409.,dx,dy);
    float pulse=.64+.36*sin(t*1.4+pos.y*.031+edge.x*.37);
    vec3 rift=vec3(.013,.025,.075)+abyss.pigment*vec3(.18,.16,.28);
    rift+=abyss.surface.b*pulse*vec3(.21,.48,.84);
    return rift+vec3(.072,.109,.18)*shoreAmount;
  }
  BedSample flow=basinRead(id,(driftUV+running*21.+vec2(-1.5,8.3)*t),398.,dx,dy);
  vec3 stream=flow.pigment*(.56+.51*shadowAmount)*vec3(1.23,.88,.75);
  if(sourceEnabled)return mix(vec3(.102,.13,.218)+stream*vec3(.27,.17,.31),old,.14);
  return mix(old,stream,.41*damping*(1.-.53*shoreAmount));
}
`

function channel(shader,flat,river){
  const pos=flat?'terrainWaterXZ':'oceanXZ'
  const args=flat
    ? 'terrainWaterXZ,terrainWaterTime,0.,getShadowMask(),pow(max(outgoingLight,vec3(0.)),vec3(1./2.2)),vec2(0.)'
    : 'oceanXZ,coastalTime,shore.g,getShadowMask(),oldColour,'+(river?'flowing-.5':'vec2(drift,q)-.5')
  if(!shader.fragmentShader.includes('#include <shadowmask_pars_fragment>')){
    shader.fragmentShader=shader.fragmentShader.replace('#include <shadowmap_pars_fragment>',
      '#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>')
  }
  // At the waterline use the interpolated bed depth, not the cell ID.
  // The strip is broken up by the river's existing advected turbulence.
  const bank=river?`
      if(sourceEnabled&&sourceLiquid(int(basinId))){
        float shallows=1.-smoothstep(1.,14.,abs(riverData.z));
        float froth=1.-smoothstep(.4,4.8,abs(riverData.z+3.6*slip));
        liquidTint*=1.-.25*shallows;
        liquidTint+=vec3(.15,.205,.23)*froth*smoothstep(.31,.76,wash+.14*slip)*(.43+.57*sunlit);
      }`:''
  shader.fragmentShader=shader.fragmentShader
    .replace('#include <common>','#include <common>\n'+sampling+liquid)
    .replace('#include <opaque_fragment>',`
      float basinId=atlasSlots.w;
      if(sourceEnabled){
        int mapped=sourceAt(ivec2(floor(${pos}/16.)));
        // A river triangle may overlap the first land cell. Twilight's
        // manual rift is not the original map's water at that boundary.
        if(basinId==${slot('G27-01')}.)basinId=${slot('G03-01')}.;
        if(sourceBasin(mapped)||mapped==${slot('G25-01')})basinId=float(mapped);
      }
      vec3 liquidTint=atlasChannel(basinId,${args},dFdx(${pos}),dFdy(${pos}));
      ${bank}
      outgoingLight=pow(max(liquidTint,vec3(.001)),vec3(2.2));
      #if NUM_POINT_LIGHTS > 0
        {
          vec3 liqLight=vec3(0.);
          vec3 liqN=normalize(normal);
          vec3 liqV=normalize(vViewPosition);
          vec3 liqAlb=clamp(outgoingLight*1.4+vec3(.05),vec3(.05),vec3(.82));
          IncidentLight ptL;
          #pragma unroll_loop_start
          for(int i=0;i<NUM_POINT_LIGHTS;i++){
            if(dot(pointLights[i].color,vec3(1.))>0.){
              getPointLightInfo(pointLights[i],-vViewPosition,ptL);
              if(ptL.visible){
                float ndl=max(0.,dot(liqN,ptL.direction));
                float sp=pow(max(0.,dot(liqN,normalize(ptL.direction+liqV))),44.)*.28;
                liqLight+=ptL.color*(liqAlb*ndl*.42+vec3(sp));
              }
            }
          }
          #pragma unroll_loop_end
          outgoingLight+=liqLight;
        }
      #endif
      #include <opaque_fragment>`)
}

function variant(original,uniforms,role,flat,river){
  const copy=original.clone()
  copy.defines={...original.defines}
  // Freestanding rocks keep the existing cliff shader. Do not project a
  // starfield or an ice sheet onto the loose geometry standing above it.
  if(role==='soil')copy.defines.ATLAS_GROUND=1
  if(role==='soil'&&river)copy.defines.SOURCE_SURVEY=1
  if(role!=='liquid'&&!flat){
    copy.defines.ATLAS_SURVEYED=1
    if(river)copy.defines.ATLAS_STORM=1
  }
  const groundCode=sampling+(role==='soil'?liquid:'')+land
  copy.customProgramCacheKey=()=>original.customProgramCacheKey()+'.atlas.07.'+role
  copy.onBeforeCompile=(shader,renderer)=>{
    original.onBeforeCompile(shader,renderer)
    Object.assign(shader.uniforms,uniforms)
    if(role==='liquid'){
      channel(shader,flat,river)
    }else if(flat){
      shader.fragmentShader=shader.fragmentShader
        .replace('#include <shadowmap_pars_fragment>',groundCode+'\n#include <shadowmap_pars_fragment>')
        .replace('#include <clearcoat_normal_fragment_begin>',training+'\n#include <clearcoat_normal_fragment_begin>')
    }else{
      shader.fragmentShader=placeUnderSnow(shader.fragmentShader
        .replace('vec3 coastalColour(',groundCode+'\nvec3 coastalColour('),surveyed)
    }
  }
  return copy
}

/** One material set per map. Bind only active surfaces. Restore borrowed
 * materials before map teardown and never take ownership of atlas textures. */
export class AtlasMaterials {
  constructor(surface,floors,soil){
    this.surface=surface
    this.floors=floors
    const {ground,materials}=surface
    const flat=!ground&&!materials.surface
    const wet=(surface.uniforms??materials.uniforms).terrainWet
    this.uniforms={
      atlasColor:{value:null},atlasNormal:{value:null},atlasMask:{value:null},
      propContact:{value:null},propArea:{value:new Vector3(1,1,1)},
      sourceGrid:{value:null},sourceEnabled:{value:false},
      atlasWaterLevel:{value:surface.seaLevel??0},
      atlasSlots:{value:new Vector4()},atlasSpan:{value:new Vector3()},waterDamp:wet,
    }
    this.base={
      soil,
      rock:ground?.rockMaterial??materials.surface?.rock??materials.rock,
      liquid:ground?.river.material??surface.ocean?.material??surface.water.material,
    }
    this.applied={}
    for(const [role,original] of Object.entries(this.base)){
      this.applied[role]=variant(original,this.uniforms,role,flat,!!ground)
    }
  }
  bind(active){
    if(!active)this.setSource(null)
    if(this.active===active)return
    const target=active?this.applied:this.base
    const source=active?this.base:this.applied
    for(const mesh of this.floors)mesh.material=target.soil
    const {root,props}=this.surface
    // Storm creates further pieces as the camera visits new sectors.
    if(props)props.rock=target.rock
    root.traverse(node=>{
      if(!node.isMesh)return
      if(node.material===source.rock)node.material=target.rock
      if(node.material===source.liquid)node.material=target.liquid
    })
    this.active=active
  }
  contact(footprint,plants){
    this.uniforms.propContact.value=footprint?.map??null
    this.uniforms.propArea.value.set(footprint?.width??1,footprint?.height??1,plants?1:0)
  }
  setSource(source){
    if(source===this.source)return
    // Construct first. Invalid source data leaves the running map's
    // selector and the shared material uniforms intact.
    const next=source?sourceTexture(source,surfaceIds):null
    const {sourceGrid,sourceEnabled}=this.uniforms
    sourceGrid.value?.dispose()
    sourceGrid.value=next
    sourceEnabled.value=!!next
    this.source=source
  }
  set(style,textures,source=null){
    const {land,water}=BIOMES[style]
    if(!textures?.color||!textures.normal||!textures.mask)throw Error('缺少地表材质图集')
    this.setSource(source)
    const u=this.uniforms
    u.atlasSlots.value.set(...land.map(slot),slot(water))
    u.atlasSpan.value.set(...dimensions[style])
    u.atlasColor.value=textures.color
    u.atlasNormal.value=textures.normal
    u.atlasMask.value=textures.mask
    this.bind(true)
  }
  dispose(){
    this.bind(false)
    for(const mat of Object.values(this.applied))mat.dispose()
  }
}
