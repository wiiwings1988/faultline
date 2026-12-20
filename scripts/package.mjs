// Build a portable, local Git snapshot. Never stage in the working repository.
import {execFileSync} from 'node:child_process'
import {cpSync,readdirSync,readFileSync,readlinkSync,symlinkSync,writeFileSync,mkdirSync,mkdtempSync,rmSync,statSync} from 'node:fs'
import {join,resolve,basename,relative,sep} from 'node:path'
import {tmpdir} from 'node:os'
import assert from 'node:assert/strict'

const name='Faultline-Training-01'
const path=resolve('out',name+'-Repo.zip')
const dir=mkdtempSync(join(tmpdir(),'faultline-export-'))
const repo=join(dir,name)
const read=file=>readFileSync(file,'utf8')
const write=(file,data)=>writeFileSync(join(repo,file),data)
const git=(...args)=>execFileSync('git',args,{cwd:repo,encoding:'utf8'}).trim()
const skip=new Set(['node_modules','.work','.DS_Store','dist'])
const weatherNotes='tmp/hud-sketch/operations2/README.md'
try {
  // Include the working unit cards and their review sheets without the reference archive.
  const unitDocs=readdirSync('docs/units',{recursive:true,withFileTypes:true})
    .filter(entry=>entry.isFile() && /\.(md|png|jpe?g|webp)$/i.test(entry.name))
    .map(entry=>relative('.',join(entry.parentPath,entry.name)).split(sep).join('/'))
    .filter(file=>!file.split('/').some(part=>skip.has(part)))
  const requiredDocs=['AGENTS.md','docs/Training-Architecture.md','docs/Faultline-Terrain-Weather.md',weatherNotes,
    'docs/Faultline-Civ04-03.md','docs/Faultline-Human-04.md','docs/Human-Roster-04.md','docs/Human-Roster-04.png',
    'docs/Soldier-Production.md','docs/Soldier-Engineering.md','docs/Combat-Feedback.md',...unitDocs]
  mkdirSync(join(repo,'docs'),{recursive:true})
  const files=['.github','.gitignore','.gitattributes','LICENSE','LICENSE-ASSETS.md','NOTICE','package.json','package-lock.json','tsconfig.json','build.mjs',
    'UnitShowcase.html','docs/readme','src','tests','scripts','tools','assets',...requiredDocs]
  for(const file of files) cpSync(file,join(repo,file),{recursive:true,filter:p=>!skip.has(basename(p))})
  // Preserve the same relative launcher even before the first build in a clean checkout.
  const entry='StarCraft3.html'
  symlinkSync(readlinkSync(entry),join(repo,entry))
  // Only the full workspace has the material and weather study archive.
  write('README.md',read('README.md').split('<!-- LOCAL REFERENCES -->')[0].trimEnd()+'\n')
  git('init','--quiet','--template=','-b','main')
  git('add','--all')
  git('-c','user.name=Faultline Build','-c','user.email=build@faultline.invalid',
      '-c','commit.gpgSign=false','commit','--quiet','-m','Training 01: integrated 3D client and simulation')
  const rev=git('rev-parse','--short','HEAD')
  assert.equal(git('remote'),'')
  assert.equal(git('status','--porcelain'),'')
  git('fsck','--full')
  const list=git('ls-files').split('\n')
  assert.match(git('ls-files','-s',entry),/^120000 /)
  assert.equal(git('show','HEAD:'+entry),'out/'+name+'.html')
  // Validate the committed bytes. A copy on disk can be ignored by Git or truncated.
  for(const file of requiredDocs) {
    const original=readFileSync(file)
    const saved=execFileSync('git',['show','HEAD:'+file],{cwd:repo,maxBuffer:Math.max(1024*1024,original.length+1)})
    assert(saved.equals(original),`Export changed ${file}`)
  }
  assert.deepEqual(list.filter(f=>f.startsWith('tmp/')),[weatherNotes])
  for(const file of ['.github/workflows/training.yml','assets/units/firebat/07/Firebat-07-Low.glb','tools/art/firebat/07/model/export.mjs']) assert(list.includes(file))
  assert(!list.some(f=>/^(archive|out|node_modules|experiments)\//.test(f)))
  // Do not ship machine names or the temporary build path in reflogs.
  rmSync(join(repo,'.git/logs'),{recursive:true,force:true})
  const zip=join(dir,'source.zip')
  execFileSync('zip',['-q','-X','-y','-r',zip,name],{cwd:dir})
  mkdirSync('out',{recursive:true})
  cpSync(zip,path)
  console.log('Local Git export',rev,list.length,'tracked files',statSync(path).size,'bytes')
} finally {
  rmSync(dir,{recursive:true,force:true})
}
