"""Builds public/plant.glb: a six-axis robot in separate links with three tools, a press, and one car in the states it goes through.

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
PRESS = mat('press', (.17, .18, .195), .42)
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

# paint atomiser: the bell ends .28 short of the tool point, which is where the paint lands
L['bell'] = join('bell', [
    bevelled('b1', lambda bm: (cyl(bm, .085, .06, (.04, 0, 0), 'x', 32), cyl(bm, .062, .26, (.20, 0, 0), 'x', 32)), SHELL, .006),
    bevelled('b2', lambda bm: (cyl(bm, .072, .07, (.36, 0, 0), 'x', 36), cyl(bm, .044, .08, (.43, 0, 0), 'x', 36, .034)), DARK, .004),
    bevelled('b3', lambda bm: cyl(bm, .026, .035, (.485, 0, 0), 'x', 32, .042), STEEL, .002),
    tube('b4', [(.10, .08, .05), (.22, .16, .10), (.02, .20, .16), (-.18, .12, .20)], .022, DARK)])

# suction frame that carries glass
def frame(bm):
    for y in (-.34, .34): box(bm, (.05, .05, 1.0), (.52, y, 0))
    for z in (-.34, 0, .34): box(bm, (.05, .73, .05), (.52, 0, z))
def cups(bm):
    for y in (-.34, .34):
        for z in (-.42, .42): cyl(bm, .016, .16, (.62, y, z), 'x', 16); cyl(bm, .03, .06, (.735, y, z), 'x', 24, .066)
L['grip'] = join('grip', [
    bevelled('f1', lambda bm: (cyl(bm, .10, .06, (.04, 0, 0), 'x', 32), cyl(bm, .05, .46, (.28, 0, 0), 'x', 28), box(bm, (.12, .2, .2), (.46, 0, 0))), DARK, .006),
    bevelled('f2', frame, STEEL, .005), bevelled('f3', cups, DARK, .002)])

# five spindles that run a wheel's nuts home at once
def spindles(bm):
    for i in range(5):
        a = math.tau * i / 5; y, z = .075 * math.cos(a), .075 * math.sin(a)
        cyl(bm, .034, .30, (.40, y * 1.5, z * 1.5), 'x', 20); cyl(bm, .017, .22, (.66, y, z), 'x', 16)
L['nuts'] = join('nuts', [
    bevelled('n1', lambda bm: (cyl(bm, .10, .06, (.04, 0, 0), 'x', 32), box(bm, (.16, .26, .26), (.14, 0, 0)), cyl(bm, .19, .035, (.24, 0, 0), 'x', 40), cyl(bm, .17, .035, (.55, 0, 0), 'x', 40)), DARK, .006),
    bevelled('n2', spindles, STEEL, .002)])

# ── press: four columns, a crown, a bed, and the slide that comes down ──
X, Y = 1.95, 1.75
def body(bm):
    box(bm, (4.5, 4.1, .82), (0, 0, .41))
    for x in (-X, X):
        for y in (-Y, Y): box(bm, (.62, .62, 3.5), (x, y, 2.5))
    box(bm, (4.7, 4.3, 1.3), (0, 0, 4.87)); box(bm, (3.7, 3.3, .34), (0, 0, 5.66))
def seams(bm):
    """Panel joints, louvres and bolted flanges: what makes a big box read as a machine."""
    for y in (-2.16, 2.16):
        for x in (-1.72, 1.72): box(bm, (.9, .03, .94), (x, y, 4.87))
        for k in range(7): box(bm, (1.9, .05, .055), (0, y, 4.52 + k * .115))
        box(bm, (4.52, .05, .1), (0, y * .955, .74))
        for k in range(5): box(bm, (.7, .04, .05), (1.55, y * .955, .28 + k * .08))
    for x in (-2.36, 2.36):
        for y in (-1.1, 1.1): box(bm, (.03, 1.6, .94), (x, y, 4.87))
    for x in (-X, X):
        for y in (-Y, Y): box(bm, (.72, .72, .12), (x, y, .9)), box(bm, (.72, .72, .12), (x, y, 4.12)), box(bm, (.3, .05, 2.7), (x, y + (.32 if y > 0 else -.32), 2.5))
    for y in (-2.45, 2.45): box(bm, (5.3, .5, .05), (0, y, 4.2))
    for x in (-2.6, 2.6): box(bm, (.5, 5.4, .05), (x, 0, 4.2))
def pipes(bm):
    for i, y in enumerate((-2.2, -2.32, -2.44)): cyl(bm, .035, 3.4, (-2.42, y + .1, 2.45), 'z', 12); cyl(bm, .035, .5, (-2.2, y + .1, .72 + i * .001), 'x', 12)
    for x in (-1.2, .1): cyl(bm, .05, 1.7, (x, 1.1, 5.95), 'y', 16)
def cabinet(bm): box(bm, (.95, .5, 1.9), (3.05, -1.9, .97)); box(bm, (.95, .5, 1.9), (3.05, -1.35, .97))
def doors(bm): box(bm, (.82, .03, 1.7), (3.05, -2.16, .98)); box(bm, (.3, .035, .2), (2.9, -2.165, 1.5))
def ladder(bm):
    for y in (1.2, 1.6): cyl(bm, .025, 4.6, (2.62, y, 2.35), 'z', 10)
    for k in range(14): cyl(bm, .016, .4, (2.62, 1.4, .3 + k * .29), 'y', 8)
def strip(bm):
    for y in (-1.38, 1.38): box(bm, (3.1, .05, .05), (0, y, 4.05))
def rail(bm):
    for z in (4.75, 5.25):
        for y in (-2.68, 2.68): cyl(bm, .022, 5.7, (0, y, z), 'x', 10)
        for x in (-2.83, 2.83): cyl(bm, .022, 5.36, (x, 0, z), 'y', 10)
    for x in (-2.83, -.95, .95, 2.83):
        for y in (-2.68, 2.68): cyl(bm, .022, 1.05, (x, y, 4.73), 'z', 10)
    for x in (-2.83, 2.83): cyl(bm, .022, 1.05, (x, 0, 4.73), 'z', 10)
def drive(bm):
    cyl(bm, .78, .34, (.55, -.35, 6.0), 'y', 56); cyl(bm, .22, .7, (.55, -.35, 6.0), 'y', 32)
    cyl(bm, .3, .95, (-1.05, .3, 6.12), 'x', 40); box(bm, (.9, .7, .2), (-1.05, .3, 5.9))
def die(bm): box(bm, (2.9, 2.5, .3), (0, 0, .97)); box(bm, (2.3, 1.9, .22), (0, 0, 1.2))
def slide(bm):
    box(bm, (3.1, 2.72, .95), (0, 0, 2.62)); box(bm, (2.9, 2.5, .22), (0, 0, 2.05)); box(bm, (2.3, 1.9, .2), (0, 0, 1.85))
def rods(bm):
    for x in (-1.05, 1.05):
        for y in (-.85, .85): cyl(bm, .13, 1.7, (x, y, 3.9), 'z', 28)
GLOW = mat('glow', (1, 1, 1), .5)
L['press'] = join('press', [bevelled('p1', body, PRESS, .03, 3), bevelled('p2', seams, DARK, .006), bevelled('p3', rail, DARK, .002, 1), bevelled('p4', drive, DARK, .012), bevelled('p5', die, STEEL, .02),
    bevelled('p6', pipes, STEEL, .002, 1), bevelled('p7', cabinet, PRESS, .012), bevelled('p8', doors, DARK, .005), bevelled('p9', ladder, STEEL, .002, 1), bevelled('p10', strip, GLOW, .004, 1)])
L['ram'] = join('ram', [bevelled('r1', slide, DARK, .025), bevelled('r2', rods, STEEL, .004)])
L['blank'] = bevelled('blank', lambda bm: box(bm, (2.0, 1.55, .012), (0, 0, 0)), BODY, .003, 1)

# ── car body: bare metal ──
GLASS = mat('glass', (.012, .015, .018), .05); TYRE = mat('tyre', (.014, .014, .015), .72); RIM = mat('rim', (.5, .51, .53), .3, 1)
LAMP = mat('lamp', (.8, .84, .9), .12); TAIL = mat('tail', (.32, .01, .012), .2)
def plain(o):
    """The same mesh without what the importer remembers about it."""
    bm = bmesh.new(); bm.from_mesh(o.data); me = bpy.data.meshes.new('plain'); bm.to_mesh(me); bm.free()
    for m in o.data.materials: me.materials.append(m)
    o.data = me; return o
def pieces(pattern, material):
    """Everything in the model whose name matches, turned nose forward along x with the wheel line at z=0."""
    before = set(sc.objects)
    bpy.ops.import_scene.gltf(filepath=CAR)
    new = [o for o in sc.objects if o not in before]; ks = []
    for o in new:
        # The tyres have no name of their own in the model.
        if o.type == 'MESH' and any(m and m.name.startswith('Tire') for m in o.data.materials): o.name = 'Tyre'
        if o.type == 'MESH' and re.match(pattern, re.sub(r'\.\d+$', '', o.name)):
            only(o); bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM'); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True); ks.append(o)
    print('kept', [o.name for o in ks])
    for o in ks:
        while o.data.uv_layers: o.data.uv_layers.remove(o.data.uv_layers[0])
        o.data.materials.clear(); o.data.materials.append(material(o.name))
        o.data.gltf2_variant_mesh_data.clear()  # the model's other paint colours
        for m in list(o.modifiers): o.modifiers.remove(m)
    for o in new:
        if o not in ks: bpy.data.objects.remove(o)
    o = join('piece', ks) if len(ks) > 1 else plain(ks[0]); only(o)
    o.matrix_world = Matrix.Rotation(math.pi/2, 4, 'Z') @ Matrix.Translation((0, .2385, .1593)); bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return o
def thin(o, ratio):
    only(o); d = o.modifiers.new('d', 'DECIMATE'); d.ratio = ratio; bpy.ops.object.modifier_apply(modifier='d'); return o
def called(o, name): o.name = o.data.name = name; return o
inside = lambda n: SKID if re.search('Interior|Underside', n) else BODY
METAL = r'^(BodyRoofPanel|BodyRearPanelsColor1|BodyPillars|BodyPanelsColor2|BodyHood|BodyHoodTopgrill|BodyHoodInterior01|BodyDoor[RL]Color[12]|BodyUnderside|InteriorCage|InteriorFloor|InteriorRearHatch|InteriorPillar)$'
L['car'] = called(thin(pieces(METAL, inside), .62), 'car')
L['pan'] = called(thin(pieces(r'^(BodyUnderside|InteriorFloor|InteriorCage)$', lambda n: BODY), .6), 'pan')
L['hood'] = called(thin(pieces(r'^BodyHood$', lambda n: BODY), .3), 'hood')
def fitted(n):
    if re.search('Window|Windshield$|Rearwindow|Mirror$', n) and 'Gasket' not in n: return GLASS
    if re.search('Headlights|Turnsignal', n): return LAMP
    if 'Taillights' in n and 'Panels' not in n: return TAIL
    return DARK
L['glass'] = called(thin(pieces(r'^(BodyWindshield|BodyWindshieldGasket|BodyWindowsRearSides|BodyRearwindow|BodyDoor[RL]Window|BodyDoor[RL]WindowGasket|BodyDoor[RL]Mirror(Color[12])?|BodyDoor[RL]Handle0[12]|BodyHeadlights|BodyTaillights|BodyTaillightsPanels|BodyTurnsignalsRear)$', fitted), .6), 'glass')
L['wheels'] = called(pieces(r'^(Wheel(Front|Rear)[LR](Rim|BrakeDisc)|Tyre)$', lambda n: RIM if 'Rim' in n else STEEL if 'Disc' in n else TYRE), 'wheels'); thin(L['wheels'], .4)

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
# Set apart while the shading is worked out, so that nothing darkens its neighbour.
APART = ['car', 'skid', 'pan', 'hood', 'glass', 'wheels', 'bell', 'grip', 'nuts', 'press', 'ram', 'blank']
for i, n in enumerate(APART): L[n].location = (0, 10 + 9 * i, .3)
for n in ('skid', 'glass', 'wheels'): L[n].location = L['car'].location
L['ram'].location = L['press'].location
bpy.context.view_layer.update()
sc.render.engine = 'CYCLES'; sc.cycles.samples = 48; sc.cycles.use_denoising = False
sc.world = bpy.data.worlds.new('w'); sc.world.light_settings.distance = .5
for o in L.values():
    a = o.data.color_attributes.new('ao', 'BYTE_COLOR', 'POINT'); o.data.color_attributes.active_color = a
    only(o); bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
for n, o in L.items(): print(n, len(o.data.polygons), len(o.data.vertices))
for n in APART: L[n].location = (0, 0, 0)
# Lighter copies for everything that is far away, or only seen in the floor.
for n, r in {'base': .3, 'l1': .22, 'cyl': .3, 'pis': .4, 'l2': .22, 'l3': .22, 'l4': .2, 'l5': .3, 'l6': .3, 'gun': .3, 'bell': .5, 'grip': .5, 'nuts': .5, 'car': .2, 'pan': .3, 'glass': .3, 'wheels': .3}.items():
    o = L[n].copy(); o.data = L[n].data.copy(); sc.collection.objects.link(o); o.parent = L[n].parent; called(o, n + '_far'); thin(o, r)
    print(o.name, len(o.data.polygons))
# The page puts the links together itself, so each part goes out standing at its own origin.
for o in sc.objects:
    o.parent = None; o.location = (0, 0, 0)
    if o.name == 'pis_far': o.rotation_euler = L['pis'].rotation_euler
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_yup=False, export_vertex_color='ACTIVE', export_all_vertex_colors=True, export_texcoords=False, export_apply=True, use_selection=True)
