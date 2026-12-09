# Nouveau wagonnet du Train de la mine : hiérarchie de l'ancien, version low poly à couleurs plates.
# Usage : blender -b --python tools/wagonnet/build_lowpoly.py -- source.blend sortie.blend
#   source.blend : collections « ancien wagonnet » et « nouveau wagonnet » (modèle HD texturé)
#   sortie.blend : collection « wagonnet » (low poly, couleurs par sommet), l'ancien masqué, la source HD exclue
import bpy, bmesh, mathutils, math, sys, numpy as np
from mathutils import Vector, Matrix
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
SRC = ARGS[0] if ARGS else 'wagonnet_src.blend'
OUT = ARGS[1] if len(ARGS) > 1 else 'wagonnet_lowpoly.blend'
bpy.ops.wm.open_mainfile(filepath=SRC)
D = bpy.data; sc = bpy.context.scene
old = D.collections['ancien wagonnet']; hd = D.collections['nouveau wagonnet']
# l'ancien garde ses objets, renommés « _ancien » pour libérer les noms
for o in list(old.objects): o.name = o.name + '_ancien'
# ---------- textures de couleur (pour la couleur de chaque face) ----------
IM = {}
for m in D.materials:
    if m.use_nodes:
        for n in m.node_tree.nodes:
            if n.type == 'TEX_IMAGE' and n.image and 'BaseColor' in n.image.name:
                im = n.image; w, h = im.size; px = np.array(im.pixels[:], dtype=np.float32).reshape(h, w, 4); IM[m.name] = (px, w, h)
def sample(mat, uv):
    if mat not in IM: return np.array([0.35, 0.25, 0.16])
    px, w, h = IM[mat]; x = int((uv[0] % 1) * (w - 1)); y = int((uv[1] % 1) * (h - 1)); return px[y, x, :3]
# ---------- utilitaires ----------
NEW = D.collections.new('wagonnet'); sc.collection.children.link(NEW)
def empty(name, loc=(0, 0, 0), parent=None, rot=None, size=0.08, kind='PLAIN_AXES'):
    e = D.objects.new(name, None); e.empty_display_type = kind; e.empty_display_size = size; NEW.objects.link(e)
    if parent: e.parent = parent
    e.matrix_world = Matrix.Translation(loc) @ (rot.to_matrix().to_4x4() if rot else Matrix())
    return e
def world_mesh(objs, name):
    # copie des maillages HD, en coordonnées du monde, réunis en un seul
    bm = bmesh.new(); mats = []
    for o in objs:
        me = o.data.copy(); me.transform(o.matrix_world)
        slot_names = [s.material.name if s.material else '' for s in o.material_slots]
        tmp = bmesh.new(); tmp.from_mesh(me)
        lay = tmp.faces.layers.int.get('srcmat') or tmp.faces.layers.int.new('srcmat')
        for f in tmp.faces:
            nm = slot_names[f.material_index] if f.material_index < len(slot_names) else ''
            if nm not in mats: mats.append(nm)
            f[lay] = mats.index(nm)
        tmp.to_mesh(me); tmp.free()
        bm.from_mesh(me); D.meshes.remove(me)
    me = D.meshes.new(name); bm.to_mesh(me); bm.free()
    o = D.objects.new(name, me); NEW.objects.link(o); o['srcmats'] = mats
    return o
def decimate(o, target):
    # 1) fusion des faces coplanaires 2) réduction jusqu'au nombre de triangles voulu
    bpy.context.view_layer.objects.active = o
    for ob in bpy.context.view_layer.objects: ob.select_set(False)
    o.select_set(True)
    m = o.modifiers.new('plan', 'DECIMATE'); m.decimate_type = 'DISSOLVE'; m.angle_limit = math.radians(4); bpy.ops.object.modifier_apply(modifier=m.name)
    tri = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if tri > target:
        m = o.modifiers.new('red', 'DECIMATE'); m.decimate_type = 'COLLAPSE'; m.ratio = target / tri; m.use_collapse_triangulate = True; bpy.ops.object.modifier_apply(modifier=m.name)
    # supprime les éclats (îlots minuscules) laissés par la réduction
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.dissolve_degenerate(bm, dist=0.002, edges=bm.edges[:]); bm.to_mesh(o.data); bm.free()
def colorize(o, mix=0.45, boost=1.08):
    # couleur à plat par face, prise dans la texture HD (moyenne de quelques points), rapprochée de la couleur moyenne de la pièce
    me = o.data; uvl = me.uv_layers.active
    lay = me.attributes.get('srcmat'); mats = list(o.get('srcmats', []))
    fc = []
    for p in me.polygons:
        mat = mats[lay.data[p.index].value] if lay and mats else ''
        uvs = [uvl.data[li].uv for li in p.loop_indices] if uvl else []
        if uvs:
            c = Vector((sum(u[0] for u in uvs) / len(uvs), sum(u[1] for u in uvs) / len(uvs)))
            pts = [c] + [c.lerp(u, 0.5) for u in uvs[:4]]
            col = np.mean([sample(mat, q) for q in pts], axis=0)
        else: col = np.array([0.35, 0.25, 0.16])
        fc.append(col)
    fc = np.array(fc) ** 2.2; mean = fc.mean(axis=0)   # (texture en sRGB -> couleurs linéaires)
    fc = np.clip((fc * (1 - mix) + mean * mix) * boost, 0, 1)
    if 'Col' in me.color_attributes: me.color_attributes.remove(me.color_attributes['Col'])
    ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
    for p in me.polygons:
        for li in p.loop_indices: ca.data[li].color = (*fc[p.index], 1)
    return mean
MAT = D.materials.new('wagonnet_couleurs'); MAT.use_nodes = True
nt = MAT.node_tree; bsdf = nt.nodes['Principled BSDF']; ac = nt.nodes.new('ShaderNodeVertexColor'); ac.layer_name = 'Col'; nt.links.new(ac.outputs['Color'], bsdf.inputs['Base Color']); bsdf.inputs['Roughness'].default_value = 1.0
def finish(o, parent):
    me = o.data
    # plus d'UV ni d'anciennes données : couleurs par sommet seulement
    while me.uv_layers: me.uv_layers.remove(me.uv_layers[0])
    if 'srcmat' in me.attributes: me.attributes.remove(me.attributes['srcmat'])
    me.materials.clear(); me.materials.append(MAT)
    for p in me.polygons: p.use_smooth = False
    mw = o.matrix_world.copy(); o.parent = parent; o.matrix_world = mw
    if 'srcmats' in o: del o['srcmats']
def solid(name, verts, faces, color, parent):
    me = D.meshes.new(name); me.from_pydata(verts, [], faces); me.update(); o = D.objects.new(name, me); NEW.objects.link(o)
    ca = me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
    for li in range(len(me.loops)): ca.data[li].color = (*color, 1)
    me.materials.append(MAT); o.parent = parent; return o
def box(cx, cy, cz, hx, hy, hz, M=None):
    v = [Vector((x, y, z)) for x in (-hx, hx) for y in (-hy, hy) for z in (-hz, hz)]
    v = [(M @ p if M else p) + Vector((cx, cy, cz)) for p in v]
    f = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    return v, f
def merge(parts):
    V, F = [], []
    for v, f in parts: o = len(V); V += v; F += [tuple(i + o for i in t) for t in f]
    return V, F
def ring(r_out, r_in, half_w, n, axis_x=True):
    V, F = [], []
    for i in range(n):
        a = 2 * math.pi * i / n
        for r in (r_out, r_in):
            for s in (-half_w, half_w): V.append(Vector((s, math.cos(a) * r, math.sin(a) * r)))
    for i in range(n):
        j = (i + 1) % n; a, b = 4 * i, 4 * j
        F += [(a, b, b + 1, a + 1), (a + 2, a + 3, b + 3, b + 2), (a, a + 2, b + 2, b), (a + 1, b + 1, b + 3, a + 3)]
    return V, F
def cyl_x(r, half_w, n):
    V = [Vector((s, math.cos(2 * math.pi * i / n) * r, math.sin(2 * math.pi * i / n) * r)) for i in range(n) for s in (-half_w, half_w)]
    F = [(2 * i, 2 * ((i + 1) % n), 2 * ((i + 1) % n) + 1, 2 * i + 1) for i in range(n)]
    F += [tuple(2 * i for i in reversed(range(n))), tuple(2 * i + 1 for i in range(n))]
    return V, F
# ---------- hiérarchie ----------
root = empty('wagonnet', size=0.3, kind='ARROWS')
caisse = empty('caisse', parent=root); essieux = empty('essieux', parent=root); roues = empty('roues', parent=root); reperes = empty('reperes', parent=root)
O = D.objects
PARTS = {
    'caisse_plancher': (['caisse_plancher.001'], 520),
    'caisse_flanc_gauche': (['caisse_flanc_gauche.023', 'caisse_flanc_gauche.029', 'caisse_flanc_gauche.032', 'caisse_flanc_gauche.037', 'caisse_flanc_gauche.038', 'caisse_flanc_gauche.039'], 260),
    'caisse_flanc_droit': (['caisse_flanc_droit.024', 'caisse_flanc_droit.031', 'caisse_flanc_droit.033', 'caisse_flanc_droit.034', 'caisse_flanc_droit.035', 'caisse_flanc_droit.036'], 260),
    'caisse_avant': (['Medieval cart.018'], 60),
    'caisse_arriere': (['Medieval cart.030'], 60),
    'caisse_aileron': (['aileron'], 220),
}
stats = {}
for nm, (src, tgt) in PARTS.items():
    o = world_mesh([O[s] for s in src], nm); decimate(o, tgt); colorize(o); finish(o, caisse); stats[nm] = sum(len(p.vertices) - 2 for p in o.data.polygons)
# banc du pilote (le nouveau chariot n'en a pas) : une planche sur deux tasseaux, à l'arrière du plancher
FLOOR = 0.335; SEAT_Y = 0.28
WOOD = (0.11, 0.06, 0.03); WOOD2 = (0.16, 0.10, 0.05); IRON = (0.03, 0.03, 0.035)
v, f = merge([box(0, SEAT_Y, FLOOR + 0.13, 0.22, 0.11, 0.025), box(-0.17, SEAT_Y, FLOOR + 0.055, 0.025, 0.09, 0.055), box(0.17, SEAT_Y, FLOOR + 0.055, 0.025, 0.09, 0.055)])
o = solid('siege_banc', v, f, WOOD2, caisse); stats['siege_banc'] = 12 * 3 * 2 // 2
# essieux : barres simples (8 pans) d'une roue à l'autre
WY = {'avant': -0.609, 'arriere': 0.612}; WZ = 0.356; WX = 0.407; WR = 0.354
for k, y in WY.items():
    v, f = cyl_x(0.03, WX + 0.02, 8); v = [p + Vector((0, y, WZ)) for p in v]
    o = solid(f'essieu_{k}', v, f, IRON, essieux)
# direction : pivot au centre du volant, axe local Z = axe de la colonne
lo, hi = Vector((0.009, -0.523, 0.291)), Vector((0.009, -0.367, 0.877)); ax = (hi - lo).normalized()
rot = Vector((0, 0, 1)).rotation_difference(ax)
VC = Vector((0.009, -0.359, 0.873))
dirE = empty('direction', VC, root, rot, size=0.2, kind='SINGLE_ARROW')
L = (VC - lo).length
v, f = cyl_x(0.016, L / 2, 6); R90 = Matrix.Rotation(math.radians(90), 4, 'Y'); v = [(R90 @ p + Vector((0, 0, -L / 2))) for p in v]
o = solid('direction_colonne', v, f, IRON, dirE)
parts = []
rg = ring(0.17, 0.145, 0.016, 12); parts.append(([R90 @ p for p in rg[0]], rg[1]))
for i in range(4):
    a = math.pi / 4 + i * math.pi / 2; parts.append(box(math.cos(a) * 0.08, math.sin(a) * 0.08, 0, 0.075, 0.012, 0.01, Matrix.Rotation(a, 3, 'Z')))
parts.append(box(0, 0, 0, 0.03, 0.03, 0.025))
v, f = merge(parts)
o = solid('direction_volant', v, f, WOOD, dirE)
# roues : refaites en low poly (jante 14 pans, 8 rayons, moyeu) ; le nœud de chaque roue = centre, axe de rotation X
WHEEL = {'avant_gauche': (WX, WY['avant']), 'avant_droite': (-WX, WY['avant']), 'arriere_gauche': (WX, WY['arriere']), 'arriere_droite': (-WX, WY['arriere'])}
# couleur des roues : moyenne de la jante HD
hdw = O['roue_arriere_droite_pneu.001']; tmp = world_mesh([hdw], 'tmp_roue'); wmean = colorize(tmp); D.objects.remove(tmp)
WC = tuple(np.clip(wmean * 1.0, 0, 1)); WC2 = tuple(np.clip(wmean * 0.6, 0, 1))
for k, (x, y) in WHEEL.items():
    e = empty(f'roue_{k}', (x, y, WZ), roues, size=0.2, kind='CIRCLE'); e.rotation_euler = (0, math.radians(90), 0)
    e.rotation_euler = (0, 0, 0)
    parts = [ring(WR, WR - 0.05, 0.05, 14), ring(WR + 0.004, WR - 0.012, 0.055, 14)]
    for i in range(8):
        a = 2 * math.pi * i / 8; M = Matrix.Rotation(a, 3, 'X'); parts.append(box(0, 0, 0, 0.016, 0.018, (WR - 0.05) / 2, M))
        parts[-1] = ([p + M @ Vector((0, 0, (WR - 0.05) / 2)) - Vector((0, 0, 0)) for p in parts[-1][0]], parts[-1][1])
    v, f = merge(parts[:1] + parts[2:])
    o = solid(f'roue_{k}_pneu', v, f, WC, e)
    v, f = merge([parts[1]])
    o2 = solid(f'roue_{k}_cerclage', v, f, IRON, e)
    v, f = cyl_x(0.055, 0.075, 8); v = [p + Vector((0.01 if x > 0 else -0.01, 0, 0)) for p in v]
    o3 = solid(f'roue_{k}_moyeu', v, f, WC2, e)
# repères
empty('repere_siege', (0, SEAT_Y, FLOOR + 0.155), reperes, size=0.12, kind='SPHERE')
for k, (x, y) in WHEEL.items(): empty(f'repere_suspension_{k}', (x, y, WZ + 0.22), reperes, size=0.06, kind='CUBE')
empty('repere_centre_gravite', (0, 0, 0.3), reperes, size=0.1, kind='SPHERE')
# la version HD ne sert plus : collection masquée, gardée comme source
hd.name = 'source HD (non exportée)'
bpy.context.view_layer.layer_collection.children[hd.name].exclude = True
bpy.context.view_layer.layer_collection.children[old.name].hide_viewport = True
for o in old.objects: o.hide_render = True
tot = 0
for o in NEW.objects:
    if o.type == 'MESH': t = sum(len(p.vertices) - 2 for p in o.data.polygons); tot += t
print('TRIANGLES', tot, stats)
bpy.ops.wm.save_as_mainfile(filepath=bpy.path.abspath(OUT) if OUT.startswith('//') else __import__('os').path.abspath(OUT), compress=True)
