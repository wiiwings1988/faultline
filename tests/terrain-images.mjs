import {readFileSync} from 'node:fs'
import {registerHooks} from 'node:module'

// Match the browser bundle's URL imports in Node. Read the actual assets so
// a missing image still fails, and restore the default loader after linking.
const root = new URL('../assets/environment/', import.meta.url).href
export async function withTerrainImages(loadModule) {
  const hooks = registerHooks({
    load(url, context, next) {
      const match = /\.(png|webp|jpg)$/.exec(url)
      if (!url.startsWith(root) || !match) return next(url, context)
      const type = match[1] === 'jpg' ? 'jpeg' : match[1]
      const data = readFileSync(new URL(url)).toString('base64')
      return {format: 'module', shortCircuit: true, source: `export default 'data:image/${type};base64,${data}'`}
    },
  })
  try { return await loadModule() }
  finally { hooks.deregister() }
}
