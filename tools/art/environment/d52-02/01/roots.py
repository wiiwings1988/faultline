"""D52-02 buttress study. X right, Y up, Z out of cliff. No imported geometry."""
from pathlib import Path
import json
import numpy as np
from slate import terraces

base = Path(__file__).resolve().parents[5]
card = base / 'docs/maps/terrain-art/cards/D52-02'
guides = json.loads((card / 'art-01/06b-points.json').read_text())['points']


def station(key, r, dx=0, dy=0, dz=0):
    x, y, z = guides[key]
    return x+dx, y+dy, z+dz, r


def splines():
    # Each sweep owns its own field. Blend related branches only once, not
    # every sampled sphere: changing sample density must not swell the fork.
    p = station
    main = [
        (0,107,0,7.75),p('O',7.85),(-.4,93,-.4,8.3),(-.1,87,.5,9.8),
        (1.5,82,4.8,9.65),p('p',8.4,dy=2,dz=4.1),p('q',7.7,dy=1.5,dz=3.7),
        p('S',7.85,dy=2.2,dz=6.35),p('m',7.95,dz=3.05),p('F',8.1,dz=2.5)]
    left = [p('F',7.2,-1,3,2.4), (19.3,36.8,25.5,7.45),p('l1',6.35,-2,1,1.6),
            p('l2',5.15,dy=1,dz=.5),p('l3',3.7,dy=.4),p('L',3.3,dy=1.35),
            (-10.2,.54,32.6,1.89),(-6.4,-.28,34.2,.84)]
    right = [(20.6,42,24,7.0),(24.8,34.5,26,7.55),p('r1',7.2,dz=.8),
             (42,26.7,30.4,6.25),p('r2',6.3),p('r3',5.35,dy=1.1),
             (58,5,35.3,4.1),p('R',3.38,dy=2.18),(70,1.45,36.7,2.45),(76,-.6,38,1.0)]
    rear = [p('r2',3.6,dz=-2),(55,15,28.4,3.6),p('t1',2.85),(67.7,10.7,26.7,1.98),p('T',.71)]
    # K and S are surfaces, hence the offset to the centreline. The roots
    # at the rim rise over the stone and descend past its edge.
    rim_l = [(-2,91,-.7,6.25),(-8,85,0,5.1),p('u1',4,dy=5.8,dz=2),
             p('u2',3.45,dy=3.2,dz=2.4),(-33,78.8,1.2,2.55),p('u3',1.73,dx=-2,dy=5.6,dz=10.8),(-41,74.2,12.9,.8),(-43.9,71.8,14.2,.55)]
    rim_r = [(1,91,-2,6),p('v1',4.5,dy=4,dz=1),p('v2',3.5,dy=4.45,dz=-1),
             (25,83.6,-6,2.95),p('v3',2.25,dy=4), (35,82.3,-3.5,1.2)]
    side_l = [(-3,88,3,4.9),(-6,82,7,4.7),(-10,77.4,11,4.45),
              (-16,72,12.5,3.85),(-19.1,65,13,2.9),(-20.4,57.5,15.6,2.3),
              (-23.5,52.7,19.4,1.9),(-28,49.9,22,1.5),(-30.5,41,22.3,.8)]
    side_r = [(3,90,1,5.95),(9.5,83,4.5,5.2),(15,79,7.6,4),
              (28,76.4,9,3.6),(33,72,11,3.25),(36.5,62.5,13,2.45),
              (40,54.6,16.4,2.25),(46,55.8,19.8,2.15),(51,56,22,2),(55.3,51.5,24,1.65),(56,44,25.1,1.21),(60.5,37,24.9,.82),(60.9,31,22.1,.63)]
    inner = [(7,84,5.25,3.5),(14,76,9.2,3.2),(18.4,68,11,2.5),
             (24.8,61.5,12,2.1),(26,53,14.5,1.55),(29,51,18.4,.78)]
    yield main, 0
    yield [(-.8,85.5,6.,3.0),(-2,76,7.4,2.72),(-1,69,6.6,2.12),
        (-3.7,61.6,7.3,1.55),(-4.2,57.3,8,1.31),(-8.3,51.7,10,.7)], 1.8
    yield [(-2.,66.,7.1,1.46),(-1.9,58,8.8,1.26),(1,54,12,.96),(2.2,52,13,.67)], 1.1
    for curve, blend in [(left,2.9),(right,3.1),(rear,2.0),(rim_l,3.1),(rim_r,3.4),
                         (side_l,2.7),(side_r,2.7),(inner,1.65)]:
        yield curve, blend
    # Buttress ridges flow with the trunk and major forks. End each ridge
    # *inside* the parent sweep. They remain part of the same silhouette.
    for ridge in [
        [(5.7,99,4.5,1.65),(7,90,5,2.5),(10,84,8.4,2.8),(17,79,11.7,1.67),(23,78,10.9,1.25)],
        [(-6,93,3,2.1),(-9.6,84.5,5.3,2.85),(-12,79,10.5,1.6),(-16.7,72,15.5,1.74),(-18.6,68,14,1.)],
        [(2.7,88,6,2.),(6,79,14.5,3.1),(8.5,74,16.8,2.76),(13,64,22.7,2.28),(18,56,29.5,1.78),
         (21,50,31.5,1.9),(23,44,32,2.4),(25,37,31.4,2.16),(30,32,32,1.7)],
        [(19,39,31,2.),(16.2,31,34.1,1.9),(10,25,34.2,1.79),(4,21.5,34,1.55),(-5,16,34.1,1.7),
         (-8,13,34.3,1.87),(-10,10,33,1.48)],
        [(27,33,31,2.05),(32,27,33.1,2.1),(43,22.8,35.5,1.48),(49,20,36.8,1.77),
         (53.2,12,38,1.75),(58.6,6,39.2,1.81),(65.3,3.5,38,1.1)],
        [(0,103,6,1.4),(-1.1,96,7.9,1.29),(.3,90,9.86,1.65),(1.6,82,13.3,1.95),(3,78,14.3,2.2)],
        [(-4.6,99,5.8,1.67),(-4,88,9.65,2.72),(-2,80,15.55,2.78),(3,70.5,21.2,1.95),
         (11,60,26.2,1.75),(16,55,29,1.2)],
        [(3.5,100,5,1.88),(4.1,89,8,2.35),(5,80,13.8,2.3),
         (6.5,73,17.8,1.8),(8,68,19,1.2)],
        [(12.8,59,25.5,1.4),(17.8,50,32.95,2.18),(17.4,43,33.25,2.24),
         (15.1,32,33.4,1.4),(10.8,24,33,1.25),(2.4,18,32.9,1.0)],
        [(23,43,30.4,1.45),(27.7,34,33.2,2.05),(34,30,34.9,1.9),
         (44.8,25,36.7,1.56),(51,20,36.5,1.4),(54,13.5,36.4,1.0)],
        [(-6.8,14,31,1.7),(-11,9,33.1,1.6),(-13,4,33.4,1.42),(-13.4,0,34.8,.8)]
    ]:
        yield ridge, 1.43
    # Offset branching at foot and saddle. These carry a silhouette of
    # their own in a front view; no hair-like threads or texture are added.
    yield [(20.,43.,26.,2.5),(24.4,34.,23.,2.35),(25.2,28.,21.4,1.6),(29.,24.,20.,.8)],1.5
    yield [(-10.4,11.,29.,2.8),(-15.,6.,29.3,2.28),(-19.,4.8,28.6,1.68),(-24.5,.1,30.2,.79)],1.25
    # Secondary toes yes, airborne filaments no.
    for branch in [
       [(-10,9.8,29,2.7),(-14,5.7,29.6,2.28),(-17.5,2.65,30,1.7),(-22,-.3,33.2,.7)],
       [(-15,4.75,30,1.6),(-15.7,2.4,31.5,1.34),(-16.2,-.3,34.8,.69)],
       [(-10,3,31.4,2),(-9,1,32,1.6),(-4.5,-.45,30.8,.83)],
       [(6,20,30,2.85),(4,14,28.4,2.15),(3,9,26.6,1.65),(-.4,3,25.9,.93),(-1.7,-.05,26,.68)],
       [(54,13,32.6,3),(51,8,34,2.45),(48,4,35.6,1.85),(45.5,.5,37,.9)],
       [(58,5,36.6,2.6),(61,1.3,39,2.0),(66,.25,40.7,1.33),(68,-.5,43,.6)],
       [(68,2,35.4,1.44),(71.2,1.8,34.7,1.48),(76.3,-.2,34,.66)],
       [(-20,58,15.5,1.72),(-19.6,53.5,19.3,1.24),(-16.4,49.8,21.2,.66)],
       [(-27,51,21,1.3),(-31,49,21.8,1.05),(-35,45.6,23,.56)],
       [(-15,84,-.4,2.6),(-21,82.6,4.7,1.96),(-26,80,7.5,1.4),(-29,79,10,.8)],
       [(29,76.3,9,2.47),(36,71,9.3,1.49),(42,67,9.65,.74)],
       [(52,53,22.1,1.74),(59.5,50,23.8,1.26),(62,45.6,24.3,.64)],
    ]:
        yield branch, 1.28


def curve_samples(stations):
    # Centripetal Catmull-Rom on centre and radius.
    data=np.array(stations,dtype=float)
    pts=np.vstack([2*data[0]-data[1],data,2*data[-1]-data[-2]])
    steps=np.sqrt(np.linalg.norm(np.diff(pts[:,:3],axis=0),axis=1))
    for i in range(1,len(pts)-2):
        a,b,c,d=pts[i-1:i+3]
        l,m,n=steps[i-1:i+2]
        u=m*((b-a)/l-(c-a)/(l+m)+(c-b)/m)
        v=m*((c-b)/m-(d-b)/(m+n)+(d-c)/n)
        for t in np.arange(6)/6:
            yield (1-t)**2*((1+2*t)*b+t*u)+t*t*((3-2*t)*c+(t-1)*v)
    yield data[-1]


def branch(field,axes,stations,blend):
    samples=np.array(list(curve_samples(stations)),dtype='f')
    def roi(points):
        radius=points[:,3:4]+blend+1.6
        return tuple(slice(np.searchsorted(ax,a),np.searchsorted(ax,b,'right'))
                     for ax,a,b in zip(axes,(points[:,:3]-radius).min(axis=0),(points[:,:3]+radius).max(axis=0)))
    region=roi(samples)
    distance=np.full(field[region].shape,64.,dtype='f')
    for k in range(len(samples)-1):
        x,y,z,r=samples[k]
        dx,dy,dz,dr=samples[k+1]-samples[k]
        box=roi(samples[k:k+2])
        loc=tuple(slice(v.start-u.start,v.stop-u.start) for v,u in zip(box,region))
        X,Y,Z=np.ix_(*(ax[w]-b for ax,w,b in zip(axes,box,(x,y,z))))
        f=np.clip((X*dx+Y*dy+Z*dz)/(dx*dx+dy*dy+dz*dz),0,1)
        d=np.sqrt((X-f*dx)**2+(Y-f*dy)**2+(Z-f*dz)**2)-(r+f*dr)
        np.minimum(distance[loc],d,out=distance[loc])
    original=field[region]
    if blend:
        h=np.maximum(blend-np.abs(distance-original),0)
        distance=np.minimum(original,distance)-h*h/(4*blend)
    original[:]=distance


def surface(field,axes):
    """Surface nets. Each cut lattice edge emits one oriented quad."""
    neg=field<0
    at=np.full(np.array(field.shape)-1,-1,'i')
    corner=neg[:-1,:-1,:-1]
    active=np.zeros_like(corner)
    offsets=np.array([[x,y,z] for x in (0,1) for y in (0,1) for z in (0,1)])
    for a,b,c in offsets[1:]:
        active |= corner != neg[a:a+at.shape[0],b:b+at.shape[1],c:c+at.shape[2]]
    cell=np.array(np.nonzero(active)).T
    at[tuple(cell.T)]=np.arange(len(cell),dtype='i')
    xyz=np.zeros(cell.shape,dtype='f')
    count=np.zeros((len(cell),1),dtype='f')
    faces=[]
    for dim in range(3):
        direction=np.eye(3,dtype=int)[dim]
        for off in offsets[offsets[:,dim]==0]:
            start=cell+off
            d0=field[tuple(start.T)]
            d1=field[tuple((start+direction).T)]
            cut=(d0<0)!=(d1<0)
            t=d0[cut]/(d0[cut]-d1[cut])
            xyz[cut]+=off+t[:,None]*direction
            count[cut]+=1
        u,v=np.roll(direction,1),np.roll(direction,2)
        keep=(field[tuple(cell.T)]<0)!=(field[tuple((cell+direction).T)]<0)
        cross=cell[keep]
        quad=np.stack([at[tuple((cross-w).T)] for w in (0,u,u+v,v)],axis=1)
        reverse=field[tuple(cross.T)]>0
        quad[reverse]=quad[reverse,::-1]
        faces.append(quad)
    xyz/=count
    xyz=(cell+xyz)*((float(axes[0][-1])-float(axes[0][0]))/(len(axes[0])-1))+np.array([a[0] for a in axes])
    return xyz,np.concatenate(faces)


def sculpt(step=.32):
    axes=[np.arange(lo,hi,step,dtype=float).astype('f') for lo,hi in [(-48,82),(-6,104),(-16,48)]]
    field=np.full(tuple(map(len,axes)),64.,dtype='f')
    for curve,blend in splines():
        branch(field,axes,curve,blend)
    # A level attachment face at the trunk, flat soles at the two contacts.
    # Clip the wood against the two support planes; leave a buried rim.
    X,Y,Z=np.ix_(*axes)
    np.maximum(field,np.maximum(Y-100,-Y),out=field)
    upper,firstlip,ledge,shelf,*_=terraces(X)
    # Separate local lofts at K and S. The exposed back remains round elsewhere.
    for h,z in [(upper-.6,firstlip-.65),(ledge-.58,shelf-.85)]:
        # An extruded top edge would otherwise sever T far below the ledge.
        np.maximum(field,np.minimum(np.minimum(h-Y, Y-h+14),z-Z),out=field)
    verts,faces=surface(field,axes)
    # Low amplitude diverging flutes break the round pipe profiles.
    x,y,z=verts.T
    middle=np.clip((z-7)/9,0,1)*np.clip((y-1)/4,0,1)
    z+=middle*(.32*np.sin(x*.61+y*.23+z*.36)+.24*np.sin(y*.52-z*.17+x*.12))
    x+=np.clip(y/5,0,1)*np.clip((100-y)/8,0,1)*(.38*np.sin(.37*y+.28*z)+.37*np.cos(.43*x-.38*z))
    return verts,faces

