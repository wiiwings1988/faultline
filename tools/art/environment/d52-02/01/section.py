"""Cut both actual artist meshes along the vertical, curving X(Y) guide.

The bends of the two feet would mask one another in a full side view.
Intersect triangles at the interpolated signed X offset from the drawing
guide and connect matching mesh edges. The results are projected onto Z/Y.
"""
import numpy as np
from pathlib import Path
from subprocess import run

def silhouettes(ob,chain,points):
    v=np.array([(x,z,-y) for x,y,z in (v.co for v in ob.data.vertices)])
    ob.data.calc_loop_triangles()
    tri=np.array([f.vertices[:] for f in ob.data.loop_triangles])
    x,y,_=v.T
    knots=np.array([points[k] for k in chain.split()][::-1])
    distance=x-np.interp(y,knots[:,1],knots[:,0])
    coords={};adj={}
    across=(distance[tri]>0).sum(axis=1)
    for a,b,c in tri[(across>0)&(across<3)]:
        hits=[]
        for j,k in [(a,b),(b,c),(c,a)]:
            if (distance[j]>0)==(distance[k]>0):continue
            key=min(j,k),max(j,k)
            if key not in coords:
                t=distance[j]/(distance[j]-distance[k])
                _,h,z=v[j]*(1-t)+v[k]*t
                coords[key]=(z,h)
            hits.append(key)
        a,b=hits
        adj.setdefault(a,[]).append(b)
        adj.setdefault(b,[]).append(a)
    paths=[]
    while adj:
        origin=next(iter(adj));key=origin;loop=[]
        while key in adj:
            loop.append(coords[key])
            options=adj.pop(key)
            following=next((k for k in options if k in adj),origin)
            if following==origin:break
            key=following
        paths.append(loop)
    return paths

def make(out,wood,rock,points):
    for filename,leg in [('side','r1 r2 r3 R'),('side-left','l1 l2 l3 L')]:
        route='O K p q S m F '+leg
        svg=['<svg xmlns="http://www.w3.org/2000/svg" width="1800" height="1200" viewBox="0 0 1800 1200">',
             '<defs><pattern id="vein" width="17" height="17" patternUnits="userSpaceOnUse" patternTransform="rotate(40)"><path d="M0 0V17" stroke="#919a9e" stroke-width="2"/></pattern></defs>',
             '<rect width="1800" height="1200" fill="#f5f4ef"/>']
        for level in (0,39,52,82,100):
            v=1070-9.86*level
            svg.append(f'<path d="M328 {v}h1144" stroke="#c2c9c8" stroke-width="1.5" stroke-dasharray="11 9"/>')
        for ob,color,outline in [(rock,'#606c73','#313b41'),(wood,'#d6cbb5','#5d5143')]:
            loops=silhouettes(ob,route,points)
            path=' '.join('M'+' L'.join(f'{830+9.86*z:.2f} {1070-9.86*h:.2f}' for z,h in loop)+' Z' for loop in loops if len(loop)>2)
            svg.append(f'<path d="{path}" stroke="{outline}" stroke-linejoin="round" stroke-width="3" fill="{color}" fill-rule="evenodd"/>')
            if ob==rock:svg.append(f'<path d="{path}" fill="url(#vein)" fill-rule="evenodd"/>')
        svg.append('</svg>')
        target=out/(filename+'.svg')
        target.write_text('\n'.join(svg))
        run(['rsvg-convert',str(target),'-o',str(target.with_suffix('.png'))],check=True)

