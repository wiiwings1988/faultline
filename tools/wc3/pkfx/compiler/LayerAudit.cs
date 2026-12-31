using System.Numerics;
using System.Text.Json;
using Wc3ModelViewer.Core.Formats.Popcorn;

// A bake without an emitted sprite need not be an interpreter error.
// Distinguish missing graph, disconnected nodes, and conditions that did
// not fire at either half of a sampled frame. No packaged data is modified.
internal static class LayerAudit
{
    private static HashSet<int> Reachable(PkEffectDef def)
    {
        var slots = def.Events.Count>0 ? new HashSet<int>(def.Events[0].TargetSlots) : [];
        var pending = new Stack<int>(slots);
        while(pending.TryPop(out int curr))
            foreach(int en in def.Slots[curr].OutputEvents)
                foreach(int dest in def.Events[en].TargetSlots)
                    if(slots.Add(dest))pending.Push(dest);
        return slots;
    }

    private static object Inspect(JsonElement row)
    {
        int id=row.GetProperty("id").GetInt32();
        var path=row.GetProperty("path").GetString();
        var bytes=File.ReadAllBytes("raw/"+path);
        var file=PkBakeFile.Load(bytes);
        var def=PkEffectDef.Load(bytes);
        var active=Reachable(def);
        var entries=file.OfClass("CLayerGraphCompileCache_EntrySlot")
            .Select(i=>new {name=file.String(i,0),eventIndex=file.I32(i,1)}).ToArray();
        var targets=def.Events.Select(e=>new {name=e.Name,targets=e.TargetSlots}).ToArray();
        var env=new PkEnvironment{TargetPosition=row.TryGetProperty("target",out _)?new Vector3(8,0,0):Vector3.Zero};
        var inst=new PkEffectInstance(def,env,117);
        var missing=row.GetProperty("renderers").EnumerateArray().Select((r,i)=>
            (index:i,layer:r.GetProperty("layer").GetInt32(),samples:r.GetProperty("rendered").GetInt32()))
            .Where(m=>m.samples==0).ToArray();
        int[] seen=new int[missing.Length];
        int stop=row.GetProperty("stop").GetInt32()*2;
        if(missing.Length>0)for(int i=0;i<row.GetProperty("ticks").GetInt32();i++){
            env.Running=i<stop;
            env.EmissionRateMultiplier=i<stop?1:0;
            inst.Update(1f/60);
            for(int j=0;j<missing.Length;j++)
                seen[j]=Math.Max(seen[j],inst.Slots[missing[j].layer]?.Count??0);
        }
        var dormant=missing.Select((m,i)=>new {
            m.index,m.layer,peak=seen[i],
            reason=!active.Contains(m.layer)?"disconnected":seen[i]==0?"not triggered":"not visible"
        }).ToArray();
        var attrs=def.Layers.SelectMany(l=>new[]{l.Spawn,l.EvolveOnSpawn,l.Evolve})
            .OfType<PkScript>().SelectMany(s=>s.ExternalNames).Where(n=>n.StartsWith("__a_")).Distinct().ToArray();
        var samplers=def.Layers.SelectMany(l=>l.Samplers).ToList();
        var unknown=samplers.Where(s=>s.Kind==PkSamplerKind.Unknown).Select(s=>s.Name).ToArray();
        var latest=samplers.SelectMany(s=>s.EventTimes).DefaultIfEmpty().Max();
        return new {id,path,dormant,entries,active,targets,unknown,latest,attrs};
    }

    public static void Run()
    {
        using var doc=JsonDocument.Parse(File.ReadAllBytes("out/index.json"));
        var rows=doc.RootElement.EnumerateArray().ToArray();
        var results=new object[rows.Length];
        Parallel.For(0,rows.Length,new ParallelOptions{MaxDegreeOfParallelism=8},i=>results[i]=Inspect(rows[i]));
        File.WriteAllText("compiler/layers.json",JsonSerializer.Serialize(results));
    }
}
