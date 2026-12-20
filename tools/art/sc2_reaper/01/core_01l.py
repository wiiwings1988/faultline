"""01L / three rigid shells for the original falcon scout.

Blender X is the wearer's right. Y points forward. Parent origins are waist,
neck bearing and pelvic joint. Lengths use thousandths of standing height.
"""
from right_arm_01k import Batch, V, X, Y, Z, rect

SIDES=(-1,1)


def plate(b, corners, normal, paint, thick=4, lip=1, rim=False):
    """An inset rim along the perimeter of a sloped armor panel."""
    p=[V(x) for x in corners]
    n=V(normal).normalized()
    vec=sum((a.cross(c) for a,c in zip(p,p[1:]+p[:1])),V((0,0,0)))
    if vec.dot(n)<0:p.reverse()
    layers=[[q-n*thick for q in p]]
    if lip:
        mid=sum(p,V((0,0,0)))/len(p)
        layers.extend([[q-n*lip for q in p],
                       [q+(mid-q).normalized()*lip for q in p]])
    else:layers.append(p)
    b.shell(layers,paint,(1,) if rim else ())


def stud(b,p,n,r=2):
    # Six sides keep the smallest recessed bolt heads cheap at squad distance.
    n=V(n).normalized()
    b.can(p,n,r*1.25,1,'black',n=6)
    b.can(V(p)+n*.70,n,r,.85,'brass',n=6)


def helmet(b):
    # Seal and inner mask. The slope under the brow leaves the lens exposed.
    b.loft([(3,0,5,70,82,21),(18,0,6,92,94,23),(44,0,0,104,120,24),
            (76,0,-1,112,120,24),(103,0,-6,108,113,28),
            (124,0,-9,86,100,26)],'rubber')
    # Swept dome, a lower rear skirt and raised temple lines above both ears.
    # Each row goes from front centre over the right temple to rear centre.
    half=[(0,1),( .30,.965),(.66,.785),(.896,.485),(.994,.15),
          (.985,-.31),(.80,-.685),(.465,-.933),(0,-1)]
    rim=[76,78,87,96,100,99,91,85,84]
    def section(i,k):
        x,y=half[i]
        return [(x*61,y*76+2,rim[i]-3),
                (x*62,y*76+3,rim[i]+2),
                (x*58,y*65-1,114+4*x),
                (x*46,y*49-4,136+2*x),
                (x*28,y*28-6,148),
                (x*14,y*12-7,151)][k]
    def full(k):
        return [section(i,k) for i in range(8,-1,-1)]+[
            (-x,y,z)for x,y,z in (section(i,k)for i in range(1,8))]
    b.shell([full(i)for i in range(6)],'dark')
    # Three continuous pressings per side; no horizontal checker seams.
    # Keep the hard bevel at the brow and a narrow rolled lip at each join.
    for s in SIDES:
        for left,right,paint in [(0,2,'steel'),(2,5,'iron'),(5,8,'steel')]:
            cols=[]
            for i in range(left,right+1):
                col=[]
                for k in range(1,6):
                    v=V(section(i,k))
                    if i in (left,right) and i not in (0,8):
                        tangent=V(section(i+1 if i==left else i-1,k))-v
                        v+=tangent.normalized()*.82
                    n=(v-V((0,-3,85))).normalized()
                    col.append((V((v.x*s,v.y,v.z)),V((n.x*s,n.y,n.z))))
                cols.append(col)
            start=len(b.vertices)
            for col in cols:
                b.vertices.extend([p+n*2.5 for p,n in col])
            for i in range(right-left):
                for k in range(4):
                    m=start+i*5+k
                    ids=[m,m+1,m+6,m+5]
                    b.face(ids if s>0 else ids[::-1],paint)
            lip_ids=list(range(5))+[5*j+4 for j in range(1,len(cols))]+list(range(len(cols)*5-2,len(cols)*5-6,-1))+[5*j for j in range(len(cols)-2,0,-1)]
            for i,j in zip(lip_ids,lip_ids[1:]+lip_ids[:1]):
                vi,ni=cols[i//5][i%5];vj,nj=cols[j//5][j%5]
                q=len(b.vertices)
                b.vertices.extend((vi-.45*ni,vj-.45*nj))
                ids=[start+j,start+i,q,q+1]
                b.face(ids if s>0 else ids[::-1],'edge' if i%5==0 and j%5==0 else 'dark')
        def layer(points,paint,normal=(.45,1,0),d=3,lip=1,trim=False):
            plate(b,[(s*x,y,z) for x,y,z in points],(s*normal[0],*normal[1:]),paint,d,lip,trim)
        # Dark tapered eye well, narrow amber face and hot centre strip.
        layer([(0,77,72),(23,73,80),(47,50,92),(53,37,82),
               (44,51,61),(16,73,48),(0,77,50)],'black',d=19,lip=1.3)
        # Short planar facets keep the dark visor backing out of the lens.
        for x0,y0,z0,x1,y1,z1 in [(0,82,60,14,80,61),(14,80,61,43,61,76)]:
            layer([(x0,y0,z0+7),(x1,y1,z1+7),(x1,y1,z1-6),(x0,y0,z0-6)],
                  'orange',d=5,lip=.1)
            layer([(x0,y0+1.2,z0+4),(x1,y1+1.2,z1+4),(x1,y1+1.2,z1-3),(x0,y0+1.2,z0-3)],
                  'amber',d=1,lip=0)
        layer([(0,83,76),(17,81,78),(42,66,87),(55,40,98),
               (52,42,91),(42,65,81),(18,80,72),(0,83,70)],'steel',
              normal=(.2,1,.1),d=8,lip=.9,trim=True)
        # Forward chin has a recessed vertical intake and a plated cheek on each side.
        layer([(0,79,50),(14,77,50),(27,65,46),(42,53,54),
               (33,52,17),(15,68,3),(0,75,1)],'dark',d=23,lip=1)
        layer([(5,81,47),(13,79,52),(25,72,43),(22,71,12),(6,77,2)],
              'steel',normal=(.37,1,-.2),d=8,lip=1.55,trim=True)
        layer([(26,71,42),(44,54,57),(48,44,54),(42,42,25),
               (23,70,10)],'iron',normal=(.75,.7,-.11),d=6,lip=1.65,trim=True)
        layer([(42,54,62),(57,23,55),(52,17,28),(39,46,24)],'steel',
              normal=(1,.4,0),d=5,lip=1.4,trim=True)
        for j in range(3):
            layer([(45+j*1.8,50-j*4,53-j),(46.2+j*1.8,48-j*4,52-j),
                   (45+j*1.8,46-j*4,37-j),(43.8+j*1.8,48-j*4,38-j)],
                  'black',normal=(1,.4,0),d=2,lip=0)
        # Ear bearing and split rear shell.
        layer([(54,8,103),(49,-32,99),(39,-52,89),(34,-54,47),
               (48,-33,36),(54,-7,39)],'iron',normal=(1,-.34,0),d=9,lip=2,trim=True)
        for x,r,t,m in [(51,31,12,'black'),(58,29,7,'iron'),(62,25,5,'edge'),
                        (64,21,5,'dark'),(67,16,4,'brass'),(69,6,2,'black')]:
            b.can((s*x,0,72),s*X,r,t,m,1 if t>2 else 0,14)
        stud(b,(s*13,78,44),(s*.22,1,-.1),1.45)
        stud(b,(s*30,72,91),(s*.41,.78,.41),1.7)
    b.panel((0,78.7,25),Y,rect(10,42,2),3,'black',.65)
    for z in range(11,44,6):b.block((0,80.5,z),(7.6,1.8,2.1),'dark',.28)
    b.panel((0,-59,68),-Y,rect(77,49,11),14,'iron',2,True)
    b.panel((0,-65,72),-Y,rect(56,19,4),7,'dark',1)
    b.panel((0,-69,72),-Y,rect(33,5,1),2,'amber',.4)
    b.panel((0,-62,96),-Y,rect(39,23,4),12,'steel',1.7)
    b.block((0,-7,151.6),(29,25,4.8),'iron',1.5,True)
    # Narrow steel crown spine follows the helmet curvature.
    for z0,y0,w0,z1,y1,w1 in [(81,82,2,114,68,11),(114,68,11,139,46,14),(139,46,14,151,23,14),(151,23,14,154,4,13)]:
        plate(b,[(-w0,y0,z0),(w0,y0,z0),(w1,y1,z1),(-w1,y1,z1)],
              (0,z1-z0,y0-y1),'light',4,.75,True)


def torso(b):
    # Split at the belt line so the waist can lean and turn independently.
    b.loft([(-29,0,-1,126,97,26),(14,0,-2,144,116,28),
            (84,0,0,150,125,29),(149,0,-3,190,142,37),
            (218,0,-1,227,161,41),(253,0,-2,205,140,37),
            (286,0,-2,131,118,31)],'rubber')
    # Flexible under-ribs, floating abdominal plates and lateral rails.
    for i in range(5):
        w=147+i*6
        z=19+24*i
        b.loft([(z,0,-2,w,122+4*i,27),(z+6,0,-2,w+4,127+4*i,28),
                (z+18,0,-2,w,124+4*i,26)],'dark')
    for z,y,w in [(52,68,46),(105,75,57)]:
        b.panel((0,y,z),Y,[(-w*.5,21),(-w*.38,-21),(w*.38,-21),(w*.5,21)],
                13,'iron',2.6,True)
        for s in SIDES:
            stud(b,(s*w*.34,y+6.5,z-16),Y,1.55)
    b.loft([(123,0,-3,163,140,35),(158,0,1,196,159,31),
            (211,0,-2,238,173,46),(249,0,-3,201,151,39),
            (273,0,-4,151,131,34)],'dark')
    for s in SIDES:
        def shell(outline,paint,n=(.45,1,0),d=13,lip=2,trim=True):
            plate(b,[(s*x,y,z)for x,y,z in outline],(s*n[0],n[1],n[2]),
                  paint,d,lip,trim)
        # Deep side scallop exposes the arm seal. Upper cuirass overhangs it.
        shell([(31,99,179),(69,90,174),(108,56,164),(109,48,145),
               (76,66,112),(61,81,121)],'iron',n=(.45,.88,-.21),d=21,lip=3)
        shell([(67,91,161),(99,63,157),(80,69,129),(63,85,134)],
              'steel',n=(.61,.71,-.2),d=13)
        shell([(0,95,246),(52,89,255),(91,69,240),(112,49,204),
               (107,63,174),(70,94,157),(44,103,170),(0,106,185)],
              'iron',n=(.28,.97,.08),d=22,lip=3.25)
        shell([(42,107,171),(57,104,212),(87,80,241),(97,69,225),
               (107,61,196),(94,80,181),(66,101,167)],
              'steel',n=(.5,.87,0),d=14,lip=2.3)
        shell([(47,81,251),(68,70,274),(85,23,289),(110,25,276),
               (99,69,242),(77,83,237)],'steel',n=(.4,.47,.85),d=18,lip=2.4)
        shell([(94,42,289),(80,54,285),(79,68,273),(99,57,277)],
              'dark',n=(.2,.44,.85),d=10,lip=1.1)
        shell([(25,75,233),(38,71,261),(58,33,281),(70,34,267),
               (56,81,228)],'dark',n=(.45,.5,.69),d=14)
        # Spinal plates stop at the mounting surface. Four gold bearing faces
        # centre on the 01J upper and lower hardpoints.
        shell([(12,-91,274),(73,-74,262),(95,-51,239),(104,-47,184),
               (52,-79,134),(14,-91,136)],'dark',n=(.5,-.87,0),d=16)
        shell([(22,-98,239),(54,-90,235),(91,-70,213),(74,-74,173),
               (48,-88,161),(21,-98,171)],'iron',n=(.33,-.94,0),d=13)
        for z in (155,250):
            b.can((s*40,-97,z),-Y,22,33,'dark',2,12)
            b.can((s*40,-114,z),-Y,19,6,'brass',1,12)
            b.can((s*40,-118,z),-Y,13,2,'black',.5,10)
        stud(b,(s*51,105,199),(s*.4,.91,0),2.1)
        stud(b,(s*83,77,153),(s*.64,.72,-.16),2.05)
        stud(b,(s*74,77,254),(s*.25,.62,.73),2.1)
    # Sternum plate and paired amber diagnostic strips on the anatomical left.
    b.panel((0,101,201),Y,[(-45,8),(-29,-24),(29,-24),(45,8),(30,29),(-30,29)],
            19,'light',3.2,True)
    for s in SIDES:
        for z in (184,220):stud(b,(s*22,110.6,z),Y,1.9)
    for z in (201,212):
        plate(b,[(-46,109,z-3),(-75,92,z+7),(-75,92,z+13),(-46,109,z+4)],
              (-.50,.86,0),'amber',6,.67)
    b.rub((0,110.6,181),Y,26,.11)
    # Collar connects to the rotating head without exposing a flat cap.
    for z,r,h,m in [(266,69,19,'iron'),(277,65,8,'steel'),(287,56,12,'dark'),
                    (299,44,25,'rubber'),(304,45,5,'dark')]:
        b.can((0,4,z),Z,r,h,m,1.4,16)
    b.panel((0,75,256),Y,[(-39,9),(-30,-14),(30,-14),(39,9)],
            16,'iron',2.8,True)
    b.panel((0,83,256),Y,rect(44,7,2),2,'dark',.4)
    b.block((0,-96,157),(50,32,242),'dark',4)
    for j,z in enumerate((46,92,139,186,233,274)):
        b.panel((0,-109,z),-Y,rect(41,40 if j<5 else 31,6),15,
                'iron' if j%2 else 'steel',2,True)
        if j==3:b.panel((0,-117,z),-Y,rect(27,6,1),2,'amber')
        else:
            for x in (-14,14):stud(b,(x,-116.55,z),-Y,1.75)


def waist(b):
    b.loft([(-63,0,-5,78,95,24),(-48,0,-4,135,125,30),
            (-17,0,-5,184,145,35),(23,0,-4,186,144,32),
            (62,0,0,155,133,31)],'rubber')
    b.panel((0,66,-5),Y,[(-27,30),(-21,-14),(-13,-38),(13,-38),(21,-14),(27,30)],
            17,'dark',3)
    b.panel((0,76,4),Y,[(-24,18),(-15,-17),(15,-17),(24,18)],7,'iron',2,True)
    b.loft([(25,0,0,190,146,33),(32,0,0,201,151,33),
            (60,0,0,196,148,31),(70,0,0,182,137,30)],'dark')
    for s in SIDES:
        b.panel((s*51,74,47),Y,rect(35,34,4),13,'iron',1.7,True)
        b.panel((s*93,0,47),X*s,rect(65,43,7),15,'steel',2)
        for side in (-1,1):
            b.panel((s*82,side*57,47),V((s*.73,side*.68,0)),
                    rect(37,40,6),14,'iron',2)
        for z in (36,57):stud(b,(s*51,80.55,z),Y,1.8)
        for x in (17,53):
            b.block((x*s,-75,47),(31,15,34),'steel',2)
            stud(b,(x*s,-82.6,47),-Y,2)
    b.panel((0,78,45),Y,rect(58,44,9),18,'steel',2.6,True)
    b.panel((0,88,45),Y,rect(42,25,5),5,'iron',1.1)
    b.panel((0,91,45),Y,rect(24,7,1.8),2,'dark',.3)
    # Single right-hip KD8. Keep 01K mount, stripe positions and end cap.
    b.block((106,34,40),(28,52,41),'dark',3)
    b.can((119,45,42),X,14,36,'brass',1,10)


def canister(b):
    anchor=V((0,0,0))
    axis=V((26,18,-96)).normalized()
    for a,c,r,m in [(0,15,15,'steel'),(12,25,22,'iron'),(23,29,24,'dark'),
                    (29,36,22,'steel'),(36,52,22,'orange'),(52,63,22,'iron'),
                    (63,79,22,'orange'),(79,89,22,'steel'),(89,97,24,'dark'),
                    (96,103,19,'brass')]:
        b.can(anchor+axis*((a+c)*.5),axis,r,c-a,m,1.25,12)
    b.can(anchor+axis*103,axis,11,1.5,'black',n=10)


def build(mats,chest,head,pelvis,mark):
    """Attach one mesh at each supplied pivot. Shoulder and vane crests live on their own pivots."""
    for parent,shape in ((chest,torso),(head,helmet),(pelvis,waist)):
        batch=Batch(parent,mats)
        shape(batch)
        batch.finish()
