# Draws the buildings on the first page of the PowerPoint reports (Blender: pip install bpy).
# python3 report-pictures.py curve|slabs 1920 1080 140 out.png, then saved as JPEG in public/churches/<church>/report.
import bpy, math, sys
from mathutils import Vector
which, w, h, samples, out = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), int(sys.argv[4]), sys.argv[5]
bpy.ops.wm.read_factory_settings(use_empty=True)
S=bpy.context.scene; S.render.engine='CYCLES'; S.cycles.device='CPU'; S.cycles.samples=samples; S.cycles.use_denoising=True; S.cycles.max_bounces=6
S.render.resolution_x=w; S.render.resolution_y=h; S.render.filepath=out; S.render.image_settings.file_format='PNG'
S.view_settings.view_transform='AgX'; S.view_settings.look='AgX - High Contrast'; S.view_settings.exposure=0.35
def lin(c): 
    c=c.lstrip('#'); return tuple(((int(c[i:i+2],16)/255)**2.2) for i in(0,2,4))+(1,)
CRIM,WINE,VIO,NAVY,GOLD='#C92745','#7A1730','#7B2E9E','#1D3A5F','#F2B84B'
def mat(name,color,rough=.4,metal=0,coat=0,emit=0,emitc=None,ramp=None,alpha=1,trans=0):
    m=bpy.data.materials.new(name); m.use_nodes=True; n=m.node_tree; b=n.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value=lin(color); b.inputs['Roughness'].default_value=rough; b.inputs['Metallic'].default_value=metal
    b.inputs['Coat Weight'].default_value=coat; b.inputs['Transmission Weight'].default_value=trans
    if emit: b.inputs['Emission Color'].default_value=lin(emitc or color); b.inputs['Emission Strength'].default_value=emit
    if ramp: # colour along the world x (or z) axis
        axis,a0,a1,stops=ramp
        g=n.nodes.new('ShaderNodeNewGeometry'); x=n.nodes.new('ShaderNodeSeparateXYZ'); r=n.nodes.new('ShaderNodeMapRange'); c=n.nodes.new('ShaderNodeValToRGB')
        r.inputs['From Min'].default_value=a0; r.inputs['From Max'].default_value=a1
        n.links.new(g.outputs['Position'],x.inputs[0]); n.links.new(x.outputs[axis],r.inputs[0]); n.links.new(r.outputs[0],c.inputs[0])
        e=c.color_ramp.elements; e[0].color=lin(stops[0][1]); e[0].position=stops[0][0]; e[1].color=lin(stops[-1][1]); e[1].position=stops[-1][0]
        for p,k in stops[1:-1]: q=e.new(p); q.color=lin(k)
        n.links.new(c.outputs[0],b.inputs['Base Color'])
        if emit: n.links.new(c.outputs[0],b.inputs['Emission Color'])
    return m
def mesh(name,v,f,m,smooth=False):
    me=bpy.data.meshes.new(name); me.from_pydata(v,[],f); me.update(); o=bpy.data.objects.new(name,me); S.collection.objects.link(o)
    for k in (m if isinstance(m,list) else [m]): me.materials.append(k)
    if smooth: 
        for p in me.polygons: p.use_smooth=True
    return o
def box(cx,cy,cz,sx,sy,sz,m,rot=0,bev=0):
    v=[(x*sx/2,y*sy/2,z*sz/2) for x in(-1,1) for y in(-1,1) for z in(-1,1)]
    f=[(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)]
    o=mesh('box',v,f,m); o.location=(cx,cy,cz); o.rotation_euler[2]=rot
    if bev: b=o.modifiers.new('b','BEVEL'); b.width=bev; b.segments=3
    return o
white=mat('white','#F3F4F8',.35,coat=.3); red=mat('red',CRIM,.28,.35,coat=.6,ramp=('X',-10,13,[(0,NAVY),(.3,VIO),(.62,CRIM),(1,CRIM)]))
soffit=mat('soffit',CRIM,.3,.1,coat=.5,emit=.22,ramp=('X',-10,13,[(0,VIO),(.45,CRIM),(1,'#E0344F')]))
glass=mat('glass','#20304A',.06,.6,coat=1); lit=mat('lit','#FFDCA8',.5,emit=2.2,emitc='#FFC98A'); gold=mat('gold',GOLD,.2,.9)
floor=mat('floor','#E9EDF4',.16,coat=.5); step=mat('step','#DDE2EC',.35)
mesh('ground',[(-300,-300,0),(300,-300,0),(300,300,0),(-300,300,0)],[(0,1,2,3)],floor)
SHIFT=-.15 if which=='curve' else -.2
def cam(loc,look,lens):
    c=bpy.data.cameras.new('c'); o=bpy.data.objects.new('c',c); S.collection.objects.link(o); o.location=loc; o.rotation_euler=(Vector(look)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); c.lens=lens; c.shift_x=SHIFT; S.camera=o
def skyline(n,x0,x1,y,seed):
    import random; r=random.Random(seed); m=mat('far','#C9D2E2',.8)
    for i in range(n): 
        x=x0+(x1-x0)*i/n; hh=r.uniform(4,17); box(x,y+r.uniform(-8,8),hh/2,r.uniform(3,6),4,hh,m)
if which=='curve':
    N=90
    def P(u): return Vector((-13+27*u, 9-19*u**1.7, 0))
    def H(u): return 3.6+8.2*u**2.1
    def nor(u):
        d=(P(min(1,u+.01))-P(max(0,u-.01))).normalized(); return Vector((d.y,-d.x,0))
    # glass wall and lit floors
    v=[];f=[]
    for i in range(N+1):
        u=i/N; p=P(u)-nor(u)*.9; v+=[(p.x,p.y,0.3),(p.x,p.y,H(u))]
        if i: a=2*i; f.append((a-2,a,a+1,a-1))
    mesh('glass',v,f,glass)
    for lev in range(5):
        v=[];f=[];k=0
        for i in range(N+1):
            u=i/N; z=.9+lev*2.3
            if z+.5>H(u): v+=[];continue
            p=P(u)-nor(u)*.82; v+=[(p.x,p.y,z),(p.x,p.y,z+.16)]
            if k: a=2*k; f.append((a-2,a,a+1,a-1))
            k+=1
        if f: mesh('lit',v,f,lit)
    # fins
    F=78
    for i in range(F):
        u=(i+.5)/F; p=P(u)-nor(u)*.25; n=nor(u); box(p.x,p.y,(H(u)+.3)/2,.13,.95,H(u)-.3,red,math.atan2(n.y,n.x)+math.pi/2)
    # roof shell: overhang to the front, curled lip
    prof=[(3.6,.95),(2.6,.42),(1.2,.12),(-.5,.1),(-4,.8),(-8,1.6)]
    v=[];f=[];M=len(prof)
    for i in range(N+1):
        u=-.04+1.1*i/N; uu=max(0,min(1,u)); p=P(uu)+(P(1)-P(.98)).normalized()*max(0,u-1)*30; n=nor(uu); k=.55+.75*uu
        for a,b in prof: q=p+n*a*k; v.append((q.x,q.y,H(uu)+b*k))
    for i in range(N):
        for j in range(M-1): a=i*M+j; f.append((a,a+1,a+M+1,a+M))
    o=mesh('roof',v,f,[white,soffit],True); so=o.modifiers.new('s','SOLIDIFY'); so.thickness=.34; so.offset=-1; so.use_even_offset=True; so.material_offset=0
    sub=mesh('under',[(x,y,z-.37) for x,y,z in v],[tuple(reversed(t)) for t in f],soffit,True)
    # plinth and steps
    for s in range(4):
        v=[];f=[]
        for i in range(N+1):
            u=i/N; n=nor(u); a=P(u)+n*(1.5+s*.75); b=P(u)-n*6; z=.44-.11*s
            v+=[(a.x,a.y,0),(a.x,a.y,z),(b.x,b.y,z)]
            if i: q=3*i; f+=[(q-3,q,q+1,q-2),(q-2,q+1,q+2,q-1)]
        mesh('step',v,f,step)
    # tower with the cross
    box(-4.2,13,8.5,1.5,3.2,17,white,.25,.05); box(-3.25,13,8.2,.35,3.3,16.4,red,.25)
    box(-4.2,11.2,18.9,.2,.2,3.8,gold,.1); box(-4.2,11.2,19.6,1.7,.2,.2,gold,.1)
    skyline(16,-75,60,70,4); cam((-9.5,-22,1.3),(2.2,0,6.6),22)
else: # stacked slabs, warm hall behind glass
    red2=mat('red2',CRIM,.26,.3,coat=.35,ramp=('Z',0,16,[(0,'#5B1F86'),(.5,'#B01F4A'),(1,CRIM)]))
    def slab(x0,x1,y0,y1,z,t,m,b=.08): box((x0+x1)/2,(y0+y1)/2,z+t/2,x1-x0,y1-y0,t,m,0,b)
    levels=[(-4,22,-1,14,3.6),(-8,20,-4,13,7.4),(-2,24,-2.5,14,11.2)]
    for i,(x0,x1,y0,y1,z) in enumerate(levels):
        slab(x0,x1,y0,y1,z,.75,white); slab(x0+.12,x1-.12,y0+.12,y1,z-.07,.07,soffit,0)
        zz=z-3.05; slab(x0+3,x1-2,y0+2.4,y1-1,zz,2.95,glass,0); slab(x0+3.02,x1-2,y0+2.36,y0+2.4,zz+2.55,.14,lit,0)
        k=int((x1-x0-5)/.62)
        for q in range(k):
            if (q+i)%7<4: box(x0+3.2+q*.62,y0+1.75,zz+1.48,.12,.6,2.95,red2)
    slab(4.2,8.2,-5.2,2,0,16.4,red2,.06); box(6.2,-5.28,11.6,.26,.12,5.6,gold); box(6.2,-5.3,12.7,2.3,.13,.26,gold)
    for s in range(5): slab(-9+s*.6,24,-9+s*.8,14,0,.13*(s+1),step,.01)
    skyline(18,-90,70,75,9); cam((-12.5,-23,1.7),(4.2,0,6.6),25)
W=bpy.data.worlds.new('w'); S.world=W; W.use_nodes=True; n=W.node_tree; bg=n.nodes['Background']
t=n.nodes.new('ShaderNodeTexCoord'); x=n.nodes.new('ShaderNodeSeparateXYZ'); r=n.nodes.new('ShaderNodeValToRGB'); n.links.new(t.outputs['Generated'],x.inputs[0]); n.links.new(x.outputs['Z'],r.inputs[0]); n.links.new(r.outputs[0],bg.inputs[0])
e=r.color_ramp.elements; e[0].color=(1,1,1,1); e[0].position=0; e[1].color=lin('#AFC0DD'); e[1].position=.75; bg.inputs[1].default_value=.8
su=bpy.data.lights.new('s','SUN'); su.energy=5; su.angle=.05; su.color=(1,.95,.9); o=bpy.data.objects.new('s',su); S.collection.objects.link(o); o.rotation_euler=(math.radians(52),0,math.radians(-38))
bpy.ops.render.render(write_still=True)
