"""Build the isolated BladeStorm probe. Does not change the match or reference assets."""
from pathlib import Path
import base64, gzip, hashlib, json, os, runpy, shutil, struct, subprocess
from io import BytesIO
from PIL import Image

HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[2]
OUT=ROOT/'.work/bladestorm-pkfx'
SRC=OUT/'source'
PIN='042f4c1a1a923b8446a9b4d0a5c2c1fbebeb8adb'
GIT='https://github.com/Darithos/W3ModelViewer.git'
BAKE='ab388405eb1df037d26d097b9fecd3e616c50621c9d8c132994c69b298c30bee'
HD='war3.w3mod:_hd.w3mod:'
MODEL=HD+'units/orc/heroblademaster/heroblademaster.mdx'
fx=runpy.run_path(str(ROOT/'scripts/wc3-birth-fx.py'))
b64=lambda b:base64.b64encode(b).decode('ascii')
digest=lambda b:hashlib.sha256(b).hexdigest()

def sources():
    # Only the MIT interpreter and two enums. Do not build the upstream
    # desktop app or obtain any game art from the network.
    repo=OUT/'upstream'
    if not (repo/'.git').exists():
        subprocess.run(['git','init','-q',repo],check=True)
    def git(*a,check=True):
        return subprocess.run(['git','-C',repo,*a],check=check,stdout=subprocess.PIPE)
    if git('cat-file','-e',PIN+'^{commit}',check=False).returncode:
        # A URL-only partial fetch would leave no promisor remote for
        # git show. Retrieve the pinned MIT tree, never run upstream builds.
        git('fetch','--depth=1',GIT,PIN)
    def original(name):
        return git('show',PIN+':'+name).stdout
    dest=OUT/'vm'
    dest.mkdir(exist_ok=True)
    origin='src/Wc3ModelViewer.Core/Formats/'
    for file in ('PkBakeFile.cs','PkEffectDef.cs','PkRuntime.cs','PkScript.cs'):
        (dest/file).write_bytes(original(origin+'Popcorn/'+file))
    enums=original(origin+'PopcornBake.cs').decode('utf-8-sig')
    first=enums.index('public enum PopcornBillboardMode')
    last=enums.index('}',enums.index('public enum PopcornBlend'))+1
    (dest/'Enums.cs').write_text('namespace Wc3ModelViewer.Core.Formats.Popcorn;\n'+enums[first:last]+'\n')
    (dest/'LICENSE').write_bytes(original('LICENSE'))
    (OUT/'W3ModelViewer-LICENSE.txt').write_bytes(original('LICENSE'))

def build():
    dn=shutil.which('dotnet') or str(Path.home()/'.dotnet/dotnet')
    env=dict(os.environ,DOTNET_CLI_TELEMETRY_OPTOUT='1',DOTNET_CLI_HOME=str(OUT/'home'),
             DOTNET_CLI_WORKLOAD_UPDATE_NOTIFY_DISABLE='1',DOTNET_NOLOGO='1',NUGET_PACKAGES=str(OUT/'packages'))
    def run(*args):
        return subprocess.run([dn,*args],env=env,cwd=OUT,check=True)
    for web in (False,True):
        dest=OUT/('web' if web else 'native')
        dest.mkdir(exist_ok=True)
        settings=('<DefineConstants>WEB</DefineConstants><InvariantGlobalization>true</InvariantGlobalization>'
                  '<WasmBuildNative>false</WasmBuildNative><PublishTrimmed>true</PublishTrimmed>' if web else '')
        sdk='Microsoft.NET.Sdk.WebAssembly' if web else 'Microsoft.NET.Sdk'
        csproj=dest/'Bladestorm.csproj'
        csproj.write_text(f"""<Project Sdk="{sdk}">
  <PropertyGroup>
    <TargetFramework>net8.0</TargetFramework><OutputType>Exe</OutputType>
    <ImplicitUsings>enable</ImplicitUsings><Nullable>enable</Nullable><AllowUnsafeBlocks>true</AllowUnsafeBlocks>
    <DebugType>none</DebugType>{settings}
  </PropertyGroup>
  <ItemGroup><Compile Include="../vm/*.cs" /></ItemGroup>
</Project>
""")
        shutil.copyfile(HERE/'Bridge.cs',dest/'Bridge.cs')
        if web:run('publish',csproj,'-c','Release','-o',OUT/'published')
        else:run('build',csproj,'-c','Release')
    return dn,env

def package():
    SRC.mkdir(parents=True,exist_ok=True)
    raw=ROOT/'参考/wc3-placeholder/raw'/MODEL
    if not raw.is_file():
        fx['extract'](SRC,[MODEL])
        raw=SRC/MODEL
    chunks=fx['model'](raw)
    node=fx['nodes'](chunks)['BladeStorm']
    path=fx['graph'](node)
    rule=node[4+struct.unpack_from('<I',node,4)[0]+292:].split(b'\0')[0].decode()
    seq=chunks[b'SEQS']
    clip=next((a,b) for i in range(0,len(seq),132)
              for name,a,b in [struct.unpack_from('<80sII',seq,i)]
              if name.split(b'\0')[0]==b'Attack Walk Stand Spin 1')
    gates={}
    for tag in [b'KPPV',b'KPPE']:
        track=fx['keys'](node,tag)
        gates[tag.decode()]=list(zip(track[::2],track[1::2]))
    if not (SRC/path).exists():fx['extract'](SRC,[path])
    bake=(SRC/path).read_bytes()
    if digest(bake)!=BAKE:raise ValueError('Only the nominated Reforged 1.36.1 bake can be used')
    dn,env=build()
    native=subprocess.check_output([dn,OUT/'native/bin/Release/net8.0/Bladestorm.dll',SRC/path,OUT/'native.bin'],cwd=OUT,env=env).decode().strip()
    print(native)
    (OUT/'native.txt').write_text(native)
    textures={}
    pages={line.split('|')[0] for line in native.splitlines()[1:]}
    for page in sorted(pages):
        key='war3.w3mod:'+page.lower().replace('_hd.w3mod/','_hd.w3mod:').rsplit('.',1)[0]+'.dds'
        if not (SRC/key).exists():fx['extract'](SRC,[key])
        with Image.open(SRC/key) as im:
            buffer=BytesIO()
            im.convert('RGBA').save(buffer,format='PNG')
            textures[page]=b64(buffer.getvalue())
    modules={}
    folder=OUT/'published/wwwroot/_framework'
    cfg=json.loads((folder/'blazor.boot.json').read_text())
    cfg['cacheBootResources']=False
    files=['dotnet.js']
    for group in cfg['resources'].values():
        if isinstance(group,dict):files.extend(group)
    for name in files:
        body=(folder/name).read_bytes()
        if name.endswith('.js'):
            # Blob URLs are opaque. The loader still calculates a base URL
            # before calling the resource hook which supplies every byte.
            body=body.replace(b'import.meta.url',b'"file:///pkfx/'+name.encode()+b'"')
        modules[name]=b64(gzip.compress(body,compresslevel=7,mtime=0))
    manifest=dict(model=MODEL,source=path,sha256=BAKE,length=len(bake),clip=clip,gates=gates,rule=rule,
                  pivot=fx['pivot'](chunks,node),runtime=PIN)
    packet=dict(manifest=manifest,boot=cfg,modules=modules,textures=textures,pkb=b64(bake))
    (OUT/'local.json').write_text(json.dumps(packet,separators=(',',':')))
    (OUT/'source.json').write_text(json.dumps(manifest,indent=2))
    for notice in ('LICENSE.TXT','THIRD-PARTY-NOTICES.TXT'):
        for src in (OUT/'packages/microsoft.netcore.app.runtime.mono.browser-wasm').glob('*/'+notice):
            shutil.copyfile(src,OUT/('dotnet-'+notice))
    print('Local packet bytes:',(OUT/'local.json').stat().st_size)

if __name__=='__main__':
    OUT.mkdir(exist_ok=True,parents=True)
    sources()
    package()
