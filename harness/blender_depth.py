"""Render a normalised depth control clip (near = white, far = black) from a saved blockout .blend.

Run by run.py depth:

    blender -b <scene.blend> -P harness/blender_depth.py -- <frames dir> [hide,substrings]

Nothing is saved back to the .blend. Every surface gets one emission material driven by camera distance,
as inverse depth between a near/far range found by ray-casting a grid at the start, middle and end frames.
Objects whose name contains one of the hide substrings (light shafts, fog cards) are left out entirely.
"""
import os
import sys

import bpy
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:]
out = args[0]
hide = [s for s in (args[1].split(",") if len(args) > 1 else []) if s]
scene = bpy.context.scene
cam = scene.camera

for ob in scene.objects:
    if any(s.lower() in ob.name.lower() for s in hide):
        ob.hide_viewport = ob.hide_render = True
dists = []
for f in (scene.frame_start, (scene.frame_start + scene.frame_end) // 2, scene.frame_end):
    scene.frame_set(f)
    dg = bpy.context.evaluated_depsgraph_get()
    m = cam.matrix_world
    corners = cam.data.view_frame(scene=scene)
    xs, ys, z = [c.x for c in corners], [c.y for c in corners], corners[0].z
    o = m.translation
    for i in range(33):
        for j in range(19):
            p = m @ Vector((min(xs) + (max(xs) - min(xs)) * i / 32, min(ys) + (max(ys) - min(ys)) * j / 18, z))
            hit, loc, *_ = scene.ray_cast(dg, o, (p - o).normalized())
            if hit:
                dists.append((loc - o).length)
dists.sort()
near = max(0.05, dists[int(len(dists) * 0.02)] * 0.8)
far = dists[int(len(dists) * 0.98)] * 1.05
print(f"DEPTH near={near:.2f} far={far:.2f} hits={len(dists)}/{3 * 33 * 19}")

mat = bpy.data.materials.new("depth_override")
mat.use_nodes = True
nt = mat.node_tree
nt.nodes.clear()
camd, mr = nt.nodes.new("ShaderNodeCameraData"), nt.nodes.new("ShaderNodeMapRange")
inv = nt.nodes.new("ShaderNodeMath")
em, mo = nt.nodes.new("ShaderNodeEmission"), nt.nodes.new("ShaderNodeOutputMaterial")
# inverse depth (disparity), like monocular depth estimators, so near figures keep internal gradation
inv.operation = "DIVIDE"
inv.inputs[0].default_value = 1.0
mr.inputs["From Min"].default_value, mr.inputs["From Max"].default_value = 1 / far, 1 / near
mr.inputs["To Min"].default_value, mr.inputs["To Max"].default_value = 0.0, 1.0
nt.links.new(camd.outputs["View Distance"], inv.inputs[1])
nt.links.new(inv.outputs[0], mr.inputs["Value"])
nt.links.new(mr.outputs["Result"], em.inputs["Color"])
nt.links.new(em.outputs["Emission"], mo.inputs["Surface"])
bpy.context.view_layer.material_override = mat

world = bpy.data.worlds.new("depth_black")
world.use_nodes = True
world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.0
scene.world = world
scene.view_settings.view_transform = "Standard"
scene.view_settings.look = "None"
scene.view_settings.exposure, scene.view_settings.gamma = 0.0, 1.0
if os.environ.get("RENDER_ENGINE") == "CYCLES":
    scene.render.engine = "CYCLES"
    scene.cycles.samples, scene.cycles.use_denoising = 4, False
else:
    scene.render.engine = "BLENDER_EEVEE"
    scene.eevee.taa_render_samples = 8
    scene.eevee.use_raytracing = scene.eevee.use_fast_gi = False
scene.render.use_motion_blur = False
scene.render.use_compositing = False
scene.render.film_transparent = False
scene.render.image_settings.file_format = "PNG"
scene.render.image_settings.color_mode = "RGB"
scene.render.filepath = out.rstrip("/\\") + "/"
bpy.ops.render.render(animation=True)
