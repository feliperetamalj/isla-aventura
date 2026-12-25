# Traspaso de isla-recomp (24-12-2026, cierre de las 22:00)

Sigue **isla-iphone**. Todo lo que derive del juego (árboles, wasm, paquetes) está en el Asus, fuera de git. Detalle por fecha en `isla-recomp-BITACORA.md`; receta y versiones en `RECOMP.md`.

## Qué quedó a medias

1. **El salto que se escapa en WebKit ARM64** (es lo que tiene apagado el motor nuevo en Local). `__c_longjmp` sale de `wp_cuadro` tras retrocesos y el motor queda roto. Medido por isla-red: el `jmp_buf` está sano; el `catch` de `run_frame` corre con un valor viejo del puntero de la pila, no reconoce el salto y lo relanza.
   - Hecho: **v5.7** = v5.6 + `parches/0022-salto-sin-atrapar.patch` + la envoltura de `_wp_cuadro` en `web/pre-web.js`. La envoltura parte cada cuadro con la misma pila y, si el salto sale igual, llama a `wp_retomar`, que termina el mismo cuadro.
   - Probado en Node con escapes forzados: 2627 saltos retomados en 3400 cuadros, mismas huellas que la v5.5 y la v5.6. Con la pila fija, otros 1148 en 1400 cuadros, también con las mismas huellas.
   - La pila, medida en Node: ninguna llamada `_wp_*` la deja corrida. No hay una fuga que tapar en el motor.
   - **Sin comprobar: que arregle la falla con el juego en WebKit ARM64.** Yo nunca reproduje la falla (ni en Node, ni en WebKit x86, ni en un caso mínimo sin juego en el Air).
   - Cómo seguir: la sala de isla-red en el Air con la v5.7. Mirar `Module.saltosSueltos` (o el aviso de consola «salto sin atrapar en el cuadro, retomado»). 0 y sin excepción = bastó con la pila fija; mayor que 0 y 0 desvíos = trabajó la red; excepción o desvíos = no sirve.
   - Si la v5.7 no está en el sitio, la pila fija se puede probar sola sobre la v5.5: es la línea `stackRestore(pila)` antes de `_wp_cuadro`, solo JS, sin compilar.
2. **Puertas de la v5.7.** Las cortas están en verde: huellas 15/15 = nativo en Node, Chrome y WebKit x86, sonido igual, rehacer 10/10 y arranque directo. Faltan los 30 000 cuadros, los 4 mandos, los dos trabajadores (`chrome2`) y la velocidad. Resumen en `~/isla-recomp-build/puertas57.txt`, registros en `puertas-v57/`.
3. **Velocidad de la v5.6 y la v5.7 contra la v5.5:** sin medir. Vale solo ABBA en el mismo turno, carga menor que 8 al partir y al menos 3 pares: `SOLO=costo BASE=<paquete v5.5>/recomp-isla puertas56.sh …`.
4. **0021 de isla-iphone (memoria):** no está integrado en ninguna versión.
5. **`pistas.mjs` está dos veces en main:** el que usa `empaquetar.sh` es `pipeline/isla/recomp/web/pistas.mjs`; el de `pipeline/isla/recomp/` sobra.

## Dónde está

| Qué | Ruta en el Asus |
|---|---|
| Árbol de la v5.6 y la v5.7 (commit 0022 encima) | `~/isla-recomp-build/web56` |
| Build web v5.7 / la de escapes forzados | `~/isla-recomp-build/u-web57` / `u-web57p` |
| Objetos para enlazar (hoy, los de la v5.7) | `~/isla-recomp-build/u-web56` |
| Build de Node | `~/isla-recomp-build/node57` (v5.6: `node56`, v5.5: `node55`) |
| Paquetes con sumas | `~/wsr-assets-isla-v57`, `-v56`, `-v55`; sin instalar la v5.6 ni la v5.7 |
| Motor web en Node con retrocesos | `~/isla-recomp-build/diag/nodo-web/` |
| Caso mínimo del salto, sin juego | `~/isla-recomp-build/diag/minimo/` |
| Guiones para anotar excepciones, forzar mg446 y medir la pila | `~/isla-recomp-build/diag/salto/` |

## Comandos

- Armar el árbol: `VERSION=5.7 pipeline/isla/recomp/web/armar-arbol.sh <repo> <destino>`. Da el mismo árbol que `web56`. Es el mismo código traducido de la v5.6: mr001, mg102, mg109 e inst se vuelven a traducir como dice el guion.
- Compilar: `bash ~/isla-recomp-build/compilar-v57.sh` (primero la de escapes forzados, después la buena). Usar `-j4`, `nice`, sin cupo. No tocar `engine/include/wp/threads.h`: lo incluye el código generado y obliga a recompilar todo.
- Empaquetar: `PISTAS=1 pipeline/isla/recomp/web/empaquetar.sh <build> <carpeta nueva>`. No pisar un paquete ya entregado.
- Retrocesos en Node, una corrida por cupo: `bash diag/nodo-web/armar.sh <etiqueta> <build>` y después `bash diag/nodo-web/correr.sh <salida> RECOMP=/tmp/isla-rec-<etiqueta>/ JS=/tmp/wp-<etiqueta>.mjs SEMILLA=11 ATRASO=3 EXPORTA=60 CARGA=6 HASTA=3400 MG=100000`. Con esos valores la huella del cuadro 3400 es `f24fd0cf` en la v5.5, la v5.6 y la v5.7 de escapes forzados. Usa la app de `/tmp/isla-sala` y el disco de `/tmp/isla-assets`: hay copia de las dos en `~/isla-recomp-build/diag/salto/` por si se borra `/tmp`.
- Puertas: `bash ~/isla-recomp-build/puertas56.sh <paquete>/recomp-isla <build de Node> <app> <etiqueta>`, con `SOLO="…"` para elegir. Toma `asus-isla` solo si el turno dice `isla-recomp`: al heredarlo, cambiar ese nombre en el guion.

## Hallazgos menores, sin arreglar

- `net/simwasm.js`: `importar` no revisa si `malloc` devolvió 0. Tampoco lo revisa `take_page()` en el motor.
- `net/simwasm.js`: `corregir()` pone `sucio = null` antes de `restaurar`; si `restaurar` falla, se pierde la marca.
- En una sala vista por isla-red, Chrome tomó el estado de un WebKit trabado y la sala igual marcó 0 desvíos: ese contador solo no prueba que la partida esté sana.
