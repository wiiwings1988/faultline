"""Offline rig plates for the two GLBs. Use the actual local clip keys."""
from pathlib import Path
import math
import json
import struct
import tempfile

import bpy
from mathutils import Vector


def freeze(path,folder,action,time):
    raw=path.read_bytes()
    end=20+struct.unpack_from('<I',raw,12)[0]
    doc=json.loads(raw[20:end])
    def read(index,width):
        a=doc['accessors'][index]
        view=doc['bufferViews'][a['bufferView']]
        pos=end+8+view['byteOffset']
        return list(struct.iter_unpack('<'+'f'*width,raw[pos:pos+4*width*a['count']]))
    clip=next(c for c in doc.pop('animations') if c['name']==action)
    for channel in clip['channels']:
        s=clip['samplers'][channel['sampler']]
        target=channel['target']
        key=target['path']
        times=read(s['input'],1)
        index=min(range(len(times)),key=lambda i:abs(time-times[i][0]))
        doc['nodes'][target['node']][key]=read(s['output'],4 if key=='rotation' else 3)[index]
    payload=json.dumps(doc,separators=(',',':')).encode()
    payload+=b' '*(-len(payload)%4)
    dst=Path(folder)/path.name
    head=struct.pack('<4sIII4s',b'glTF',2,20+len(payload)+len(raw)-end,len(payload),b'JSON')
    dst.write_bytes(head+payload+raw[end:])
    return dst


def pair(assets,expose):
    scene=bpy.context.scene
    for label,action,time,angle,tilt,focus in [
        ('Lod','Idle',0,.38,.15,Vector((0,0,1.19))),
        ('Aim','Basic',.183,-.52,.32,Vector((-.23,-.15,1.08))),
        ('March','Walk',.17,.63,math.radians(40),Vector((-.16,-.12,1.05)))]:
        shift=Vector((math.cos(angle),math.sin(angle),0))*1.18
        initial=set(scene.objects)
        with tempfile.TemporaryDirectory() as tmp:
            for side,level in [(-1,'High'),(1,'Low')]:
                path=assets/('Marine-11-Field-'+level+'.glb')
                before=set(scene.objects)
                bpy.ops.import_scene.gltf(filepath=str(freeze(path,tmp,action,time)))
                for obj in set(scene.objects)-before:
                    if not obj.parent:obj.location+=side*shift
        expose(label,angle,tilt,5.24,(1720,986),focus)
        for obj in set(scene.objects)-initial:
            bpy.data.objects.remove(obj,do_unlink=True)
