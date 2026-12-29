"""PLACEHOLDER_WC3. Author a private idle on the supplied unmounted skeleton.

Coordinates are in the source rig's frame (+X forward, +Y left, +Z up).
The existing exporter converts the assembled scene to glTF once.
"""
import math
import numpy as np

KNIGHT = 'war3.w3mod:_hd.w3mod:units/undead/evilarthasmountless/evilarthasmountless.mdx'
THRONE = 'war3.w3mod:_hd.w3mod:doodads/icecrown/terrain/icecrownthrone/icecrownthrone.mdx'
DURATION = 12800
# Shared source-space height of the ice under the heel of the open hand.
PALM_REST = 49.45


def unit(v):
    return v / np.linalg.norm(v)


def turn(axis, degrees):
    angle = math.radians(degrees) / 2
    q = np.zeros(4)
    q[axis] = math.sin(angle)
    q[3] = math.cos(angle)
    return q


def compose(a, b):
    v = a[3]*b[:3] + b[3]*a[:3] + np.cross(a[:3], b[:3])
    return np.r_[v, a[3]*b[3] - a[:3]@b[:3]]


def local(parent, world):
    return compose(parent * [-1, -1, -1, 1], world)


def aim(source, target):
    a, b = unit(source), unit(np.array(target, dtype=float))
    return unit(np.r_[np.cross(a, b), 1 + a@b])


def rotate(q, v):
    return v + 2*np.cross(q[:3], np.cross(q[:3], v) + q[3]*v)


def recut(mesh, positions):
    # Keep the original UV seams and hard edges. Derive normals from the new
    # facets so the ice needle highlights follow the resized silhouette.
    faces = mesh['indices'].reshape(-1, 3)
    a, b, c = positions[faces].transpose(1, 0, 2)
    normals = np.zeros_like(positions)
    area = np.cross(b-a, c-a)
    for indices in faces.T:
        np.add.at(normals, indices, area)
    length = np.linalg.norm(normals, axis=1, keepdims=True)
    mesh['normals'] = np.divide(normals, length, out=mesh['normals'].copy(), where=length>1e-7)
    mesh['vertices'] = positions.astype(np.float32)


def fit_throne(mesh):
    # Source landmarks: paving 39, seat 68, arm caps 80, central spire 386.
    # Keep the sitting pocket rectangular. Taper only the outer ice field
    # and stair apron to fit the circular bearing underneath.
    x, y, z = mesh['vertices'].T
    forward = np.interp(x, [-250,-150,-105,-53,-36,15,226], [-39,-30,-17,11,16,37,48])
    forward -= np.clip((z-82)*.19,0,6) * np.clip((-x-66)/34,0,1)
    lateral = np.sign(y)*np.interp(abs(y), [0,32,56,90,205], [0,20,33,39,49])
    height = np.interp(z, [-6,39,68,80,118,175,295,387], [-3.5,0,31.5,50,67,82,107,127])

    # The camera frames the plinth-to-spire height. Expand the shoulders
    # of the backrest and the supports without resizing the rider or moving
    # the seat, planted blade, boots or the rotating shelf's footprint.
    def ramp(v,lo,hi):
        a = np.clip((v-lo)/(hi-lo),0,1)
        return a*a*(3-2*a)

    back = ramp(z,76,145)
    lateral *= 1+.19*back
    sides = ramp(abs(y),24,34)*ramp(z,40,68)*(1-ramp(z,87,117))*ramp(x,-118,-86)
    lateral += np.sign(y)*sides*np.interp(abs(y),[32,56],[2.1,5.8])

    # Source +Y is the open hand. Level the ice cap under the palm, rounding
    # its inner corner away from the thumb. Keep the sword-side profile.
    arms = sides*(1-ramp(abs(y),58,78))
    reach = np.where(y>0,9.6,6.4-1.8*ramp(abs(y),44,58))
    forward += arms*reach*ramp(x,-97,-52)*(1-ramp(x,-42,14))
    cap = arms*ramp(z,67,79)
    height += cap*np.where(y>0,0,5.8-.9*ramp(forward,10,18))
    ledge = ramp(y,25,31)*(1-ramp(y,56,63))*ramp(x,-120,-112)*(1-ramp(x,-42,-37))
    lateral += 2.6*ledge*ramp(x,-90,-54)*(1-ramp(y,32,44))*ramp(z,57,74)
    surface = ledge*ramp(z,76,79.25)*(1-ramp(z,81.5,86))
    height += (PALM_REST-height)*surface

    radius = np.hypot(forward,lateral)
    span = 10+3*ramp(z,46,78)
    ratio = (34 + span*np.tanh((radius-34)/span))/np.maximum(radius,34)
    ratio[radius<34] = 1
    recut(mesh, np.column_stack((forward*ratio, lateral*ratio, height)))


def place_sword(mesh,grip):
    # Register the actual pommel and tip, keeping the guard broad enough to
    # read from the front. The blade runs outside the right knee and greave.
    def basis(axis, across):
        axis = unit(axis)
        face = unit(np.cross(across, axis))
        return np.column_stack((axis,face,np.cross(axis,face)))

    original = np.array([-11.7,-33.8,55.5])
    blade = np.array([111.2,-27,65.3])-original
    tip = np.array([28,-32,.08])
    pommel = grip + (grip-tip)*.104
    planted = tip-pommel
    src = basis(blade, [0,0,1])
    dst = basis(planted, [.55,1,0])
    fit = np.diag([np.linalg.norm(planted)/np.linalg.norm(blade),.73,.73])
    recut(mesh, (mesh['vertices']-original) @ src @ fit @ dst.T + pommel)


def expression(nodes):
    # A low inner brow, lifted lower lid, slight asymmetry at the cheek.
    # The smile only breaks the closed lip line once per long idle.
    def sculpt(name,rest,smirk=(0,0,0)):
        curve = [(0,0),(3800,0),(4370,.22),(4870,.88),(5280,1),(6010,.74),(6790,.08),(7390,0),(DURATION,0)]
        keys = [(ms,tuple(np.array(rest)+np.array(smirk)*value)) for ms,value in curve]
        nodes[name+'_bind_jnt']['tracks']['KGTR'] = (1,-1,keys)

    for side,sign in [('L',1),('R',-1)]:
        weight = 1 if side=='R' else .28
        sculpt(side+'_inr_eyebrow',(.02,-sign*.13,-.40))
        sculpt(side+'_mid_eyebrow',(.02,-sign*.08,-.23), (0,0,.09*weight))
        sculpt(side+'_otr_eyebrow',(0,sign*.07,.12), (0,0,.11*weight))
        sculpt(side+'_cheek',(-.12,sign*.10,.12),(.06,sign*.12,.26*weight))
        sculpt(side+'_cheek_02',(-.04,0,.04),(0,0,.33*weight))
        sculpt(side+'_nostril',(0,sign*.035,0),(.06,sign*.04,.065*weight))
        sculpt(side+'_lip_corner',(-.04,sign*.1,.06*weight),(-.22*weight,sign*.26*weight,.48*weight))
        sculpt(side+'_upr_lip',(0,0,.02),(-.12*weight,0,.34*weight))
        sculpt(side+'_upr_lip_02',(0,0,0),(0,0,.2*weight))
        sculpt(side+'_lwr_lip_01',(0,0,0),(-.08*weight,sign*.08,.13*weight))
        # Keep the irises above the dipped chin. A short blink closes the
        # lids over the actual eyeballs, including their luminous pupils.
        gaze = [(0,2),(2600,2),(2780,-1.6),(4230,-1.6),(4460,2),(10350,2),(10550,3),(DURATION,2)]
        nodes[side+'_eye_bind_jnt']['tracks']['KGRT'] = (1,-1,[
            (ms,tuple(compose(turn(2,a-sign*.8),turn(1,-9)))) for ms,a in gaze])
        for part,opened,shut in [('upr',-4,20),('lwr',-2,-10)]:
            lid = nodes[f'{side}_{part}_eyelid_bind_jnt']
            lid['tracks']['KGRT'] = (1,-1,[
                (ms,tuple(compose(turn(0,sign*6),turn(1,a))))
                for ms,a in [(0,opened),(4920,opened+2),(6040,opened),(8670,opened),
                             (8750,shut),(8790,shut),(8940,opened),(DURATION,opened)]])
    sculpt('M_upr_lip',(0,0,0),(0,0,.13))
    sculpt('M_lwr_lip',(0,0,.02),(-.04,0,-.11))
    sculpt('chin',(.04,0,0),(-.09,0,-.15))
    sculpt('lwr_teeth',(0,0,0),(-.08,0,-.12))


def drape(vertices):
    # Pin the centre panel behind the cuirass. Route each outside panel
    # around its armrest, leaving a free hem instead of folding it under him.
    x,y,z = vertices.T
    drop = np.clip((86-z)/69,0,1)
    width = 17+drop*26
    wing = np.clip((abs(y)/width-.31)/.57,0,1)
    tuck = np.clip((86-z)/22,0,1)
    edge = -13 + wing*(7+18*drop) + wing*1.5*np.sin(y*.58+z*.15)
    centre = np.interp(z,[0,62,82,100],[51,65,82,100])
    hem = np.interp(z,[0,32,68,86,100],[23,39,68,86,100])
    # Turn outward before reaching the arm caps (source height ~69 in this
    # bind frame). Only the trailing cloth is loose enough for a full gust.
    wrap = np.clip((85-z)/15,0,1)
    wrap = wrap*wrap*(3-2*wrap)
    lateral = y*(1-wrap) + wrap*(y*.30 + np.sign(y)*wing*(33-2*drop))
    return np.column_stack((x*(1-tuck)+edge*tuck,lateral,centre+(hem-centre)*wing))


def rest_left_arm(model,nodes,pivot,offset,recline,arm,forearm,palm,shoulder,breathing):
    # Use the glove, not the lower spike of the separate vambrace, as the
    # support reference. The knuckles and fingers curl over the front edge.
    root = pivot['bone_turret']
    upper,elbow,wrist = (pivot[k] for k in ('L_upr_arm_bind_jnt','L_lwr_arm_bind_jnt','bone_hand_left'))
    hand = (root + offset + rotate(recline,upper-root+shoulder)
            + rotate(arm,elbow-upper) + rotate(forearm,wrist-elbow))
    skin = next(g for g in model['geosets'] if g['lod']==0 and g['lodName'].endswith(':main_geo'))
    joint = nodes['bone_hand_left']['objectId']
    weight = ((skin['skinJoints']==joint)*skin['skinWeights']).sum(axis=1)
    x,y,z = (hand+rotate(palm,skin['vertices'][weight>=245]-wrist)).T
    underside = z[(x>=17)&(x<=21)&(y>=25)&(y<=31.5)]
    if not len(underside):
        raise ValueError('Left palm does not reach the throne support')
    # A shallow impression in the frost gives a broad contact patch.
    shoulder = shoulder + rotate(recline*[-1,-1,-1,1],np.array([0,0,PALM_REST-.52-underside.min()]))

    # Invert the ribcage's small pitch at the shoulder socket, keeping both
    # the position and orientation of the resting arm fixed across the loop.
    rest = pivot['L_shoulder_bind_jnt']-pivot['bone_chest']
    tracks = nodes['L_shoulder_bind_jnt']['tracks']
    moves, rotations = [], []
    for i,pitch in enumerate(breathing):
        ms = i*DURATION//(len(breathing)-1)
        counter = turn(1,-pitch)
        moves.append((ms,tuple(rotate(counter,rest+shoulder)-rest)))
        rotations.append((ms,tuple(counter)))
    tracks['KGTR'] = (1,-1,moves)
    tracks['KGRT'] = (1,-1,rotations)


def seat_knight(model):
    nodes = {n['name']:n for n in model['nodesByOid'].values()}
    pivot = {k:model['pivots'][n['objectId']] for k,n in nodes.items()}
    model['sequences'] = [dict(name='Throne Idle',startMs=0,endMs=DURATION,moveSpeed=0,nonLooping=False)]
    model['geosetAlpha'] = {}
    for node in nodes.values():
        node['tracks'] = {}

    def key(name,value,channel='KGRT'):
        nodes[name]['tracks'][channel] = (1,-1,[(0,tuple(value)),(DURATION,tuple(value))])

    def motion(name,axis,values):
        step = DURATION//(len(values)-1)
        nodes[name]['tracks']['KGRT'] = (1,-1,[(step*i,tuple(turn(axis,a))) for i,a in enumerate(values)])

    # Keep the pelvis planted as the upper body leans back into the ice.
    offset = np.array([-1.45,0,-18.8])
    recline = turn(1,-5.3)
    for root in ['pelvis_bind_jnt','bone_turret']:
        key(root,offset,'KGTR')
    key('bone_turret',recline)
    breathing = [0,-.37,0,-.46,0,-.29,0,-.41,0]
    motion('bone_chest',1,breathing)
    motion('neck_bind_jnt',1,[10,9.8,10,8.3,9.2,10,10.3,10.1,10])
    motion('bone_head',2,[6,6.5,4,5.2,6,6.3,6,6.4,6])
    key('hd_anim_bind_jnt',turn(1,4.5))
    expression(nodes)
    key('M_loincloth_01_bind_jnt',turn(1,-44))
    key('M_loincloth_02_bind_jnt',turn(1,41))

    for side,sign,hand in [('R',-1,'right'),('L',1,'left')]:
        # Bend the thigh from its bind direction, then solve calf and boot
        # rotations in world space. The boots remain flat throughout the idle.
        thigh = compose(turn(2,sign*23),turn(1,-84))
        calf = compose(turn(2,sign*4),turn(1,-13.5))
        key(side+'_leg_01_bind_jnt',thigh)
        key(side+'_leg_02_bind_jnt',local(thigh,calf))
        key('bone_leg_'+hand,local(calf,turn(2,sign*14)))

        upper, lower, wrist = side+'_upr_arm_bind_jnt',side+'_lwr_arm_bind_jnt','bone_hand_'+hand
        shoulder = np.array([.9,sign*1.5,-.45 if side=='R' else -2.9])
        arm = aim(pivot[lower]-pivot[upper],[7,sign*8,-12])
        axis = pivot[wrist]-pivot[lower]
        if side=='R':
            key('R_shoulder_bind_jnt',shoulder,'KGTR')
            forearm = aim(axis,[14,-3,5.3])
            palm = turn(1,-90)
        else:
            # Roll about the forearm's own axis to clear the wrist ornament
            # without altering bone lengths or twisting the hand with it.
            half = math.radians(58)/2
            roll = np.r_[unit(axis)*math.sin(half),math.cos(half)]
            forearm = compose(aim(axis,[15,3.4,-5]),roll)
            palm = compose(turn(0,-10),compose(turn(1,34),compose(turn(0,90),turn(1,-82))))
            rest_left_arm(model,nodes,pivot,offset,recline,arm,forearm,palm,shoulder,breathing)
        key(upper,local(recline,arm))
        key(lower,local(arm,forearm))
        key(wrist,local(forearm,palm))
        for finger in ['ind','mid','rng','pnk']:
            for j,angle in enumerate([47,43,44] if side=='R' else [17,24,14],1):
                key(f'{side}_{finger}_finger_{j:02}_bind_jnt',turn(0,-sign*angle))
        key(side+'_tmb_01_bind_jnt',turn(1,17))
        if side=='R':
            # Derive the sword location from the posed hand and the source
            # grip offset. Its tip stays planted while the knight breathes.
            root = pivot['bone_turret']
            grip = (root + offset + rotate(recline,pivot[upper]-root+shoulder)
                    + rotate(arm,pivot[lower]-pivot[upper])
                    + rotate(forearm,pivot[wrist]-pivot[lower])
                    + rotate(palm,pivot['weapon_bind_jnt']-pivot[wrist]))

    # The source model points its emission slot at the diffuse sheet. That
    # would illuminate the skin and armour uniformly, flattening the brow.
    slots = model['materials'][0]['layers'][0]['texSlots']
    if slots.get(3)==slots[0]:
        slots.pop(3)
    cloth = [n['objectId'] for name,n in nodes.items() if '_cape_' in name]
    model['pivots'][cloth] = drape(model['pivots'][cloth])

    for mesh in model['geosets']:
        if mesh['lod'] != 0:
            continue
        if mesh['lodName'].endswith(':weapon_geo'):
            place_sword(mesh,grip)
        elif mesh['lodName'].endswith(':cape_geo'):
            recut(mesh,drape(mesh['vertices']))


def assemble(model,throne):
    seat_knight(model)
    mesh = next(g for g in throne['geosets'] if g['lod']==0)
    fit_throne(mesh)
    # One rigid world-space attachment. It shares the high-resolution glTF
    # and turntable with the rider, never the animated torso or a horse joint.
    index = len(model['pivots'])
    model['nodesByOid'][index] = dict(name='ice_throne',parentId=-1,objectId=index,tracks={})
    model['pivots'] = np.vstack((model['pivots'],[0,0,0]))
    mesh['skinJoints'] = np.zeros((len(mesh['vertices']),4),dtype=np.uint16)
    mesh['skinJoints'][:,0] = index
    mesh['skinWeights'] = np.zeros_like(mesh['skinJoints'],dtype=np.float32)
    mesh['skinWeights'][:,0] = 255
    material = throne['materials'][mesh['materialId']]
    for layer in material['layers']:
        layer['texSlots'] = {slot:i+len(model['textures']) for slot,i in layer['texSlots'].items()}
        layer['textureId'] += len(model['textures'])
    mesh['materialId'] = len(model['materials'])
    mesh['lodName'] = 'icecrown_throne_geo'
    model['textures'].extend(throne['textures'])
    model['materials'].append(material)
    model['geosets'].append(mesh)
    return model
