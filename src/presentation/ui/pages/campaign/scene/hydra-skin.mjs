// PLACEHOLDER_SC2. The campaign portrait has its own UV0 atlas. Use the
// original specular channel and separate the ivory and mouth islands.
const surface=`
  vec2 st=vMapUv;
  vec3 pigment=diffuseColor.rgb;
  vec2 mask=texture2D(roughnessMap,vRoughnessMapUv).rg;
  float crease=1.-mask.r;
  vec3 fluid=texture2D(clearcoatNormalMap,vClearcoatNormalMapUv).rgb;
  float moisture=smoothstep(.025,.19,mask.g);
  // All teeth share one isolated island; the tongue is a separate mesh.
  float ivory=step(.289,st.x)*step(st.x,.372)*step(.025,st.y)*step(st.y,.090);
  float crown=(1.-smoothstep(.19,.21,st.x))*(1.-smoothstep(.44,.49,st.y));
  float palate=step(.206,st.x)*step(st.x,.288)*step(.021,st.y)*step(st.y,.190);
  vec2 joint=abs(st-vec2(.764,.264));
  float gum=(1.-smoothstep(.055,.086,max(joint.x,joint.y)));
  float redness=1.-pigment.g/max(.004,pigment.r);
  float soft=smoothstep(.54,.88,redness);
  soft=max(soft*.88,gum*smoothstep(.30,.75,redness));
  soft=max(tongue,max(palate,soft*(1.-.76*crown)))*(1.-ivory);
  float filmDepth=smoothstep(.22,.68,fluid.b);
  float wet=clamp(.09+.52*soft+.43*moisture+.22*filmDepth,0.,1.);
  wet=mix(wet,.17,ivory);

  // Warm light beneath the membrane; muted, pigmented carapace above it.
  vec3 shell=pigment*vec3(1.19,.97,1.31);
  vec3 tissue=pigment*vec3(1.62,1.07,1.12)+vec3(.049,.0048,.0095)*visibility;
  diffuseColor.rgb=mix(mix(shell,tissue,soft),pigment*vec3(1.5,1.31,1.18),ivory);
  diffuseColor.rgb*=.66+.34*visibility;
  float metalnessFactor=0.;
  float roughnessFactor=mix(.61,.44,soft)-.09*moisture;
  roughnessFactor=mix(roughnessFactor,.40,ivory);
`

export function membraneShader(frag){
  return frag.replace('#include <roughnessmap_fragment>',surface)
    .replace('#include <metalnessmap_fragment>','')
    .replace('#include <normal_fragment_maps>',`
      // Strengthen shallow ridges, but limit steep normals at the edges
      // of the jaw. Teeth stay smoother than the surrounding gum.
      vec3 mapN=texture2D(normalMap,vNormalMapUv).xyz*2.-1.;
      float ridgeGain=mix(1.13,.98,soft);
      float reliefScale=mix(.76,ridgeGain,smoothstep(.36,.94,mapN.z));
      mapN.xy*=normalScale*mix(reliefScale,.68,ivory);
      mapN.z=max(.20,mapN.z);
      normal=normalize(tbn*mapN);
    `)
    .replace('#include <clearcoat_normal_fragment_maps>',`
      // Keep the original broad folds beneath a smoother film. Tiny raised
      // menisci distort only the reflection, never the anatomy or pigment.
      vec2 slope=(fluid.rg-vec2(128./255.))*1.86;
      vec2 relief=mapN.xy*mix(.79,.69,wet)+slope*wet;
      clearcoatNormal=normalize(tbn2*vec3(relief,max(.54,mapN.z)));
    `)
    .replace('#include <lights_physical_fragment>',`
      #include <lights_physical_fragment>
      // Water/air Fresnel reflectance, distinct from a varnished hard surface.
      material.clearcoatF0=vec3(.024);
      material.clearcoat=mix(.055,.98,wet);
      material.clearcoatRoughness=mix(.34,.121,smoothstep(.10,.77,wet))-.028*filmDepth+.45*geometryRoughness;
    `)
    .replace('#include <lights_fragment_end>',`
      #include <lights_fragment_end>
      float grazing=1.-abs(dot(normal,geometryViewDir));
      float transmit=soft*(.095+.49*grazing*grazing)*(.38+.62*visibility);
      reflectedLight.indirectDiffuse+=vec3(.31,.023,.019)*transmit;
      // Vertex visibility covers the open mouth and jaw. UV-scale creases
      // occlude mostly ambient fill, keeping the illuminated lip edges wet.
      float cavity=mix(.23,1.,smoothstep(.04,.94,visibility))*(1.-.68*crease);
      reflectedLight.indirectDiffuse*=cavity;
      reflectedLight.indirectSpecular*=cavity;
      reflectedLight.directDiffuse*=mix(.67,1.,cavity);
      reflectedLight.directSpecular*=mix(.44,.88,cavity);
      clearcoatSpecularDirect*=mix(.40,1.,cavity);
      clearcoatSpecularIndirect*=mix(.4,1.+.37*soft,cavity);
    `)
}
