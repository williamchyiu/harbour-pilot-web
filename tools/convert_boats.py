import bpy, os, glob, json, math, sys
import numpy as np
from mathutils import Vector

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.environ.get("BOAT_FBX_DIR", r"C:\Users\user\Downloads\AI Morris lesson\ship")
DST = os.path.join(ROOT, "assets", "models", "boats")
TEXCACHE = os.path.join(ROOT, "_texcache")
os.makedirs(DST, exist_ok=True)
os.makedirs(TEXCACHE, exist_ok=True)

# bow: direction in Blender coords, rot_z to make bow -Y (-> +Z in glTF)
BOATS = {
    "vessel_catamaran_fastferry":  dict(length=35.0, rot=-90, draft=1.8, label="高速雙體客輪"),
    "vessel_catamaran_sunreef70":  dict(length=21.3, rot=180, draft=1.5, label="Sunreef 70"),
    "vessel_catamaran_turbojet":   dict(length=35.0, rot=180, draft=1.7, label="TurboJET"),
    "vessel_dukling_junk":         dict(length=20.0, rot=-90, draft=1.8, label="鴨靈號"),
    "vessel_ferry_triple_deck":    dict(length=42.0, rot=90,  draft=2.0, label="三層渡輪"),
    "vessel_fireboat_06":          dict(length=20.0, rot=0,   draft=1.4, label="滅火輪 06"),
    "vessel_fireboat_20":          dict(length=24.0, rot=-90, draft=1.7, label="滅火輪 20"),
    "vessel_fishing_trawler":      dict(length=21.0, rot=90,  draft=1.5, label="拖網漁船"),
    "vessel_hovercraft_ap188":     dict(length=18.0, rot=0,   draft=0.8, label="AP-188 氣墊船"),
    "vessel_police_launch_54":     dict(length=28.0, rot=0,   draft=1.6, label="水警輪 54"),
    "vessel_police_patrol_dive":   dict(length=18.0, rot=90,  draft=1.4, label="水警巡邏艇"),
    "vessel_star_ferry":           dict(length=34.0, rot=0,   draft=1.9, label="天星小輪"),
}

TEX_SIZE = 1024
JPEG_Q = 90

def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)

def resize_image(img, size, fmt, path):
    """Scale and save; returns packed image."""
    w, h = img.size
    if max(w, h) > size:
        img.scale(size, size)
    img.file_format = fmt
    img.filepath_raw = path
    bpy.context.scene.render.image_settings.file_format = fmt
    bpy.context.scene.render.image_settings.quality = JPEG_Q
    img.save()
    img.pack()
    return img

def make_orm(rough_img, metal_img, path):
    w, h = rough_img.size
    rs = np.array(rough_img.pixels[:], dtype=np.float32).reshape(h, w, 4)
    ms = np.array(metal_img.pixels[:], dtype=np.float32).reshape(h, w, 4)
    out = np.ones((h, w, 4), dtype=np.float32)
    out[:, :, 0] = 1.0          # occlusion
    out[:, :, 1] = rs[:, :, 0]  # roughness in G
    out[:, :, 2] = ms[:, :, 0]  # metallic in B
    out[:, :, 3] = 1.0
    img = bpy.data.images.new("ORM", width=w, height=h, alpha=False)
    img.pixels[:] = out.ravel().tolist()
    img.colorspace_settings.name = 'Non-Color'
    img.file_format = 'JPEG'
    img.filepath_raw = path
    bpy.context.scene.render.image_settings.file_format = 'JPEG'
    bpy.context.scene.render.image_settings.quality = JPEG_Q
    img.save()
    img.pack()
    return img

def build_material(obj, base, cache_dir):
    fbm = os.path.join(SRC, base + ".fbm")
    tex_base = os.path.join(fbm, "texture_pbr_20250901.png")
    tex_nrm = os.path.join(fbm, "texture_pbr_20250901_normal.png")
    tex_rgh = os.path.join(fbm, "texture_pbr_20250901_roughness.png")
    tex_mtl = os.path.join(fbm, "texture_pbr_20250901_metallic.png")
    imgs = {}
    # base color -> JPEG
    im = bpy.data.images.load(tex_base, check_existing=False)
    im.colorspace_settings.name = 'sRGB'
    imgs['base'] = resize_image(im, TEX_SIZE, 'JPEG', os.path.join(cache_dir, 'base.jpg'))
    # normal -> PNG
    im = bpy.data.images.load(tex_nrm, check_existing=False)
    im.colorspace_settings.name = 'Non-Color'
    imgs['normal'] = resize_image(im, TEX_SIZE, 'PNG', os.path.join(cache_dir, 'normal.png'))
    # ORM -> JPEG
    r = bpy.data.images.load(tex_rgh, check_existing=False); r.colorspace_settings.name = 'Non-Color'
    m = bpy.data.images.load(tex_mtl, check_existing=False); m.colorspace_settings.name = 'Non-Color'
    if max(r.size) > TEX_SIZE: r.scale(TEX_SIZE, TEX_SIZE)
    if max(m.size) > TEX_SIZE: m.scale(TEX_SIZE, TEX_SIZE)
    imgs['orm'] = make_orm(r, m, os.path.join(cache_dir, 'orm.jpg'))

    obj.data.materials.clear()
    mat = bpy.data.materials.new("BoatPBR")
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])

    n = nt.nodes.new('ShaderNodeTexImage'); n.image = imgs['base']
    nt.links.new(n.outputs['Color'], bsdf.inputs['Base Color'])

    n = nt.nodes.new('ShaderNodeTexImage'); n.image = imgs['orm']
    sep = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(n.outputs['Color'], sep.inputs['Color'])
    nt.links.new(sep.outputs['Green'], bsdf.inputs['Roughness'])
    nt.links.new(sep.outputs['Blue'], bsdf.inputs['Metallic'])

    n = nt.nodes.new('ShaderNodeTexImage'); n.image = imgs['normal']
    nm = nt.nodes.new('ShaderNodeNormalMap')
    nt.links.new(n.outputs['Color'], nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    obj.data.materials.append(mat)

def convert(base):
    conf = BOATS[base]
    path = os.path.join(SRC, base + ".fbx")
    clear()
    bpy.ops.import_scene.fbx(filepath=path)
    meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    for o in bpy.context.scene.objects:
        o.select_set(o.type == 'MESH')
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    # bake imported object transform into the mesh before normalising
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    build_material(obj, base, TEXCACHE)

    # rotate so bow is -Y in Blender
    obj.rotation_mode = 'XYZ'
    obj.rotation_euler = (0, 0, math.radians(conf['rot']))
    bpy.context.view_layer.update()
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)

    # scale to target length (long axis now Y)
    vs = [obj.matrix_world @ v.co for v in obj.data.vertices]
    ys = [v.y for v in vs]; xs = [v.x for v in vs]; zs = [v.z for v in vs]
    length = max(ys) - min(ys)
    s = conf['length'] / length
    obj.scale = (s, s, s)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

    # center X/Y, keel at z=0
    vs = [obj.matrix_world @ v.co for v in obj.data.vertices]
    xs = [v.x for v in vs]; ys = [v.y for v in vs]; zs = [v.z for v in vs]
    cx = (min(xs)+max(xs))/2; cy = (min(ys)+max(ys))/2
    obj.location = (-cx, -cy, -min(zs))
    bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)

    # final dims
    vs = [obj.matrix_world @ v.co for v in obj.data.vertices]
    xs = [v.x for v in vs]; ys = [v.y for v in vs]; zs = [v.z for v in vs]
    dims = [max(xs)-min(xs), max(ys)-min(ys), max(zs)-min(zs)]

    glb = os.path.join(DST, base + ".glb")
    bpy.ops.export_scene.gltf(
        filepath=glb,
        export_format='GLB',
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
        export_image_format='AUTO',
        export_draco_mesh_compression_enable=False,
    )
    info = {
        "base": base, "label": conf['label'], "glb": glb,
        "glb_mb": round(os.path.getsize(glb)/1048576, 2),
        "blender_dims_m": [round(d, 2) for d in dims],
        "length": conf['length'], "draft": conf['draft'],
        "polys": len(obj.data.polygons),
    }
    print("BOAT", json.dumps(info, ensure_ascii=False))
    return info

if __name__ == "__main__":
    only = sys.argv[-1] if "--" in sys.argv else None
    targets = [b for b in BOATS if (not only or only == b)]
    results = []
    for b in targets:
        results.append(convert(b))
    out = os.path.join(DST, "boats.json")
    existing = {}
    if os.path.exists(out):
        try: existing = json.load(open(out, encoding='utf-8'))
        except Exception: existing = {}
    if isinstance(existing, dict):
        existing.update({r['base']: r for r in results})
    else:
        existing = {r['base']: r for r in results}
    json.dump(existing, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print("DONE", len(results))
