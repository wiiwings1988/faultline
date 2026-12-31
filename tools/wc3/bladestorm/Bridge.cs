// Research only. Only particle data for the pinned local BladeStorm bake is accepted.
// The VM is built unchanged from the MIT-licensed W3ModelViewer sources.
using System.Numerics;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.JavaScript;
using System.Runtime.Versioning;
using Wc3ModelViewer.Core.Formats.Popcorn;

#if WEB
[SupportedOSPlatform("browser")]
#endif
public static partial class BladeStormBridge
{
    private static PkEffectDef? definition;
    private static PkEffectInstance? instance;
    private static readonly List<PkRendererDef> renderers = new();
    private static readonly float[] output = new float[20 * 1024];
    private const float Dt = 1f / 60;

#if WEB
    public static void Main() {}
    [JSExport]
#endif
    public static string Open(byte[] data)
    {
        definition = null;
        instance = null;
        renderers.Clear();
        if (data.Length != 87330 || !PkBakeFile.LooksLikeBake(data))
            throw new InvalidDataException("Expected the supplied BladeStorm PKB");
        var parsed = PkEffectDef.Load(data);
        if (parsed.Warnings.Count != 0) throw new InvalidDataException(string.Join(", ",parsed.Warnings));
        int scripts = 0, ops = 0;
        foreach(var layer in parsed.Layers)
        {
            foreach(var s in new[] {layer.Spawn, layer.EvolveOnSpawn, layer.Evolve})
                if(s != null) { scripts++; ops += s.Code.Length; }
            foreach(var r in layer.Renderers)
            {
                if(r.Kind != PkRendererKind.Billboard || r.Size2D ||
                   r.Billboard is not (PopcornBillboardMode.ScreenAligned or PopcornBillboardMode.PlaneAligned) ||
                   r.Blend is not (PopcornBlend.Additive or PopcornBlend.AlphaBlend) ||
                   r.Input("Position") < 0 || r.Input("Size") < 0 || r.Input("Color") < 0)
                    throw new InvalidDataException("Unsupported billboard: "+r.Texture);
                renderers.Add(r);
            }
        }
        if(renderers.Count!=4 || scripts!=22 || parsed.Layers.Count!=10)
            throw new InvalidDataException("Unexpected layer graph");
        definition = parsed;
        var desc=renderers.Select(r=>string.Join("|",r.Texture,r.Billboard,r.Blend,
                    r.AtlasColumns,r.AtlasRows,r.FlipUVs ? 1 : 0));
        return $"{PkBakeFile.Load(data).Count}|{parsed.Layers.Count}|{scripts}|{ops}|{parsed.Events.Count}\n"+string.Join("\n",desc);
    }

#if WEB
    [JSExport]
#endif
    public static void Reset(int seed)
    {
        instance = new PkEffectInstance(definition ?? throw new InvalidOperationException("No bake"),new PkEnvironment(),seed);
    }

    // One simulation step. The renderer gets values emitted by the original
    // scripts, including orientation, colour, atlas frame and rotation.
#if WEB
    [JSExport]
#endif
    public static byte[] Step(bool gate,double x,double y,double z,double yaw)
    {
        var fx = instance ?? throw new InvalidOperationException("No instance");
        fx.Env.LocalToWorld = Matrix4x4.CreateRotationZ((float)yaw) *
            Matrix4x4.CreateTranslation((float)x,(float)y,(float)z);
        fx.Env.Running = gate;
        fx.Env.EmissionRateMultiplier = gate ? 1 : 0;
        fx.Update(Dt);
        if (fx.Unsupported.Count>0) throw new InvalidDataException("Unsupported PKB inputs: "+string.Join(", ",fx.Unsupported));
        int i=0;
        foreach(var st in fx.Slots)
        {
            if(st==null || st.Count==0)continue;
            foreach(var r in st.Def.Renderers)
            {
                int slot=renderers.IndexOf(r);
                int en=r.Input("Enabled"),frame=r.Input("TextureID"),rot=r.Input("Rotation");
                int axis=r.Input("Axis"),normal=r.Input("NormalAxis");
                var f=st.Fields;
                var positions=f[r.Input("Position")];var sizes=f[r.Input("Size")];var colors=f[r.Input("Color")];
                for(int j=0;j<st.Count;j++)
                {
                    if(en>=0 && f[en][j].I0==0) continue;
                    var pos=positions[j].Xyz;
                    var color=colors[j].Xyzw;
                    float size=sizes[j].X;
                    if (size<=0 || color.W<=.002f)continue;
                    var a=axis>=0?f[axis][j].Xyz:Vector3.UnitZ;
                    var n=normal>=0?f[normal][j].Xyz:Vector3.UnitZ;
                    if(i+20>output.Length)throw new InvalidOperationException("Unexpected sprite count");
                    output[i++]=slot;output[i++]=st.Ids[j];
                    output[i++]=pos.X;output[i++]=pos.Y;output[i++]=pos.Z;
                    output[i++]=size;output[i++]=size;
                    output[i++]=a.X;output[i++]=a.Y;output[i++]=a.Z;
                    output[i++]=n.X;output[i++]=n.Y;output[i++]=n.Z;
                    output[i++]=rot>=0?float.DegreesToRadians(f[rot][j].X):0;
                    output[i++]=color.X;output[i++]=color.Y;output[i++]=color.Z;output[i++]=color.W;
                    output[i++]=frame>=0?f[frame][j].X:0;
                    output[i++]=st.LifeRatioField>=0?f[st.LifeRatioField][j].X:0;
                }
            }
        }
        return MemoryMarshal.AsBytes(output.AsSpan(0,i)).ToArray();
    }

#if !WEB
    public static void Main(string[] args)
    {
        Console.WriteLine(Open(File.ReadAllBytes(args[0])));
        Reset(117);
        using var file=File.Create(args[1]);
        using var writer=new BinaryWriter(file);
        for(int t=0;t<540;t++){
            var packet=Step(t<420,0,0,0,0);
            writer.Write(packet.Length);
            writer.Write(packet);
        }
    }
#endif
}
