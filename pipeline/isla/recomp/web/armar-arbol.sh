#!/usr/bin/env bash
# Arma el árbol del build web (u-web) desde wiiparty-recomp 2bf022c y los parches GPL del repo, en orden.
# Uso: armar-arbol.sh [carpeta del repo con pipeline/isla/recomp] [destino=~/isla-recomp-build/web]
# Después: traducir.sh <destino> (o enlazar build/wiiparty/generated de un árbol ya traducido con el parche 1) y compilar-web.sh.
set -euo pipefail
REPO=${1:-$(cd "$(dirname "$0")/../../../.." && pwd)}; P=$REPO/pipeline/isla/recomp
DEST=${2:-$HOME/isla-recomp-build/web}
PARCHES=(
  parches/0001-emscripten-headless.patch parches/0002-tiempos-por-cuadro.patch parches/0003-null-render-load-tlut.patch
  parches/0004-sin-discord-wasm.patch parches/0005-solo-algunos-rel.patch parches/0006-un-binario-por-rel.patch
  fibras/1-emisor-sondeos.patch estado/2-runtime-una-pila-y-estado.patch estado/3-sondeo-intervalo.patch
  parches/0007-web-entrada-y-arreglos.patch                                                      # isla-recomp (arreglos)
  estado/11-acumulado-4a11.patch                                                                 # isla-vm (4 a 11: … NAND canónica, arranque directo con 4 argumentos)
  gl/0003-webgl2-render.patch                                                                    # isla-gx
  audio/0001-audio-anillo-wasm.patch                                                              # isla-sonido
  rend/1-memoria-fija.patch                                                                      # isla-rend
  rend/2-descargar-rel.patch                                                                     # isla-rend (descargar REL; WP_REL_RETENER)
  parches/0008-nand-semilla.patch                                                                # isla-recomp
  parches/0009-bt-cola-reportes.patch                                                             # isla-recomp (3–4 mandos en pila única)
  parches/0010-acel-200hz.patch                                                                  # isla-recomp (acelerómetro a 200 Hz)
  audio/0002-dma-determinista.patch                                                              # isla-iphone (audio a tiempo real)
  parches/0011-dma-espera-acotada.patch                                                          # isla-recomp (sin cuelgue con 0002)
  gl/0004-dibujo-por-pase.patch                                                                  # isla-opus56 (WebGL2 por pase)
  parches/0011-ir-giro.patch                                                                     # isla-verif56 (puntero IR que gira)
  parches/0012-acel-200hz-salto.patch                                                            # isla-verif56 (reportes a 200 Hz en reposo)
)
[ -e "$DEST" ] && { echo "ya existe $DEST"; exit 2; }
git clone -q "${RECOMP_ORIGEN:-$HOME/wiiparty-recomp}" "$DEST"
cd "$DEST"; git checkout -q 2bf022c
ln -s "$HOME/WiiPartyRE/disc" games/wiiparty/extracted
for p in "${PARCHES[@]}"; do
  git apply "$P/$p" || { echo "no aplica: $p"; exit 1; }
  git add -A engine recompiler games tests; git -c user.name=isla -c user.email=isla@local commit -qm "$p"
  echo "ok $p"
done
