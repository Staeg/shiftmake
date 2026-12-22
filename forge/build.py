"""Usage: blender -b --factory-startup -P forge/build.py -- <name> [size] [part,part]

Naming parts builds only those, into <name>_bits, for quick checks.
"""
import importlib
import sys
import time
from pathlib import Path

HERE = Path(__file__).parent
sys.path.insert(0, str(HERE))
import bpy  # noqa: E402

args = sys.argv[sys.argv.index('--') + 1:]
bpy.ops.wm.read_factory_settings(use_empty=True)
from mesh import forge  # noqa: E402

name = args[0]
size = int(args[1]) if len(args) > 1 else 1280
out = HERE.parent / 'public' / 'models'
out.mkdir(parents=True, exist_ok=True)
t = time.time()
kind, _, who = name.partition('_')
MADE = {'body': 'people', 'gear': 'gear', 'land': 'lands'}
if kind in MADE:
    # Seven bodies and fourteen outfits, fitted to each other in the browser, and the lands they fight over.
    mod = importlib.import_module(MADE[kind]).get(who)
else:
    mod = importlib.import_module(f'cast.{name}')
body = mod.parts()
props = mod.props() if hasattr(mod, 'props') else []
if len(args) > 2:
    want = args[2].split(',')
    body = [p for p in body if any(p.name.startswith(w) for w in want)]
    props = [p for p in props if any(p.name.startswith(w) for w in want)]
    name += '_bits'
forge(name, body, props, mod.RIG, out, size, wearer=mod.wearer() if hasattr(mod, 'wearer') else None)
print(f'[{name}] took {time.time() - t:.0f}s', flush=True)
