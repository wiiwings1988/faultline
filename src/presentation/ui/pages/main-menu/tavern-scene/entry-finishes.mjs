import * as THREE from 'three'
import oak from '../../../../../../assets/ui/tavern/entry/oak.webp'
import rock from '../../../../../../assets/ui/tavern/entry/rock.webp'
import steel from '../../../../../../assets/ui/tavern/entry/steel.webp'

const sheetImages = { wood: oak, stone: rock, metal: steel }
const families = {
  wood: { roughness: .63, metalness: .02, bump: 1.35 },
  stone: { roughness: .69, metalness: .03, bump: 1.95 },
  metal: { roughness: .38, metalness: .56, bump: .66 }
}

// The wood sheet has eight separate cuts. Each object samples a region in
// its own coordinates, so rotating a hinge never slides the painted grain.
export async function readEntrySurfaces() {
  const images = {}
  await Promise.all(Object.entries(sheetImages).map(async ([key, src]) => {
    const image = new Image()
    image.src = src
    await image.decode()
    images[key] = image
  }))
  return images
}

function texture(image) {
  const map = new THREE.Texture(image)
  map.colorSpace = THREE.SRGBColorSpace
  map.wrapS = map.wrapT = THREE.MirroredRepeatWrapping
  map.anisotropy = 8
  map.needsUpdate = true
  return map
}

const stains = {
  wood: `
    // Preserve the original russet, varying stain depth between timbers.
    vec3 oakStain = mix(vec3(.12,.14,.14),vec3(.81,.82,.56),
      smoothstep(.018,.38,diffuseColor.r));
    diffuseColor.rgb = ink * oakStain;
  `,
  stone: `
    vec3 mineral = mix(vec3(1.),ink / vec3(.195,.137,.157),.68);
    diffuseColor.rgb *= clamp(mineral,.19,3.4);
  `,
  metal: `
    float temper = dot(ink,vec3(.38,.45,.17));
    float scratch = smoothstep(.108,.32,temper);
    diffuseColor.rgb *= clamp(.19+temper*9.6,.31,1.87);
    diffuseColor.rgb += vec3(.21,.107,.051)*scratch;
    diffuseColor.rgb += .63*max(ink-ink.b,vec3(0.));
  `
}

// Hardware sits above the planks. Bake its broad occlusion into the local
// space of each swinging leaf, including the darkened hinge and window seats.
const oakOcclusion = `
  vec2 p = vec2(abs(porchLocal.x),porchLocal.y);
  float glassSeat = length(p-vec2(1.35,3.23));
  float fixture = length((p-vec2(2.084,2.04))*vec2(1.,.39));
  float strap = min(abs(p.y-.78),abs(p.y-4.02));
  float joint = min(fract((p.x-.02)/.296),1.-fract((p.x-.02)/.296));
  float margin = min(min(2.4-p.x,p.x),min(4.6-p.y,p.y));
  float shade = mix(.42,1.,smoothstep(.51,.72,glassSeat));
  shade *= mix(.46,1.,smoothstep(.16,.32,fixture));
  shade *= 1.-.62*(1.-smoothstep(.092,.21,strap))*(1.-smoothstep(1.55,1.86,p.x));
  shade *= mix(.55,1.,smoothstep(.0,.083,joint));
  shade *= mix(.33,1.,smoothstep(.01,.39,margin));
  diffuseColor.rgb *= shade;
`

// Lighting from the warm door gap and windows reaches the surface of the
// actual individual stones. Use the perturbed normals for broken highlights.
const groundLight = `
  vec2 p = porchLocal.xz;
  float grit = .44 + 3.1*ink.r;
  float stream = exp(-abs(p.x+.53*(ink.r-.2))*1.43) * exp(-.183*abs(p.y));
  float lanterns = exp(-abs(abs(p.x)-3.88)*2.) * exp(-.65*p.y);
  float eaves = smoothstep(3.,8.7,abs(p.x)) * exp(-.23*p.y);
  float up = max(0.,dot(normal,mat3(viewMatrix)*vec3(0.,1.,0.)));
  outgoingLight *= (1.-eaves*.52);
  outgoingLight += vec3(1.,.288,.029)*(stream*1.52+lanterns*.75)*grit*up*(.38+1.47*ink.r);
`

// Angle-dependent cold rim from the sky and a warm edge reflecting the
// lanterns. Only the bevels catch both bands as the viewer moves.
const steelReflection = `
  vec3 lineOfSight = normalize(vViewPosition);
  float edge = pow(1.-clamp(dot(normal,lineOfSight),0.,1.),2.35);
  vec3 bounce = reflect(-lineOfSight,normal);
  float top = dot(bounce,mat3(viewMatrix)*vec3(0.,1.,0.));
  vec3 rim = mix(vec3(.38,.122,.032),vec3(.23,.32,.55),smoothstep(.04,.67,top));
  outgoingLight += rim*edge*(.32+2.31*ink.r);
`

function patina(kind, material) {
  const stain = {plank:'wood', paving:'stone'}[kind] ?? kind
  material.customProgramCacheKey = () => 'tavern-porch-' + kind
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec3 porchLocal;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nporchLocal = position;')
    shader.fragmentShader = 'varying vec3 porchLocal;\n' + shader.fragmentShader
      .replace('#include <map_fragment>', `
        vec3 ink = texture2D(map,vMapUv).rgb;
        ${stains[stain]}
        ${kind==='plank' ? oakOcclusion : ''}
      `)
      .replace('#include <roughnessmap_fragment>', `
        #include <roughnessmap_fragment>
        roughnessFactor = clamp(roughnessFactor + (.095-ink.r)*.64, .22, .89);
      `)
    const lighting = kind==='paving' ? groundLight : kind==='metal' ? steelReflection : ''
    if (lighting) shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',
      lighting + '\n#include <opaque_fragment>')
  }
}

// All the primitive helpers use the same kit interface, so material batching
// is preserved. The interior and the spacecraft library keep their own maps.
export function entryKit(base, images) {
  const kit = {...base}
  const kinds = new Map()
  for (const [kind, params] of Object.entries(families)) {
    const map = texture(images[kind])
    const palette = new Map()
    kit[kind] = color => {
      if (!palette.has(color)) {
        const material = new THREE.MeshStandardMaterial({
          color, map, bumpMap: map, bumpScale: params.bump,
          roughness: params.roughness, metalness: params.metalness
        })
        patina(kind, material)
        palette.set(color, material)
        kinds.set(material, kind)
      }
      return palette.get(color)
    }
  }

  function timberUV(mesh, cut, flip, span, offset) {
    const {uv, position} = mesh.geometry.attributes
    const {width, height} = mesh.geometry.parameters
    const vertical = height > width
    for (let j = 0; j < position.count; j++) {
      const x = position.getX(j) / width
      const y = position.getY(j) / height
      const across = vertical ? x : -y
      const along = vertical ? y : x
      uv.setXY(j, (cut + .5 + across * .953) / 8, offset + (flip ? -along : along) * span)
    }
    mesh.userData.dressed = true
  }
  const planks = kit.wood(0x994525).clone()
  planks.roughness = .63
  patina('plank',planks)
  kit.fitPlank = (board, i, side) => {
    board.material = planks
    const left = side < 0
    const cut = left ? i : (3 * i + 2) % 8
    timberUV(board, cut, !left, left ? .987 : .885, left ? .5 : .553)
  }
  kit.paving = kit.stone(0x695759)
  kit.paving.vertexColors = true
  kit.paving.roughness = .487
  patina('paving',kit.paving)

  let number = 0
  kit.batch = root => {
    root.traverse(part => {
      if (!part.isMesh || part.userData.dressed) return
      const kind = kinds.get(part.material)
      if (!kind) return
      const geometry = part.geometry
      // Plain boxes share one unit geometry. Give them private UVs before
      // merging, including narrow braces with a very large aspect ratio.
      if (geometry.type === 'BoxGeometry') part.geometry = geometry.clone()
      const {position, uv} = part.geometry.attributes
      if (!uv) return
      number++
      const u = number * .61803398875 % 1
      const v = number * .41421356237 % 1
      if (kind === 'wood' && geometry.type === 'RoundedBoxGeometry') {
        const {width, height} = geometry.parameters
        const span = Math.min(.99, .13 + Math.max(width,height) * .225)
        timberUV(part, number%8, number%3 === 0, span, span/2 + (1-span)*v)
        return
      }
      const scale = kind === 'stone' ? .47 : .293
      for (let i = 0; i < position.count; i++) {
        const x = position.getX(i) * part.scale.x
        const y = position.getY(i) * part.scale.y
        const z = position.getZ(i) * part.scale.z
        if (kind === 'wood') {
          uv.setXY(i, (number%8 + .5 + .455*Math.sin(3.3*y+z))/8, v + x*.218 + z*.157)
        } else {
          uv.setXY(i, u + (x+.52*z)*scale, v + (y-.86*z)*scale)
        }
      }
      part.userData.dressed = true
    })
    base.batch(root)
    // Nested batches already have the correct material coordinates.
    for (const part of root.children) if (part.isMesh) part.userData.dressed = true
  }
  return kit
}

