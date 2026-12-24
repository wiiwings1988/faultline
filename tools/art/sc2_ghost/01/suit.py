"""Ghost 01A. Rigid helmet and cropped cuirass for the offline fitting.

All design sections are in millimetres. X faces forward, Y is the wearer's
left, Z is up. The two sockets move independently. Geometry is generated in
the sockets' own coordinates so that both attachments retain their pivots.
"""
from math import cos, sin, pi
import bpy
import bmesh
from mathutils import Vector


class Shell:
    """Batch the exposed casting, its gasket, and its fittings by attachment."""
    def __init__(self):
        self.points, self.faces, self.tags = [], [], []

    def loop(self, points):
        indices = []
        for point in points:
            indices.append(len(self.points))
            self.points.append(tuple(v * .001 for v in point))
        return indices

    def face(self, indices, color):
        self.faces.append(tuple(indices))
        self.tags.append(color)

    def bridge(self, lo, hi, color):
        for i in range(len(lo)):
            j = (i + 1) % len(lo)
            self.face((lo[i], lo[j], hi[j], hi[i]), color)

    def skin(self, sections, colors, bottom=None, top=None):
        rows = [self.loop(section) for section in sections]
        self.face(reversed(rows[0]), bottom or colors[0])
        for r, (a, b) in enumerate(zip(rows, rows[1:])):
            self.bridge(a, b, colors[r])
        self.face(rows[-1], top or colors[-1])

    def plate(self, outline, offset, color, bevel=1.35, rim='steel'):
        # A shallow cast wall and a separate highlight strip. Preserve the
        # actual outline at notches; it doubles as the shadow line.
        p = list(map(Vector, outline))
        axis = Vector(offset)
        c = sum(p, Vector((0, 0, 0))) / len(p)
        depth = min(bevel, .48 * axis.length)
        base = [v + axis - axis.normalized() * depth for v in p]
        lip = [v + axis + (c-v).normalized()*min((c-v).length*.25, bevel) for v in p]
        self.skin([p, base, lip], ['iron' if color != 'black' else 'black', rim],
                  bottom='rubber', top=color)

    def pin(self, center, axis, radius=2.65):
        # Low relief fastener with dark pocket, worn rim and inset face.
        c, n = Vector(center), Vector(axis).normalized()
        u = n.orthogonal().normalized()
        v = n.cross(u)
        rim = [u*cos(i*pi/3)+v*sin(i*pi/3) for i in range(6)]
        rings = [[c + n*dz + d*radius*scale for d in rim]
                 for dz,scale in ((-1,1),(.35,1),(.65,.64))]
        self.skin(rings,['iron','black'],top='brass')

    def link(self, name, parent, mat):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.points, [], self.faces)
        slots = list(dict.fromkeys(self.tags))
        for key in slots:
            mesh.materials.append(mat[key])
        for face, tag in zip(mesh.polygons, self.tags):
            face.material_index = slots.index(tag)
        bm = bmesh.new()
        bm.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        bm.to_mesh(mesh)
        bm.free()
        mesh.update()
        obj = bpy.data.objects.new(name, mesh)
        (parent.users_collection[0] if parent.users_collection else
         bpy.context.collection).objects.link(obj)
        obj.parent = parent
        return obj


def loop_z(z, front, rear, half, box=.78, count=16):
    """Oval torso / skull profiles, with flattened front and lateral facets."""
    def p(x):
        return (1 if x >= 0 else -1) * abs(x)**box
    return [((front+rear)*.5 + (front-rear)*.5*p(cos(i*2*pi/count)),
             half*p(sin(i*2*pi/count)), z) for i in range(count)]


def crown(h):
    # Running from occiput to peak. The inboard step above each temple keeps
    # the ivory silhouette recognisable from both the front and rear.
    rows = [
        (-101,58,38,12,5), (-88,78,43,11,5), (-61,99,47,10,6),
        (-32,111,48,10,5), (2,115,48,9,5), (36,109,51,10,6),
        (68,93,54,12,7), (82,82,55,11,6), (89,76,50,9,6),
        (94,71,59,10,7), (111,55,69,10,7), (123,41,70,8,7),
        (135,24,68,5,6),
    ]
    # Offset the lower surface near the back, so that the lip lies inside
    # the skull and never floats in front of the dark brow.
    profiles = []
    for x,z,w,fall,thick in rows:
        profile = [(x,0,z),(x-1,w*.71,z-fall*.38),
                   (x-3,w-3,z-fall+1),(x-4,w,z-fall-1),
                   (x-6,w-1,z-fall-thick), (x-10,0,z-thick-9)]
        profiles.append(profile+[(px,-py,pz) for px,py,pz in profile[-2:0:-1]])
    bands = [h.loop(row) for row in profiles]
    h.face(reversed(bands[0]),'steel')
    for a,b in zip(bands,bands[1:]):
        for i,slot in enumerate(('ivory','ivory','edge','steel','iron',
                                 'iron','steel','edge','ivory','ivory')):
            k=(i+1)%len(a)
            h.face((a[i],a[k],b[k],b[i]),slot)
    h.face(bands[-1],'steel')
    for sign in (-1,1):
        # A continuous dark crown liner closes the space between the earlobe
        # shields and the swept peak, particularly visible in the top view.
        liner = [(-105,57,36,62),(-74,85,46,82),(-38,101,55,90),
                 (0,104,57,91),(41,97,55,86),(72,77,54,77),
                 (94,57,56,69),(113,38,54,61),(121,30,47,51)]
        sections = []
        for x,z,w,y in liner:
            sections.append([(x,0,z),(x,sign*w,z-8),
                             (x,sign*y,max(21,z*.64)),(x,sign*y,max(19,z*.37)),
                             (x,sign*w*.85,18),(x,0,17)])
        h.skin(sections,['iron']*(len(liner)-1))
        # Lateral brow support and the shingled shell underneath the crown.
        def side(coords, base, thick, color, lip='steel', bevel=1.4):
            points = [(x,sign*(base(x,z) if callable(base) else base),z) for x,z in coords]
            h.plate(points,(0,sign*thick,0),color,bevel,lip)
        def temple(x,z):
            return 93 - max(0,z-43)*.48 - max(0,abs(x)-48)*.43
        side([(-96,37),(-73,64),(-48,82),(-9,87),(28,84),(61,68),
              (80,49),(73,32),(32,30),(10,42),(-66,40)], temple, 6, 'steel','edge')
        side([(-105,31),(-70,39),(3,40),(26,29),(18,11),(-15,8),
              (-46,-6),(-91,-3),(-107,8)], temple, 7.5, 'iron')
        side([(-78,40),(-71,49),(17,48),(53,34),(67,32),(68,21),
              (40,23),(10,35),(-70,36)],temple,9,'steel','edge',1)
        side([(51,39),(59,57),(74,67),(91,55),(112,34),(107,22),
              (63,24)],lambda x,z:81-max(0,x-61)*.35,6,'ivory','edge')
        # Parting line between the rear cap and the temple wrap.
        side([(-35,38),(-33,80),(-30,80),(-32,38)],temple,7,'iron','iron',.4)
        h.pin((89,sign*77.4,48),(0,sign,0),2.0)


def faceguard(h):
    # The visor band turns the corner at the cheeks; bottom edge rises at
    # the nose. Front optic is recessed behind a thicker graphite gasket.
    # profile samples = x, y, upper z, lower z
    brow = [(113,0,14,-8), (112,15,14,-9), (109,36,15,-18),
            (103,53,16,-17), (93,66,18,-11), (78,76,20,-5),
            (60,81,20,-1)]
    band = [(x,-y,t,b) for x,y,t,b in reversed(brow[1:])] + brow
    def ribbon(lo, hi, relief, color, trim):
        top,bot = [],[]
        for x,y,t,b in band:
            top.append((x+relief,y,b+(t-b)*hi))
            bot.append((x+relief,y,b+(t-b)*lo))
        sections = []
        for a,b in zip(bot,top):
            sections.append([(a[0]-6,a[1],a[2]),a,b,(b[0]-6,b[1],b[2])])
        rows=[h.loop(r) for r in sections]
        h.face(reversed(rows[0]),trim)
        for a,b in zip(rows,rows[1:]):
            for i in range(4):
                k=(i+1)%4
                h.face((a[i],a[k],b[k],b[i]),color if i==1 else trim)
        h.face(rows[-1], trim)
    ribbon(-.18,1.23, -1, 'black','black')
    ribbon(.01,.98, .5, 'amber','brass')
    ribbon(1.01,1.22, 4,'rubber','iron')
    ribbon(-.20,-.03, 2,'iron','steel')
    # Angular reinforced jaw and narrow breaks beneath either cheek.
    for s in (-1,1):
        # Both jaw cheeks meet on a raised, faceted central keel.
        lines=[
            [(110,0,-13),(109,17,-17),(105,34,-24),(101,48,-23),
             (92,64,-18),(77,75,-10)],
            [(117,0,-22),(113,22,-30),(107,42,-31),(95,64,-21),
             (82,74,-22),(67,78,-25)],
            [(113,0,-49),(112,19,-53),(105,32,-62),(98,42,-62),
             (89,57,-52),(71,73,-48)],
            [(99,0,-106),(97,14,-100),(94,24,-91),(85,38,-87),
             (76,50,-77),(55,65,-67)],
            [(90,0,-125),(87,13,-124),(81,22,-120),(68,35,-109),
             (49,47,-97),(36,59,-81)]]
        a=[h.loop([(x,s*y,z) for x,y,z in row]) for row in lines]
        b=[h.loop([(x-12,s*.85*y,z+2) for x,y,z in row]) for row in lines]
        for j in range(len(a)-1):
            for i in range(5):
                color = ('edge' if j==0 and i==0 else 'iron'
                         if j==3 or i==4 else 'steel')
                h.face((a[j][i],a[j][i+1],a[j+1][i+1],a[j+1][i]),color)
                h.face((b[j][i],b[j+1][i],b[j+1][i+1],b[j][i+1]),'rubber')
            for i in (0,-1):
                h.face((a[j][i],a[j+1][i],b[j+1][i],b[j][i]),'iron')
        for j in (0,-1):
            for i in range(5):
                h.face((a[j][i],a[j][i+1],b[j][i+1],b[j][i]),'iron')
        h.plate([(108,s*42,-31),(94,s*61,-20),(83,s*70,-25),
                 (69,s*70,-64),(89,s*43,-83),(98,s*36,-82)],
                (2,s*3,0),'iron',1.7,'steel')
        h.plate([(71,s*68,-56),(93,s*46,-72),(92,s*40,-83),
                 (84,s*43,-89),(61,s*65,-69)],(1,s*3,-1),'steel',1,'edge')
        # Hinge surround steps outward over the rubber ear gasket.
        def plate(coords, y, t, m, edge='steel', lean=0):
            h.plate([(px, s*(y-lean*max(0,px-20)), pz) for px,pz in coords],
                    (0,s*t,0),m,1.5,edge)
        plate([(-59,25),(14,16),(38,0),(53,-47),(32,-65),(-30,-55),
               (-62,-15)],82,15,'rubber')
        plate([(-39,27),(17,18),(36,7),(46,-30),(37,-42),(20,-23),
               (7,6),(-43,13)],92,9,'steel','edge',.12)
        plate([(12,-12),(49,-20),(69,-41),(72,-65),(63,-74),(40,-65),
               (20,-38)],78,15,'iron','steel',.36)
        plate([(-17,-23),(20,-15),(52,-27),(60,-41),(51,-54),(24,-50),
               (17,-55),(-15,-55),(-29,-39)],92,13,'steel','edge',.22)
        h.pin((-9,s*105.2,-41),(0,s,0),4)
        h.pin((42,s*100.4,-36),(0,s,0),2)
        plate([(-94,13),(-51,12),(-46,5),(-46,-20),(-55,-27),
               (-99,-23),(-106,-17),(-105,5)],78,22,'iron','steel')
        plate([(-89,9),(-55,8),(-53,-17),(-95,-19)],99.5,5,'steel')
        plate([(-54,5),(-28,2),(-25,-24),(-49,-24)],94,8,'steel')
        plate([(-47,-3),(-42,-4),(-40,-21),(-45,-21)],101,2,'iron','iron')
        plate([(-49,-32),(19,-52),(33,-62),(63,-64),(59,-77),
               (33,-80),(-31,-56)],63,14,'iron','steel',.25)


def helmet(h):
    # Inner suit entirely closes the openings between individual armoured parts.
    rows = [(-118,87,49,20),(-95,96,-22,49),(-72,93,-81,69),
            (-48,94,-106,80),(-25,101,-116,88),(0,103,-120,92),
            (22,111,-116,95),(47,103,-101,90),(68,85,-82,79),
            (87,63,-67,65),(98,42,-51,47),(104,20,-27,30)]
    h.skin([loop_z(*p) for p in rows],
           ['iron','rubber','iron','rubber','rubber','iron',
            'iron','steel','iron','iron','steel'])
    crown(h)
    faceguard(h)
    # Stacked latch on the back of the headset.
    for z,depth,wide,material in ((-25,119,74,'iron'),(-2,123,65,'steel'),(29,114,64,'iron')):
        h.plate([(-depth+13*(y/wide)**2,y,z+dz) for y,dz in
                 ((-wide,-7),(-wide+6,-14),(wide-6,-14),(wide,-7),
                  (wide,9),(wide-5,13),(-wide+5,13),(-wide,8))],
                (-6,0,0),material,1.5,'steel')


def torso(h):
    # Ring samples: vertical station, forward, aft, lateral extremum.
    # Shoulder sockets stay clear of the rifle pad at Y=-155 and X=90.
    sections = [
        (-460,73,-89,142),(-443,78,-93,146),(-389,78,-88,139),
        (-373,81,-91,139),(-366,77,-90,136),(-346,83,-92,137),
        (-330,82,-94,139),(-322,85,-95,141),(-308,80,-94,139),
        (-280,88,-96,141),(-255,92,-99,146),(-244,96,-102,149),
        (-229,93,-101,153),(-206,101,-102,158),(-187,106,-103,164),
        (-155,112,-105,171),(-121,114,-109,176),(-70,114,-111,177),
        (-28,105,-106,171),(3,92,-101,158),(25,89,-91,132),
        (43,77,-84,103),(57,59,-65,81)]
    h.skin([loop_z(*r,box=.71,count=20) for r in sections],
           ['iron','rubber','cloth','rubber','cloth','cloth','cloth','rubber',
            'cloth','cloth','cloth','cloth','cloth','rubber','cloth','cloth',
            'cloth','cloth','cloth','cloth','rubber','cloth'])
    # Tapered dark side panels are recessed between lower ribs and belt.
    for s in (-1,1):
        for z,width in ((-207,154),(-253,146),(-299,138),(-345,134)):
            h.plate([(-67,s*(width-11),z+14),(-44,s*width,z+25),
                     (48,s*width,z+7),(64,s*(width-14),z-25),
                     (16,s*(width-3),z-17),(-43,s*(width-4),z-7)],
                    (0,5*s,0),'rubber',1,'cloth')
    # Chest plates follow the cage and do not bridge the centre seam.
    def surface(y,z):
        return 126 - .00165*y*y - .15*max(0,-147-z) - .41*max(0,z+62)
    # Continuous inner vest under the floating hard plates. They lift away
    # from the torso near the waist, where the soft suit is much narrower.
    vest=[]
    for z,width in [(-404,55),(-328,68),(-272,98),(-223,135),
                    (-156,136),(-109,148),(-61,127),(-23,110),(6,84)]:
        strips=[(surface(width*i/4,z)-7,width*i/4,z) for i in range(-4,5)]
        vest.append(strips+[(28,width*.9,z),(28,-width*.9,z)])
    h.skin(vest,['rubber']*(len(vest)-1))
    def breast(points, slot, sign=1, bolts=(), t=10, lip='steel'):
        verts=[(surface(y,z)-t*.4,sign*y,z) for y,z in points]
        h.plate(verts,(t,0,0),slot,2.3,lip)
        for y,z in bolts:
            h.pin((surface(y,z)+t*.6,sign*y,z),
                  (1,.0033*sign*y,max(0,z+62)*.005),3.3)
    for s in (-1,1):
        # Armpit gap under the indented outer corner of the pectoral.
        breast([(13,-59),(68,-56),(87,-41),(124,-47),(144,-110),
                (102,-145),(71,-106),(8,-102)],
               'ivory' if s<0 else 'steel',s,
               ((115,-54),(134,-106),(103,-133),(18,-94)),12,'edge')
        breast([(8,-110),(69,-112),(92,-145),(73,-177),(10,-172)],
               'iron',s,((20,-121),(70,-166)),10)
        breast([(87,-165),(139,-188),(135,-216),(79,-194),(75,-185)],
               'steel',s,((94,-177),),9)
        breast([(136,-223),(130,-243),(89,-258),(70,-276),(47,-275),
                (53,-241),(79,-206)],
               'iron',s,((125,-231),(70,-262)),9)
        # Over-the-shoulder harness. The mount is not part of the neck.
        rail = [(97,-42,119),(93,-20,119),(80,2,119),
                (46,27,121),(20,37,122),(-39,32,124),
                (-68,18,130),(-87,-6,132),(-97,-44,133)]
        bands=[]
        for i,(x,z,y) in enumerate(rail):
            p=rail[max(0,i-1)]
            q=rail[min(len(rail)-1,i+1)]
            n=Vector((q[1]-p[1],0,p[0]-q[0])).normalized()
            mid=Vector((x,s*y,z))
            bands.append([mid+n*height+Vector((0,s*w,0)) for w,height in
                          ((-14,-8),(-14,5),(-11,8),(11,8),(14,5),(14,-8))])
        h.skin(bands,['rubber']*(len(rail)-1))
        h.pin((103,112*s,-10),(.92,s*.16,.45),9)
        # Edge binding on the lateral rib rails.
        for dx in (-52,51):
            path=[]
            for z,xx,yy in [(-352,dx*.74,130),(-275,dx*.8,135),
                            (-206,dx,146),(-124,dx,166),(-81,dx,164)]:
                path.append([(xx+x,s*(yy+y),z) for x,y in
                             ((-5,-6),(-5,2),(5,2),(5,-6))])
            h.skin(path,['rubber']*4)

    # Joints between the abdominal scales sit behind the chest's central split.
    for z1,z2,top,bottom in ((-182,-230,70,56),(-235,-291,54,39),
                             (-296,-342,61,47),(-347,-388,52,36)):
        breast([(-top+4,z1),(top-4,z1),(top,z1-5),(bottom,z2+6),
                (bottom-4,z2),(-bottom+4,z2),(-bottom,z2+6),(-top,z1-5)],
               'steel' if z1>-236 else 'iron',
               bolts=((-top+10,z1-8),(top-10,z1-8),(-bottom+8,z2+8),
                      (bottom-8,z2+8)),t=10)
    # Steel mantle clasp and backed mounting flange.
    for x,t,w,z,m in ((101,12,99,17,'iron'),(111,12,90,13,'steel')):
        h.plate([(x,y,-24+v) for y,v in ((-w+7,z),(w-7,z),(w,z-7),(w,-z+7),
                 (w-7,-z),(-w+7,-z),(-w,-z+7),(-w,z-7))],(t,0,0),m,
                2,'edge' if m=='steel' else 'iron')
    for s in (-1,1):
        h.pin((123,s*72,-24),(1,0,0),6)

    # Rear shoulder bridge is the only team colour on the body proper.
    for s in (-1,1):
        for z,x,w,ht in ((-72,-101,126,65),(-182,-96,105,53),(-280,-90,97,45)):
            def back(y,dz):
                return (x+.0017*y*y,s*y,z+dz)
            h.plate([back(y,dz) for y,dz in
                     ((6,ht),(w*.78,ht*.76),(w,ht*.27),(w*.84,-ht*.53),
                      (w*.45,-ht),(8,-ht*.85))],(-16,0,0),'iron',2.5,'steel')
        h.plate([(-98,s*26,-53),(-70,s*123,-60),(-63,s*135,-8),
                 (-69,s*102,18),(-99,s*24,31)],(-16,0,3),'iron')
    # Saddle projects outward, turning down slightly at each end.
    saddle = []
    for y in (-108,-96,-65,-58,0,58,65,96,108):
        x = -123+.00171*y*y
        top = 40-max(0,abs(y)-96)
        low = 1 if abs(y)<61 else -4
        if abs(y)>96:
            low += abs(y)-96
        saddle.append(h.loop([(x,y,low+3),(x,y,top-3),(x+3,y,top),
                              (x+9,y,top),(x+13,y,top-3),(x+49,y,top-10),
                              (x+47,y,low-8),(x+9,y,low),(x+3,y,low)]))
    h.face(reversed(saddle[0]),'iron')
    for a,b in zip(saddle,saddle[1:]):
        for i,col in enumerate(('blue','steel','blue','iron','iron','iron',
                                'iron','iron','steel')):
            j=(i+1)%len(a)
            h.face((a[i],a[j],b[j],b[i]),col)
    h.face(saddle[-1],'iron')
    for s in (-1,1):
        h.pin((-123+.00171*91*91,91*s,17),(-1,.31*s,0),3.6)
    # Wide work belt with a closed dark bottom on the fitting cut.
    h.skin([loop_z(z,x,-x-10,y,box=.70,count=24) for z,x,y in
            [(-460,84,149),(-456,88,152),(-403,88,152),(-398,84,148)]],
           ['steel','rubber','iron'],bottom='iron',top='rubber')
    for s in (-1,1):
        for ya,yb in ((40,76),(82,107),(112,134)):
            def belt_x(y):
                return 93*(1-(y/155)**2.85)**.35
            h.plate([(belt_x(y)-9,s*y,z) for y,z in
                     ((ya,-456),(yb,-456),(yb,-403),(ya,-403))],
                    (13,s*4,0),'iron',2,'steel')
    for x,t,w,d,slot in ((86,14,45,30,'steel'),(99,5,36,23,'iron'),
                         (103,3,24,23,'steel')):
        h.plate([(x,y,-429+z) for y,z in
                 ((-w+3,-d),(w-3,-d),(w,-d+3),(w,d-3),(w-3,d),
                  (-w+3,d),(-w,d-3),(-w,-d+3))],(t,0,0),slot,1.8)
    for s in (-1,1):
        h.pin((106,18*s,-444),(1,0,0),2.5)


def build(chest, head, mat):
    shell = Shell()
    helmet(shell)
    shell.link('01A / Survey visor and segmented helm',head,mat)
    vest = Shell()
    torso(vest)
    vest.link('01A / Cuirass and mantle anchors',chest,mat)
