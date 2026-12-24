"""01A fitting. Shells use metres in each articulated link's own frame."""
import json, math, subprocess
from pathlib import Path
import bpy, bmesh
from mathutils import Vector as V, Matrix
from math import sin, cos, pi
ROOT=Path(__file__).resolve().parents[4]

def link(name,parent=None):
    a=bpy.data.objects.new(name,None)
    bpy.context.collection.objects.link(a)
    a.empty_display_size=.032
    a.rotation_mode='QUATERNION'
    a.parent=parent
    return a

class Parts:
    def __init__(self):
        self.v=[];self.faces=[];self.tags=[]
    def row(self,points):
        n=len(self.v)
        self.v.extend(tuple(p) for p in points)
        return list(range(n,len(self.v)))
    def face(self,loop,key):
        self.faces.append(tuple(loop));self.tags.append(key)
    def solid(self,rows,key,edge=None):
        prev=None
        for pts in rows:
            row=self.row(pts)
            if prev is None:self.face(row[::-1],key)
            else:
                for i in range(len(row)):
                    self.face([prev[i-1],prev[i],row[i],row[i-1]],edge or key)
            prev=row
        self.face(prev,key)
    def barrel(self,a,b,sections,key,n=12):
        a,b=V(a),V(b)
        q=(b-a).to_track_quat('Z','Y')
        rows=[]
        for t,rx,ry in sections:
            middle=a.lerp(b,t)
            rows.append([middle+q@V((rx*cos(i*2*pi/n),ry*sin(i*2*pi/n),0)) for i in range(n)])
        self.solid(rows,key)
    def rod(self,a,b,r,key,n=10,k=.92):
        self.barrel(a,b,[(0,r*k,r*k),(.15,r,r),(.85,r,r),(1,r*k,r*k)],key,n)
    def ball(self,p,r,key):
        self.barrel((p[0],p[1],p[2]-r[2]),(p[0],p[1],p[2]+r[2]),
           [(.5-.5*cos(t),r[0]*sin(t),r[1]*sin(t)) for t in [.09,.48,.96,1.4,1.82,2.3,2.75,3.05]],key)
    def plate(self,p,normal,u,points,d,key,edge=None):
        normal=V(normal).normalized();u=V(u).normalized();v=normal.cross(u)
        self.solid([[V(p)+u*x+v*y+normal*h for x,y in points] for h in [-d,0]],key,edge)
    def box(self,p,d,key,r=.004):
        a,b,c=[x/2 for x in d];r=min(a*.55,b*.55,r)
        self.plate((p[0],p[1],p[2]+c),(0,0,1),(1,0,0),
                   [(-a+r,-b),(a-r,-b),(a,-b+r),(a,b-r),(a-r,b),(-a+r,b),(-a,b-r),(-a,-b+r)],c*2,key)
    def finish(self,parent,mat,bev=.0018):
        keys=list(dict.fromkeys(self.tags))
        mesh=bpy.data.meshes.new(parent.name+' • shell')
        mesh.from_pydata(self.v,[],self.faces)
        for k in keys:mesh.materials.append(mat[k])
        for face,k in zip(mesh.polygons,self.tags):face.material_index=keys.index(k)
        bm=bmesh.new();bm.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
        bm.to_mesh(mesh);bm.free()
        mesh.update()
        obj=bpy.data.objects.new(mesh.name,mesh);bpy.context.collection.objects.link(obj)
        obj.parent=parent
        if bev:
            mod=obj.modifiers.new('Rolled edges','BEVEL')
            mod.width=bev;mod.segments=2;mod.limit_method='ANGLE';mod.angle_limit=.50
            mod.harden_normals=True
            obj.modifiers.new('Plate normals','WEIGHTED_NORMAL').keep_sharp=True
        return obj

def badge():
    return json.loads(subprocess.check_output(['node','--input-type=module','-e',
        "import {humanCrest} from './src/presentation/human-crest.mjs';console.log(JSON.stringify(humanCrest.plates))"],cwd=ROOT))

def pauldron(parent,mat,side):
    # Local X points out, Z points down the shoulder, Y runs across the cap.
    a=Parts(); a.ball((.004,0,.003),(.086,.087,.091),'cloth')
    def arc(r,ystart,yend,key):
        rows=[]
        for z,w,off in [(-.081,.034,-.004),(-.063,.082,.016),(-.015,.103,.034),(.045,.098,.041),(.079,.085,.032)]:
            row=[]
            angles=[ystart+(yend-ystart)*i/10 for i in range(11)]
            for j in [0,1]:
                for angle in (angles if j==0 else angles[::-1]):
                    width=w-j*.007
                    row.append((off+(r-j*.009)*cos(angle),width*sin(angle),z+.013*(cos(angle)-1)))
            rows.append(row)
        a.solid(rows,key)
    arc(.064,-1.63,1.63,'rubber')
    arc(.070,-1.5,1.5,'iron')
    arc(.076,-1.40,1.40,'blue' if side>0 else 'steel')
    for y,z in [(-.073,.048),(.073,.048),(-.061,-.026),(.061,-.026)]:
        x=.039+.076*math.sqrt(1-(y/.098)**2)
        a.rod((x-.010,y,z),(x+.003,y,z),.005,'brass' if side>0 else 'iron',8)
    if side>0:
        # Map the six project castings, including the concave centre, onto the cap.
        for poly in badge():
            rows=[]
            for h in (0,.0045):
                row=[]
                for x,y in poly:
                    v=-x*.00274;z=.022-y*.00275
                    radial=.039+z*.043+.077*math.sqrt(1-(v/.100)**2)
                    row.append((radial+h,v,z))
                rows.append(row)
            a.solid(rows,'ivory','edge')
    else:
        a.plate((.119,0,.025),(1,0,0),(0,1,0),
                [(-.035,-.02),(.031,-.02),(.040,0),(.028,.029),(-.034,.029)],.021,'steel','iron')
    a.finish(parent,mat,.0011)

def sleeve(parent,mat,upper,length):
    a=Parts();L=length
    # Ribbed pressure suit, hidden whenever the articulated shells overlap.
    radius=.069 if upper else .058
    profile=[(0,.88),(.13,1.04),(.34,1.02),(.6,.94),(.8,.86),(1,.78)]
    a.barrel((0,0,0),(0,0,L),[(t,r*radius,r*radius*1.08) for t,r in profile],'cloth',16)
    for z in ([.205,.224,.243,.260,.276,.293] if upper else [.025,.043,.059,.231,.243]):
        r=radius*(1.02-.52*abs(z/L-.35))
        a.rod((0,0,z-.007),(0,0,z+.007),r+.003,'rubber',14,.91)
    def cuff(z,h,r,k):
        a.barrel((0,0,z),(0,0,z+h),[(0,r*.91,r*.92),(.13,r,r),( .90,r,r),(1,r*.94,r*.94)],k,12)
    if upper:
        cuff(.142,.035,.073,'rubber')
        a.plate((.076,0,.151),(1,0,0),(0,1,0),[(-.061,-.057),(.051,-.057),(.064,-.032),(.046,.057),(.021,.072),(-.035,.072),(-.057,.034)],.041,'steel','iron')
        a.plate((.079,0,.150),(1,0,0),(0,1,0),[(-.053,-.050),(.047,-.050),(.057,-.031),(.040,.046),(.014,.061),(-.032,.061),(-.048,.031)],.006,'ivory','edge')
        for y in [-.034,.030]:a.rod((.077,y,.121),(.081,y,.121),.004,'iron',8)
    else:
        a.ball((0,0,.008),(.066,.06,.062),'rubber')
        a.plate((.07,0,.012),(1,0,0),(0,1,0),[(-.048,-.045),(.016,-.065),(.053,-.041),(.052,.023),(.020,.055),(-.041,.04)],.041,'ivory','steel')
        cuff(.068,.035,.063,'iron');cuff(.206,.038,.054,'ivory')
        cuff(.239,.013,.051,'steel')
        a.solid([[(x*r,y*r,z) for x,y in [(.65,-.91),(1.02,-.69),(1.12,-.2),(1.12,.36),(.9,.8),(.50,.92),(.35,.77),(.35,-.71)]] for z,r in [(.053,.06),(.076,.067),(.186,.054),(.213,.049)]],'steel','iron')
        a.plate((.069,0,.13),(.994,0,.113),(0,1,0),[(-.034,-.058),(.034,-.058),(.028,.062),(-.020,.072),(-.034,.064)],.012,'steel','edge')
        for y in [-.022,.022]:
            for z in [.087,.175]:
                x=.070-(z-.13)*.114
                a.rod((x-.004,y,z),(x+.002,y,z),.0038,'iron',8)
    a.finish(parent,mat,.0023)

def glove(parent,mat,side):
    # Geometry relative to a wrist bracket. +X forward. left cupped under the prop.
    a=Parts()
    a.ball((0,0,0),(.045,.041,.039),'rubber')
    if side<0:
        a.ball((.043,-.001,.018),(.063,.030,.055),'cloth')
        a.plate((.050,-.037,.014),(0,-1,0),(1,0,0),[(-.043,-.028),(.020,-.039),(.044,-.017),(.044,.023),(.022,.042),(-.032,.035)],.013,'steel','edge')
        a.box((.045,-.043,.016),(.057,.012,.046),'iron',.006)
        for i in range(4):
            z=.05-i*.024; x=.094-.009*i
            points=[(.065,-.002,z),(x,.006,z),(x+.014,.031,z+.004),(x+.004,.058,z+.002)]
            if i==0:points=[(.068,-.002,.049),(.101,.002,.060),(.128,.015,.066),(.132,.036,.061)]
            for j,(a0,b) in enumerate(zip(points,points[1:])):
                a.rod(a0,b,.013 if j==0 else .011,'rubber',8)
                if j==0:a.ball(a0,(.015,.015,.014),'steel')
        a.rod((.018,.008,.018),(.039,.058,.035),.019,'cloth')
        a.rod((.039,.058,.035),(.079,.074,.026),.016,'rubber')
    else:
        a.ball((.061,-.045,.028),(.058,.058,.028),'rubber')
        a.rod((.020,.004,.019),(.095,.001,.055),.019,'cloth')
        a.rod((.095,.001,.055),(.120,-.009,.076),.014,'rubber')
        for i in range(4):
            x=.119-.024*i
            h=.096-.007*i
            points=[(x,-.045,.016),(x,-.084,.030),(x,-.095,h-.022),(x-.004,-.086,h)]
            for j,(p,q) in enumerate(zip(points,points[1:])):
                a.rod(p,q,.014 if j==0 else .012,'cloth',8)
                if j==1:a.rod((x,-.095,.029),(x,-.103,h-.023),.011,'steel',8)
        a.box((.07,-.038,.004),(.075,.071,.019),'steel',.010)
    obj=a.finish(parent,mat,.0014)
    if side<0:return
    # Finger extension in the glove's palm frame, before the wrist turns over.
    obj.shape_key_add(name='Under fore-end')
    key=obj.shape_key_add(name='Palm on ground')
    for v in key.data:
        x,y,z=v.co
        if y<-.061:
            v.co=(x,y-max(0,z-.026)*.97, .032+(y+.095)*.59+max(0,z-.05)*.12)
        elif x>.078 and z>.032:
            v.co=(x,-.014+.48*y,.025+.14*z)
        else:v.co.z*=.76
    return key

def mantle(parent,mat):
    # A soft relief over the back, with a free hem. Three parts of the hem move together.
    a=Parts()
    # Top seam fits under the blue clasp. The loose lower hem angles to the left.
    rows=[]
    hems=[-.07,-.115,-.168,-.145,-.212,-.236,-.207,-.310,-.291,-.344,-.319,-.295,-.304,-.244,-.201,-.214,-.128]
    for t in [0,.05,.14,.22,.34,.46,.61,.79,.93,.97,1]:
        points=[]
        for i,last in enumerate(hems):
            u=i/(len(hems)-1)
            y=(-.096+u*.243)*(1-t)+(-.142+.356*u)*t
            z=.014*(1-t)+t*last
            back=-.116-.020*min(1,t*4)+.014*t
            x=back+1.39*y*y-.007*sin(39*y+10*t)*t-.006*sin(95*y-2*t)
            x-=.023*max(0,(y-.148)/.063)
            if t==0:x+=.013
            points.append((x,y,z))
        rows.append(a.row(points))
    for j,(lo,hi) in enumerate(zip(rows,rows[1:])):
        for i in range(len(lo)-1):
            a.face([lo[i],hi[i],hi[i+1],lo[i+1]],'cloth' if j==9 else 'weave')
    # Soft collar from the yoke to the chest clasp down the left clavicle.
    rows=[]
    for x,z,w in [(-.108,.008,.08),(-.078,.042,.112),(-.025,.063,.130),(.038,.06,.13),(.091,.018,.126),(.115,-.026,.116),(.144,-.078,.091),(.133,-.151,.022)]:
        pts=[]
        for i in range(8):
            u=i/7
            pts.append((x-.036*u*max(0,x/.12),.074+u*w-.051*max(0,-z/.14),z-.023*u+.005*sin(12*u)))
        rows.append(a.row(pts))
    for lo,hi in zip(rows,rows[1:]):
        for i in range(len(lo)-1):a.face([lo[i],hi[i],hi[i+1],lo[i+1]],'weave')
    # Front apron under the cap and a separate, flexible rib flap.
    rows=[]
    for t in (0,.12,.27,.48,.7,.86,.95,1):
        row=[]
        for u in range(13):
            h=u/12
            z=.038*(1-t)-(.122+.117*h+(.018 if u in [3,7,10] else 0))*t
            y=.049+.164*h+t*.046
            x=.105-.035*h+.025*sin(pi*t)-.025*t+.009*sin(h*15+t*3)
            if h<.4:x+=.026*h*2
            if h>.8:x-=(h-.8)*.12
            row.append((x,y,z))
        rows.append(a.row(row))
    for j,(lo,hi) in enumerate(zip(rows,rows[1:])):
        for i in range(len(lo)-1):
            a.face([lo[i],hi[i],hi[i+1],lo[i+1]],'cloth' if j==6 else 'weave')
    obj=a.finish(parent,mat,0)
    solid=obj.modifiers.new('Cloth binding','SOLIDIFY');solid.thickness=.006
    return obj
