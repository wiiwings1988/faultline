// Share a material for each original surface, without recolouring the
// meshes used later in the inn. Keep a warm rim on bone and cool Terran
// enamel so the two ranks remain legible at small screen sizes.
export function makeMiniPaint(){
  const cache=new Map()
  return (model,id)=>{
    const undead=id.startsWith('u'), crystal=id==='mineral_field'
    const haunt=id==='unp1'||id==='uzg1'
    const swarm=id==='zergling'||id==='baneling'
    model.traverse(o=>{
      if(!o.isMesh)return
      const source=o.material
      if(cache.has(source)){o.material=cache.get(source);return}
      const m=source.clone()
      cache.set(source,m)
      o.material=m
      if(m.isMeshStandardMaterial){
        m.metalness=Math.min(m.metalness,.32)
        m.roughness=Math.max(m.roughness,.42)
        m.emissiveIntensity=crystal?1.48:1.15
        if(crystal){
          m.emissive.setHex(0x003c7c)
          m.color.setHex(0x6ccfff)
        }
        const terran=!undead&&!swarm&&!crystal&&m.map&&!m.transparent
        if(swarm)m.color.setHex(0xd6455b)
        m.customProgramCacheKey=()=>haunt?'mini-haunt':undead?'mini-bone':terran?'mini-steel':crystal?'mini-crystal':'mini-light'
        m.onBeforeCompile=shader=>{
          // Read the original team masks, like the field renderer: inverse
          // diffuse alpha on Terran plating, packed ORM alpha on WC armour.
          if(terran)shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
            #include <map_fragment>
            float rawMask=1.-diffuseColor.a;
            float grey=dot(diffuseColor.rgb,vec3(.213,.715,.072));
            float paint=.044+pow(clamp(grey*(.68+.92*rawMask),0.,1.),.82)*1.19;
            diffuseColor.rgb=mix(diffuseColor.rgb*.74,vec3(.018,.182,1.08)*paint,smoothstep(.06,.21,rawMask));
            diffuseColor.a=1.;
          `)
          if(undead)shader.fragmentShader=shader.fragmentShader.replace('#include <metalnessmap_fragment>',`
            #include <metalnessmap_fragment>
            #ifdef USE_METALNESSMAP
              float mark=texture2D(metalnessMap,vMetalnessMapUv).a;
              float contrast=dot(diffuseColor.rgb,vec3(.32,.52,.16));
              diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.014,.03)*(.33+contrast*1.89),mark);
            #endif
          `)
          const finish=crystal?`
            float h=cameraPosition.y-dot(vViewPosition,viewMatrix[1].xyz);
            float bevel=pow(clamp(1.-abs(dot(normal,normalize(vViewPosition))),0.,1.),2.);
            outgoingLight=outgoingLight*.42+vec3(.005,.26,1.17)*smoothstep(1.04,1.24,h)
              +vec3(.011,.158,.42)*bevel;
          `:haunt?`
            float side=pow(clamp(1.-abs(dot(normalize(vViewPosition),normal)),0.,1.),2.4);
            outgoingLight=outgoingLight*vec3(.73,1.61,2.25)+vec3(.045,.27,.22)*side;
          `:undead?`
            float side=pow(clamp(1.-abs(dot(normalize(vViewPosition),normal)),0.,1.),2.65);
            outgoingLight=outgoingLight*vec3(1.95,1.70,1.5)+vec3(.31,.125,.046)*side;
          `:`
            float side=pow(clamp(1.-abs(dot(normalize(vViewPosition),normal)),0.,1.),2.65);
            outgoingLight=outgoingLight*vec3(.93,1.16,1.47)+vec3(.03,.086,.28)*side;
          `
          shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',
            finish+'\n#include <opaque_fragment>')
        }
      }
    })
  }
}
