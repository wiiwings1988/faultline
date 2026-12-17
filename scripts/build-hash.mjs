import {createHash} from 'node:crypto'
import {readdir, readFile} from 'node:fs/promises'
import {join, relative, sep} from 'node:path'

// Include shipped bytes, not a cached manifest. Absolute paths, write order
// and timestamps must not distinguish a smoke build from the same release.
export async function buildHash(directory) {
  const files = ['Faultline-Training-01.html']
  const entries = await readdir(join(directory,'runtime'), {recursive:true,withFileTypes:true})
  for (const entry of entries) {
    if (entry.isDirectory()) continue
    const path = join(entry.parentPath,entry.name)
    if (!entry.isFile()) throw Error('Unexpected runtime entry '+path)
    files.push(relative(directory,path).split(sep).join('/'))
  }
  if (files.length===1) throw Error('Empty runtime directory')
  const hash = createHash('sha256')
  for (const file of files.sort()) {
    const bytes = await readFile(join(directory,file))
    hash.update(file+'\0'+bytes.length+'\0').update(bytes)
  }
  return hash.digest('hex')
}
