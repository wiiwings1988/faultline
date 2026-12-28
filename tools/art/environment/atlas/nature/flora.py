"""D01-D07. Branch topology, fork stations and fan silhouettes are independent."""
from kit import C, V, Y, X, Z, O, R, pick, PI, TAU, sin, cos, ray, unit, lerp, np

HEART=C('654232')
SAPWOOD=C('9c7954')
LEAF=[C(h) for h in ('526f3a','879947','637f35','829547','b0ac56','405f34')]
SAGE=[C(h) for h in ('6f986d','447966','527d43','61894e','839b49')]
FROST=C('d4e6ed')

def blade(g,p,a,reach,rise,w,bow,color,*,segments=4,curl=.08,mode='leaf',split=False,habit=None):
    # Folded lamina with an attached midrib. Broad fronds are slit along
    # opposite edges at staggered stations, never at the petiole.
    d=ray(a)
    side=ray(a-PI*.5)
    s=np.linspace(0,1,segments+1)
    drift=R(-.11,.11)*reach
    mid=p+s[:,None]*reach*d+(s*rise+np.sin(s*PI)*bow)[:,None]*Y+(s*s*drift)[:,None]*side
    t=np.sin(PI*s)**(.75 if mode=='leaf' else .42)
    if mode=='blade': t=(1-s**2.15)*(.54+.56*np.sin(PI*s**.63))
    if mode=='grass': t=(.82+.24*np.sin(PI*s))*(1-s**2)
    if mode=='needle': t=(.55+.58*np.sin(PI*s))*(1-s**1.7)
    t[0]=.09 if mode=='leaf' else .32
    t[-1]=.014
    # Reuse the existing sections. A blade bends across its width as the
    # sheath opens, while its broadest section depends on the species.
    fold=.19*t+curl*s
    shade=.46+.71*s**.7
    vein=.13
    if habit:
        phase=sin(a*3.17+reach*.47+rise*.21)
        arch=np.sin(PI*s)
        mid+=side*(w*phase*arch*(.14+.28*s))[:,None]
        if habit in ('wind','spire','low'):
            waist={'wind':.14,'spire':-.23,'low':.28}[habit]
            t*=1+waist*(2*s-1)
            mid+=Y*(w*arch*(.18*phase+waist))[:,None]
        elif habit in ('broad','birch','shrub'):
            t*=1+.44*s-.17*s*s
            mid-=Y*(w*arch*(.32 if habit=='broad' else .16))[:,None]
        elif habit=='fan':
            mid+=Y*(w*.26*phase*np.sin(2*PI*s))[:,None]
        elif habit in ('fir','sword'):
            t*=1.14-.29*s
        elif habit=='fern':
            t*=1.38-.68*s
            shade=.56+.61*s**.65
            vein=.21
        elif habit=='rosette':
            t*=.9+.36*s
            mid+=Y*(w*phase*.33*arch)[:,None]
            shade=.49+.72*s**.81
        elif habit in ('rush','straw','flower'):
            # A darker folded sheath, a broad lit shoulder and a hooked tip.
            t*=1.14+.14*arch
            mid+=side*(reach*.074*phase*s*arch)[:,None]
            mid+=Y*(bow*phase*.24*np.sin(2*PI*s))[:,None]
            shade=.45+.72*s**.58
            vein=.24 if habit=='rush' else .15
        elif habit=='petal':
            t=np.interp(s,[0,.34,.68,1],[.21,.81,1.04,.56])
            vein=.04
        fold=t*(.22+.052*phase)+curl*arch
        if habit=='sword':fold=t*(.39-.18*s)
        if habit=='petal':fold=-.2*t
    normals=np.gradient(mid,axis=0)
    normals=np.cross(side,normals)
    normals/=np.maximum(1.e-6,np.linalg.norm(normals,axis=1)[:,None])
    tilt=R(-.42,.42)
    roll=tilt*s
    if habit:
        roll+=phase*arch*(.52 if habit in ('rush','straw','fern') else .25)
    right=side+normals*roll[:,None]
    cross=t[:,None]*right*w
    left=mid-cross
    right=mid+cross
    ridge=mid+normals*(fold[:,None]*w)
    if habit:
        left+=cross*(.11*phase*arch)[:,None]
        right+=cross*(.06*phase*arch)[:,None]
        if habit=='petal':
            # A shallow central cup and the tiny notch between two lobes.
            ridge[-1]-=d*.28*w
            left[-1]+=normals[-1]*.23*w
            right[-1]+=normals[-1]*.16*w
        elif habit=='straw' and phase<-.26:
            left[-1]=mid[-1]-.35*cross[-2]-.31*(mid[-1]-mid[-2])
            ridge[-1]-=.12*(mid[-1]-mid[-2])
    if split:
        for i in range(2,segments):
            if i%3==0:left[i]=mid[i]-.30*cross[i]+(mid[i+1]-mid[i])*.4
            if i%3==2:right[i]=mid[i]+.42*cross[i]+(mid[i-1]-mid[i])*.19
    colors=shade[:,None,None]*np.array([.94,1+vein,.99])[None,:,None]*color
    if habit:
        # Pigment changes across the fold. Directional highlights remain
        # dependent on the actual normals, wind and stage illumination.
        colors[:,0]*=1+.105*phase
        colors[:,2]*=1-.105*phase
        colors[0]*=V(1.04,.87,.79)
        colors[-1]*=V(1.06,1.02,.95)
        if habit=='petal':
            colors=lerp(C('ad491c'),color,np.minimum(1,1.78*s)[:,None,None])
            colors=colors*np.array([1.02,.90,1.06])[None,:,None]
            colors[-1]=lerp(colors[-1],C('fff4cc'),.37)
    g.patch(np.stack((left,ridge,right),axis=1),colors,'leaf',(1,s))
    return mid

def branch(g,path,widths,base=HEART,n=7,flute=0.,end=None):
    base=np.asarray(base)
    color=[base*(.78+.36*i/max(1,len(path)-1)) for i in range(len(path))]
    if end is not None:color[-1]=end
    return g.sweep(path,widths,color,'bark',n,flute=flute,twist=.07 if n>=8 else .03)

def crown(g,p,scale,palette,snow=False,wide=False,habit=None):
    green=pick(palette)*R(.86,1.14)
    for i in range(11 if wide else 8):
        a=i*2.39+R(-.18,.18)
        v=R(.74,1.16)*scale
        elevation=(i%4)*.24-.32
        blade(g,p+Y*scale*(i%3)*.04,a,v*(1-.28*max(0,elevation)),v*elevation,
              v*(.30 if wide else .235),v*R(.26,.48),
              lerp(green,pick(palette),.38)*(.93+.28*elevation),segments=4,
              habit=habit,split=habit=='broad' and i%4==2)
        if snow and i%3==0:
            blade(g,p+Y*1.1,a,v*.86,v*elevation+.9,v*.225,v*.46,FROST,segments=3)
    # Younger leaves turn towards the light.
    for i in range(3):
        blade(g,p,a+i*2.27,.47*scale,.82*scale,.17*scale,.14*scale,green*1.22,segments=3,habit=habit)

def roots(g,base,r,wood=HEART):
    for j in range(7):
        d=ray(j*TAU/7+R(-.16,.16))
        s=ray(j*TAU/7+PI/2)
        length=r*R(2.1,4.5)
        path=[base+.2*r*d+Y*r*1.6,base+.86*r*d+.44*r*Y,
              base+length*.62*d+s*R(-.5,.5)*r,
              base+length*d-.19*r*Y+s*R(-.5,.5)*r]
        branch(g,path,[r*.56,r*.53,r*.25,r*.05],wood*R(.77,1.12),6)
        if j%2:
            branch(g,[path[1],path[2]+s*.51*r,path[3]+s*1.43*r],[r*.27,r*.16,.1],wood,5)
    for j in range(8):
        d=ray(j*2.4)
        w=R(.16,.41)*r
        g.pod(base+d*r*R(1.7,3.3),[w*1.6,w*.54,w],pick(LEAF)*.74,'rock',6,4)

def trunk(g,path,w,col=HEART):
    roots(g,path[0]*V(1,0,1),w,col)
    radii=[w*1.34]+[w*(1-.80*t**.85) for t in np.linspace(.09,1,len(path)-1)]
    branch(g,path,radii,col,12,.12)
    # Deep raised bark ridges travel from one joint to the next.
    for j in range(5):
        a=TAU*j/5
        marks=[q+ray(a+.08*i)*r*.92 for i,(q,r) in enumerate(zip(path,radii))]
        branch(g,marks,[a*.126 for a in radii],col*R(.9,1.38),5)

def savanna(g,k,ice=False):
    palette=SAGE if ice else LEAF
    habit=('wind','spire','low')[k-1]
    wood=C('997e61') if ice else C('876449')
    controls=[
        [V(0,-3),V(-4,12,2),V(-6,42),V(4,63,-7),V(19,75,-6),V(37,86,-2)],
        [V(0,-3),V(3,16),V(1,52,2),V(-2,79,-3),V(5,97),V(4,119,1)],
        [V(0,-3),V(3,9),V(12,22,-3),V(27,27,2),V(39,30,6),V(51,43,4)]]
    path=controls[k-1]
    trunk(g,path,[10,8.5,8][k-1],wood)
    crown(g,path[-1],R(15,19),palette,ice,habit=habit)
    for i in range(8):
        a=i*2.40+R(-.32,.32)
        j=[1,2,2,2,3,3,4,4][i]
        p=lerp(path[j],path[j+1],R(.28,.84))
        reach=[R(26,44),R(14,28),R(28,43)][k-1]
        d=ray(a)*reach
        if k==1:d+=X*21
        if k==3 and j<3:d-=X*26
        lift=[R(11,27)+(4-j)*7,R(13,24),R(7,18)][k-1]
        a1=p+.32*d+Y*lift*.42
        a2=p+.71*d+Y*lift*.66+ray(a-.84)*4
        a3=p+d+Y*lift
        branch(g,[p,a1,a2,a3],[4.5-j*.49,2.7,1.85,.65],wood,7)
        crown(g,a3,R(12,20),palette,ice,habit=habit)
        for sign in [-1,1]:
            start=lerp(a1,a2,R(.22,.95))
            end=start+ray(a+sign*R(.59,1.34))*R(9,21)+Y*R(7,16)
            branch(g,[start,lerp(start,end,.52)+Y*2,end],[1.68,1.18,.32],wood,5)
            if sign<0 or i%2==0:
                crown(g,end,R(9,15),palette,ice,habit=habit)
            if ice:
                g.pod(lerp(start,end,.35)+Y*2,(4,1.3,3),FROST,'snow')
    if not ice:
        for i in range(9):
            d=ray(i*2.4)
            blade(g,d*10-Y*.45,i*2.4,R(7,13),R(4,12),2.8,4,pick(LEAF),habit=habit)

def tropics(g,k):
    if k==1:
        path=[V(0,-3),V(-2,17),V(3,41),V(1,57),V(0,68)]
        trunk(g,path,11,C('836449'))
        for i in range(6):
            d=ray(i*2.36+R(-.2,.2))
            a=path[2]+Y*R(0,8)
            b=a+d*R(12,17)+Y*9
            c=b+d*R(11,27)+Y*R(11,20)
            branch(g,[a,b,c],[4.4,3,1.3],C('846441'),8,.09)
            crown(g,c,R(20,30),SAGE,wide=True,habit='broad')
            for j in range(2):
                fork=lerp(b,c,.63)
                tip=fork+ray(i*2.36+(-1 if j else 1)*1.17)*16+Y*R(7,21)
                branch(g,[fork,tip],[2.1,.86],n=6)
                crown(g,tip,R(13,19),SAGE,wide=True,habit='broad')
        crown(g,path[-1]+7*Y,25,SAGE,wide=True,habit='broad')
    elif k==2:
        path=[V(0,-3),V(-3,17,-2),V(1,43),V(9,65,2),V(11,76)]
        trunk(g,path,7.7,C('9a6741'))
        for j in range(11):
            pivot=lerp(path[1+j//4],path[2+j//4],(j%4)/4)
            d=ray(j*2.4)
            branch(g,[pivot,pivot+d*R(7,10)+Y*3],[4.7,1.9],C('ae7b49'),6,end=SAPWOOD*1.4)
        # The fan is one open pleated membrane with divided finger tips.
        for j in range(8):
            a=j*2.39
            tangent=ray(a)
            side=ray(a-PI/2)
            rise=R(.3,1.58)
            axis=unit(tangent+Y*rise)
            stem=path[-1]+axis*R(14,27)
            normal=np.cross(side,axis)
            g.sweep([path[-1],stem],[1.85,1.15],C('849245'),'stem',6)
            base=pick(SAGE)
            for i in range(-8,9):
                alpha=i*.151
                d=axis*cos(alpha)+side*sin(alpha)
                length=R(22,31)*(1-.21*abs(i)/8)
                wide=side*cos(alpha)-axis*sin(alpha)
                flare=normal*R(.6,2)
                fringe=sin(i*1.97+j*2.6)
                stations=[]
                for t in [0,.28,.72,1]:
                    mid=stem+t*d*length+flare*(sin(t*PI)+t*t)-Y*(9+fringe*2.1)*t*t
                    w=(.084 if t<1 else .009)*length*max(.03,t)
                    stations.append([mid-wide*w,mid+normal*w*.65,mid+wide*w])
                pigment=np.array([base*.62,base*.92,base*1.17,base*1.38])*(1+.08*fringe)
                g.patch(stations,pigment[:,None,:]*np.array([.91,1.1,.94])[None,:,None],
                        'leaf',(1,[0,.28,.72,1]))
    else:
        for j in range(6):
            a=j*2.38
            d=ray(a)
            p=d*R(4,13)
            h=[94,71,64,49,81,35][j]
            path=[p-2*Y,p+Y*h*.22,p+d*10+Y*h*.68,p+d*16+Y*h]
            roots(g,p,4,C('6e6837'))
            g.sweep(path,[6,5.5,3.3,2],[C('654733'),C('7d803c'),C('7c9a53'),C('9aaf64')],'stem',9,flute=.07)
            for i in range(11):
                b=a+i*2.39
                s=R(.68,1.22)*h*.38
                q=path[-1]-Y*(i*.029*h)-d*i*.44
                blade(g,q,b,s*(.56+.044*i),s*(1-.19*i),s*.275,s*.42,
                      pick(SAGE)*(1.25-.048*i),segments=10,split=True,habit='fan')

def winter(g,k):
    if k==2:
        # Compact birch, sheltered snowy pillows over the branch ends.
        path=[V(0,-3),V(-3,15),V(0,34),V(1,52),V(-2,62)]
        trunk(g,path,8,C('afa08b'))
        for i in range(15):
            a=i*2.39
            rad=34*(.42+.58*sin((i+3)*PI/18))
            p=path[2]+Y*i*1.9
            mid=p+ray(a)*rad*.65+Y*11
            tip=p+ray(a)*rad+Y*(12+i*.61)
            branch(g,[p,mid,tip],[3.8,2,.69],C('958a79'))
            crown(g,tip,17,SAGE,True,habit='birch')
            g.pod(tip+Y*6,(11,3,10),FROST,'snow',8,5)
        branch(g,[path[-1],path[-1]+Y*29],[3.35,.84])
        crown(g,path[-1]+Y*29,21,SAGE,True,habit='birch')
        return
    h=135 if k==1 else 103
    path=[V(0,-3),V(1,16),V(-2,48,2),V(0,88),V(-3,h)]
    trunk(g,path,7.4,C('766053') if k==1 else C('b1aba0'))
    if k==1:
        for j in range(7):
            for i in range(6):
                a=i*TAU/6+j*.71+R(-.19,.19)
                d=ray(a)
                origin=V(-1,27+j*15+R(-4,4))
                radius=(46-j*5.1)*R(.87,1.12)
                mid=origin+d*radius*.51-Y*5
                tip=origin+d*radius+Y*R(-10,1)
                branch(g,[origin,mid,tip],[2.1,1.23,.22],n=5)
                for l in range(5):
                    q=lerp(origin,tip,l/5)
                    for sign in (-1,1):
                        span=radius*(.43-.041*l)
                        t=a+sign*(.77-.097*l)
                        blade(g,q,t,span,-3,span*.34,4,pick([C('3a6350'),C('456953'),C('34533e')]),
                              segments=3,mode='needle',habit='fir')
                    if (i+j+l)%3!=0:
                        blade(g,q+Y*2,a,radius*.38,-2,span*.27,3.8,FROST,segments=3,mode='needle')
        for i in range(12):
            blade(g,path[-1]-Y*9,i*2.39,8,R(1,21),2.2,4,pick(SAGE),habit='fir')
    else:
        for i in range(10):
            a=i*2.4
            d=ray(a)
            q=V(0,R(19,76))
            p=q+d*R(9,19)+Y*R(11,18)
            tip=p+d*R(8,18)+Y*R(18,34)
            branch(g,[q,p,tip],[3.7,1.9,.27],C('afaaa2'))
            for l in range(4):
                b=a+(-1)**l*R(.8,1.4)
                u=lerp(p,tip,l*.22)
                w=u+ray(b)*R(9,15)+Y*R(9,28)
                branch(g,[u,w],[1.22,.17],C('846e59'),5)
                fork=w+ray(b+.62)*7+Y*R(7,14)
                branch(g,[lerp(u,w,.6),fork],[.85,.12],C('877463'),5)
                if l%2==1:
                    g.sweep([u+Y,lerp(u,w,.66)+Y],[1.1,.56],FROST,'snow',5)
                    g.pod(w,[1.35,2.15,1.53],C('cc8045')*(.86+.18*l/3),axis=w-u,pinch=.27)
    for i in range(7):
        g.pod(ray(i*2.4)*13,(R(5,11),R(2.8,5.3),R(4.5,9)),FROST,'snow')

def snag(g,k):
    wood=C('9e7952')
    roots(g,O,11,wood)
    path=([V(0,-4),V(2,11),V(-3,30),V(3,58),V(5,71)] if k==1 else
          [V(0,-3),V(2,11),V(17,36),V(12,48),V(27,59,4),V(31,74,9),V(23,83,8)])
    w=([16,12,10,9,8.6] if k==1 else [15,11,8,6,4,2.7,1.75])
    # The damp root collar gives way to ashen outer bark. Colour the last
    # ring as exposed wood so the end cap also reads as a fracture.
    colors=[lerp(C('584638'),C('ad9070'),min(1,(p[1]+4)/46)) for p in path]
    colors[-1]=C('cda06a') if k==1 else C('cfb184')
    rings=g.sweep(path,w,colors,'bark',14,flute=.15,twist=.07)
    for i,q in enumerate(rings[-1]):
        h=R(3,24) if k==1 else R(1,5)
        outward=unit(q-path[-1])
        split=unit(path[-1]-path[-2])
        # Splinters rise from a shared break, with a torn side and a
        # shorter crushed side. The thin crooked snag has smaller shards.
        length=h*(.82+.17*outward[0])
        tip=q+split*length+outward*(.68+length*.09)
        width=(1.78 if k==1 else .52)*(1+.22*sin(2.3*i))
        g.sweep([q-2*split,lerp(q,tip,.48)-outward*.28,tip],
                [width,width*.63,.09],[wood*.71,C('c79459'),C('eed09c')],'bark',5,
                basis=outward,squash=.66)
    for j in range(5 if k==1 else 9):
        a=j*2.4
        d=ray(a)
        p=lerp(path[j//2+1],path[j//2+2],R(.15,.8))
        size=R(12,20) if k==1 else R(26,43)
        mid=p+d*size*.48+Y*size*.32
        tip=p+d*size+Y*size*R(.25,1.)
        end=tip+Y*(8 if k==1 else 18)+ray(a+1.6)*7
        branch(g,[p,mid,tip,end],[4.5,3.2,1.56,.45],wood*(.84+.19*cos(a)),7,.13,end=SAPWOOD*1.48)
        for i in range(2):
            q=lerp(mid,tip,.31+i*.57)
            r=q+Y*R(7,18)+ray(a+(-1)**i*1.2)*size*.35
            branch(g,[q,r],[2,.28],wood,5)
            if k==2:branch(g,[r,r+ray(a+.36)*7+Y*9],[.78,.1],wood,5)
    if k==1:
        # Stagger the bracket fungi down the trunk. The broad wedges cut
        # into the actual bark radius and expose a pale lip over dark gills.
        for j in range(5):
            y=R(9,36)
            levels=[p[1] for p in path]
            x=np.interp(y,levels,[p[0] for p in path])
            d=ray(-1.95+.19*j)
            p=V(x,y)+d*np.interp(y,levels,w)*.94
            g.pod(p,(R(5,8),1.3,R(4,7)),C('cb894a')*(1+.12*sin(j*2.1)),
                  'wax',8,4,axis=Y-.21*d,pinch=-.26)
    else:
        for j in range(6):
            i=j%3
            d=ray(j*2.4)
            p=path[i+1]+d*w[i+1]*.84
            end=lerp(path[i+1],path[i+2],.71)+d*(lerp(w[i+1],w[i+2],.71)+1.8)
            g.sweep([p,end],[1.35,.12],[C('593f2e'),C('be996d')],'bark',5)

def desert(g,k):
    if k==1:
        for j in range(4):
            p=ray(j*2.39)*(24 if j else 0)
            size=R(16,26) if j else 46
            for i in range(26):
                f=i/26
                a=i*2.4+j+.14*sin(i)
                pts=blade(g,p-Y,a,(.14+.81*f)*size,(1.1-f*.87)*size,
                          .14*size,.13*size,pick(SAGE)*R(.93,1.28),segments=5,mode='blade',habit='sword')
                g.sweep([pts[-2],pts[-1]+unit(pts[-1]-pts[-2])*2.35],[.65,.14],C('ba783d'),'stem',4)
        g.sweep([O,V(1,46),V(2,74)],[2.2,1.4,.94],C('c49346'),'stem',6)
        for i in range(12):
            g.pod(V(2,56+i*1.8)+ray(i*2.4)*3,(2.6,3.6,2.1),C('f1ad50'),'wax',6,4)
    elif k==2:
        def cactus(path,w):
            base=C('5c8651')*R(.83,1.12)
            skin=[base*t for t in (.69,.84,.97,1.06,1.17)]
            rings=g.sweep(path,[w*(.63 if i==len(path)-1 else 1) for i in range(len(path))],
                     skin,'stem',18,flute=.12)
            g.pod(path[-1],(w*.76,w*.48,w*.76),base*1.26,'stem',10,5)
            for r in range(2,18,4):
                for j,(lo,hi) in enumerate(zip(rings,rings[1:])):
                    d=ray(r*TAU/18)
                    for t in np.linspace(.16,.88,max(1,int(np.linalg.norm(hi[r]-lo[r])/7))):
                        p=lerp(lo[r],hi[r],t)
                        g.sweep([p-.5*d,p+d*2+Y*1.6],[.68,.05],C('edd398'),'stem',4)
            for i in range(6):
                d=ray(i*TAU/6)
                g.pod(path[-1]+d*2.6+Y*w*.44,[1.9,3,1.73],C('ed7440')*(1+.09*cos(i*2)),
                      'wax',6,4,axis=Y+.41*d,pinch=-.29)
        cactus([V(0,-3),V(0,12),V(-2,42),V(0,73),V(2,87)],10)
        for a,h in [(3.52,76),(.36,58),(-.96,43)]:
            d=ray(a)
            cactus([Y*(h*.44),Y*(h*.43)+d*17,Y*(h*.51)+d*23,Y*(h*.78)+d*24,Y*h+d*24],6)
    else:
        for j in range(14):
            a=j*2.4
            d=ray(a)
            p=d*R(5,24)
            h=R(11,34)
            for i in range(4):
                u=ray(a+i*1.57)
                length=h*R(.56,1.)
                tip=p+u*length*.57+Y*length
                g.sweep([p-Y,p+Y*4+u*.94,tip-u*2-Y*4+d*.89,tip],[4,3.8,1.15,.09],
                        [C('633e29'),C('ae753b'),C('edc974'),C('773417')],'stem',6,flute=.14,twist=.13)
            g.pod(p+Y*6,[3,2.2,3],C('ac6143'))

def shrub(g,k):
    if k==1:
        for i in range(11):
            a=i*2.36
            p=ray(a)*R(3,17)
            q=p+Y*R(9,17)+ray(a-.92)*.91
            end=q+ray(a)*R(5,12)+Y*R(6,14)
            g.sweep([p-Y,q,end],[1.4,1,.22],[C('4b3827'),C('85643b'),C('929d4a')],'bark',5,twist=.03)
            crown(g,end,11,SAGE,habit='shrub')
            for j in range(4):
                u=lerp(q,end,j/5)
                shoot=blade(g,u,a+j*2.4,9,4,3,3,pick(SAGE),segments=3,habit='shrub')
                if j==2:
                    g.pod(shoot[1]+Y*.93,(1.86,1.98,1.67),C('e69a37'),axis=Y+ray(a)*.34,pinch=.16)
    elif k==2:
        # The pinnae alternate along the rachis. Each pair shares a base
        # hue, then unfurls into shorter and more upright terminal leaflets.
        for j in range(9):
            a=j*2.4
            d=ray(a)
            side=ray(a-PI/2)
            lift=R(6,29)
            bend=R(9,16)
            length=R(20,42)
            rib=[-Y+d*t*length+Y*(t*lift+sin(t*PI)*bend)+side*(sin(PI*t)*2.2*sin(j*2.9))
                 for t in np.linspace(0,1,10)]
            g.sweep(rib,np.linspace(1.04,.18,10),
                    [lerp(C('654e27'),C('bdcf61'),t**.54) for t in np.linspace(0,1,10)],'stem',5)
            for i,p in enumerate(rib[1:-1]):
                span=length*(.36-.031*i)*(.87+.19*sin((i+1)*PI/8))
                green=lerp(C('376648'),C('8cb34b'),(i+1)/8)
                for s in [-1,1]:
                    base=lerp(p,rib[i+2],.32 if s>0 else .04)
                    blade(g,base,a+s*(1.41-i*.083),span,R(-4,3)+.14*i,span*.23,span*.22,
                          lerp(pick(SAGE),green,.64),segments=4,habit='fern',split=(i+j+s)%4==0)
            blade(g,rib[-2],a,9,-3,2,1,pick(SAGE)*1.19,habit='fern')
        for j in range(3):
            a=j*2.39
            d=ray(a)
            height=33-j*2.7
            coil=[O,Y*height*.44-d*1.8,Y*height*.8-d*3.72]
            for t in np.linspace(0,1,8):
                angle=-PI/2+t*TAU*.96
                radius=4.16-3.05*t
                coil.append(Y*(height+cos(angle)*radius)+d*sin(angle)*radius)
            g.sweep(coil,np.linspace(.83,.51,11),
                    [lerp(C('596532'),C('d8d86e'),min(1,t*1.6)) for t in np.linspace(0,1,11)],'stem',6)
    else:
        for j in range(9):
            d=ray(j*2.38)
            p=d*R(0,21)
            for i in range(12):
                a=j+i*2.4
                l=R(8,17)
                outer=i/11
                lift=R(.25,1.33)*(.96-.19*outer)+.15*(1-outer)
                color=lerp(pick(SAGE),C('9fab49') if i<4 else C('346344'),.37)
                blade(g,p-Y,a,l*(.79+.21*outer),l*lift,l*.28,l*.43,color,
                      segments=5,habit='rosette',split=i>5 and (i+j)%3==1)

def flower(g,top,a,j):
    # Four rings replace the old seed pod. The darker involucre wraps
    # around an amber centre whose upper surface meets the pollen outlet.
    disk=[]
    for height,radius in [(-1.54,.21),(-.26,2.04),(.84,2.26),(1.59,.15)]:
        disk.append([top+Y*height+ray(a+i*TAU/7)*radius for i in range(7)])
    g.patch(disk,[C('5e5925'),C('964714'),C('f2a72c'),C('ffed85')],
            'wax',(1,[0,.36,.74,1]),closed=True)
    # Preserve the six petal patches. The lip follows the direction of
    # stalk lean and varies slightly between neighbouring lobes.
    petals=(C('f57665'),C('ffd198'),C('ffe4b2'))
    for i in range(6):
        angle=a+i*TAU/6
        extent=4.66+.41*cos(i*2.38+j)
        lip=R(-1.2,2)*.64+.58*cos(angle-a)
        color=petals[j%3]*(.98+.065*sin(i*2.14+j))
        blade(g,top+ray(angle)*.72,angle,extent,lip,1.94,1.15,color,segments=3,habit='petal')

def grasses(g,k):
    habit=('rush','flower','straw')[k-1]
    for j in range(13):
        a=j*2.41
        p=ray(a)*R(1,20)
        for i in range(9):
            length=R(13,32)
            b=a+i*2.4
            color=pick(LEAF) if k!=3 else pick([C('dfbd6f'),C('b79858'),C('a17239')])
            reach=length*R(.29,.68)
            rise=length*R(.42,1)
            width=R(.55,1.43)
            # The inner spears hold their shape. Older blades emerge from
            # the same crown but sag outwards and expose the clump's core.
            age=i/8
            if k==1:
                color=lerp(color,C('9bb548') if i<4 else C('4a762e'),.45)
            elif k==2:
                color=lerp(color,C('719244') if i<3 else C('346339'),.43)
            else:
                color=lerp(color,C('e0ba65') if i<5 else C('8d5938'),.48)
            blade(g,p-Y+ray(b)*(.19+.58*age),b,reach*(.76+.26*age),rise*(1.03-.2*age),
                  width,length*(.15+.13*age),color,segments=4,mode='grass',habit=habit)
        if k==2:
            top=p+ray(a)*R(4,13)+Y*R(24,42)
            g.sweep([p-Y,lerp(p,top,.5)-ray(a-.48)*2,top],[.73,.48,.55],
                    [C('584827'),C('6a8633'),C('b2b356')],'stem',4)
            flower(g,top,a,j)
            g.outlet('pollen',top+Y*1.6,top-p,j)
        elif k==3:
            top=p+Y*R(23,42)+X*R(4,13)
            g.sweep([p-Y,top,top+X*3+Y*8],[.64,.41,.24],[C('73502b'),C('b58742'),C('dec072')],'stem',4)
            for i in range(5):
                direction=unit(ray(i*2.39+j)*(.61-.084*i)+Y)
                grain=lerp(C('bb873e'),C('f6dc91'),i/4)
                g.pod(top+Y*i*2+X*i*.68+direction,(1.12,3.4,1.1),grain,'leaf',5,4,
                      axis=direction,pinch=.31)

def build(g,group,k):
    (savanna,tropics,winter,snag,desert,shrub,grasses)[group-1](g,k)
