"""Verify plan B dimensions from the built Blender scene, in metres."""
import bpy
from mathutils import Vector
D=bpy.data.objects
def limits(name):
    o=D[name]
    pts=[o.matrix_world@Vector(v) for v in o.bound_box]
    return [(min(v[i] for v in pts),max(v[i] for v in pts)) for i in range(3)]
def width(name,i):
    a,b=limits(name)[i]
    return b-a
assert D.get('Entry_anchor')
for name in ['Galley_Window_Glass','Slider glass','Bath tile','Wet tile','Wet_Bath_1_Door','Ceiling slab']:
    assert D.get(name),name
for ob in bpy.context.scene.objects:
    if ob.type not in ('MESH','CURVE'):continue
    assert ob.type=='MESH',ob.name
    assert not ob.name.startswith(('WC','Basin','Vanity','Mirror','Shower','Screen','Drain','Sink','Hood','Hob','Mixer','High cabinet','Base unit','Worktop','Tap','Vent','Ceiling light')),ob.name
    # No geometry inside clear room volumes, excluding wall returns and jambs.
    for a,b,c,d in [(-1.24,1.56,2.75,4.51),(-4.80,-2.77,.08,2.35)]:
        if any(min(hi,r)-max(lo,l)<=.001 for (lo,hi),(l,r) in zip(limits(ob.name),[(a,b),(c,d),(.015,2.62)])):continue
        raise AssertionError(ob.name)
for i,goal in enumerate([17.50,11.53,10.56],1):
    n='Floor_Bedroom_'+str(i)
    area=(width(n,0)-.158)*(width(n,1)-.157)
    print(n,round(area,3))
    assert abs(area-goal)<.05
print('Plan B clearance checks passed')
