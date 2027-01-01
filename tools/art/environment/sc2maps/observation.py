"""Explicit review seating for disconnected campaign start locations.

Keep the input profile, navigation, terrain and resource survey immutable.
Only native StartLoc points are eligible. No automatic construction of roads,
ramps or walkability over invisible/triggered platforms.
"""
from copy import copy
from itertools import combinations
from math import hypot
import json
import struct
import subprocess
import tempfile
from source_io import HERE, ROOT
from survey import layout, pk


def seating_error(spec, result):
    """Check the original placements with the same engine used at publication."""
    offset,n=result['fields']
    head=json.dumps({'layout':{**result,'fields':[0,n]}}).encode()
    with tempfile.NamedTemporaryFile(suffix='.bin') as f:
        f.write(struct.pack('<I',len(head))+head)
        f.write(pk.blobs.getbuffer()[offset:offset+n])
        f.flush()
        command=['node','--experimental-strip-types',HERE/'layout-check.mjs']
        check=[dict(id=spec['id'],biome=spec['biome'],file=f.name)]
        p=subprocess.run(command,cwd=ROOT,input=json.dumps(check),text=True,capture_output=True)
        if not p.returncode:return None
        # A broken runtime or missing tool is not a rejected native seat.
        prefix='Error: '+spec['id']+' · '
        for line in p.stderr.splitlines():
            if line.startswith(prefix):return line[len(prefix):]
        raise RuntimeError(p.stderr)



def select_layout(a, cap, report, observation=False, camera_points=False):
    initial={}
    try:
        result=layout(a,cap,initial)
    except ValueError as failure:
        if not observation or not str(failure).startswith('Check start sites '):
            raise
        reason=str(failure)
    else:
        report.update(initial)
        return result

    def points(elements):
        return [tuple(map(float,o.get('Position').split(',')[:2])) for o in elements]
    starts=list(dict.fromkeys(points(a.obj.findall("ObjectPoint[@Type='StartLoc']"))))
    starts=[p for p in starts if 0<=p[0]<a.w and 0<=p[1]<a.h]
    minerals=points(o for o in a.obj.iter('ObjectUnit') if o.get('UnitType','').endswith('MineralField'))
    def rank(pair):
        # Prefer source spawn points near actual deposits; ties retain native order.
        return sum(min((hypot(x-i,y-j) for i,j in minerals),default=0) for x,y in pair)
    if len(starts)>32:
        raise ValueError('Too many native starts for automatic observation review')
    rejected=[]
    pairs=sorted(combinations(starts,2),key=rank)
    if camera_points:
        # Optional capture-only fallback. Only source points are eligible,
        # never round them or move any deposits. Preserve native failure.
        origin=tuple(a.spec['starts'][0])
        authored=points(a.obj.findall("ObjectPoint[@Type='Normal']"))
        candidates=[p for p in dict.fromkeys(authored) if p not in starts
                    and 0<=p[0]<a.w and 0<=p[1]<a.h and hypot(p[0]-origin[0],p[1]-origin[1])>12]
        pairs.extend(sorted(((origin,p) for p in candidates),key=rank))
    for pair in pairs:
        candidate=copy(a)
        candidate.spec={**a.spec,'starts':[list(x)for x in pair]}
        trial={}
        try:
            result=layout(candidate,cap,trial)
        except ValueError as exc:
            if not str(exc).startswith('Check start sites '):
                raise
            rejected.append(dict(pair=pair,reason=str(exc)))
            continue
        failure=seating_error(candidate.spec,result)
        if failure:
            # Only the trial survey was appended to this map's buffer.
            pk.blobs.seek(result['fields'][0])
            pk.blobs.truncate()
            rejected.append(dict(pair=pair,reason=failure))
            continue
        report.update(trial)
        used_marker=pair[1] not in starts
        report['observation']=dict(originalStarts=a.spec['starts'],failure=reason,
            originalSurvey=initial,eligibleSourceStarts=starts,selectedStarts=candidate.spec['starts'],
            rejected=rejected,cameraOnly=used_marker,
            marker=next((o.get('Name') for o in a.obj.findall("ObjectPoint[@Type='Normal']")
                        if used_marker and points([o])[0]==pair[1]),None),
            policy=('Camera only. Source marker used as a temporary second seat.' if used_marker
                    else 'Native StartLoc pair only; not the original match'))
        return result
    raise ValueError('No valid native observation pair: '+reason)
