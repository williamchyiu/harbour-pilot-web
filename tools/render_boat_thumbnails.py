import bpy, os, glob, math
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "assets", "models", "boats")
OUT = os.path.join(ROOT, "assets", "thumbnails", "boats")
os.makedirs(OUT, exist_ok=True)

def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def setup_world():
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE'
    scene.eevee.taa_render_samples = 48
    scene.render.resolution_x = 720
    scene.render.resolution_y = 460
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = False
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Medium High Contrast'
    scene.view_settings.exposure = 0.35
    scene.render.image_settings.file_format = 'PNG'

    world = bpy.data.worlds.new("W")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get('Background')
    bg.inputs[0].default_value = (0.008, 0.018, 0.028, 1)
    bg.inputs[1].default_value = 1.0

    # floor
    bpy.ops.mesh.primitive_plane_add(size=400, location=(0, 0, -0.05))
    floor = bpy.context.object
    mat = bpy.data.materials.new("floor"); mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (0.012, 0.032, 0.045, 1)
    bsdf.inputs['Roughness'].default_value = 0.38
    bsdf.inputs['Metallic'].default_value = 0.35
    floor.data.materials.append(mat)

    # key, fill, rim
    def area(name, loc, energy, size, color):
        d = bpy.data.lights.new(name, 'AREA'); d.energy = energy; d.size = size; d.color = color
        o = bpy.data.objects.new(name, d); scene.collection.objects.link(o); o.location = loc
        direction = Vector((0, 0, 4)) - o.location
        o.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
        return o
    area('key', (28, -34, 32), 9000, 28, (1.0, 0.86, 0.68))
    area('fill', (-36, -18, 18), 3800, 30, (0.55, 0.72, 1.0))
    area('rim', (-10, 38, 26), 6500, 22, (0.72, 0.9, 1.0))
    area('top', (0, 4, 55), 4000, 30, (1.0, 0.95, 0.86))

    # sun
    d = bpy.data.lights.new("sun", 'SUN'); d.energy = 1.2; d.angle = math.radians(4)
    o = bpy.data.objects.new("sun", d); scene.collection.objects.link(o)
    o.rotation_euler = (math.radians(52), 0, math.radians(-38))
    return scene

def render_one(path):
    base = os.path.splitext(os.path.basename(path))[0]
    clear()
    scene = setup_world()
    bpy.ops.import_scene.gltf(filepath=path)
    objs = [o for o in scene.objects if o.type == 'MESH' and o.name != 'Plane']
    # bounds
    pts = []
    for o in objs:
        pts += [o.matrix_world @ Vector(c) for c in o.bound_box]
    mn = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    mx = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    center = (mn + mx) / 2
    L = max(mx.x - mn.x, mx.y - mn.y, mx.z - mn.z)
    W = max(mx.x - mn.x, mx.y - mn.y)

    cam_data = bpy.data.cameras.new("cam"); cam_data.type = 'ORTHO'
    cam_data.ortho_scale = W * 1.45
    cam = bpy.data.objects.new("cam", cam_data); scene.collection.objects.link(cam)
    scene.camera = cam
    # bow is glTF +Z -> Blender -Y. 3/4 from front-right, slightly above.
    cam.location = center + Vector((W * 0.92, -W * 1.18, W * 0.46))
    direction = center + Vector((0, 0, 0.02)) - cam.location
    cam.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()

    # waterline: remove floor visually below boat, keep shadow
    floor = bpy.data.objects.get('Plane')
    if floor:
        floor.location.z = mn.z - 0.12

    scene.render.filepath = os.path.join(OUT, base + '.png')
    bpy.ops.render.render(write_still=True)
    print('SHOT', base, os.path.getsize(scene.render.filepath)//1024, 'KB')

if __name__ == '__main__':
    import sys
    only = sys.argv[-1] if '--' in sys.argv else None
    for path in sorted(glob.glob(os.path.join(SRC, '*.glb'))):
        if only and only not in path:
            continue
        render_one(path)
    print('DONE')
