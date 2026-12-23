"""Extract individually purchasable fittings from the furnished B revision."""
import bpy,json,sys
from pathlib import Path
from mathutils import Vector
out=Path(__file__).parent/'fixtures'
out.mkdir(exist_ok=True)
sys.path.insert(0,str(out.parent))
from compact_textures import compact
groups={
'b_counter':('橡木灶台水槽组合',36,('Base unit','Pull','Worktop','Drawer face','Sink','Rim','Drain ring','Strainer','Mixer base','Aerator','Hob','Ring')),
'b_hood':('烟机烟道组合',14,('Hood','Vent')),
'b_cupboard':('奶油白吊柜',16,('High cabinet',)),
'b_vanity':('台盆镜柜组合',22,('Vanity','Basin','Mirror')),
'b_wc':('陶瓷坐便器',12,('Ceramic WC','WC ')),
'b_shower':('玻璃淋浴组合',24,('Shower screen','Screen edge','Rain head','Shower rail','Shower mixer','Drain'))}
scene=bpy.context.scene
scene.render.engine='CYCLES';scene.cycles.samples=5
scene.render.resolution_x=scene.render.resolution_y=240;scene.render.resolution_percentage=100
scene.render.film_transparent=True;scene.render.image_settings.file_format='PNG';scene.render.image_settings.color_mode='RGBA'
cam=scene.camera;cam.data.type='ORTHO'
items=[]
for ob in scene.objects:ob.hide_render=ob.type!='CAMERA'
for key,(name,cost,prefixes) in groups.items():
    bpy.ops.object.select_all(action='DESELECT')
    obs=[o for o in scene.objects if o.type in ('MESH','CURVE') and o.name.startswith(prefixes) and not (key=='b_shower' and o.name.startswith('Drain ring'))]
    assert obs,key
    for o in obs:o.hide_render=False;o.hide_set(False);o.select_set(True)
    bpy.context.view_layer.objects.active=obs[0]
    bpy.ops.object.convert(target='MESH')
    bpy.ops.object.join()
    ob=bpy.context.object;ob.name=key
    pts=[ob.matrix_world@v.co for v in ob.data.vertices]
    lo,hi=[Vector(f(p[i] for p in pts) for i in range(3)) for f in (min,max)]
    center=(lo+hi)*.5;center.z=lo.z
    ob.data.transform(ob.matrix_world);ob.matrix_world.identity()
    for v in ob.data.vertices:v.co-=center
    ob.data.update();bpy.context.view_layer.update()
    file=out/(key+'.glb')
    bpy.ops.export_scene.gltf(filepath=str(file),use_selection=True,export_format='GLB',export_apply=True,export_animations=False)
    if b'"textures":' in file.read_bytes()[:50000]:compact(file)
    items.append(dict(id=key,name=name,cost=cost,coin=cost*19,scale=1,hp=4,cat='厨卫',fit=[round(q,5) for q in (center.x,-center.y,center.z)]))
    target=Vector((0,0,(hi.z-lo.z)/2))
    cam.location=target+Vector((3,-6,3) if key in ('b_counter','b_hood') else (6,-3,3))
    cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler()
    cam.data.ortho_scale=(hi-lo).length*1.09
    scene.render.filepath=str(out/(key+'.png'))
    bpy.ops.render.render(write_still=True)
    ob.hide_render=True
(out/'goods.json').write_text(json.dumps(items,ensure_ascii=False),encoding='utf8')
