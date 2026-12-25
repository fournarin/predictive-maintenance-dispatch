#!/bin/sh
# art/build.sh <irb6700 meshes> <CarConcept.gltf>: needs a Python with bpy, and node.
set -e
cd "$(dirname "$0")"
t=$(mktemp -d)
"${PYTHON:-python3}" build.py "$1" "$2" "$t/a.glb"
npx --yes @gltf-transform/cli weld "$t/a.glb" "$t/b.glb"
npx --yes @gltf-transform/cli meshopt "$t/b.glb" ../public/plant.glb --level high --quantize-normal 8 --quantize-position 12
