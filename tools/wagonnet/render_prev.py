import bpy, sys, math, mathutils
src, outp, coll, view = sys.argv[-4], sys.argv[-3], sys.argv[-2], sys.argv[-1]
bpy.ops.wm.open_mainfile(filepath=src)
sc = bpy.context.scene
for c in bpy.data.collections: 
    lc = None
for o in sc.objects: o.hide_render = not any(c.name == coll for c in o.users_collection)
cam_data = bpy.data.cameras.new('cam'); cam = bpy.data.objects.new('cam', cam_data); sc.collection.objects.link(cam)
cx = 0 if coll != 'ancien wagonnet' else 1.6
cam.location = {'34': (cx + 2.6, -2.8, 1.9), 'cote': (cx + 3.4, 0, 0.6), 'dessus': (cx + 0.01, 0, 4), 'avant': (cx + 0.3, -3.4, 1.0)}[view]; d = mathutils.Vector((cx, 0, 0.5)) - cam.location
cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler(); sc.camera = cam; cam_data.lens = 40
L = bpy.data.lights.new('sun', 'SUN'); L.energy = 4; lo = bpy.data.objects.new('sun', L); lo.rotation_euler = (0.8, 0.2, 0.6); sc.collection.objects.link(lo)
sc.render.engine = 'CYCLES'; sc.cycles.samples = 16; sc.cycles.device = 'CPU'
sc.render.resolution_x = 720; sc.render.resolution_y = 480; sc.render.filepath = outp
sc.world = sc.world or bpy.data.worlds.new('w'); sc.world.use_nodes = True
sc.world.node_tree.nodes['Background'].inputs[0].default_value = (0.6, 0.7, 0.8, 1); sc.world.node_tree.nodes['Background'].inputs[1].default_value = 0.8
bpy.ops.render.render(write_still=True)
