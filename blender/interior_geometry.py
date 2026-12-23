"""Shared Blender primitives in world metres, Z up."""
import bpy
from math import cos,sin,tau
D=bpy.data

def geometry(props):
    def mat(name,c,rough=.6):
        m=D.materials.new(name);m.use_nodes=True;m.diffuse_color=(*c,1)
        bs=m.node_tree.nodes.get('Principled BSDF')
        bs.inputs['Base Color'].default_value=(*c,1);bs.inputs['Roughness'].default_value=rough
        return m

    def mesh(name,vs,faces,m,smooth=True,coll=props):
        g=D.meshes.new(name);g.from_pydata(vs,[],faces);g.update()
        ob=D.objects.new(name,g);coll.objects.link(ob);g.materials.append(m)
        uv=g.uv_layers.new()
        for poly in g.polygons:
            poly.use_smooth=smooth
            k=max(range(3),key=lambda j:abs(poly.normal[j]))
            for i in poly.loop_indices:
                p=g.vertices[g.loops[i].vertex_index].co
                uv.data[i].uv=(p[(k+1)%3]*1.7,p[(k+2)%3]*1.7)
        return ob

    def box(name,c,d,m,edge=.002,rot=0,coll=props):
        vs=[(x*d[0]/2,y*d[1]/2,z*d[2]/2) for z in (-1,1) for x,y in [(-1,-1),(1,-1),(1,1),(-1,1)]]
        faces=[(3,2,1,0),(4,5,6,7)]+[(i,(i+1)%4,(i+1)%4+4,i+4) for i in range(4)]
        ob=mesh(name,vs,faces,m,False,coll);ob.location=c;ob.rotation_euler.z=rot
        if edge:
            b=ob.modifiers.new('Eased edges','BEVEL');b.width=edge;b.segments=3;b.harden_normals=True
        return ob

    def path(name,points,r,m,closed=False):
        curve=D.curves.new(name,'CURVE');curve.dimensions='3D';curve.bevel_depth=r;curve.bevel_resolution=1
        spline=curve.splines.new('POLY');spline.points.add(len(points)-1)
        for v,p in zip(spline.points,points):v.co=(*p,1)
        spline.use_cyclic_u=closed;curve.use_fill_caps=True
        ob=D.objects.new(name,curve);props.objects.link(ob);curve.materials.append(m)
        return ob

    def lathe(name,x,y,z,profile,m):
        n=48
        vs=[(x+r*cos(i*tau/n),y+r*sin(i*tau/n),z+h) for r,h in profile for i in range(n)]
        faces=[(j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i) for j in range(len(profile)-1) for i in range(n)]
        faces.extend([tuple(reversed(range(n))),tuple(range(len(vs)-n,len(vs)))])
        return mesh(name,vs,faces,m)

    return mat,mesh,box,path,lathe
