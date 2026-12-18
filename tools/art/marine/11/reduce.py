"""Blender batch job. Collapse welded hard surfaces one assembly at a time."""
from pathlib import Path
import sys
import bpy
import numpy as np

bpy.ops.wm.read_factory_settings(use_empty=True)
folder=Path(sys.argv[-1])
data=np.load(folder/'shells.npz')
materials=[bpy.data.materials.new(str(i)) for i in range(16)]
graph=bpy.context.evaluated_depsgraph_get()
results={}

for key in data['parts']:
    name=str(key)
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata(data[name+'p'].tolist(),[],data[name+'f'].tolist())
    for m in materials:mesh.materials.append(m)
    mesh.polygons.foreach_set('material_index',data[name+'m'].astype(np.int32))
    mesh.update()
    obj=bpy.data.objects.new(name,mesh)
    bpy.context.scene.collection.objects.link(obj)
    modifier=obj.modifiers.new('Silhouette','DECIMATE')
    modifier.use_collapse_triangulate=True
    for level,limit in zip(['Low','High'],data[name+'budget']):
        modifier.ratio=min(1.,float(limit)/len(mesh.polygons))
        graph.update()
        result=obj.evaluated_get(graph).data
        result.calc_loop_triangles()
        size=len(result.loop_triangles)
        v=np.empty((len(result.vertices),3),np.float32)
        f=np.empty((size,3),np.int32)
        m=np.empty(size,np.int32)
        result.vertices.foreach_get('co',v.ravel())
        result.loop_triangles.foreach_get('vertices',f.ravel())
        result.loop_triangles.foreach_get('material_index',m)
        # A long, shallow ridge can put the minimum-error vertex outside
        # the original casting. Retain its real silhouette limits and floor.
        source=data[name+'p']
        v=np.clip(v,source.min(axis=0),source.max(axis=0))
        v[:,1]=np.maximum(0,v[:,1])
        results[level+name+'p']=v
        results[level+name+'f']=f
        results[level+name+'m']=m
    bpy.data.objects.remove(obj,do_unlink=True)
    bpy.data.meshes.remove(mesh)
np.savez(folder/'reduced.npz',**results)
