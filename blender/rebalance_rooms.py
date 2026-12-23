"""Rebalance the shell in Blender world coordinates before rotating for glTF."""
import bpy,random
from mathutils import Vector

def retile(obj,lo,hi,front,back):
    # Recut boards in metres rather than stretching the floor UVs.
    rng=random.Random(obj.name)
    g=obj.data
    inv=obj.matrix_world.inverted()
    vs=[];fs=[];attrs=[]
    rows=round((back-front)/.185)
    step=(back-front)/rows
    for row in range(rows):
        a=lo
        while a<hi-.001:
            b=min(hi,a+rng.uniform(.55 if a==lo else 1.1,1.76))
            if hi-b<.32:b=hi
            n=len(vs)
            y=front+step*row
            for z in (-.169,0):
                for x,t in [(a+.001,y+.0015),(b-.001,y+.0015),(b-.001,y+step-.0015),(a+.001,y+step-.0015)]:
                    vs.append(inv@Vector((x,t,z)))
            fs.extend(tuple(n+i for i in f) for f in [(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)])
            attrs.append((rng.randrange(len(g.materials)),rng.random(),rng.random()))
            a=b
    g.clear_geometry();g.from_pydata(vs,[],fs);g.update()
    uv=g.uv_layers.active or g.uv_layers.new()
    for f in g.polygons:
        idx,u,v=attrs[f.index//6];f.material_index=idx
        for i in f.loop_indices:
            x,h,z=vs[g.loops[i].vertex_index]
            uv.data[i].uv=(x/2.4+u+h*.41,z/.63+v+h*.61)
    g.update()

def resize_rooms(scene):
    D=bpy.data
    for n,lo,hi,front,back in [
        ('Bedroom_1',-8.5,-3,-5.9,-1.8),('Bedroom_2',-3,1.6,-5.9,-1.8),
        ('Bedroom_3',1.6,5.5,-5.9,-1.8),('Living_Main',-8.5,-.15,-1.72,5.74),
        ('Living_Family',-.15,5.5,-1.72,5.74)]:
        retile(D.objects['Floor_'+n],lo,hi,front,back)
        base=D.objects['Floor_Base_'+n]
        world=base.matrix_world.copy();inv=world.inverted()
        for vertex in base.data.vertices:
            p=world@vertex.co
            p.x=lo if p.x<world.translation.x else hi
            p.y=front if p.y<world.translation.y else back
            vertex.co=inv@p
    for ob in list(scene.objects):
        if ob.type!='MESH' or ob.name.startswith(('Floor_','Wet_')):continue
        world=ob.matrix_world.copy();inv=world.inverted()
        x,y,z=world.translation
        if ob.name in ('Skirting.036','Skirt cap.036','Ceiling fascia.036','Shadow gap.036'):
            D.objects.remove(ob,do_unlink=True);continue
        if ob.name.startswith(('Skirt','Ceiling fascia','Shadow gap','Bedroom_Divider')):
            for vertex in ob.data.vertices:
                p=world@vertex.co
                if p.y<-2.7 and abs(p.x-2.4)<.14:p.x-=.8
                if -3.22<p.y<-2.7:p.y+=1.2
                vertex.co=inv@p
        elif ob.name.startswith('Ceiling'):
            for vertex in ob.data.vertices:
                p=world@vertex.co
                if -3.22<p.y<-2.22:p.y+=1.2
                elif abs(y+1.84)<.02:p.y+=1.2
                elif abs(y-.32)<.02:p.y+=.8
                elif abs(y-2.48)<.02:p.y+=.4
                vertex.co=inv@p
        elif -3.2<y<-2.8:
            world.translation.y+=1.2
            ob.matrix_world=world
    bpy.context.view_layer.update()

def services(scene,kit,shell):
    mat,mesh,box,path,lathe=kit
    D=bpy.data
    # Remove the former common WC and its trim, infill with a continuous wall.
    for ob in list(scene.objects):
        n=ob.name
        x,y,z=ob.matrix_world.translation
        if (n.startswith(('Wet_Bath_2','Wet_Area_Divider_2','Wet_Area_Front_Seg','Wet_Area_Front_Header.001'))
            or (x>7.21 and abs(y+1.8)<.18 and n.startswith(('Door ','Lever','Spindle','Backplate','Architrave','Threshold')))
            or (x>5.53 and y< -1.56 and n.startswith(('Skirt','Shadow gap','Ceiling fascia')))
            or n.startswith(('Shadow gap.025','Ceiling fascia.025'))):
            D.objects.remove(ob,do_unlink=True)
    plaster=D.materials['Mineral plaster'];oak=D.materials['M_Walnut_Cabinet']
    stone=D.materials['M_Quartz'];trim=D.materials['Eggshell trim']
    dark=D.materials['Window seal'];metal=D.materials['M_Bronze_Metal']
    light=D.materials['Indirect warm white']
    for l,r in [(5.42,5.84),(6.76,8.34)]:
        box('Wet_Area_Front_Seg',((l+r)/2,-1.8,1.425),(r-l,.16,2.85),plaster,.003,coll=shell)
    for l,r in [(5.58,5.79),(6.81,8.32)]:
        for y in (-1.89,-1.71):
            box('Stone skirting',((l+r)/2,y,.047),(r-l,.018,.094),stone,.001)
    for x in (5.59,8.33):
        box('Stone skirting',(x,-3.81,.047),(.017,3.815,.094),stone,.001)
    # Single independent kitchen facing the entry, with a recessed sliding partition.
    box('Galley end',(6.917,.04,1.34),(2.842,.122,2.68),plaster,.004,coll=shell)
    box('Galley side',(5.5,.795,1.339),(.126,1.512,2.678),plaster,.004,coll=shell)
    box('Galley transom',(5.5,2.537,2.51),(.125,1.964,.34),plaster,.003,coll=shell)
    glass=mat('Reeded partition',(.48,.59,.6),.34)
    bs=glass.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Alpha'].default_value=.34
    glass.surface_render_method='DITHERED'
    for y in (1.58,2.5):
        box('Slider stile',(5.466,y,1.16),(.049,.03,2.32),metal,.002)
    for z in (.032,2.30):
        box('Slider rail',(5.466,2.04,z),(.05,.886,.049),metal,.002)
    box('Slider glass',(5.466,2.04,1.166),(.013,.89,2.208),glass,.001)
    box('Slider pull',(5.427,2.46,1.11),(.033,.024,.38),metal,.004)
    box('Galley plinth',(8.05,2.90,.062),(.466,5.46,.12),dark,.002)
    for j in range(9):
        y=.51+.598*j
        box('Galley base',(8.013,y,.489),(.595,.594,.746),oak,.004)
        box('Galley pull',(7.707,y,.808),(.022,.55,.022),metal,.002)
        if j not in (3,4):
            box('Galley upper',(8.126,y,2.08),(.377,.592,1.02),trim,.005)
            box('Galley LED',(7.991,y,1.558),(.04,.578,.014),light,.002)
    box('Galley worktop',(8.003,2.903,.892),(.653,5.52,.054),stone,.005)
    box('Galley splash',(8.316,2.903,1.243),(.04,5.52,.64),stone,.002)
    box('Hob',(7.992,2.60,.928),(.507,.835,.016),dark,.005)
    for y in (2.4,2.80):
        lathe('Cooking ring',7.99,y,.936,[(.137,0),(.137,.004)],metal)
        lathe('Hob glass',7.99,y,.94,[(.131,0),(.131,.003)],dark)
    box('Extractor',(8.036,2.602,1.695),(.555,1.144,.123),metal,.008)
    box('Flue',(8.126,2.602,2.182),(.377,.518,.852),metal,.008)
    box('Sink rim',(7.977,4.384,.93),(.485,.86,.014),metal,.006)
    box('Sink inset',(7.977,4.384,.94),(.434,.804,.011),dark,.004)
    path('Mixer',[(8.246,4.39,.908),(8.246,4.39,1.235),(8.206,4.39,1.275),(8.05,4.39,1.275),(8.01,4.39,1.235),(8.01,4.39,1.19)],.015,metal)
    # Bath with a dry vanity, WC and walk-in screen.
    mirror=mat('Silvered mirror',(.36,.45,.48),.16)
    box('Vanity',(8.013,-2.72,.469),(.56,1.35,.612),oak,.012)
    box('Vanity top',(8.005,-2.72,.802),(.598,1.39,.054),stone,.007)
    box('Mirror',(8.29,-2.72,1.596),(.047,1.248,1.071),mirror,.009)
    for y in (-3.37,-2.07):
        box('Mirror LED',(8.266,y,1.596),(.03,.019,1.069),light,.002)
    def oval(name,x,y,z,profile,material,sx,sy):
        ob=lathe(name,x,y,z,profile,material)
        for vertex in ob.data.vertices:
            vertex.co.x=x+(vertex.co.x-x)*sx
            vertex.co.y=y+(vertex.co.y-y)*sy
        ob.data.update()
    oval('Basin',7.954,-2.72,.833,[(.128,0),(.193,.062),(.201,.122),(.189,.122),(.166,.052),(.073,.017)],trim,1,1.42)
    path('Basin tap',[(8.209,-2.72,.835),(8.209,-2.72,1.106),(8.083,-2.72,1.106)],.013,metal)
    box('WC cistern',(8.185,-4.022,.414),(.25,.434,.821),trim,.04)
    oval('Ceramic WC',7.886,-4.022,.007,[(.132,0),(.13,.204),(.196,.32),(.198,.397)],trim,1.32,1)
    oval('WC lid',7.878,-4.022,.41,[(.204,0),(.205,.032),(.198,.044)],trim,1.33,1)
    box('Shower screen',(7.467,-4.611,1.062),(1.704,.015,2.114),glass,.002)
    for x in (6.603,8.318):
        box('Screen edge',(x,-4.611,1.063),(.02,.027,2.125),metal,.001)
    box('Drain',(7.118,-5.637,.008),(1.363,.066,.012),metal,.002)
    path('Shower rail',[(7.37,-5.66,.96),(7.37,-5.66,2.2),(7.37,-5.293,2.2)],.013,metal)
    lathe('Rain head',7.37,-5.293,2.152,[(.127,0),(.127,.026),(.055,.047)],metal)
    box('Shower mixer',(7.37,-5.66,.97),(.278,.105,.048),metal,.008)
    for ob in list(scene.objects):
        if ob.type!='CURVE' or ob.name not in ('Basin tap','Mixer','Shower rail'):continue
        bpy.ops.object.select_all(action='DESELECT')
        ob.select_set(True);bpy.context.view_layer.objects.active=ob
        bpy.ops.object.convert(target='MESH')
        g=ob.data
        uv=g.uv_layers.active or g.uv_layers.new()
        for poly in g.polygons:
            k=max(range(3),key=lambda i:abs(poly.normal[i]))
            for i in poly.loop_indices:
                p=g.vertices[g.loops[i].vertex_index].co
                uv.data[i].uv=(p[(k+1)%3],p[(k+2)%3])
