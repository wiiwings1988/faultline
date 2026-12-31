// PLACEHOLDER_WC3: local CPU sampling of the supplied particle bakes.
// No executable from an input file is loaded by .NET. PkEffectInstance is
// the pinned MIT numeric interpreter; the output is geometry data only.
using System.Numerics;
using System.Runtime.InteropServices;
using System.Text.Json;
using Wc3ModelViewer.Core.Formats.Popcorn;

namespace Wc3ModelViewer.Core.Formats.Popcorn
{
    public sealed partial class PkEffectInstance
    {
        // Resolve even branches that do not fire during a particular take.
        public void BindAll()
        {
            foreach(var st in Slots) if(st!=null)
                foreach(var script in new[]{st.Def.Spawn,st.Def.EvolveOnSpawn,st.Def.Evolve})
                    if(script!=null)Plan(script,st);
        }
    }
}

internal sealed class Renderer
{
    public string kind { get; init; } = "";
    public string texture { get; init; } = "";
    public string mode { get; init; } = "";
    public string blend { get; init; } = "";
    public int layer { get; init; }
    public int nx { get; init; }
    public int ny { get; init; }
    public bool flip { get; init; }
    public bool hasU { get; init; }
    public bool size2D { get; init; }
    public bool teamColor { get; set; }
    public bool follow => !movingOnly && (followSamples==0 || local*2>=followSamples);
    public bool movingOnly {get;init;}
    public int followSamples { get; private set; }
    public int rendered { get; set; }
    public int invalid { get; set; }
    public int local { get; private set; }
    private readonly Dictionary<long,(int frame,float delta)> observations=new();

    // Compare identical random streams, one with uniform host translation.
    // At birth, detached particles also contain the host offset. Only a
    // later displacement distinguishes them from attached particles.
    public void Observe(int frame,long id,float delta)
    {
        if (!float.IsFinite(delta))return;
        if(!observations.TryGetValue(id,out var first)){
            observations.Add(id,(frame,delta));
            return;
        }
        if(frame-first.frame<2)return;
        float travel=(frame-first.frame)/30f;
        float moved=(delta-first.delta)/travel;
        if(!float.IsFinite(moved)||moved<-.4f||moved>1.4f)return;
        if(moved>.5f || (Math.Abs(delta)<.001f && Math.Abs(first.delta)<.001f && first.frame>1))local++;
        followSamples++;
        observations.Remove(id);
    }
    public void Clear()=>observations.Clear();
}

internal sealed class Row
{
    public int id {get;init;}
    public required string path {get;init;}
    public string status {get;set;}="failed";
    public string? error {get;set;}
    public int records {get;set;}
    public int layers {get;set;}
    public int slots {get;set;}
    public int events {get;set;}
    public int scripts {get;set;}
    public int blobs {get;set;}
    public int ops {get;set;}
    public int ticks {get;set;}
    public int fps => 30;
    public int stop {get;set;}
    public int loopStart {get;set;}=-1;
    public bool looping => loopStart>=0;
    public bool tailClipped {get;set;}
    public float[]? target {get;set;}
    public List<Renderer> renderers {get;}=[];
    public List<int> frames {get;}=[];
    public SortedSet<string> unsupported {get;}=new(StringComparer.Ordinal);
    public SortedSet<string> notes {get;}=new(StringComparer.Ordinal);
    public int peak {get;set;}
    public int invalid {get;set;}
    public int maxPerSlot {get;set;}
    public int shortLived {get;set;}
    public int particles {get;set;}
    public bool movingOnly {get;set;}
}

internal static class Compiler
{
    private const float Dt=1f/60;
    private const int Seed=117;
    private static readonly JsonSerializerOptions Json=new(){DefaultIgnoreCondition=System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull};
    private static readonly Vector3 Motion=Vector3.Normalize(new Vector3(.94f,.32f,.1f));

    static Row Convert(int id,string path,int pass=0,HashSet<int>? movingChannels=null)
    {
        var row=new Row{id=id,path=path,movingOnly=pass==2};
        string final=$"out/{id}.bin",temporary=final+".tmp";
        try{
            byte[] bytes=File.ReadAllBytes("raw/"+path);
            var file=PkBakeFile.Load(bytes);
            var def=PkEffectDef.Load(bytes);
            row.records=file.Count;
            row.layers=def.Layers.Count;
            row.slots=def.Slots.Count;
            row.events=def.Events.Count;
            foreach(var warning in def.Warnings)row.unsupported.Add(warning);
            if (def.Slots.Any(s=>s.Layer<0 || s.Layer>=def.Layers.Count))row.unsupported.Add("unresolved graph layer");
            foreach(int record in file.OfClass("CCompilerBlobCache")){
                var script=PkScript.Decode(file,record);
                row.blobs++;
                if (script.Kind is not (null or 3 or 4 or 5))row.unsupported.Add($"unexpected script type {script.Kind}");
                if (script.ExternalNames.Contains("__a_Game.TargetPosition")) row.target=[8,0,0];
                if (script.FunctionNames.Contains("view.resolution"))row.notes.Add("reference viewport 1920x1080");
                if (script.FunctionNames.Contains("scene.intersect"))row.notes.Add("no environment geometry");
            }
            foreach(var l in def.Layers)foreach(var s in new[]{l.Spawn,l.EvolveOnSpawn,l.Evolve})
                if(s!=null){row.scripts++;row.ops+=s.Code.Length;}
            var target=row.target is null ? Vector3.Zero : new Vector3(8,0,0);
            var fx=new PkEffectInstance(def,new PkEnvironment{TargetPosition=target},Seed);
            var paired=new PkEffectInstance(def,new PkEnvironment{TargetPosition=target},Seed);
            fx.BindAll();
            paired.BindAll();
            var channels=new List<Channel>();
            foreach(var st in fx.Slots)if(st is not null)
                foreach(var r in st.Def.Renderers){
                    var desc=new Renderer{
                        layer=st.SlotIndex,kind=r.Kind.ToString(),texture=r.Texture,mode=r.Billboard.ToString(),blend=r.Blend.ToString(),
                        nx=r.AtlasColumns,ny=r.AtlasRows,flip=r.FlipUVs,size2D=r.Size2D,hasU=r.Input("TextureU")>=0,
                        movingOnly=row.movingOnly || (movingChannels?.Contains(row.renderers.Count)??false)
                    };
                    var channel=new Channel(r,desc,st,paired.Slots[st.SlotIndex]!,row.renderers.Count);
                    row.renderers.Add(desc);
                    if(r.Kind is not (PkRendererKind.Billboard or PkRendererKind.Ribbon or PkRendererKind.Distortion))
                        row.unsupported.Add("renderer:"+r.Kind);
                    else if(!channel.Valid)row.unsupported.Add("renderer missing input:"+desc.layer);
                    else channels.Add(channel);
                    if(desc.texture=="")row.notes.Add("no authored texture:"+desc.layer);
                    if(r.Kind==PkRendererKind.Distortion)row.notes.Add("distortion pass requires screen sampling");
                }
            row.stop=pass==1?300:path.EndsWith("/bladestorm.pkb") ? 210 : 120;
            if(row.movingOnly)row.notes.Add("distance-driven emission, sampled at 1 metre/second");
            else if(movingChannels!=null)row.notes.Add("contains motion-only layers sampled at 1 metre/second");
            float latest=def.Layers.SelectMany(l=>l.Samplers).SelectMany(s=>s.EventTimes).DefaultIfEmpty().Max();
            if(latest>=row.stop/30f)row.stop=(int)Math.Ceiling((latest+3)*30);
            int limit=row.stop+(row.stop==210?60:90);
            var perFrame=new List<float>(4096);
            int lastNew=-1,firstVisible=-1,lastVisible=-1;
            using(var stream=new FileStream(temporary,FileMode.Create,FileAccess.Write,FileShare.None,131072)){
                for(int t=0;t<limit*2;t++){
                    bool gate=t<row.stop*2;
                    var translation=Motion*(Math.Min(t,row.stop*2)*Dt);
                    paired.Env.LocalToWorld=Matrix4x4.CreateTranslation(translation);
                    paired.Env.TargetPosition=target+translation;
                    fx.Env.Running=paired.Env.Running=gate;
                    fx.Env.EmissionRateMultiplier=paired.Env.EmissionRateMultiplier=gate?1:0;
                    fx.Update(Dt);
                    paired.Update(Dt);
                    row.ticks++;
                    foreach(var st in fx.Slots)if(st!=null)row.maxPerSlot=Math.Max(row.maxPerSlot,st.Count);
                    if((t&1)==0){
                        foreach(var channel in channels)channel.CaptureEarly(t/2);
                        continue;
                    }
                    int frame=t/2;
                    perFrame.Clear();
                    foreach(var channel in channels){
                        if(channel.Store(frame,perFrame) && gate)lastNew=frame;
                    }
                    int count=perFrame.Count/20;
                    if(count>0 && gate){
                        if(firstVisible<0)firstVisible=frame;
                        lastVisible=frame;
                    }
                    row.frames.Add(count);
                    if(t==limit*2-1 && count>0 && limit<row.stop+480 && row.renderers.Count>0)
                        limit+=30;
                    row.peak=Math.Max(row.peak,count);
                    row.particles+=count;
                    stream.Write(MemoryMarshal.AsBytes(CollectionsMarshal.AsSpan(perFrame)));
                }
                if(stream.Position!=row.frames.Sum()*80L)throw new InvalidDataException("frame size mismatch");
            }
            if(row.particles==0 && row.renderers.Count>0 && pass<2)
                return Convert(id,path,pass+1);
            if(movingChannels==null && pass<2 && row.particles>0){
                var missing=channels.Where(c=>c.MotionNeeded).Select(c=>c.Id).ToHashSet();
                if(missing.Count>0)return Convert(id,path,pass,missing);
            }
            row.tailClipped=row.frames[^1]>0;
            row.shortLived=channels.Sum(c=>c.ShortLived);
            if(lastVisible>=row.stop-3 && (lastNew>=row.stop-35 || fx.IsAlive || row.tailClipped))
                row.loopStart=Math.Clamp(Math.Max(firstVisible,row.stop/3),0,row.stop-1);
            foreach(var r in row.renderers){row.invalid+=r.invalid;r.Clear();}
            if(row.invalid>0)row.unsupported.Add("nonfinite renderer payload");
            row.unsupported.UnionWith(fx.Unsupported);
            row.unsupported.UnionWith(paired.Unsupported);
            if(row.maxPerSlot>=PkEffectInstance.MaxParticlesPerSlot)row.notes.Add("reached live particle bound");
            if(row.tailClipped)row.notes.Add("finite sampling window ends with particles");
            if(row.particles==0)row.notes.Add(row.renderers.Count==0?"no renderers":"no samples in reference environment");
            row.status=row.unsupported.Count>0?"partial":row.particles==0?"empty":"ok";
            File.Move(temporary,final,true);
        }catch(Exception e){
            row.error=e.ToString();
            row.status="failed";
            if(File.Exists(temporary))File.Delete(temporary);
        }
        return row;
    }

    private sealed class Channel(PkRendererDef r,Renderer desc,PkLayerState st,PkLayerState paired,int index)
    {
        readonly int pos=r.Input("Position"),size=r.Input(r.Size2D?"Size2":"Size"),color=r.Input("Color");
        readonly int enabled=r.Input("Enabled"),rot=r.Input("Rotation"),axis=r.Input("Axis"),normal=r.Input("NormalAxis");
        readonly int tex=r.Input("TextureID"),u=r.Input("TextureU"),self=r.Input("SelfID"),parent=r.Input("ParentID");
        long newest=-1;
        bool pairedVisible;
        readonly List<float> early=[];
        public int ShortLived {get;private set;}
        public void CaptureEarly(int frame){
            var state=desc.movingOnly?paired:st;
            early.Clear();
            if(state.Count>0 && state.Ids[state.Count-1]>newest)Store(frame,early,true);
        }
        public int Id=>index;
        public bool MotionNeeded=>pairedVisible && desc.rendered==0;
        public bool Valid=>pos>=0&&size>=0&&color>=0;

        public bool Store(int frame,List<float> output,bool preview=false)
        {
            desc.teamColor|=st.ReadsTeamColor;
            bool born=false;
            if(!pairedVisible && desc.rendered==0 && !desc.movingOnly){
                var pf=paired.Fields;
                for(int j=0;j<paired.Count;j++){
                    if(enabled>=0 && pf[enabled][j].I0==0)continue;
                    if(pf[size][j].X>0 && pf[color][j].W>.002f && float.IsFinite(pf[pos][j].X)){
                        pairedVisible=true;
                        break;
                    }
                }
            }
            var state=desc.movingOnly?paired:st;
            var f=state.Fields;
            Span<float> v=stackalloc float[20];
            // Merge first-half-tick flashes that would otherwise vanish at
            // 30Hz. Keep the later state for IDs present at both samples.
            int cursor=0;
            void FlushBefore(long id){
                while(cursor<early.Count && early[cursor+1]<id){
                    newest=Math.Max(newest,(long)early[cursor+1]);
                    for(int k=0;k<20;k++)output.Add(early[cursor++]);
                    born=true;
                    desc.rendered++;
                    ShortLived++;
                }
                if(cursor<early.Count && early[cursor+1]==id)cursor+=20;
            }
            for(int j=0;j<state.Count;j++){
                if(preview && state.Ids[j]<=newest)continue;
                if(enabled>=0 && f[enabled][j].I0==0)continue;
                var sz=f[size][j];
                var rgba=f[color][j].Xyzw;
                var position=f[pos][j].Xyz;
                if(desc.movingOnly){
                    float age=state.LifeRatioField>=0 && state.InvLifeField>=0 && f[state.InvLifeField][j].X>0
                        ? f[state.LifeRatioField][j].X/f[state.InvLifeField][j].X : 0;
                    position-=Motion*Math.Max(0,(frame*2+(preview?0:1))*Dt-age);
                }
                if(sz.X<=0 || (r.Size2D && sz.Y<=0))continue;
                if(r.Blend!=PopcornBlend.AdditiveNoAlpha && rgba.W<=.002f && r.Kind!=PkRendererKind.Distortion)continue;
                Vector3 a=axis>=0?f[axis][j].Xyz:Vector3.UnitZ;
                Vector3 n=normal>=0?f[normal][j].Xyz:Vector3.UnitZ;
                if(r.Kind==PkRendererKind.Ribbon)
                    a=new Vector3(self<0?state.Ids[j]:f[self][j].I0,parent<0?0:f[parent][j].I0,u<0?-1:f[u][j].X);
                v[0]=index;v[1]=state.Ids[j];
                v[2]=position.X;v[3]=position.Y;v[4]=position.Z;
                v[5]=sz.X;v[6]=r.Size2D?sz.Y:sz.X;
                v[7]=a.X;v[8]=a.Y;v[9]=a.Z;
                v[10]=n.X;v[11]=n.Y;v[12]=n.Z;
                v[13]=rot<0?0:float.DegreesToRadians(f[rot][j].X);
                v[14]=rgba.X;v[15]=rgba.Y;v[16]=rgba.Z;v[17]=rgba.W;
                v[18]=tex<0?0:f[tex][j].X;
                v[19]=st.LifeRatioField<0?0:f[st.LifeRatioField][j].X;
                bool valid=true;
                foreach(float x in v)if(!float.IsFinite(x)){valid=false;break;}
                if(!valid){if(!preview)desc.invalid++;continue;}
                if(preview){
                    for(int k=0;k<20;k++)output.Add(v[k]);
                    continue;
                }
                FlushBefore(state.Ids[j]);
                if(state.Ids[j]>newest){newest=state.Ids[j];born=true;}
                if(!desc.movingOnly && j<paired.Count && paired.Ids[j]==st.Ids[j])
                    desc.Observe(frame,st.Ids[j],Vector3.Dot(paired.Fields[pos][j].Xyz-position,Motion));
                for(int k=0;k<20;k++)output.Add(v[k]);
                desc.rendered++;
            }
            if(!preview)FlushBefore(long.MaxValue);
            return born;
        }
    }

    public static void Main(string[] args)
    {
        if(!BitConverter.IsLittleEndian)throw new PlatformNotSupportedException("little endian required");
        var paths=File.ReadAllLines("raw/files.txt");
        if(paths.Length!=833 || paths.Distinct().Count()!=833)throw new InvalidDataException("Expected 833 unique paths");
        if(paths.Any(p=>!p.StartsWith("war3.w3mod:",StringComparison.Ordinal) || !p.EndsWith(".pkb",StringComparison.OrdinalIgnoreCase) ||
            p.Contains("..",StringComparison.Ordinal)))throw new InvalidDataException("Unexpected asset path");
        if(args.Length==1 && args[0]=="--audit"){LayerAudit.Run();return;}
        if(args.Length!=0)throw new ArgumentException("Only --audit is supported");
        int n=0;
        var rows=new Row[paths.Length];
        Parallel.For(0,paths.Length,new ParallelOptions{MaxDegreeOfParallelism=8},id=>{
            var result=Convert(id,paths[id]);
            rows[id]=result;
            if(Interlocked.Increment(ref n)%100==0)Console.WriteLine($"Simulated {n}/{paths.Length}");
        });
        var target="out/index.json";
        File.WriteAllText(target+".tmp",JsonSerializer.Serialize(rows,Json));
        File.Move(target+".tmp",target,true);
        foreach(var group in rows.GroupBy(r=>r.status))
            Console.WriteLine($"{group.Key} {group.Count()} · {group.Sum(r=>(long)r.particles)} sprites");
        Console.WriteLine($"invalid {rows.Sum(r=>r.invalid)}, peak {rows.Max(r=>r.peak)}, loops {rows.Count(r=>r.looping)}");
        if(rows.Any(r=>r.status=="failed"))Environment.ExitCode=2;
    }
}
