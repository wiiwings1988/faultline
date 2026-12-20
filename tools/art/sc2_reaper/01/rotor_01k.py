"""01K right-hand fan assemblies. Local XZ disk; -Y inlet, +Z gun direction.

Dimensions in H/1000. Build-time geometry is grouped by rigid part so the only
animation channels are two bearings, three latches and two stages per gun.
"""
from math import sin, cos, pi, tau
import bpy

def _xy(a, r, y, t=0):
    return (r*cos(a)+t*sin(a), y, r*sin(a)-t*cos(a))

def _joint(parent, name):
    obj = bpy.data.objects.new('01K.Rotor.' + name, None)
    bpy.context.collection.objects.link(obj)
    obj.parent = parent
    obj.empty_display_size = 4
    obj.rotation_mode = 'XYZ'
    return obj

class _Part:
    def __init__(self):
        self.v, self.f, self.meta = [], [], []

    def face(self, idx, mat, smooth=False):
        self.f.append(tuple(idx))
        self.meta.append((mat, smooth))

    def loop(self, pts):
        start = len(self.v)
        self.v.extend(pts)
        return list(range(start,len(self.v)))

    def strip(self, a, b, materials, smooth=()):
        for i,j in enumerate(a):
            k=(i+1)%len(a)
            m=materials if isinstance(materials,str) else materials[i]
            self.face((j,a[k],b[k],b[i]),m,i in smooth)

    def arc(self, profile, mat, mid=0, span=tau, sides=48, smooth=(), center=(0,0)):
        closed = span >= tau-1e-7
        prev=None
        for i in range(sides + (not closed)):
            a=mid+span*(i/sides-.5)
            row=self.loop((center[0]+r*cos(a),y,center[1]+r*sin(a)) for r,y in profile)
            if prev is not None:
                self.strip(prev,row,mat,smooth)
            else:
                first=row
            prev=row
        if closed:
            self.strip(prev,first,mat,smooth)
        else:
            self.face(first[::-1],'dark')
            self.face(prev,'dark')

    def block(self, center, dims, mat, edge, bevel, az=pi/2):
        # Chamfered rail, local length along +Z, azimuth in XZ.
        x,y,z=center
        w,h,d=[v*.5 for v in dims]
        b=min(w*.47,h*.47,d*.46,bevel)
        last=None
        for t,q in ((-d,b*.65),(-d+b,0),(d-b,0),(d,b*.65)):
            u=w-q
            v=h-q
            f=b-q
            corners=[(-u+f,-v),(u-f,-v),(u,-v+f),(u,v-f),(u-f,v),(-u+f,v),(-u,v-f),(-u,-v+f)]
            row=self.loop(_xy(az,z+t,y+j,x+i) for i,j in corners)
            if last is None:
                self.face(row[::-1],mat)
            else:
                self.strip(last,row,[mat,edge]*4 if t==d-b else edge)
            last=row
        self.face(row,mat)

    def bolt(self,a,r,y,sz):
        # Hex socket, a countersunk shadow and a warm metal rim.
        c=(r*cos(a),r*sin(a))
        s=1 if y>0 else -1
        p=[(.38,.33),(.53,.77),(.78,.77),(1,.41),(1.18,.21),(1.18,-.14),(.38,-.14)]
        parts=['black','brass','steel','black','rubber','black','black']
        if s>0:
            p=p[::-1]
            parts=parts[-2::-1]+parts[-1:]
        self.arc([(rad*sz,y+s*h*sz) for rad,h in p],parts,mid=a,sides=6,center=c)

    def put(self,parent,name,mats):
        mesh=bpy.data.meshes.new('01K.'+name)
        mesh.from_pydata(self.v,[],self.f)
        ids={}
        for poly,(m,smooth) in zip(mesh.polygons,self.meta):
            if m not in ids:
                ids[m]=len(ids)
                mesh.materials.append(mats[m])
            poly.material_index=ids[m]
            poly.use_smooth=smooth
        mesh.update()
        obj=bpy.data.objects.new('01K.'+name,mesh)
        bpy.context.collection.objects.link(obj)
        obj.parent=parent
        return obj

def _fan(part,R,pod):
    # The helicoidal inlet edges and pitched trailing edges occupy separate
    # depths. Only impeller surfaces share the team paint channel.
    z0 = -5 if pod else -4
    lift = 1 if pod else 2.08
    for i in range(8):
        prev=None
        for j in range(10):
            s=j/9
            r=R*(.232+.768*s)
            a=tau*i/8+.41-.94*s+.32*s*s
            w=.214+.069*sin(pi*s)+.009*s
            t=lift*(.72+.28*s)
            section=((-1,-4.2),(-.88,-5.3),(.05,-2.7),(.90,2.45),
                     (1,3.9),(.82,4.65),(.01,.34),(-.95,-2.05))
            row=part.loop(_xy(a+u*w,r,z0+v*t) for u,v in reversed(section))
            if prev is None:
                part.face(row[::-1],'teamDark')
            else:
                part.strip(prev,row,['team','team','teamDark','teamDark','team','team','team','teamDark'],range(8))
            prev=row
        part.face(row,'teamDark')
    # Rotor shaft and domed bronze cap.
    k=R/50
    depth=1 if pod else 1.31
    profile=[(.05,-25.5),(4.4,-25.1),(8.5,-23.4),(9.7,-22.5),(9.8,-20.9),
             (11.1,-20.9),(12.3,-19.6),(12.3,-18.6),(14,-18.6),(15.1,-17),
             (15.1,-12.4),(13.1,-11.7),(13.1,6.2),(11,7.8),(.05,7.8)]
    part.arc([(r*k,y*depth) for r,y in profile],
             ['brass','brass','edge','brass','black','steel','dark','iron','edge','iron','dark','dark','steel','dark','black'],
             sides=32,smooth=(0,1,2,3,6,9,11))
    for i in range(8):
        part.bolt(i*tau/8,13.3*k,-18.6*depth,.72*k)

def _cover(part,pod,upper):
    # Housing envelopes. The removable unit leaves +Y > 10 for its guns.
    r,ri,d,f=(70,51.6,26,10) if pod else ((140,105,36,36) if upper else (105,74,30,30))
    seat=64 if pod else r-6
    throat = -16 if not (upper or pod) else -d+4
    part.arc([(ri,throat+2),(ri+2,throat),(seat,throat),(seat,f-4),(ri+1,f-4),(ri,f-5)],
             ['steel','dark','rubber','iron','edge','dark'],smooth=(2,5))
    if upper:
        part.arc([(ri+1,-d+4),(ri+3,-d+1),(ri+6,-d+1),(ri+7,-d+4)],
                 ['edge','iron','dark','dark'])
    elif not pod:
        for i in range(3):
            mid=pi/2+i*tau/3
            # Recessed channel behind each three-finger lock.
            part.arc([(ri,-24),(ri+1,-26),(seat,-26),(seat,-15),(ri,-15)],
                     ['steel','dark','rubber','iron','dark'],mid+pi/3,tau/3-.232,15)
            part.arc([(ri+1,-26),(ri+3,-29),(ri+6,-29),(ri+7,-26)],
                     ['edge','iron','dark','dark'],mid+pi/3,tau/3-.232,15)
            for side in (-1,1):
                part.arc([(ri+7,-26),(ri+9,-29),(seat-1,-29),(seat,-26)],
                         ['edge','steel','edge','dark'],mid+side*.195,.108,2)
    count=12
    for i in range(count):
        a=i*tau/count
        lock=i%4==3
        # Inner removable wall has relief pockets for the three locking combs.
        if pod:
            inner=ri+1
            outer=63
        else:
            inner=ri+6.6
            outer=r-7
        if not lock or upper or pod:
            part.arc([(inner,-d+3),(inner+1.6,-d+1),(outer-1.1,-d+1),(outer,-d+2.7),(outer,-d+5),(inner,-d+5)],
                     ['edge','steel' if i%3 else 'light','edge','dark','dark','dark'],
                     a,tau/count-.014,4)
            part.bolt(a,(inner+outer)*.5,-d+1,1.13 if pod else (2.25 if upper else 1.65))
        # Axially segmented outer armor with real gaps, not black painted lines.
        sector = tau/count - (.276 if pod and lock else .026)
        if pod and lock:
            slices=[(a+s*.195,.113) for s in (-1,1)]
        else:
            slices=[(a,sector)]
        for mid,angle in slices:
            base=seat-1
            part.arc([(base,-d+4),(base+1,-d+.45),(r-3.1,-d+.45),(r,-d+4.8),
                      (r,-d+12),(r-1,-d+13),(r-1,f-9),(r-3.1,f-5),(base,f-5)],
                     ['edge','iron','edge','steel','dark','iron' if i%3 else 'steel','edge','dark','dark'],
                     mid,angle,4)
        # Inboard service plates and a slim witness line.
        part.arc([(ri+1,f-5),(r-5,f-5),(r-5,f-2),(r-7,f-.5),(ri+2,f-.5),(ri+1,f-2)],
                 ['dark','iron','edge','steel','edge','dark'],a,tau/count-.018,4)
        if not pod:
            part.bolt(a,(ri+r-6)*.5,f-.5,1.8)
        if i in (1,5,7,11):
            part.arc([(r-1.4,-d+15),(r-.5,-d+15),(r-.5,-d+19),(r-1.4,-d+19)],
                     ['dark','light','dark','iron'],a,.24,3)
        # Small chips sit inside the raised lip's bevel.
        if not lock and i%3:
            part.arc([(outer-3,-d+1),(outer-1.8,-d+.8),(outer-1.4,-d+1.3),(outer-3,-d+1.4)],
                     ['edge','edge','edge','iron'],a+.138,.061,2)
    if not pod:
        for i in (0,6):
            a=i*pi
            part.arc([(r-11,-d+2),(r-8,-d),(r-5,-d),(r-2,-d+4),(r-2,-d+7),(r-11,-d+7)],
                     ['steel','light','edge','iron','iron','dark'],a+.212,.078,2)
    if upper:
        for i in (1,5,7,11):
            a=i*tau/12
            for shift in (-.044,.044):
                part.arc([(r-1.2,-7),(r-.2,-7),(r-.2,13),(r-1.2,13)],
                         ['dark','rubber','dark','black'],a+shift,.025,1)
        for a in (pi/2,3*pi/2):
            part.block((0,2,136.6),(37,18,4),'dark','steel',1.2,a)
            part.block((0,2,138.8),(24,6,1),'amber','brass',.48,a)
    if pod:
        for i in range(3):
            a=pi/2+i*tau/3
            part.block((0,-15,63.4),(14,9,1),'black','dark',.3,a)
            for x in (-4,0,4):
                part.block((x,-15,64),(2,6,.6),'brass','edge',.18,a)
        for i in (0,4,8):
            a=pi/2+i*tau/12+pi/3
            part.block((0,-6,68),(16,8,2),'dark','iron',.7,a)
            part.block((0,-6,69.2),(12,4,.75),'amber','brass',.35,a)

def _stator(part,upper):
    # Three fixed ribs carry the bearings, aft of the swept rotor volume.
    R=105 if upper else 51.6
    k=2 if upper else 1
    for i in range(3):
        a=pi/2+i*tau/3
        part.block((0,9*k,R*.56),(7*k,3*k,R*.92),'steel','edge',k,a)
    part.arc([(.1,4*k),(8*k,4*k),(8*k,8*k),(14*k,8*k),(14*k,10*k),(12*k,12*k),(3*k,12*k),(.1,11*k)],
             ['iron','brass','iron','dark','edge','iron','brass','dark'],sides=24)

def _latches(part,lower,mats):
    jaws=[]
    for i in range(3):
        a=pi/2+i*tau/3
        part.block((0,-25.9,91),(25,7,18),'dark','edge',2,a)
        part.block((0,-27.4,91),(18,4.2,10),'brass','light',1,a)
        for x in (-6,0,6):
            part.block((x,-29.7,91),(2.5,.5,5),'black','dark',.2,a)
        obj=_joint(lower,'R3.Lock%02d'%i)
        fingers=_Part()
        for x in (-5,0,5):
            fingers.block((x,-21.4,84.5),(4,7,19),'brass','edge',1,a)
        fingers.block((0,-21,92),(16,7,6),'dark','brass',1,a)
        fingers.put(obj,'R3.Comb%02d'%i,mats)
        jaws.append((obj,_xy(a,-10,0)))
    return jaws

def _guns(part,pod,mats):
    guns=[]
    for s in (-1,1):
        x=s*43
        # Both fixed rails and the travelling guide stay inside radius 70
        # when fully collapsed. Each stage bears on the preceding one.
        part.block((x,18,-39),(16,15,6),'dark','steel',1.2)
        for sign in (-1,1):
            part.block((x+sign*7.45,18,-3),(2.4,15,73),'iron','edge',.7)
        for t in (-36,28):
            part.block((x+s*7.45,10,t),(3,3,7),'dark','steel',.48)
        part.block((x,25,-32),(14,1.5,16),'dark','steel',.48)
        for t in (-36,-32,-28):
            part.block((x,25.8,t),(8,.4,1.5),'black','dark',.17)
        rail=_joint(pod,'R4.Carriage%+d'%s)
        tube=_joint(pod,'R4.Barrel%+d'%s)
        stage=_Part()
        for sign in (-1,1):
            stage.block((x+sign*5.33,18,3),(1.55,11.5,61),'steel','edge',.62)
        stage.block((x,23.35,3),(10.7,1.4,61),'iron','edge',.46)
        stage.block((x,24.1,6),(6,.5,52),'dark','iron',.20)
        stage.block((x,24.3,6),(2,.35,38),'amber','brass',.1)
        stage.put(rail,'R4.Sleeve%+d'%s,mats)
        gun=_Part()
        gun.block((x,18,12),(8.5,8.5,56),'dark','steel',1.2)
        gun.block((x,18,39),(13.2,13.5,9),'light','edge',1.5)
        gun.block((x,18,43.5),(9.7,9.7,.5),'iron','dark',.2)
        gun.block((x,18,43.9),(7.7,7.7,.52),'black','dark',.18)
        gun.block((x,13.6,14),(2,.6,29),'brass','iron',.2)
        gun.put(tube,'R4.Muzzle%+d'%s,mats)
        guns.extend([(rail,34),(tube,66)])
    return guns

def build(mats,upper_frame,lower_frame,pod_frame):
    bearings=[]
    for parent,tag,radius in [(upper_frame,'U',103.4),(lower_frame,'R1',0),(pod_frame,'R2',50.4)]:
        part=_Part()
        _cover(part,tag=='R2',tag=='U')
        if radius:
            _stator(part,tag=='U')
            bearing=_joint(parent,tag+'.Bearing')
            impeller=_Part()
            _fan(impeller,radius,tag=='R2')
            impeller.put(bearing,tag+'.Impeller',mats)
            bearings.append(bearing)
        if tag=='R1':
            jaws=_latches(part,parent,mats)
        if tag=='R2':
            guns=_guns(part,parent,mats)
        part.put(parent,tag+'.Housing',mats)

    def pose(spin,lock,extend):
        bearings[0].rotation_euler.y=spin
        bearings[1].rotation_euler.y=-spin
        for node,v in jaws:
            node.location=tuple(lock*x for x in v)
        for node,travel in guns:
            node.location.z=travel*extend

    pose(0,1,0)
    return pose
