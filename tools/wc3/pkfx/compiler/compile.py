"""Build a pinned MIT PKB interpreter locally, with no NuGet or network sources."""
from pathlib import Path
import os,sys,subprocess,hashlib,shutil
HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[3]
WORK=ROOT/'.work/pkfx-all'
BUILD=WORK/'compiler'
VM=ROOT/'.work/bladestorm-pkfx/vm'
DOTNET=Path.home()/'.dotnet/dotnet'
PIN='042f4c1a1a923b8446a9b4d0a5c2c1fbebeb8adb'
SHA={
'Enums.cs':'9a56f27ae31ad8bda8f9d61cdde32ba6d1c12725b9bdb1ab0e330deaed4f9cd7',
'PkBakeFile.cs':'3c6d21d6a12da604c367583fd57df1319129d755af886e3ec81ed26f815de132',
'PkEffectDef.cs':'7aa6e49388889575f9bf5e7f1dba26e4c573a4e5a2c570870969311ae210becc',
'PkRuntime.cs':'425da39b286b8ebc1bf7287195126dc9a64899d83f28dacdce64e0192442cd06',
'PkScript.cs':'6bb12767734121f1a7692d8f555932fa91bfaea9762cc4b3c3a6a0f9bd3e8de6',
'LICENSE':'0c7bd7da2ae92c2326fe12ca36bceb720f8f4323dbb20ea5983c40bd7646de83'}
def compatibility(src):
    # Pinned source locations only. Leave the original BladeStorm VM untouched.
    edits=[
        ('public sealed class PkEffectInstance','public sealed partial class PkEffectInstance'),
        # A default entry fans out to independent event streams. Directly
        # spawning slot 0 misses downstream delayed bursts of a multi-root
        # effect (Starfall, building destruction and cinematic effects).
        ('SpawnInto(0, entry);', '''if (_def.Events.Count > 0)
                    foreach (int targetSlot in _def.Events[0].TargetSlots) SpawnInto(targetSlot, entry);
                else SpawnInto(0, entry);'''),
        ('public const int MaxParticlesPerSlot = 4096;', 'public const int MaxParticlesPerSlot = 16384;'),
        # Some persistent trail drivers (e.g. FlamingArrowMissile) only
        # integrate scene.dt forever. Retire ungated immortal generators
        # after the host closes, without suppressing triggered death events.
        ('float step = Arg(2).X;', '''if (!Env.Running && st.InvLifeField >= 0 &&
                    st.Fields[st.InvLifeField][particle].X == 0 &&
                    !s.FunctionNames.Contains("effect.isRunning"))
                {
                    st.Killed[particle] = true;
                    r = new PkValue(state.X, state.Y, 0);
                    break;
                }
                float step = Arg(2).X;'''),
        # Zero-lifetime intermediate spawners use +infinity as invLife.
        # They evolve once at their endpoint; an unbounded ratio corrupts
        # the interpolated payload of every child ribbon knot.
        ('if (inv != 0) lr.X += dt * inv;',
         'if (inv != 0) lr.X = float.IsPositiveInfinity(inv) ? 1f : lr.X + dt * inv;'),
        ('public int EventSlot = -1;', 'public int EventSlot = -1;\n        public int ParentId, ParentSlot;'),
        ('EventSlot = ev, Count = count, FirstIndex =',
         'EventSlot = ev, Count = count, ParentId = (int)st.Ids[particle], ParentSlot = st.SlotIndex, FirstIndex ='),
        ('int p = st.Allocate();','''int p = st.Allocate();
            int selfId = st.Def.Field("SelfID"), parentId = st.Def.Field("ParentID");
            if(selfId>=0)st.Fields[selfId][p]=new PkValue{I0=(int)st.Ids[p],I1=st.SlotIndex};
            if(parentId>=0)st.Fields[parentId][p]=new PkValue{I0=batch.ParentId,I1=batch.ParentSlot};'''),
        ('public float Time { get; set; }','public Vector3 TargetPosition { get; set; }\n    public float Time { get; set; }'),
        ('AttrEmission, AttrColor, AttrTeamColor, AttrOne,','AttrEmission, AttrColor, AttrTeamColor, AttrOne, AttrTarget,'),
        ('"__a_Game.TeamColor" => (Bind.AttrTeamColor, 0),',
         '"__a_Game.TeamColor" => (Bind.AttrTeamColor, 0),\n                    "__a_Game.TargetPosition" => (Bind.AttrTarget, 0),'),
        ('Bind.AttrColor => PkValue.From(Env.ColorMultiplier),',
         'Bind.AttrColor => PkValue.From(Env.ColorMultiplier),\n                        Bind.AttrTarget => PkValue.From(Env.TargetPosition),'),
        ('SceneOrientation, ViewPosition, ViewDistance, SceneIntersect,',
         'SceneOrientation, ViewPosition, ViewDistance, ViewResolution, SceneIntersect,'),
        ('"view.position" => Fn.ViewPosition,',
         '"view.position" => Fn.ViewPosition,\n                "view.resolution" => Fn.ViewResolution,'),
        ('case Fn.ViewPosition: r = PkValue.From(Env.CameraPosition); break;',
         'case Fn.ViewPosition: r = PkValue.From(Env.CameraPosition); break;\n            case Fn.ViewResolution: r = new PkValue { I0 = 1920, I1 = 1080 }; break;'),
    ]
    for before,after in edits:
        if src.count(before)!=1:raise RuntimeError('VM patch point missing '+before)
        src=src.replace(before,after)
    return src

def main():
    BUILD.mkdir(parents=True,exist_ok=True)
    (WORK/'out').mkdir(exist_ok=True)
    env=dict(os.environ,DOTNET_CLI_TELEMETRY_OPTOUT='1',DOTNET_CLI_HOME=str(BUILD/'home'),DOTNET_NOLOGO='1',
             DOTNET_CLI_WORKLOAD_UPDATE_NOTIFY_DISABLE='1',NUGET_PACKAGES=str(BUILD/'packages'))
    for name,sha in SHA.items():
        data=(VM/name).read_bytes()
        if hashlib.sha256(data).hexdigest()!=sha:raise RuntimeError(f'Expected {name} at W3ModelViewer {PIN}')
        if name=='PkRuntime.cs':data=compatibility(data.decode()).encode()
        (BUILD/name).write_bytes(data)
    for f in HERE.glob('*.cs'):
        shutil.copyfile(f,BUILD/f.name)
    (BUILD/'NuGet.Config').write_text('<configuration><packageSources><clear /></packageSources></configuration>')
    (BUILD/'global.json').write_text('{"sdk":{"version":"8.0.413","rollForward":"latestPatch"}}')
    (BUILD/'PkCompiler.csproj').write_text("""<Project Sdk="Microsoft.NET.Sdk">
<PropertyGroup><TargetFramework>net8.0</TargetFramework><OutputType>Exe</OutputType>
<ImplicitUsings>enable</ImplicitUsings><Nullable>enable</Nullable>
<EnableDefaultCompileItems>false</EnableDefaultCompileItems><Deterministic>true</Deterministic>
</PropertyGroup><ItemGroup><Compile Include="*.cs" /></ItemGroup></Project>""")
    subprocess.run([DOTNET,'build','-c','Release','--nologo','--disable-build-servers'],cwd=BUILD,env=env,check=True)
    subprocess.run([DOTNET,BUILD/'bin/Release/net8.0/PkCompiler.dll',*sys.argv[1:]],cwd=WORK,env=env,check=True)
if __name__=='__main__':main()
