"""Builds public/line.glb: one welding robot in separate links, a bare car body, the skid it rides on.

Robot: ABB IRB 6700 links from ros-industrial/abb (Apache-2.0).
Car body: panels of "Car Concept" by Eric Chadwick / DGG (CC BY 4.0), everything but the metal removed.
"""
import bpy, bmesh, math, sys, re
from mathutils import Matrix, Vector, Euler

ABB = sys.argv[1]      # .../abb/abb_irb6700_support/meshes
CAR = sys.argv[2]      # CarConcept.gltf
OUT = sys.argv[3]
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene

def mat(name, col, rough, metal=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*col, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    return m
SHELL = mat('shell', (.80, .80, .79), .38)
DARK = mat('dark', (.035, .037, .04), .46)
STEEL = mat('steel', (.55, .56, .58), .32, 1)
COPPER = mat('copper', (.72, .36, .2), .3, 1)
BODY = mat('body', (.62, .635, .66), .30, 1)
SKID = mat('skid', (.06, .062, .066), .5, .6)

def add(name, me, m=None):
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o)
    if m: me.materials.clear(); me.materials.append(m)
    return o
def only(o):
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
def finish(o, ratio=None, angle=38):
    only(o)
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=2e-4)
    bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=1e-5); bm.to_mesh(o.data); bm.free()
    if ratio:
        d = o.modifiers.new('d', 'DECIMATE'); d.ratio = ratio; bpy.ops.object.modifier_apply(modifier='d')
    o.data.shade_smooth(); o.data.set_sharp_from_angle(angle=math.radians(angle))
    w = o.modifiers.new('w', 'WEIGHTED_NORMAL'); w.keep_sharp = True; bpy.ops.object.modifier_apply(modifier='w')
    return o

def box(bm, size, at, rot=None):
    r = bmesh.ops.create_cube(bm, size=1); M = Matrix.Translation(at) @ (rot or Matrix()) @ Matrix.Diagonal((*size, 1))
    bmesh.ops.transform(bm, matrix=M, verts=r['verts'])
def cyl(bm, r, l, at, axis='z', seg=28, r2=None):
    q = bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=l)
    R = {'z': Matrix(), 'x': Matrix.Rotation(math.pi/2, 4, 'Y'), 'y': Matrix.Rotation(math.pi/2, 4, 'X')}[axis]
    bmesh.ops.transform(bm, matrix=Matrix.Translation(at) @ R, verts=q['verts'])
def bevelled(name, build, m, w=.008, seg=2):
    bm = bmesh.new(); build(bm); me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); o = add(name, me, m)
    only(o); b = o.modifiers.new('b', 'BEVEL'); b.width = w; b.segments = seg; b.limit_method = 'ANGLE'; b.angle_limit = math.radians(50); bpy.ops.object.modifier_apply(modifier='b')
    return finish(o)
def tube(name, pts, r, m, res=10, ring=8):
    c = bpy.data.curves.new(name, 'CURVE'); c.dimensions = '3D'; c.bevel_depth = r; c.bevel_resolution = ring//4; c.resolution_u = res
    s = c.splines.new('BEZIER'); s.bezier_points.add(len(pts)-1)
    for p, q in zip(s.bezier_points, pts): p.co = q; p.handle_left_type = p.handle_right_type = 'AUTO'
    o = bpy.data.objects.new(name, c); sc.collection.objects.link(o); only(o); bpy.ops.object.convert(target='MESH'); o = bpy.context.object
    o.data.materials.clear(); o.data.materials.append(m); o.data.shade_smooth(); return o
def join(name, obs):
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]; bpy.ops.object.join(); o = bpy.context.object; o.name = name; o.data.name = name; return o

# ── robot ──
def stl(name, path, m, ratio):
    bpy.ops.wm.stl_import(filepath=path); o = bpy.context.object; o.name = name; o.data.materials.clear(); o.data.materials.append(m)
    return finish(o, ratio)
V, W = ABB+'/irb6700/visual/', ABB+'/irb6700_200_260/visual/'
L = {}
L['base'] = stl('base', V+'base_link.stl', DARK, .5)
L['l1'] = stl('l1', V+'link_1.stl', SHELL, .5)
L['cyl'] = stl('cyl', V+'cylinder.stl', DARK, .6)
L['pis'] = stl('pis', V+'piston.stl', STEEL, .6)
L['l2'] = stl('l2', W+'link_2.stl', SHELL, .5)
L['l3'] = stl('l3', W+'link_3.stl', SHELL, .55)
L['l4'] = stl('l4', W+'link_4.stl', SHELL, .5)
L['l5'] = stl('l5', V+'link_5.stl', DARK, .8)
L['l6'] = stl('l6', V+'link_6.stl', STEEL, .7)

# plinth under the base: the robot stands on a steel riser
pl = bevelled('plinth', lambda bm: (box(bm, (1.12, .92, .05), (-.12, 0, -.025)), box(bm, (.86, .70, .40), (-.10, 0, -.25)), box(bm, (1.24, 1.04, .03), (-.12, 0, -.465))), SKID, .006)
L['base'] = join('base', [L['base'], pl])

# hoses along the forearm
h1 = tube('h1', [(-.30, .10, .16), (.05, .14, .24), (.45, .13, .235), (.85, .11, .19), (1.12, .08, .16)], .026, DARK)
h2 = tube('h2', [(-.30, .04, .17), (.05, .075, .27), (.45, .07, .265), (.85, .055, .215), (1.12, .03, .18)], .019, DARK)
cl = bevelled('clamps', lambda bm: [box(bm, (.035, .16, .10), (x, .09, z)) for x, z in ((.06, .215), (.46, .215), (.86, .175))], STEEL, .004)
L['l4'] = join('l4', [L['l4'], h1, h2, cl])

# spot-welding gun on the flange: flange at x=0, tips meet at x=.78, z=0
def cframe(bm):
    out = [(.20, .16), (.44, .17), (.44, .235), (.17, .235), (.12, .19), (.12, -.20), (.18, -.265), (.70, -.265), (.815, -.21), (.815, -.10), (.745, -.10), (.745, -.175), (.68, -.205), (.24, -.205), (.20, -.165)]
    vs = [bm.verts.new((x, -.035, z)) for x, z in out]; f = bm.faces.new(vs)
    r = bmesh.ops.extrude_face_region(bm, geom=[f]); bmesh.ops.translate(bm, vec=(0, .07, 0), verts=[v for v in r['geom'] if isinstance(v, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
gun = [bevelled('g1', cframe, STEEL, .007),
       bevelled('g2', lambda bm: (cyl(bm, .10, .05, (.045, 0, 0), 'x', 36), box(bm, (.11, .20, .24), (.10, 0, 0))), DARK, .008),
       bevelled('g3', lambda bm: (box(bm, (.34, .15, .15), (.36, 0, .06)), ), DARK, .012, 3),
       bevelled('g4', lambda bm: (cyl(bm, .062, .40, (.78, 0, .40), 'z', 36), box(bm, (.42, .10, .08), (.60, 0, .255)), cyl(bm, .045, .10, (.78, 0, .63), 'z', 28)), DARK, .007),
       bevelled('g5', lambda bm: (cyl(bm, .020, .19, (.78, 0, .115), 'z', 20), cyl(bm, .030, .05, (.78, 0, .19), 'z', 20), cyl(bm, .020, .10, (.78, 0, -.07), 'z', 20)), COPPER, .003),
       tube('g6', [(.12, .11, .06), (.28, .17, .20), (.50, .13, .34), (.72, .07, .42)], .014, DARK)]
L['gun'] = join('gun', gun)

# ── car body: bare metal ──
before = set(sc.objects)
bpy.ops.import_scene.gltf(filepath=CAR)
new = [o for o in sc.objects if o not in before]
keep = re.compile(r'^(BodyRoofPanel|BodyRearPanelsColor1|BodyPillars|BodyPanelsColor2|BodyHood|BodyHoodTopgrill|BodyHoodInterior01|BodyDoor[RL]Color[12]|BodyUnderside|InteriorCage|InteriorFloor|InteriorRearHatch|InteriorPillar)(\.\d+)?$')
ks = []
for o in new:
    if o.type == 'MESH' and keep.match(o.data.name):
        only(o); bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM'); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); ks.append(o)
print('kept', [o.data.name for o in ks])
for o in ks:
    while o.data.uv_layers: o.data.uv_layers.remove(o.data.uv_layers[0])
    o.data.materials.clear(); o.data.materials.append(BODY if not re.search('Interior|Underside', o.data.name) else SKID)
    for m in list(o.modifiers): o.modifiers.remove(m)
for o in new:
    if o not in ks: bpy.data.objects.remove(o)
car = join('car', ks)
only(car)
# length along x, nose forward, wheel line at z=0
car.matrix_world = Matrix.Rotation(math.pi/2, 4, 'Z') @ Matrix.Translation((0, .2385, .1593)); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
bm = bmesh.new(); bm.from_mesh(car.data); bm.to_mesh(car.data); bm.free()
d = car.modifiers.new('d', 'DECIMATE'); d.ratio = .62; bpy.ops.object.modifier_apply(modifier='d')
L['car'] = car

# ── skid ──
def skid(bm):
    for y in (-.52, .52): box(bm, (4.9, .11, .13), (0, y, -.13))
    for x in (-1.9, -.65, .65, 1.9): box(bm, (.10, 1.04, .09), (x, 0, -.13))
    for x in (-1.45, 1.25):
        for y in (-.52, .52): box(bm, (.09, .09, .26), (x, y, .03))
L['skid'] = bevelled('skid', skid, SKID, .006)

# ── soft contact shading into vertex colours ──
LINK = {'base': (None, (0, 0, 0)), 'l1': ('base', (0, 0, .78)), 'l2': ('l1', (.32, 0, 0)), 'l3': ('l2', (0, 0, 1.125)), 'l4': ('l3', (0, 0, .2)), 'l5': ('l4', (1.1425, 0, 0)), 'l6': ('l5', (.2, 0, 0)), 'gun': ('l6', (0, 0, 0)), 'cyl': ('l1', (-.349, -.194, -.142)), 'pis': ('cyl', (0, 0, 0))}
for n, (p, t) in LINK.items():
    if p: L[n].parent = L[p]
    L[n].location = t
L['pis'].rotation_euler = (.20897, 0, -math.pi/2)
L['car'].location = (0, 6, .3); L['skid'].location = (0, 6, .3)
bpy.context.view_layer.update()
sc.render.engine = 'CYCLES'; sc.cycles.samples = 48; sc.cycles.use_denoising = False
sc.world = bpy.data.worlds.new('w'); sc.world.light_settings.distance = .5
for o in L.values():
    a = o.data.color_attributes.new('ao', 'BYTE_COLOR', 'POINT'); o.data.color_attributes.active_color = a
    only(o); bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
for n, o in L.items(): print(n, len(o.data.polygons), len(o.data.vertices))
L['car'].location = (0, 0, 0); L['skid'].location = (0, 0, 0)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=False, export_vertex_color='ACTIVE', export_all_vertex_colors=True, export_texcoords=False, export_apply=True, use_selection=True)
