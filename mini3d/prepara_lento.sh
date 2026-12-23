#!/bin/bash
# ativos CC0 do MakeHuman (servidor lento): so' os itens usados
set -euo pipefail
L=${1:?}; AQUI=$(cd "$(dirname "$0")" && pwd); mkdir -p "$L/fu" "$L/mh"
[ -d "$L/fu/targets" ] || { for i in 1 2 3 4 5; do curl -sfL -o /tmp/fu.zip https://files.makehumancommunity.org/functional/faceunits01.zip && break; sleep 5; done; python3 -I -m zipfile -e /tmp/fu.zip "$L/fu"; }
python3 -I "$AQUI/baixa_cc0.py" "$L/mh" $(cat "$AQUI/itens_mh.txt")
