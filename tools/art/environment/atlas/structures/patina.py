"""Surface treatment for the structures pack. No source textures or runtime pass."""
import io

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter, map_coordinates


# Keep the two existing material batches. Within each one assign a small
# registered atlas region to each physical finish, independent of paint hue.
# The renderer has a hemispheric fill and no studio reflection map, so the
# polished metal values already include the field reflectivity adjustment.
COATS = (
    (
        ('iron lead',                      .59, .52),
        ('plate',                          .53, .36),
        ('navy red teal green blue',       .61, .17),
        ('paint ivory sand',               .62, .12),
        ('chrome edge bright',             .39, .69),
        ('rust oxide',                     .79, .15),
        ('glass',                          .29, .11),
        ('coal seal black',                .78, .05),
        ('bronze copper',                  .48, .62),
    ), (
        ('basalt ash slate soot',          .88, .00),
        ('granite lime chalk clay patina moss soil', .82, .00),
        ('burlap ochre linen tarp',        .94, .00),
        ('rubber',                         .84, .01),
    )
)
CELLS = [{key:i for i, (names, _, _) in enumerate(group) for key in names.split()}
         for group in COATS]
PITCH = 448
GUTTER = 12


def saturate(x):
    return np.clip(x, 0., 1.)


def finish_maps(group, index):
    """Make matching pigment, tangent normal and roughness/metal profiles."""
    rng = np.random.default_rng(4721 + index + group * 100)
    n = PITCH - GUTTER * 2

    def noise(width, height=None):
        a = rng.standard_normal((height or width, width), dtype='float32')
        return np.asarray(Image.fromarray(a).resize((n,n), Image.Resampling.BICUBIC))

    y, x = np.mgrid[:n, :n] / n
    broad = noise(6)
    middle = noise(23)
    pits = noise(93)
    grain = noise(n)
    rough, metal = COATS[group][index][1:]
    if group==1:
        # Votive stone, with inclusions and fractures that meet the normal map.
        if index<2:
            beds = np.sin(42*y+7*x+1.2*broad+.48*middle)
            vein = np.exp(-np.abs(noise(9)+.12*middle+.038*pits)*20)
            cut = saturate(pits-1.2)
            mark = 211+13*broad+12*middle+8*beds+9*grain-31*vein+7*pits-25*cut
            stain = saturate(.48*noise(12,6)+.35*pits-.38)
            color = np.stack((mark+7*broad,mark+2*broad,mark-5*broad-16*stain),2)
            depth = .39*middle+.16*pits+.061*grain-.39*vein-.58*cut
            rough = rough+.047*grain+.05*middle+.07*stain
        else:
            # Dry fabric and soft hoses shouldn't show stone veins.
            weave = 2*np.sin(2*np.pi*x*112)*np.cos(2*np.pi*y*94) if index==2 else 0
            mark = 212+9*broad+6*middle+7*grain+5*weave
            color = np.stack((mark+3*middle,mark,mark-3*middle),2)
            depth = .052*weave+.067*grain+.083*middle
            rough = rough+.026*grain+.027*middle
        metal = np.zeros_like(rough)+metal
    else:
        sleeve = index in (6,7)
        glass = index==6
        # Fine marks are sparse, longer scrapes occur in loose parallel
        # groups, and broad strokes of dirt still read after mip filtering.
        scratches = Image.new('L',(n,n))
        pen = ImageDraw.Draw(scratches)
        for _ in range(180 if sleeve else 525):
            a,b = rng.integers(0,n,2)
            angle = rng.uniform(-.9,.9)
            for _ in range(rng.integers(1,4)):
                length = rng.uniform(3,26)
                a,b = a+rng.normal()*4,b+rng.normal()*1.4
                pen.line([a,b,a+length*np.cos(angle),b+length*np.sin(angle)],
                         int(rng.integers(48,240)))
        scuff = np.asarray(scratches)/255
        brush = noise(34,n)
        rub = noise(94,11)
        dust = saturate(.34*broad+.42*middle+.12*pits+.19*rub-.22)
        oil = saturate(.32*noise(28,6)+.2*broad+.14*middle-.28)
        rust = saturate(.42*middle+.34*pits+.14*grain+.22*rub-(.04 if index==5 else .66))
        # Only the plate unwrap reaches this border. Highlights follow actual
        # frame edges and lose continuity where paint and dirt are intact.
        d = np.minimum.reduce((x,y,1-x,1-y))
        corner = saturate(1-d*58)
        joint = np.exp(-((d-.027)*148)**2)
        wear = saturate(corner*1.23+.56*pits+.22*grain+.48*dust+.25*middle-.27)
        wear *= saturate((.06-d)*25)
        wear = np.maximum(wear,.57*scuff)
        if sleeve:
            dust *= .28
            oil *= .17
            rust *= 0
            wear *= .15
        if index==4:
            rust *= .26
        if glass:
            mark = 214+7*broad+3*middle+2*grain+2*brush
            depth = .004*grain+.005*pits
        else:
            mark = 227+10*broad+9*middle+4*pits+6*grain+5*brush
            mark += 39*wear+16*corner-35*joint-25*oil-16*dust
            depth = .134*pits+.043*grain-.235*scuff+.036*brush-.23*rust-.35*joint-.23*wear
        color = np.stack((mark+8*dust-7*rust,mark-9*dust-43*rust,
                          mark-25*dust-67*rust),2)
        rough = rough+.077*dust+.094*rust-.137*wear-.109*oil+.035*grain+.046*middle
        metal = metal-.13*dust-.20*rust+.30*wear-.061*oil+.034*pits
    dy,dx = np.gradient(depth)
    normal = np.stack((-dx,dy,np.ones_like(dy)),2)
    normal = 127.5+127.5*normal/np.linalg.norm(normal,axis=2,keepdims=True)
    orm = np.stack((np.ones_like(x),np.clip(rough,.22,.97),np.clip(metal,0.,.84)),2)*255
    for image in (color,normal,orm):
        tile = np.clip(np.rint(image),0,255).astype('uint8')
        yield np.pad(tile,((GUTTER,GUTTER),(GUTTER,GUTTER),(0,0)),mode='edge')


def texture_maps(group):
    columns = 2 if group else 3
    textures = [np.empty((columns*PITCH,columns*PITCH,3),'uint8') for _ in range(3)]
    for index in range(len(COATS[group])):
        j,i = divmod(index,columns)
        for target,tile in zip(textures,finish_maps(group,index)):
            target[j*PITCH:(j+1)*PITCH,i*PITCH:(i+1)*PITCH] = tile
    for i,image in enumerate(textures):
        output = io.BytesIO()
        Image.fromarray(image).save(output,format='JPEG',quality=90 if i==1 else 87,subsampling=0)
        yield output.getvalue()


def coordinates(vertex,normal,cells,local,group):
    # Default projection is shared in assembly space, before rebasing pivots.
    axis = np.abs(normal).argmax(axis=1)
    u = np.where(axis==0,vertex[:,2],vertex[:,0])
    v = np.where(axis==1,vertex[:,2],89.-vertex[:,1])
    projected = np.column_stack((u,v))/214+.5
    if group>=2:
        return projected
    # Rectangular faces with useful screen area have a complete fitted UV,
    # other shapes retain consistent scale and avoid the rectangular trim.
    uv = np.where(local<0,projected,local)
    columns = 2 if group else 3
    x = np.column_stack((cells%columns,cells//columns))
    return (x+(GUTTER+.5+saturate(uv)*(PITCH-2*GUTTER-1))/PITCH)/columns


def plate_uv(points,faces):
    """Unwrap the six planes in object-local axes, before arbitrary assembly rotations."""
    t = np.asarray(points,dtype='float64')[faces]
    lo,hi = t.min(axis=(0,1)),t.max(axis=(0,1))
    size = hi-lo
    normals = np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0])
    axes = np.abs(normals).argmax(axis=1)
    a = np.where(axes==0,2,0)
    b = np.where(axes==1,2,1)
    fit = (np.minimum(size[a],size[b])>=13) & (np.maximum(size[a],size[b])<=5*np.minimum(size[a],size[b]))
    p = (t-lo)/np.maximum(size,1e-5)
    row = np.arange(len(t))[:,None]
    col = np.arange(3)[None,:]
    uv = np.stack((p[row,col,a[:,None]],1-p[row,col,b[:,None]]),axis=2)
    uv[~fit] = -1
    # Chamfer wear is attached to its face. Bevels that join two large
    # planes pick up a little more bare metal than either of those planes.
    length = np.maximum(1e-7,np.linalg.norm(normals,axis=1))
    edge = saturate((1.-np.max(np.abs(normals),axis=1)/length)*3.5)
    return uv,edge


class Contact:
    """Short, non-directional contact darkening within one fixed assembly."""
    def __init__(self,pieces):
        # A small voxel field gives loose soil and joint recesses a consistent
        # reach regardless of part count. Never bake a moving part onto a base.
        self.pitch = 1.8
        triangles = np.concatenate(pieces)/self.pitch
        self.low = triangles.min((0,1))-5
        triangles -= self.low
        shell = np.zeros(np.ceil(triangles.max((0,1))+6).astype(int),'float32')
        longest = np.max(np.ptp(triangles,axis=1),axis=1)
        for resolution in (2,4,8,16,32,64,128):
            selected = triangles[(longest<=resolution)&(longest>(resolution/2 if resolution>2 else -1))]
            if not len(selected):continue
            u,v = np.triu_indices(resolution+1)
            bary = np.stack([u,v-u,resolution-v],axis=0)/resolution
            samples = (selected.transpose(0,2,1)@bary).transpose(0,2,1)
            cells = np.rint(samples.reshape(-1,3)).astype('int32')
            shell[tuple(cells.T)] = 1
        self.field = gaussian_filter(shell,1.85,mode='constant')

    def shade(self,vertex,normal):
        samples = vertex/self.pitch-self.low+normal*2.15
        density = map_coordinates(self.field,samples.T,order=1,mode='constant')
        return saturate((density-.104)*3.54)


def wear_color(rgb,vertex,normal,contact,edge,group):
    # Blend in pigment space before converting the vertex colors to linear.
    deposit = np.exp(-vertex[:,1,None]/3.4)
    occlusion = contact.shade(vertex,normal)[:,None]
    rgb *= (1-.224*occlusion)*(1-deposit*np.array([.19,.25,.28]))
    if not group:
        bare = np.array([.81,.80,.76])
        rgb += (bare-rgb)*edge[:,None]*(.14+.14*np.sin(vertex[:,0:1]*.41+vertex[:,2:3]*.76)**2)*(1-occlusion)
    return rgb
