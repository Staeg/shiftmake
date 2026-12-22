#!/bin/sh
# Build several models at once: forge/run.sh [-s size] name...
# For one quick look at some parts: forge/run.sh -p helm,gorget name
# Each uses a few threads, so three at a time is plenty.
B="${BLENDER:-/c/Program Files/Blender Foundation/Blender 5.3/blender.exe}"
D="$(dirname "$0")"; S=1280
P=""
[ "$1" = "-s" ] && { S=$2; shift 2; }
[ "$1" = "-p" ] && { P=$2; S=1024; shift 2; }
printf '%s\n' "$@" | xargs -P 3 -I{} "$B" -b --factory-startup -P "$D/build.py" -- {} "$S" $P 2>&1 | grep --line-buffered -vE '^$|^Blender |quit|^\s*~'
