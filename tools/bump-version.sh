#!/bin/sh
# Sobe o número em version.json. Usar antes de cada commit que altere o design:
# o carregador no Cargo passa a pedir css/fedi.css e js/fedi.js com o novo ?v=.
set -e
cd "$(dirname "$0")/.."
old=$(sed -E 's/[^0-9]//g' version.json)
new=$((old + 1))
printf '{ "v": %s }\n' "$new" > version.json
echo "versão $old -> $new"
