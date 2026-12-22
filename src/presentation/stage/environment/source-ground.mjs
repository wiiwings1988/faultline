import {DataTexture,RedFormat,UnsignedByteType,NearestFilter} from 'three'

// The source map's row 0 lies at Z=0. One terrain tile spans four surveyed
// movement cells per axis. Keep indices discrete, never filter ID numbers.
const empty=255
const excluded=new Set(['G06-01','G06-02','G07-01','G09-01','G10-01','G11-01','G11-02','G13-01'])
const blocked=new Set(['G03-01','G03-02','G08-01','G14-01','G15-01','G24-01'])
const water=new Set(['G03-01','G03-02','G24-01'])

// Distances to the eight adjoining *faces* at each small cell centre. A
// diagonal neighbour meeting at one corner has less sway than a whole edge.
const neighbours=[]
for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++){
  if(!i&&!j)continue
  const weight=[]
  for(let z=0;z<4;z++)for(let x=0;x<4;x++){
    const dx=Math.max(0,Math.abs((x-1.5)*.25-i)-.5)
    const dz=Math.max(0,Math.abs((z-1.5)*.25-j)-.5)
    weight.push((i&&j ? .62 : 1)/(.026+dx*dx+dz*dz))
  }
  neighbours.push({i,j,weight})
}

export function sourceCells(source,ids){
  if(source.sampled)return source.sampled
  const {width,height,slots,secondary,walk}=source
  const n=width*height
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>256||height>256||
     !(slots instanceof Uint8Array)||slots.length!==n||(secondary&&secondary.length!==n)||
     (walk&&walk.length!==16*n)||(source.water&&source.water.length!==16*n)){
    throw Error('原图地表与地图网格尺寸不匹配。')
  }
  const safe=id=>id<ids.length&&!excluded.has(ids[id])?id:empty
  const pixels=new Uint8Array(n*16),balance=new Float32Array(16)
  const stride=width*4
  for(let z=0;z<height;z++)for(let x=0;x<width;x++){
    const i=z*width+x,a=safe(slots[i]),b=safe(secondary?.[i])
    const split=a!==b&&b!==empty
    const mask=split?source.masks?.[i]??0:0
    const aWet=blocked.has(ids[a]),bWet=blocked.has(ids[b])
    if(split){
      balance.fill(0)
      for(const edge of neighbours){
        const u=x+edge.i,v=z+edge.j
        if(u<0||u>=width||v<0||v>=height)continue
        const j=v*width+u,other=safe(slots[j])
        if(other!==a&&other!==b)continue
        // A neighbouring transition is weaker evidence than solid ground.
        const sign=(other===b?1:-1)*(secondary[j]===empty?1:.38)
        for(let k=0;k<16;k++)balance[k]+=sign*edge.weight[k]
      }
    }
    for(let k=0;k<16;k++){
      const q=(z*4+(k>>2))*stride+x*4+(k&3)
      // Reuse the exact side wherever the original subcell belongs
      // exclusively to one of the two base brushes. Unknowns use context.
      let id=(mask&(1<<k))?a:(mask&(1<<(k+16)))?b:(split&&balance[k]>0?b:a)
      // Liquid and void are allowed only on the blocked side. Ground
      // textures never create a new bridge or turn a passage into a pool.
      if(aWet||bWet){
        const land=aWet?(bWet?empty:b):a
        const basin=aWet?a:b
        if(walk?.[q])id=land
        else if(source.water&&water.has(ids[basin]))id=source.water[q]?basin:land
      }
      pixels[q]=id
    }
  }
  source.sampled=pixels
  return pixels
}

export function sourceTexture(source,ids){
  const pixels=sourceCells(source,ids)
  const texture=new DataTexture(pixels,source.width*4,source.height*4,RedFormat,UnsignedByteType)
  texture.name='environment.source.ground'
  texture.minFilter=texture.magFilter=NearestFilter
  texture.generateMipmaps=false
  texture.flipY=false
  texture.needsUpdate=true
  return texture
}

// Evaluate each distinct surface in its own atlas cell, with continuous
// world-space UVs. Interpolate albedo, tangent slope and PBR channels together.
export const sourceSampling=slot=>`
float atlasPowder=0.;
float snowBrush(int id){
  return id==${slot('G26-01')}||id==${slot('G26-02')}?1.:0.;
}
// The various dirt brushes share an atlas cell but have different local
// sediment. Limit the bright quartz flecks without flattening its normals.
vec3 looseSoil(float biome){
  if(biome==${slot('G24-01')}.)return vec3(.525,.235,.095);
  if(biome==${slot('G27-01')}.)return vec3(.155,.179,.322);
  if(biome==${slot('G15-01')}.)return vec3(.192,.158,.156);
  if(biome==${slot('G25-01')}.)return vec3(.218,.182,.147);
  return vec3(.267,.207,.141);
}
BedSample authoredBed(int id,vec2 p,vec2 dx,vec2 dy,float wear,BedSample fallback){
  if(id==255||sourceBasin(id))return fallback;
  float span=343.;
  if(id==${slot('G04-01')}||id==${slot('G18-01')})span=261.;
  if(id==${slot('G22-01')}||id==${slot('G27-01')})span=551.;
  if(id==${slot('G25-01')}||id==${slot('G22-02')})span=432.;
  vec2 coord=p/span;
  float amount=.89;
  bool station=atlasSlots.w==${slot('G08-01')}.;
  bool indoor=atlasSlots.w==${slot('G14-01')}.;
  bool dusk=atlasSlots.w==${slot('G27-01')}.;
  bool desert=atlasSlots.w==${slot('G24-01')}.;
  bool ash=atlasSlots.w==${slot('G15-01')}.;
  if(id==${slot('G19-01')}||id==${slot('G19-02')}||id==${slot('G20-01')}||id==${slot('G20-02')}){
    // Only weathered fragments of the ruins survive on the ground. Do not
    // tile regular cut stone or a temple floor across a traversable route.
    if(id==${slot('G19-02')})coord=vec2(.125,.0625)+vec2(.088,.041)*sin(coord*8.);
    if(id==${slot('G20-01')}||id==${slot('G20-02')})coord=vec2(.25)+.182*sin(coord*5.);
    amount=.10+.74*smoothstep(.37,.69,wear);
  }
  BedSample bed=bedGradient(float(id),coord,dx/span,dy/span);
  bed.pigment*=.83+.29*wear;
  float mottling=clamp((bedLuma(bed.pigment)-.36)*.76+(wear-.5)*.75,-.35,.32);
  if(station||indoor){
    // Keep a dark, continuous industrial substrate. Only the original
    // collector fields receive photovoltaic cells. No road or tile apron.
    if(station&&id==${slot('G12-01')}){
      bed.pigment=bed.pigment*vec3(.66,.62,.58);
      bed.surface.g=.57;
    }else{
      bool grate=indoor&&id==${slot('G17-01')};
      vec3 base=indoor?vec3(.107,.137,.19):vec3(.233,.273,.336);
      if(id==${slot('G05-02')})base=station?vec3(.418,.446,.477):vec3(.245,.248,.259);
      if(grate){
        float slit=abs(fract(p.x*.145)-.5);
        float beam=smoothstep(.40,.48,abs(fract(p.y*.017)-.5));
        float bar=smoothstep(.16,.28,slit);
        base=vec3(.221,.232,.213)*(.61+.47*bar+.38*beam);
      }
      vec2 seam=abs(fract(p/64.)-.5);
      float panelLine=1.-smoothstep(.455,.495,max(seam.x,seam.y));
      float panelTone=.93+.12*wetNoise(floor(p/64.)*.37+7.1);
      bed.pigment=base*(1.+.52*mottling)*panelTone*(.82+.18*panelLine);
      bed.gradient*=.48;
      bed.surface=vec3(.52-.12*(1.-panelLine),.44,0.);
    }
    return bedMix(fallback,bed,.966);
  }
  if(id==${slot('G01-01')}){
    bed.pigment=looseSoil(atlasSlots.w)*(1.+.83*mottling);
    bed.gradient*=.53;
    amount=.968;
  }
  if(id==${slot('G05-01')}||id==${slot('G05-02')}){
    bed.pigment=mix(looseSoil(atlasSlots.w)*(.84+.6*mottling),bed.pigment,.23);
    bed.gradient*=.71;
  }
  if(id==${slot('G04-01')}&&atlasSlots.w==${slot('G25-01')}.){
    bed.pigment=mix(bed.pigment*vec3(.56,.76,.54),vec3(.129,.21,.069),.49);
    amount=.966;
  }
  if(dusk){
    if(id==${slot('G19-02')}||id==${slot('G20-02')})
      bed.pigment*=vec3(.44,.52,.84);
    if(id==${slot('G02-01')}||id==${slot('G05-02')})
      bed.pigment=vec3(.102,.124,.223)*(1.+mottling);
  }
  if(ash&&id==${slot('G17-01')})bed.pigment=vec3(.206,.166,.166)*(1.+mottling);
  if(ash&&id==${slot('G16-01')}){
    bed.pigment*=vec3(.81,.52,.48);
    bed.surface.b*=.62;
  }
  if(desert&&(id==${slot('G22-01')}||id==${slot('G22-02')})){
    bed.pigment=mix(bed.pigment*vec3(.96,.82,.55),vec3(.67,.354,.126),.56);
    bed.gradient*=.68;
  }
  if(id==${slot('G02-01')})bed.surface.r=min(.52,bed.surface.r);
  if(id==${slot('G18-01')})bed.pigment*=vec3(.76,.73,.46);
  if(id==${slot('G26-01')}||id==${slot('G26-02')}){
    bed.pigment*=vec3(.94,.88,.80);
    amount=.96;
  }
  if(id==${slot('G25-01')}){
    bed.pigment*=vec3(.67,.83,.97);
    bed.surface.r=min(.33,bed.surface.r);
  }
  if(id==${slot('G16-01')}||id==${slot('G27-01')}){
    bed.surface.b*=.57+.21*sin(terrainTime*1.17+wear*5.);
  }
  return bedMix(fallback,bed,amount);
}
BedSample sourceLand(vec3 world,vec2 p,vec2 warp,float wear,float cliff,float faceUp,BedSample soil,BedSample wall){
  vec2 xz=world.xz;
  if(atlasSlots.w==${slot('G08-01')}.||atlasSlots.w==${slot('G14-01')}.){
    p=xz;
    wall.pigment=vec3(.119,.143,.185)*(.66+bedLuma(wall.pigment));
  }else if(atlasSlots.w==${slot('G27-01')}.){
    wall.pigment=vec3(.134,.14,.239)*(.69+bedLuma(wall.pigment));
  }else if(atlasSlots.w==${slot('G03-01')}.){
    wall.pigment=mix(wall.pigment,vec3(.395,.328,.247),.53);
  }else if(atlasSlots.w==${slot('G15-01')}.){
    wall.pigment*=vec3(.73,.57,.53);
  }
  vec2 dx=dFdx(p),dy=dFdy(p),wx=dFdx(xz),wy=dFdy(xz);
  int center=sourceAt(ivec2(floor(xz/16.)));
  // Water and tar have a real moving sheet. At a pinned walkable edge
  // the triangles inside the same cell may rise all the way to the lip.
  // Projecting a second sheet onto them turns the cliff into a waterfall.
  bool basin=sourceBasin(center)&&!sourceLiquid(center);
  float tide=1.-smoothstep(1.,12.,world.y-atlasWaterLevel+3.*(wear-.5));
  if(tide>0.){
    wall.pigment*=mix(vec3(1.),vec3(.65,.74,.81),tide);
    wall.surface.r=mix(wall.surface.r,.34,tide);
  }
  // The underlying class is always selected in unwarped XZ. Only the
  // feather between two ground materials gets a small, broken rim.
  vec2 fringe=warp*9.;
  if(atlasSlots.w==${slot('G25-01')}.||atlasSlots.w==${slot('G03-01')}.||
      atlasSlots.w==${slot('G24-01')}.||atlasSlots.w==${slot('G03-02')}.){
    vec2 fleck=vec2(wetNoise(xz*.089),wetNoise(xz*.127+31.4))-.5;
    vec2 edge=smoothstep(vec2(.04),vec2(.43),abs(fract(xz/16.)-.5));
    fringe=edge*clamp(warp*12.+fleck*9.,vec2(-6.),vec2(6.));
  }
  vec2 q=(xz+(basin?vec2(0.):fringe))/16.-.5;
  ivec2 cell=ivec2(floor(q));
  vec2 f=smoothstep(vec2(.05),vec2(.95),fract(q));
  ivec4 ids=ivec4(sourceAt(cell),sourceAt(cell+ivec2(1,0)),
                  sourceAt(cell+ivec2(0,1)),sourceAt(cell+ivec2(1,1)));
  // Break discrete 16-unit cell staircases on snow covers using continuous
  // multi-scale drift warp so permanent snowfields feather organically.
  vec2 snowDrift=vec2(wetNoise(xz*.029+4.7),wetNoise(xz*.037-11.2))-.5;
  vec2 snowFine=vec2(wetNoise(xz*.091+17.1),wetNoise(xz*.113-6.4))-.5;
  vec2 snowQ=(xz+clamp(snowDrift*18.+snowFine*7.,vec2(-13.),vec2(13.)))/16.-.5;
  ivec2 sCell=ivec2(floor(snowQ));
  vec2 sf=fract(snowQ);sf=sf*sf*(3.-2.*sf);
  float coverageSnow=mix(
    mix(snowBrush(sourceAt(sCell)),snowBrush(sourceAt(sCell+ivec2(1,0))),sf.x),
    mix(snowBrush(sourceAt(sCell+ivec2(0,1))),snowBrush(sourceAt(sCell+ivec2(1,1))),sf.x),
    sf.y);
  atlasPowder=sourceBasin(center)?0.:smoothstep(.22,.88,coverageSnow)*(1.-cliff);
  // Soften jagged 16-unit basin shorelines (lava rivers, indoor shafts, void)
  // using an organic noise-warped neighborhood test while keeping walkable paths clean.
  vec2 bWarp=clamp(warp*9.+(vec2(wetNoise(xz*.073+3.1),wetNoise(xz*.089-9.4))-.5)*6.5,vec2(-6.),vec2(6.));
  vec2 bq=(xz+bWarp)/16.-.5;
  ivec2 bCell=ivec2(floor(bq));
  vec2 bf=fract(bq);bf=bf*bf*(3.-2.*bf);
  ivec4 bIds=ivec4(sourceAt(bCell),sourceAt(bCell+ivec2(1,0)),
                   sourceAt(bCell+ivec2(0,1)),sourceAt(bCell+ivec2(1,1)));
  bool b0=sourceBasin(bIds.x)&&!sourceLiquid(bIds.x);
  bool b1=sourceBasin(bIds.y)&&!sourceLiquid(bIds.y);
  bool b2=sourceBasin(bIds.z)&&!sourceLiquid(bIds.z);
  bool b3=sourceBasin(bIds.w)&&!sourceLiquid(bIds.w);
  float basinCover=mix(mix(b0?1.:0.,b1?1.:0.,bf.x),mix(b2?1.:0.,b3?1.:0.,bf.x),bf.y);
  float basinFill=(basin||basinCover>.02)?smoothstep(.26,.78,basinCover)*smoothstep(.36,.86,faceUp):0.;
  BedSample host=bedMix(soil,wall,cliff);
  if(basinFill<.995){
    BedSample a=authoredBed(ids.x,p,dx,dy,wear,soil);
    if(all(equal(ids,ivec4(ids.x)))){
      host=bedMix(a,wall,cliff);
    }else{
      BedSample b=a,c=a,d=a;
      if(ids.y!=ids.x)b=authoredBed(ids.y,p,dx,dy,wear,soil);
      if(ids.z==ids.y)c=b;
      else if(ids.z!=ids.x)c=authoredBed(ids.z,p,dx,dy,wear,soil);
      if(ids.w==ids.z)d=c;
      else if(ids.w==ids.y)d=b;
      else if(ids.w!=ids.x)d=authoredBed(ids.w,p,dx,dy,wear,soil);
      BedSample floorTex=bedMix(bedMix(a,b,f.x),bedMix(c,d,f.x),f.y);
      host=bedMix(floorTex,wall,cliff);
    }
  }
  if(basin||basinCover>.02){
    int basinId=basin?center:(b0?bIds.x:b1?bIds.y:b2?bIds.z:bIds.w);
    if(basinId==${slot('G15-01')}){
      // Scorched incandescent volcanic bank glow eliminates abrupt pixel steps.
      float hotRim=smoothstep(.04,.34,basinCover)*(1.-smoothstep(.34,.76,basinCover))*smoothstep(.3,.8,faceUp);
      host.pigment=mix(host.pigment,host.pigment*vec3(.55,.35,.30)+vec3(.24,.065,.012),hotRim*.72);
      host.surface.b=max(host.surface.b,hotRim*.26);
    }
    if(basinFill>.005){
      vec3 colour=atlasChannel(float(basinId),xz,terrainTime,1.-basinFill,1.,soil.pigment,vec2(0.),wx,wy);
      float emission=basinId==${slot('G15-01')} ? .52 : .16;
      BedSample pit=BedSample(colour,vec3(0.),vec3(.72,.02,emission));
      return bedMix(host,pit,basinFill);
    }
  }
  return host;
}
`
