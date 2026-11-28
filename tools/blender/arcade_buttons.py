# Renders the on-screen touch buttons as real arcade buttons: a glossy domed plunger in a black bezel
# with a chrome trim ring. Each colour gets an "up" image and a "down" one (plunger sunk in, lit up).
# Run headless:  python tools/blender/arcade_buttons.py   (needs the bpy module: pip install bpy)
# Writes assets/ui/buttons/<name>_up.png and <name>_down.png (256 x 256, transparent).
import bpy, math, os, sys

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets', 'ui', 'buttons')
SIZE = int(os.environ.get('BTN_SIZE', '256'))
COLOURS = {
    'red': '#e8343c', 'blue': '#2f6fe0', 'purple': '#b03ad8', 'orange': '#f09a1c', 'green': '#2fae7a', 'dark': '#4a3a5e',
}


def lin(hexc):
    h = hexc.lstrip('#'); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(((v + 0.055) / 1.055) ** 2.4 if v > 0.04045 else v / 12.92 for v in c) + (1.0,)


def mat(name, col, rough, metal=0.0, coat=0.0, emit=0.0, sss=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = col; b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    b.inputs['Coat Weight'].default_value = coat; b.inputs['Coat Roughness'].default_value = 0.04
    b.inputs['Subsurface Weight'].default_value = sss
    if emit:
        b.inputs['Emission Color'].default_value = col; b.inputs['Emission Strength'].default_value = emit
    return m


def bevel(o, w, seg=4):
    md = o.modifiers.new('bv', 'BEVEL'); md.width = w; md.segments = seg; md.limit_method = 'ANGLE'
    bpy.context.view_layer.objects.active = o; bpy.ops.object.shade_smooth()


def scene_setup():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = 96; sc.cycles.use_denoising = True
    sc.render.resolution_x = sc.render.resolution_y = SIZE; sc.render.film_transparent = True
    sc.view_settings.view_transform = 'Standard'; sc.view_settings.look = 'None'
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    bg = w.node_tree.nodes['Background']; bg.inputs['Color'].default_value = (0.32, 0.3, 0.36, 1); bg.inputs['Strength'].default_value = 0.25
    # camera looks down at the button, tipped back a little so the bezel's edge shows at the bottom
    tilt = math.radians(20)
    cam = bpy.data.cameras.new('cam'); cam.type = 'ORTHO'; cam.ortho_scale = 2.32
    co = bpy.data.objects.new('cam', cam); sc.collection.objects.link(co); sc.camera = co
    co.location = (0, -10 * math.sin(tilt), 10 * math.cos(tilt) + 0.1); co.rotation_euler = (tilt, 0, 0)
    # key light up-left, a fill, and a rim behind to catch the dome's edge
    for nm, loc, power, size in (('key', (-3, -3, 6), 650, 2.5), ('fill', (4, -2, 4), 120, 4), ('rim', (1, 5, 3), 380, 2)):
        l = bpy.data.lights.new(nm, 'AREA'); l.energy = power; l.size = size
        o = bpy.data.objects.new(nm, l); sc.collection.objects.link(o); o.location = loc
        d = o.location.normalized(); o.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
    return sc


def build(col, down):
    black = mat('bezel', lin('#0c0a10'), 0.3, coat=0.35)
    well = mat('well', lin('#07060a'), 0.6)
    chrome = mat('chrome', (0.9, 0.9, 0.92, 1), 0.12, metal=1.0)
    plastic = mat('plastic', lin(col), 0.22, coat=1.0, emit=0.5 if down else 0.0)
    # bezel: a flat black collar with rounded edges
    bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=1.0, depth=0.16, location=(0, 0, 0.08)); bz = bpy.context.object
    bz.data.materials.append(black); bevel(bz, 0.06, 5)
    # the dark well the plunger sits in
    bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=0.8, depth=0.02, location=(0, 0, 0.161)); wl = bpy.context.object; wl.data.materials.append(well)
    # chrome trim ring around the well
    bpy.ops.mesh.primitive_torus_add(major_radius=0.81, minor_radius=0.028, major_segments=96, minor_segments=16, location=(0, 0, 0.165))
    tr = bpy.context.object; tr.data.materials.append(chrome); bpy.ops.object.shade_smooth()
    # plunger: a short drum with a domed cap, pushed down into the well when pressed
    top = 0.2 if down else 0.36
    bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=0.7, depth=top, location=(0, 0, top / 2 + 0.06)); pl = bpy.context.object
    pl.data.materials.append(plastic); bevel(pl, 0.05, 5)
    bpy.ops.mesh.primitive_uv_sphere_add(segments=96, ring_count=48, radius=0.69, location=(0, 0, top + 0.06)); dm = bpy.context.object
    dm.scale = (1, 1, 0.24); dm.data.materials.append(plastic); bpy.ops.object.shade_smooth()


def main():
    os.makedirs(OUT, exist_ok=True)
    only = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    for name, col in COLOURS.items():
        if only and name not in only: continue
        for down in (False, True):
            sc = scene_setup(); build(col, down)
            sc.render.filepath = os.path.join(OUT, f'{name}_{"down" if down else "up"}.png')
            bpy.ops.render.render(write_still=True); print('wrote', sc.render.filepath)


main()
