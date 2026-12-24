// The voice packs are data modules. Inspect their imports and exports without
// executing a pack or creating an audio device during an offline build.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {extname, posix} from 'node:path'
import {fileURLToPath} from 'node:url'
import ts from 'typescript'

const root = fileURLToPath(new URL('../', import.meta.url))
const read = path => readFileSync(posix.join(root, path))

function audioPayload(path) {
  const data = read(path)
  const ext = extname(path).toLowerCase()
  const start = data.toString('ascii', 0, 4)
  let valid = false
  if (ext === '.mp3') {
    // Skip a sync-safe ID3v2 tag. A tag by itself isn't a recording.
    let at = 0
    if (start.startsWith('ID3')) {
      for (const byte of data.subarray(6,10)) at = at * 128 + (byte & 127)
      at += 10 + (data[5] & 16 ? 10 : 0)
    }
    valid = at + 4 < data.length && data[at] === 255 && (data[at+1] & 224) === 224
  } else if (ext === '.ogg') {
    valid = start === 'OggS' && data.length > 32
  } else if (ext === '.wav') {
    valid = start === 'RIFF' && data.toString('ascii',8,12) === 'WAVE' && data.length > 44
  }
  assert(valid, '无音频数据或格式与扩展名不符 ' + path)
  return data
}

function unwrap(node) {
  while (ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isParenthesizedExpression(node)) {
    node = node.expression
  }
  return node
}

function sourceModule(file, name) {
  const code = read(file).toString('utf8')
  const tree = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true)
  assert(!tree.parseDiagnostics.length, '语音包语法错误 ' + file)
  const imports = new Map(), bindings = new Map()
  let body
  for (const node of tree.statements) {
    if (ts.isImportDeclaration(node) && node.importClause?.name && !node.importClause.isTypeOnly) {
      const path = posix.normalize(posix.join(posix.dirname(file), node.moduleSpecifier.text))
      imports.set(node.importClause.name.text, path)
    }
    if (ts.isImportDeclaration(node) && node.importClause?.namedBindings && !node.importClause.isTypeOnly) {
      const names = node.importClause.namedBindings
      if (ts.isNamedImports(names)) for (const binding of names.elements) {
        bindings.set(binding.name.text, {
          file:posix.join(posix.dirname(file), node.moduleSpecifier.text),
          name:(binding.propertyName ?? binding.name).text,
        })
      }
    }
    if (name === 'default' && ts.isExportAssignment(node) && !node.isExportEquals) body = unwrap(node.expression)
    if (ts.isVariableStatement(node) && node.modifiers?.some(m => m.kind === ts.SyntaxKind.ExportKeyword)) {
      for (const decl of node.declarationList.declarations) {
        if (decl.name.text === name && decl.initializer) body = unwrap(decl.initializer)
      }
    }
  }
  assert(body && ts.isObjectLiteralExpression(body), file + ' 需要静态语音表 ' + name)
  return {body,code,imports,bindings}
}

// A populated voiceBank overrides the whole zh pack. Validate that effective
// set as well, including a named import such as {marine as sc2_marine}.
export function readVoiceOverrides() {
  const {body,bindings} = sourceModule('src/presentation/voice/bank.ts','voiceBank')
  const overrides = new Map()
  for (const field of body.properties) {
    const value = ts.isPropertyAssignment(field) ? unwrap(field.initializer) : field.name
    if (value && ts.isObjectLiteralExpression(value) && !value.properties.length) continue
    const binding = value && ts.isIdentifier(value) && bindings.get(value.text)
    assert(binding && binding.file.startsWith('src/presentation/voice/') && binding.file.endsWith('.ts'),
      'voiceBank 中的自有录音须使用独立、具名导入的 VoiceSet')
    const kind = field.name.text
    assert(kind && !overrides.has(kind), 'voiceBank 重复或未知单位 ' + kind)
    overrides.set(kind,binding)
  }
  return overrides
}

export function readVoicePack(file, {lang, key, source, name='default'}) {
  const {body,code,imports} = sourceModule(file,name)
  const sounds = new Map(), cues = Object.create(null)
  if (source.startsWith('PLACEHOLDER_')) assert(code.includes(source), file + ' 未标注 ' + source)
  for (const property of body.properties) {
    assert(ts.isPropertyAssignment(property) && (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name)),
      file + ' 声组必须是命名属性')
    const name = property.name.text, list = unwrap(property.initializer)
    assert(!Object.hasOwn(cues,name) && ts.isArrayLiteralExpression(list) && list.elements.length,
      file + ' 重复或空声组 ' + name)
    cues[name] = list.elements.map(item => {
      const path = ts.isIdentifier(item) && imports.get(item.text)
      assert(path && path.startsWith('assets/'), file + ' ' + name + ' 必须导入项目内的录音文件')
      if (source === 'PLACEHOLDER_SC2') {
        assert(path.includes('/voices/' + lang + '/' + key + '/') && path.startsWith('assets/placeholder-sc2/'),
          file + ' 与兵种或语种不符 ' + path)
      } else if (source === 'original') {
        assert(!path.startsWith('assets/placeholder-'), file + ' 占位录音不得标为原创 ' + path)
      }
      if (!sounds.has(path)) sounds.set(path, audioPayload(path))
      return path
    })
  }
  return {cues, sounds}
}

// Inspect exactly the chunks that publish() is about to write. No eval.
export function checkVoiceOutput({packs,overrides}, output, lazy) {
  for (const id of ['index','events','skills','bank']) {
    assert(output.has('presentation/voice/' + id + '.js'), '主工程未接入语音模块 ' + id)
  }
  for (const [id, sounds] of [...packs,...overrides]) {
    const lazyEntry = Object.hasOwn(lazy,id) ? lazy[id] : undefined
    const binFile = Array.isArray(lazyEntry) && lazyEntry[3] === 'aud' && typeof lazyEntry[4] === 'string'
      ? lazyEntry[4]
      : undefined
    const code = output.get(id) ?? (binFile ? output.get(binFile) : undefined)
    assert(code && (overrides.has(id) || Object.hasOwn(lazy,id)), '构建遗漏语音模块 ' + id)
    for (const [path, data] of sounds) {
      const embedded = Buffer.isBuffer(code) ? code.includes(data) : code.includes(data.toString('base64'))
      assert(embedded, id + ' 未内嵌 ' + path)
    }
  }
}
