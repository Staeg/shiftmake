#!/bin/sh
# Turn a model's textures into PNGs for inspection: forge/peek.sh name outdir
"/c/Program Files/Blender Foundation/Blender 5.3/blender.exe" -b --factory-startup --python-expr "import bpy
for n in ('color',):
    i=bpy.data.images.load(r'$(cygpath -m "$PWD")/public/models/$1.lo.%s.webp'%n); i.file_format='PNG'; i.save(filepath=r'$2/%s.png'%n)" 2>&1 | grep -i error
