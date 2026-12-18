const api = 'https://api.meshy.ai/openapi/v2'

// Geometry, in-task remeshing and PBR textures share one Image to 3D job.
// Keep the supplied artwork unchanged and request only the final GLB.
const settings = {
  ai_model: 'meshy-7.5',
  geometry_resolution: 'standard',
  image_enhancement: false,
  should_remesh: true,
  topology: 'triangle',
  target_polycount: 60000,
  should_texture: true,
  texture_model: 'meshy-7',
  texture_resolution: '2k',
  enable_pbr: true,
  add_low_poly: false,
  target_formats: ['glb']
}

function auth(env) {
  const key = env?.MESHY_API_KEY
  if (typeof key !== 'string' || !key || /\s/.test(key)) throw new Error('MESHY_INVALID_KEY')
  return { Authorization: 'Bearer ' + key }
}

function taskId(id) {
  if (typeof id !== 'string' || !id.trim() || id === '.' || id === '..') {
    throw new Error('MESHY_INVALID_TASK_ID')
  }
  return id
}

function result(url) {
  if (typeof url !== 'string' || !url) return { state: 'failed', detail: 'MESHY_MISSING_GLB' }
  // A signed download link is a credential. Never include it in error text.
  let asset
  try {
    asset = new URL(url)
  } catch {
    return { state: 'failed', detail: 'MESHY_INVALID_ASSET' }
  }
  if (asset.protocol !== 'https:' || asset.host !== 'assets.meshy.ai' || asset.username || asset.password) {
    return { state: 'failed', detail: 'MESHY_INVALID_ASSET' }
  }
  return { state: 'ready', url }
}

export const meshy = {
  id: 'meshy',
  label: 'Meshy',
  env: ['MESHY_API_KEY'],
  docs: 'https://docs.meshy.ai/en/api/v2/image-to-3d',
  pricing: 'https://docs.meshy.ai/en/api/pricing',
  describe() {
    return {
      model: settings.ai_model,
      geometry: settings.geometry_resolution,
      targetTriangles: settings.target_polycount,
      textureModel: settings.texture_model,
      textureResolution: settings.texture_resolution,
      pbr: settings.enable_pbr,
      imageEnhancement: settings.image_enhancement,
      format: settings.target_formats[0],
      estimatedCredits: 30
    }
  },
  async submit({ file, request, env }) {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mime) ||
        !file.bytes.length || file.bytes.length > 20 * 1024 * 1024) {
      throw new Error('MESHY_INVALID_IMAGE')
    }
    const task = await request(api + '/image-to-3d', {
      method: 'POST',
      headers: { ...auth(env), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...settings,
        image_url: 'data:' + file.mime + ';base64,' + file.bytes.toString('base64')
      })
    })
    return taskId(task?.id)
  },
  async status({ id, request, env }) {
    const task = await request(api + '/tasks/' + encodeURIComponent(taskId(id)), {
      method: 'GET',
      headers: auth(env)
    })
    if ((task?.id && task.id !== id) || (task?.type && task.type !== 'image-to-3d')) {
      return { state: 'failed', detail: 'MESHY_TASK_MISMATCH' }
    }
    switch (task?.status) {
      case 'PENDING':
      case 'IN_PROGRESS': return { state: 'pending' }
      case 'SUCCEEDED': return result(task.output?.model_urls?.glb)
      case 'FAILED': return { state: 'failed', detail: 'MESHY_TASK_FAILED' }
      case 'CANCELED': return { state: 'failed', detail: 'MESHY_TASK_CANCELED' }
      default: return { state: 'failed', detail: 'MESHY_UNKNOWN_STATUS' }
    }
  }
}
