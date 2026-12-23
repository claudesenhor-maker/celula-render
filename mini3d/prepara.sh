#!/bin/bash
# monta $R (blender + ativos livres). Roda no runner e fica em cache.
set -euo pipefail
R=${1:?}; LENTO=${2:?}; AQUI=$(cd "$(dirname "$0")" && pwd); mkdir -p "$R"/{dl,ph,bl_user}; cd "$R"
export BLENDER_USER_RESOURCES="$R/bl_user"
[ -x blender/blender ] || { mkdir -p blender; curl -sL https://download.blender.org/release/Blender5.2/blender-5.2.6-linux-x64.tar.xz | tar xJ -C blender --strip-components=1; }
if [ ! -d bl_user/extensions/user_default/mpfb ]; then
  H=c075b3e9b94b8e5556a5f03f4653602d02ea306de08126e8f55ed6dee28a2dad
  curl -sL -o dl/mpfb.zip "https://extensions.blender.org/download/sha256:$H/add-on-mpfb-v2.0.18.zip"; echo "$H  dl/mpfb.zip" | sha256sum -c
  blender/blender --command extension install-file -r user_default -e dl/mpfb.zip | tail -1
fi
U=bl_user/extensions/.user/user_default/mpfb/data; mkdir -p $U
cp -r "$LENTO/fu/." $U/; ln -sfn "$LENTO/mh" mh
[ -d hbm ] || { curl -sL -o dl/hbm.zip https://download.blender.org/demo/asset-bundles/human-base-meshes/human-base-meshes-bundle-v1.4.1.zip; python3 -I -m zipfile -e dl/hbm.zip hbm; }
python3 -I "$AQUI/polyhaven.py" ph $(cat "$AQUI/itens_ph.txt")
rm -rf dl; du -sh .
