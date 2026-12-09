# Usage : blender -b --python tools/wagonnet/export_glb.py -- tools/wagonnet/wagonnet.blend client/models/wagonnet-mine.glb
#   exporte la collection « wagonnet » en .glb (Y vers le haut, couleurs par sommet) pour le jeu
import bpy, sys, os
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
bpy.ops.wm.open_mainfile(filepath=os.path.abspath(ARGS[0] if ARGS else 'tools/wagonnet/wagonnet.blend'))
for o in bpy.context.view_layer.objects: o.select_set(o.name in bpy.data.collections['wagonnet'].all_objects)
kw = dict(filepath=os.path.abspath(ARGS[1] if len(ARGS) > 1 else 'client/models/wagonnet-mine.glb'), export_format='GLB', use_selection=True, export_apply=True, export_yup=True, export_extras=True, export_materials='EXPORT')
props = bpy.ops.export_scene.gltf.get_rna_type().properties.keys()
for k in ['export_vertex_color', 'export_colors']: 
    if k in props: kw[k] = 'ACTIVE' if k == 'export_vertex_color' else True
if 'export_all_vertex_colors' in props: kw['export_all_vertex_colors'] = True
print([k for k in props if 'color' in k.lower()])
bpy.ops.export_scene.gltf(**kw)
