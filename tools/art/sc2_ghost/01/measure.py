"""Read time samples from the offline Blender fitting. No simulation or scene changes saved."""
from mathutils import Vector as V
from pathlib import Path
import bpy, csv
root=Path(__file__).resolve().parents[4]
scene=bpy.context.scene
def obj(key):return bpy.data.objects[key]
def point(key,x=0,y=0,z=0):return obj(key).matrix_world @ V((x,y,z))
def zmin(key,graph):
    return min(min((x.matrix_world@v.co).z for v in x.evaluated_get(graph).data.vertices)
               for x in obj(key).children if x.type=='MESH')
def scalar(mm):return round(mm*1000,3)
def samples():
    for f in range(scene.frame_start,scene.frame_end+1):
        scene.frame_set(f)
        graph=bpy.context.evaluated_depsgraph_get()
        g='G1 Optical carrier'
        left=point('G2 Pad.L');right=point('G2 Pad.R')
        # Axial gap of two visual markers, not the distance between the two complete meshes.
        head=point('B1 Head',.135,0,.024)
        scope=point(g,.271,0,.097)
        bore=obj(g).matrix_world.to_3x3()@V((1,0,0))
        ltarget=point(g,.461,.052,-.083)
        rtarget=point(g,.224,-.046,-.080)
        yield dict(frame=f,sec=round((f-1)/24,4),
            shoulder_z=scalar(point('B2 Chest').z),visor_gap=scalar((scope-head).dot(bore)),
            wrist_left_offset=scalar((ltarget-point('B3 Glove.L')).length),
            wrist_right_offset=scalar((rtarget-point('B3 Glove.R')).length),
            left_pad_x=scalar(left.x),left_pad_y=scalar(left.y),left_pad_z=scalar(left.z),
            right_pad_x=scalar(right.x),right_pad_y=scalar(right.y),right_pad_z=scalar(right.z),
            palm_low=scalar(zmin('B3 Glove.L',graph)),
            forearm_left_low=scalar(zmin('B3 Forearm.L',graph)),
            forearm_right_low=scalar(zmin('B3 Forearm.R',graph)))
dest=root/'.work/ghost-01/fit_mm.csv'
dest.parent.mkdir(exist_ok=True,parents=True)
rows=list(samples())
with dest.open('w') as file:
    writer=csv.DictWriter(file,fieldnames=list(rows[0]))
    writer.writeheader();writer.writerows(rows)
for lo,hi in [(1,252),(82,85),(98,141),(146,160),(164,185),(198,205)]:
    print(lo,hi, {k:(min(v[k] for v in rows[lo-1:hi]),max(v[k] for v in rows[lo-1:hi])) for k in list(rows[0])[2:]})
