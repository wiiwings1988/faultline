import {AnimationClip, BufferAttribute} from 'three'

// Only dedicated, tightly packed GLB float views. Other formats and
// extension-specific layouts are decoded by Three's regular accessor.
function denseWidth(json, body, index) {
  const def = json.accessors[index]
  if (!def || def.componentType !== 5126 || def.sparse || def.normalized ||
      def.extensions || def.byteOffset || !Number.isSafeInteger(def.count) || def.count <= 0) return 0
  const width = def.type === 'SCALAR' ? 1 : def.type === 'VEC3' ? 3 : def.type === 'VEC4' ? 4 : 0
  const view = json.bufferViews[def.bufferView]
  const start = view?.byteOffset ?? 0
  if (!width || view?.buffer !== 0 || view.extensions || view.target || view.byteStride ||
      !Number.isSafeInteger(start) || start < 0 || start % 4 ||
      view.byteLength !== def.count * width * 4 || start + view.byteLength > body.byteLength) return 0
  return width
}

export function denseAnimationAccessors(parser) {
  const standard = parser.loadAccessor
  let widths, samples
  return {
    name: 'FieldAnimationAccessors',
    beforeRoot() {
      const {json} = parser
      const body = parser.extensions?.KHR_binary_glTF?.body
      const buffer = json.buffers?.[0]
      if (!(body instanceof ArrayBuffer) || !buffer || buffer.uri !== undefined ||
          buffer.type || buffer.extensions || !json.animations?.length || !json.accessors?.length ||
          !json.bufferViews || typeof standard !== 'function') return

      widths = new Uint8Array(json.accessors.length)
      for (const clip of json.animations) {
        if (clip.extensions || clip.parameters !== undefined) continue
        for (const sampler of clip.samplers) {
          if (sampler.extensions) continue
          widths[sampler.input] = denseWidth(json, body, sampler.input)
          widths[sampler.output] = denseWidth(json, body, sampler.output)
        }
      }
      // Keep exactly one isolated writable sample array per accessor. If
      // another GLTF dependency needs a real attribute, it uses that array too.
      const arrays = new Array(widths.length)
      samples = index => {
        const view = json.bufferViews[json.accessors[index].bufferView]
        const start = view.byteOffset ?? 0
        return arrays[index] ??= new Float32Array(body.slice(start, start + view.byteLength))
      }
      parser.loadAccessor = function(index) {
        return widths[index] ? Promise.resolve(new BufferAttribute(samples(index), widths[index]))
          : standard.call(this, index)
      }
    },

    // Thousands of animation-only BufferAttributes and their fulfilled
    // promises used to remain reachable through the parser's dependency
    // cache. Resolve bones only; Three still creates every track and applies
    // its own path sanitization, value conversion and interpolation rules.
    loadAnimation(index) {
      if (!widths || typeof parser._createAnimationTracks !== 'function') return null
      const clip = parser.json.animations[index]
      if (clip.extras !== undefined || clip.extensions || clip.parameters !== undefined || !clip.channels?.length) return null
      for (const channel of clip.channels) {
        const {target} = channel
        const sampler = clip.samplers[channel.sampler]
        if (!sampler || sampler.extensions || channel.extensions || target?.extensions ||
            !Number.isInteger(target?.node) || widths[sampler.input] !== 1 ||
            (sampler.interpolation !== undefined && sampler.interpolation !== 'LINEAR' && sampler.interpolation !== 'STEP')) return null
        const size = target.path === 'rotation' ? 4 : target.path === 'scale' || target.path === 'translation' ? 3 : 0
        if (!size || widths[sampler.output] !== size) return null
      }
      const nodes = clip.channels.map(c => parser.getDependency('node', c.target.node))
      return Promise.all(nodes).then(resolved => {
        const tracks = []
        for (let i = 0; i < resolved.length; i++) {
          const node = resolved[i]
          if (node === undefined) continue
          const {target, sampler: slot} = clip.channels[i]
          const sampler = clip.samplers[slot]
          node.updateMatrix?.()
          const input = {array:samples(sampler.input), itemSize:1, normalized:false}
          const output = {array:samples(sampler.output), itemSize:widths[sampler.output], normalized:false}
          const created = parser._createAnimationTracks(node, input, output, sampler, target)
          if (created) for (const track of created) tracks.push(track)
        }
        return new AnimationClip(clip.name || 'animation_' + index, undefined, tracks)
      })
    },
  }
}
