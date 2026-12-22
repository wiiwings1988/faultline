"""Extending the editable V02 bed at its real end loops.

All points here use original drawing coordinates (X right, Y height, Z front).
The first ring shares all positions, in order, with the selected mating face.
The neighbouring arches then have their own ledge widths, pitch and wear.
"""
from math import sin
from random import Random
import numpy as np
import bpy
from brush import art,xyz,Surface,Brush,chip,rosette,fern
import slate,bake
from stone import fade

def seam(mesh,sign):
    face=max((f for f in mesh.polygons if f.normal.x*sign>.94),key=lambda f:f.area)
    chain=np.array([art(mesh.vertices[i].co) for i in face.vertices])
    if sign<0:chain=chain[::-1]
    # Rotate the cyclic contour so the rear closure occupies its final edge.
    # Omit the edge along the underside and keep its far edge as a separate row.
    v=np.argmin(chain[:,2]+4*(chain[:,1]+4.60))
    return np.roll(chain,-v-1,axis=0)

def length(p):
    return np.sqrt(np.sum(p*p,axis=-1))

def shell(mesh,sign,source):
    edge=seam(mesh,sign)
    # Resample the end face against the pre-reduction profile stations.
    # Insert an internal ring at full density. Do not duplicate a reduced
    # station for metres down the wall, which makes long horizontal grooves.
    foot=int(np.argmax((edge[:,2]>0)&(edge[:,1]<-4.45)))
    loop=edge[:foot+1]
    boundary=source[:,0 if sign<0 else -1]
    idx=np.argmin(length(boundary[:,None,:]-loop[None,:,:]),axis=0).astype(float)
    idx[0]=0;idx[-1]=len(boundary)-1
    for k in range(1,len(idx)-1):
        idx[k]=max(idx[k-1]+.03,min(idx[k],len(boundary)-1-.03*(len(idx)-1-k)))
    # Continue the tilt of the original two mating planes. The new length
    # uses an averaged fold profile, not any one column of the original rock.
    u=np.linspace(0,len(boundary)-1,236)
    wall=np.array([np.interp(u,idx,r) for r in loop.T]).T
    coarse=source[:,100:270].mean(axis=1)
    template=np.array([np.interp(u,np.arange(len(coarse)),r) for r in coarse.T]).T
    mean=template[:,2].copy()
    h=template[:,1].copy()
    # Force a common ledge datum near each interface, without repeating a
    # left profile at the right end. Bend only after leaving the common edge.
    width=120.0 if sign<0 else 156.0
    ds=np.linspace(.35,width,round(width/.57))[:,None]
    ramp=fade(0.,26.,ds)
    shear=fade(.5,9,ds)
    x=wall[:,0]+ds*sign
    drift=(7.6*np.sin(ds*.074)-10.4*fade(56,115,ds) if sign<0
           else 8.3*np.sin(ds*.062)-17.2*fade(86,146,ds))
    drop=(1.+.054*np.sin(.061*ds)-.088*fade(65,114,ds) if sign<0
           else 1.-.12*fade(25,80,ds)+.065*np.sin(.068*ds)-.14*fade(100,156,ds))
    y=wall[:,1]*(1-ramp)+h*ramp
    z=wall[:,2]*(1-ramp)+(mean+drift)*ramp
    fac=fade(0,7,y)
    ca=fade(6,19,y)*fade(77,66,y)
    y+=ramp*fac*((drop-1)*h+ca*(.083*(ds-48)*sign+2*np.sin(.087*ds+h*.077))+.91*np.sin(.26*ds+h*.08))
    z+=ramp*(.72*np.sin(.32*x+y*.15)+1.67*np.sin(.144*y+x*.079))
    # Use the same sheared fault inputs as the original bed. Opposite
    # flanks both dip in the same direction and keep the same grain scale.
    rel=slate.corrugation(x,y,z)
    tilt=fade(-15,2,z)
    z+=shear*rel*(.33+tilt*fac*1.2)
    y+=shear*rel*(.38+.18*(1-tilt))*fac
    z+=shear*(1-fac)*1.65*np.sin(.18*x)
    y=np.maximum(-4.6,y)
    x+=shear*sign*(.29*np.sin(y*.35+x*.09+z*.16)+.26*np.cos(x*.41))
    end=fade(width-10,width,ds)
    cut=sign*width+(-58. if sign<0 else 86.)-sign*(1.45+.056*y+.061*z)
    x=x*(1-end)+cut*end
    span=np.stack((x,y,z),axis=2)
    low=span[:,:1,:].copy()
    low[:,:,1]=-4.6
    low[:,:,0]+=sign*.056*(span[:,:1,1]+4.6)
    span=np.concatenate((span,low),axis=1)
    ids=len(edge)+np.arange(span.shape[0]*span.shape[1]).reshape(span.shape[:2])
    faces=[]
    # Walk the original and the dense contour at their own sampling rates.
    a=b=0
    while a+1<len(idx) or b+1<len(u):
        if b+1==len(u) or (a+1<len(idx) and idx[a+1]<u[b+1]):
            faces.append([a,a+1,int(ids[0,b])]);a+=1
        else:
            faces.append([a,int(ids[0,b+1]),int(ids[0,b])]);b+=1
    faces.extend([[a,a+1,int(ids[0,-1]),int(ids[0,b])],[a+1,0,int(ids[0,0]),int(ids[0,-1])]])
    quads=np.stack((ids[:-1,:-1],ids[:-1,1:],ids[1:,1:],ids[1:,:-1]),axis=2)
    faces.extend(quads.reshape(-1,4).tolist())
    faces.extend(np.stack((ids[:-1,-1],ids[:-1,0],ids[1:,0],ids[1:,-1]),axis=1).tolist())
    faces.append(ids[-1].tolist())
    if sign<0:faces=[q[::-1] for q in faces]
    return np.concatenate((edge,span.reshape(-1,3))),faces

def attach(name,vs,fs,col):
    mesh=bpy.data.meshes.new(name)
    mesh.from_pydata([xyz(q) for q in vs],[],fs)
    mesh.update()
    ob=bpy.data.objects.new(name,mesh);col.objects.link(ob)
    return ob

def project(obj):
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active=obj
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=1.22,island_margin=.00084,area_weight=.16,correct_aspect=False,scale_to_bounds=True)
    bpy.ops.object.mode_set(mode='OBJECT')

def neighbours(slab,col,folder,res):
    profile=slate.outline()
    wings=[]
    for sign,tag in [(-1,'West'),(1,'East')]:
        vs,fs=shell(slab.data,sign,profile)
        ob=attach('E03_'+tag,vs,fs,col)
        bpy.ops.object.select_all(action='DESELECT')
        ob.select_set(True);bpy.context.view_layer.objects.active=ob
        # Keep the original border, simplify only the interior relief.
        import bmesh
        bm=bmesh.new()
        bm.from_mesh(ob.data)
        bmesh.ops.triangulate(bm,faces=[face for face in bm.faces if len(face.verts)>4],ngon_method='EAR_CLIP')
        bm.to_mesh(ob.data);bm.free()
        slim=ob.modifiers.new('Faceted bed','DECIMATE')
        slim.ratio=.32
        border=ob.vertex_groups.new(name='Profile')
        border.add(list(range(len(seam(slab.data,sign)))),1.,'REPLACE')
        slim.vertex_group=border.name;slim.invert_vertex_group=True;slim.vertex_group_factor=1000
        bpy.ops.object.modifier_apply(modifier=slim.name)
        project(ob)
        own=folder/tag
        bake.maps(ob,res,own,'stone')
        # Each atlas has a unique name even though it uses the common master shader.
        mat=bake.shader('stone',own)
        mat.name='Shale / '+tag
        for node in mat.node_tree.nodes:
            if node.type=='TEX_IMAGE':node.image.name=tag+'_'+node.image.name
        ob.data.materials.append(mat)
        wings.append(ob)
    return wings

def edge_plants(wings,col):
    plants=Brush();bits=Brush()
    ground=Surface(wings)
    rng=Random(521);rr=rng.uniform
    # Search down from above for rim plants, up to a low elevation for the foot.
    for i in range(230):
        sign=-1 if rng.random()<.47 else 1
        d=rr(1.5,113 if sign<0 else 149)
        x=sign*d+(-53 if sign<0 else 81)
        drift=(6.5*sin(d*.049)-13*fade(54.,117.,d)) if sign<0 else (9.5*sin(d*.039)-19*fade(85.,145.,d))
        crown=i%3!=0
        z=rr(-14,8)+drift if crown else rr(27,37)+drift
        top=115 if crown else 8
        p=ground.hit(x,z,top,15 if crown else -2,.54)
        if not p:continue
        if i%10==0:
            fern(plants,p,rr(5.5,10.6),rng.randint(7,10),i*137)
        if i%3==0:
            chip(bits,p,rr(.65,3.73),rng)
        for _ in range(4 if i%6 else 9):
            q=ground.hit(x+rr(-6,6),z+rr(-5,5),p.y+3.63,p.y-4.66,.52)
            if q is None:continue
            if rr(0,1)<.23:chip(bits,q,rr(.24,1.23),rng)
            else:rosette(plants,q,rr(.9,3.94),rng)
    return [ob for ob in (plants.finish('E03_Sprays',col,leaf=True),
                          bits.finish('E03_Stones',col,stone=True)) if ob]

