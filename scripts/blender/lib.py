"""Shared helpers for headless Blender asset scripts. Units: metres, Blender Z up (the exporter turns it into glTF Y up)."""
import bpy, math, os, sys
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, '.assets-raw', 'blender')


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    os.makedirs(OUT, exist_ok=True)
    return bpy.context.scene


def args():
    return sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []


def activate(ob):
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob


def apply_modifiers(ob):
    """Replace the mesh with its evaluated version (no operator context needed)."""
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg), depsgraph=dg)
    ob.modifiers.clear()
    ob.data = me
    return ob


def unwrap(ob, angle=66, margin=0.01):
    activate(ob)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(angle), island_margin=margin)
    bpy.ops.object.mode_set(mode='OBJECT')


def bake(low, kind, size, high=None, samples=32, cage=0.01, margin=8, name=None):
    """Bake 'AO' | 'NORMAL' | 'DIFFUSE' | 'ROUGHNESS' | 'EMIT' into a new image on `low` (needs UVs and one material with nodes).

    high: list of objects to bake from. Returns the image; the caller wires it into the final material.
    """
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    img = bpy.data.images.new(name or f'{low.name}_{kind.lower()}', size, size, alpha=False, float_buffer=False)
    if kind in ('NORMAL', 'ROUGHNESS', 'AO'):
        img.colorspace_settings.name = 'Non-Color'
    nt = low.active_material.node_tree
    node = nt.nodes.new('ShaderNodeTexImage')
    node.image = img
    nt.nodes.active = node
    bpy.ops.object.select_all(action='DESELECT')
    for h in high or []:
        h.select_set(True)
    low.select_set(True)
    bpy.context.view_layer.objects.active = low
    kw = dict(type=kind, margin=margin, use_selected_to_active=bool(high), cage_extrusion=cage, max_ray_distance=cage * 2)
    if kind == 'DIFFUSE':
        kw['pass_filter'] = {'COLOR'}
    bpy.ops.object.bake(**kw)
    nt.nodes.remove(node)
    img.pack()
    return img


def final_material(ob, color, normal=None, orm=None, rough=0.6, metal=0.0, name='m'):
    """One glTF-friendly Principled material from baked images. orm: R = AO, G = roughness, B = metalness."""
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    def tex(img):
        t = nt.nodes.new('ShaderNodeTexImage'); t.image = img; return t
    if color is not None:
        nt.links.new(tex(color).outputs['Color'], b.inputs['Base Color'])
    if normal is not None:
        n = nt.nodes.new('ShaderNodeNormalMap')
        nt.links.new(tex(normal).outputs['Color'], n.inputs['Color'])
        nt.links.new(n.outputs['Normal'], b.inputs['Normal'])
    if orm is not None:
        s = nt.nodes.new('ShaderNodeSeparateColor')
        nt.links.new(tex(orm).outputs['Color'], s.inputs['Color'])
        nt.links.new(s.outputs['Green'], b.inputs['Roughness'])
        nt.links.new(s.outputs['Blue'], b.inputs['Metallic'])
    ob.data.materials.clear()
    ob.data.materials.append(m)
    return m


def export(name, objects=None, animations=False):
    path = os.path.join(OUT, name + '.glb')
    if objects is not None:
        bpy.ops.object.select_all(action='DESELECT')
        for o in objects:
            o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, use_selection=objects is not None, export_apply=not animations, export_animations=animations,
                              export_yup=True, export_attributes=True, export_vertex_color='ACTIVE', export_image_format='AUTO')
    print('EXPORTED', path, os.path.getsize(path) // 1024, 'KB')
    return path


def sheet(path, views=((35, 15), (125, 15), (215, 15), (35, 60)), res=480, samples=24, objects=None, zoom=1.0, clay=False):
    """Cycles preview: one PNG per (azimuth, elevation), path-0.png … Look at them before exporting."""
    sc = bpy.context.scene
    obs = [o for o in (objects or sc.objects) if o.type == 'MESH' and not o.hide_render]
    bpy.context.view_layer.update()
    pts = [o.matrix_world @ Vector(c) for o in obs for c in o.bound_box]
    lo = Vector([min(p[i] for p in pts) for i in range(3)]); hi = Vector([max(p[i] for p in pts) for i in range(3)])
    mid = (lo + hi) / 2; rad = (hi - lo).length / 2
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); cam.data.lens = 60; cam.data.clip_start = rad * 0.01; cam.data.clip_end = rad * 100
    key = bpy.data.objects.new('key', bpy.data.lights.new('key', 'SUN')); key.data.energy = 3.2; key.data.angle = 0.1; key.rotation_euler = (0.75, 0.2, 0.6)
    for o in (cam, key): sc.collection.objects.link(o)
    old = sc.world
    w = bpy.data.worlds.new('w'); w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND'); bg.inputs[0].default_value = (0.42, 0.5, 0.58, 1); bg.inputs[1].default_value = 0.7
    sc.world = w; sc.camera = cam
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = samples; sc.cycles.use_denoising = True
    sc.render.resolution_x = sc.render.resolution_y = res
    if clay:
        c = bpy.data.materials.new('clay'); bpy.context.view_layer.material_override = c
    dist = rad / math.tan(cam.data.angle / 2) * 1.08 / zoom
    for i, (az, el) in enumerate(views):
        a, e = math.radians(az), math.radians(el)
        cam.location = mid + Vector((math.cos(a) * math.cos(e), math.sin(a) * math.cos(e), math.sin(e))) * dist
        cam.rotation_euler = (mid - cam.location).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = f'{path}-{i}.png'
        bpy.ops.render.render(write_still=True)
    bpy.context.view_layer.material_override = None
    sc.world = old
    for o in (cam, key): bpy.data.objects.remove(o)
