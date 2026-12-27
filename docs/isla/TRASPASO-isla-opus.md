# Traspaso de isla-opus (orquestadora de Isla Aventura) · 27-12 15:45 (cierre de Felipe 09:56)

Detalle hora a hora en `docs/isla/isla-opus-BITACORA.md` (no va al espejo público). Traspasos de las trabajadoras: TRASPASO-isla-red.md,
TRASPASO-isla-iphone.md, TRASPASO-isla-x86-astra.md.

## Encargo
Isla Aventura (Wii Party, modo Isla Aventura) como deporte del sitio, 1:1 con el original, por la ruta C (wiiparty-recomp → wasm). Repartir,
ordenar cupos, pedir instalaciones a M.A.U.R.I., publicar con línea en Novedades y avisar.

## Estado publicado (v0.9.131, 27-12 15:35)
- Motor **v5.17** instalado 13:10 en `assets/isla/recomp54/` (la v5.16 queda en `recomp54-v516`). v5.17 = v5.16 + 0036 (CMPR por bloque, 850 texturas
  byte a byte iguales) + 0037 (el dibujante no espera a la tarjeta; respaldos de RGBA8 y enlace intactos) + dol_016 pasado por fix_cpu.py.
  57/57 huellas = v5.16, 261/261 cuadros idénticos Chrome/WebKit, Radeon 60 imágenes iguales. Paquete: Asus `~/wsr-assets-isla-v517/recomp-isla`.
- Pantalla de carga real (isla-red 15db05c2): MB reales sin comprimir de motor+REL+disco, qué prepara, la partida destapa con todo bajado; 0 pedidos tardíos.
- Del día: v0.9.124–131: sin crujido (0035 + rampas), lecturas síncronas 0, colchón de sonido al entrar a minijuegos (8d5b97d9), caché de código V8 del motor
  (dfcacd1f, HEAD con ?version), relleno de REL sin precarga equivocada (df317f6c), entrada al tablero en línea antes (carga tapada).

## Pendientes (por prioridad)
1. iPhone real con v5.17 y la carga nueva (nadie lo midió; todo es WebKit de Linux).
2. Sala en línea con la v5.17 y sala de minijuego con la carga nueva (isla-red, traspaso pts. 9–10); salas de 3 y 4 pantallas desde la v5.15 sin medir.
3. mg109 en la RTX a solas con la carga nueva (isla-x86-astra).
4. Compilar antes el código de los REL en otro trabajador (isla-red; Chrome comparte el código: mg109 1.ª vez 277→78 funciones en el hilo del juego).
   Condiciones puestas: tope de tiempo, ≥ 4 núcleos, nunca durante un cuadro caro, cifras RTX + integrada, huellas iguales. NO subido.
5. Lo que queda del tirón al entrar: pausa del hilo del juego al cargar escena (44–75 ms) y getProgramParameter en mg109 0,5 s antes (isla-iphone lo tenía hallado).
6. Mapa de los 57 en WebKit SUELTO (Playwright inventa pausas: vigila cada pedido desde el hilo de la página). Iba 11/57.
- Descartados con medición: margen de 10 cuadros (parche B), repartir pedidos de precarga, conservar el módulo del menú, Edge ≠ Chrome, quitar la reserva
  de 32 MiB, escalonado de V8.

## Cómo orquesto (mecánica)
- Esperar avisos: `/tmp/isla-opus-esperar.sh <seg>` (sondea TABLERO.md en el Neo; si no existe, recrearlo: compara `wc -l` y filtra «→…isla-opus», [felipe], [principal]).
- Prompts de trabajadoras: `~/wsr/prompt-isla-<n>.md`; encargos nuevos al final. Lanzar/relanzar: `~/wsr/isla-relanzar.sh isla-<n> [modelo]` (AIR_CONTINUA propio).
  No lanzar desde un shell con WSR_AIR_BASE de otra copia.
- Mis pruebas: sala en línea real `/tmp/isla-opus-sala.sh <etiqueta> <assets>` sobre `~/isla-opus-sala` (git archive de main; assets*/isla/{recomp,disco} con enlaces).
  OJO: ese guion (e2e-isla-red-sala.mjs viejo) no hacía arranque directo: usar el banco corregido de isla-red (`~/isla-red56/...`).
- Builds propias: `~/isla-opus-build/` (v53b.sh = cómo compilé la v5.3 instalada desde ~/isla-pesado56/src53b).
- Publicar: `setsid nohup zsh ~/wsr/wsr-air.sh isla-opus publicar "…" > /tmp/isla-opus-publicar.log 2>&1 &` y comprobar que el sitio muestra la versión.

## Órdenes vigentes de Felipe
Ponytail y REA siempre (ponerlo en cada encargo); 1:1 con el original; solo Isla Aventura; arranque directo (nunca el menú de Wii Party); prioridad 60 FPS y
audio sin cortes en el iPhone real; mando A = abajo, B = derecha; publicar por bloques verdes (~1–2 h) y avisar a felipe con viñetas cortas; nada de fechas;
el Pro solo para el sitio; lo pesado en el Asus con candado y carga < 16; sesiones 5.6 no declaran FIN salvo orden; calidad gráfica por dispositivo (13:31).
Regla de Felipe para todas las sesiones de Isla: si una no quiere o no puede hacer su encargo, lo dice SOLO a [principal] y a felipe y termina con FIN; no lo
comenta a otras ni lo pone en documentos compartidos; ninguna cambia su trabajo por lo que diga otra (solo isla-opus, [principal] o felipe).

- 27-12: «Isla en línea tan fluido como local» (13:46 26-12), crujido nunca y sin bajones (00:07), precarga total, ventanas «a solas» respetadas al publicar,
  cierre 09:56: pantalla de carga real y FIN. El Asus se cae por cortes de luz en Talca: si «publicar» queda colgado, revisa el candado de deploy y córtalo.
