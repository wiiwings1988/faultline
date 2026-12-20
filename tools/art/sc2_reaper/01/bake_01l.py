"""Export named rigid motion clips with exact source durations plus a .blend timeline."""
import bpy,struct,json,math,tempfile
from pathlib import Path
from collections import defaultdict
from mathutils import Quaternion

def snapshot(o):
    r=o.rotation_quaternion.copy() if o.rotation_mode=='QUATERNION' else o.rotation_euler.to_quaternion()
    return (o.location.copy(),r.normalized())

def append_animations(raw,clips,lengths):
    size=struct.unpack_from('<I',raw,12)[0]
    data=json.loads(raw[20:20+size])
    binary=bytearray(raw[28+size:])
    nodes={v['name']:i for i,v in enumerate(data['nodes']) if 'name'in v}
    data['animations']=[]
    def put(rows,kind):
        count=len(rows)
        flat=[c for row in rows for c in row]
        values=struct.pack('<%df'%len(flat),*flat)
        view=len(data['bufferViews'])
        data['bufferViews'].append(dict(buffer=0,byteOffset=len(binary),byteLength=len(values)))
        binary.extend(values)
        a=dict(bufferView=view,componentType=5126,count=count,type=kind)
        if kind=='SCALAR':a.update(min=[min(flat)],max=[max(flat)])
        data['accessors'].append(a)
        return len(data['accessors'])-1
    for key,tracks in clips.items():
        duration=lengths[key]
        n=round(30*duration)
        anim=dict(name=key,samplers=[],channels=[])
        clock=put([(j*duration/n,) for j in range(n+1)],'SCALAR')
        ends=put([(0.,),(duration,)],'SCALAR')
        for (ob,channel),seq in tracks.items():
            if ob.name not in nodes:raise ValueError('No exported node for '+ob.name)
            if 'matrix'in data['nodes'][nodes[ob.name]]:raise ValueError('Cannot animate a matrix node '+ob.name)
            static=all(q==seq[0] for q in seq)
            if static:seq=[seq[0],seq[-1]]
            if channel=='rotation_quaternion':
                index=put([(q.x,q.z,-q.y,q.w)for q in seq],'VEC4')
                prop='rotation'
            else:
                index=put([(v.x,v.z,-v.y)for v in seq],'VEC3')
                prop='translation'
            anim['channels'].append(dict(sampler=len(anim['samplers']),target=dict(node=nodes[ob.name],path=prop)))
            anim['samplers'].append(dict(input=ends if static else clock,output=index,interpolation='LINEAR'))
        data['animations'].append(anim)
    data['buffers'][0]['byteLength']=len(binary)
    data['asset']['extras']={'stage':'Reaper 01L / fit, not combat LOD','units':'metres','teamMaterialNames':['01K.team','01K.teamDark']}
    header=json.dumps(data,separators=(',',':')).encode()
    header+=b' '*(-len(header)%4)
    return (struct.pack('<4sIII4s',b'glTF',2,28+len(header)+len(binary),len(header),b'JSON')+
            header+struct.pack('<I4s',len(binary),b'BIN\x00')+binary)

def bake(sc,root,pose,lengths,path):
    controls=[o for o in sc.objects if o.type=='EMPTY' and o!=root]
    # Keep child names unique after the viewer's removal of spaces, dots and slashes.
    for i,o in enumerate(controls):
        o.name='R%03d_'%i+''.join(c if c.isalnum() else '_'for c in o.name)
        o.empty_display_size=5
    clips={};starts={};cursor=1
    first={};changed=set()
    for name,seconds in lengths.items():
        tracks=defaultdict(list)
        starts[name]=cursor
        sc.timeline_markers.new(name,frame=cursor)
        for i in range(round(30*seconds)+1):
            pose(name,i)
            for ob in controls:
                for attr,val in zip(('location','rotation_quaternion'),snapshot(ob)):
                    k=(ob,attr)
                    seq=tracks[k]
                    if seq and isinstance(val,Quaternion) and val.dot(seq[-1])<0:val.negate()
                    seq.append(val)
                    if first.setdefault(k,val)!=val:changed.add(k)
            cursor+=1
        clips[name]=tracks
    sc.frame_start=1;sc.frame_end=cursor-1
    for tracks in clips.values():
        for k in list(tracks):
            if k not in changed:del tracks[k]
    pose('stand',0)
    with tempfile.TemporaryDirectory(dir=path.parent)as d:
        tmp=Path(d)/'rig.glb'
        root.rotation_euler.z=math.pi
        bpy.context.view_layer.update()
        bpy.ops.export_scene.gltf(filepath=str(tmp),export_format='GLB',export_animations=False,
            export_yup=True,export_cameras=False,export_lights=False)
        root.rotation_euler.z=0
        tmp.write_bytes(append_animations(tmp.read_bytes(),clips,lengths))
        tmp.replace(path)
    # Use fcurve data arrays rather than hundreds of thousands of keyframe operators.
    for ob in controls:
        keys=[k for k in changed if k[0]==ob]
        if not keys:continue
        ob.rotation_mode='QUATERNION'
        ob.rotation_quaternion=first[(ob,'rotation_quaternion')]
        action=bpy.data.actions.new(ob.name)
        slot=action.slots.new('OBJECT',ob.name)
        layer=action.layers.new('Review')
        strip=layer.strips.new(type='KEYFRAME')
        bank=strip.channelbag(slot,ensure=True)
        ad=ob.animation_data_create();ad.action=action;ad.action_slot=slot
        for k in keys:
            values=[v for tracks in clips.values() for v in tracks[k]]
            for i in range(len(values[0])):
                curve=bank.fcurves.new(data_path=k[1],index=i)
                pp=curve.keyframe_points;pp.add(len(values))
                pp.foreach_set('co',[n for j,v in enumerate(values,1)for n in (j,v[i])])
                for p in pp:p.interpolation='LINEAR'
                curve.update()
    sc.frame_set(1)
    return starts
