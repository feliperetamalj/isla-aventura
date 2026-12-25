# Traspaso de isla-graf55 · calidad gráfica de Isla por equipo y estirado del sonido (24-12)

Detalle con horas y números: `isla-graf55-BITACORA.md`. Diseño del motor: `GX.md` § Calidad del dibujo por equipo.

## Qué quedó en main
| Commit | Qué |
|---|---|
| 5799f695 | Bloque 1: Isla lee `engine/graficos.js` (resolución = multiplicador del original, suavizado MSAA) y lo manda al motor por `wp_graficos(escala, muestras, cada)`, en vivo desde Ajustes y la pausa. Con un motor sin `wp_graficos` (v5.3): 1× o 2× al empezar y lo demás apagado con nota. Celular por omisión = Baja (1×). Modo prueba sin preset = 1× (comparaciones con Dolphin intactas). Parche del motor `pipeline/isla/recomp/parches/0018-calidad-grafica.patch` (ya está en la v5.5 y en lo que sigue). e2e: `ISLA_GRAFICOS`, `ISLA_LIENZO`, `ISLA_GRAFICOS_DESDE` (cambio en vivo en el cuadro N). |
| 8f97b000 | Sin límite de fps en Isla (`cada = 1` en todos los presets; el panel lo muestra apagado con nota), por el parpadeo negro que vio Felipe en el iPhone con Baja (20:38). |
| b791e070 | Estirado del sonido sin cambiar el tono cuando el juego va más lento que el tiempo real: `isla/audio/estirado.js` con `engine/estirar.js` (`crearEstirador` + `medidorRitmo`, el mismo de Atletismo) y la corrección por la cola del parlante; solo en Local (`recomp/isla.js`, `cuadro()`); una pausa no cuenta como lentitud. |

## Probado
- **Huellas iguales en todos los presets** (Chrome con GPU, tablero con arranque directo): v5.4 + 0018, 25/25 en 1500 cuadros (sin calidad, Alta 2× MSAA 4×, Baja, 1,25× a 30 fps, Muy baja, con uno y con dos trabajadores) y 21/21 con el cambio en vivo; v5.5 (e6944c0c), 21/21 en sin calidad, Alta, 1,25×, Alta con dos trabajadores y Alta en vivo, iguales también a la v5.4.
- Imagen: sin calidad pedida, idéntica byte a byte al motor anterior; Alta y 1,25×, mismo encuadre, Mii con cara, bordes más finos; con dos trabajadores, idéntica a uno.
- Cambio en vivo: lo que el juego copió a textura antes del cambio (las caras de los Mii) queda con la resolución anterior hasta que lo rehace (cambio de escena). Nada falta.
- Estirado: Node 54/54; Chromium y WebKit con un tono de 440 Hz → 120/120 trozos intactos a tiempo real, 1,92× de largo a medio ritmo, 440,00 Hz.

## Sin probar / pendiente
- **WebKit con escala > 1**: el WebKit de Linux dibuja por software y con el Asus cargado no termina (1–2 cuadros/s). La prueba que vale es el iPhone.
- **Rendimiento por preset**: los fps medidos dependieron de la carga del Asus; falta medir original contra Alta con el equipo tranquilo y en el iPhone.
- **Parpadeo negro del iPhone (Felipe 20:38)**: SIN CAUSA. No sale en el búfer de dibujo (v5.5, dos trabajadores, Baja a 30 fps, WebKit y Chrome, 16 cuadros seguidos) ni en la página de WebKit macOS (isla-iphone, 34 701 retrazados). Para seguir: con qué motor, Local o en línea y en qué escena lo vio. Hasta entonces el límite de 30 fps queda apagado (8f97b000); para volver a probarlo basta con que `graficosIsla` mande `cada: 2` con fps = 30.
- **Estirado**: oírlo con el juego lento de verdad; el en línea (`red()`) no estira. `atletismo/audio/sonido.js` todavía tiene su propio `medidorRitmo` (atl-orq 20:57): cuando Atletismo quiera, lo importa de `engine/estirar.js` y borra el suyo.

## Copias del EFB a textura en el tablero (bloque 2)
Registradas con `pipeline/isla/recomp/gl/reconocimiento-copias.patch` (solo pruebas, fuera de las builds: `WP_LOG_COPIAS=1` escribe una línea por copia; `WP_QUITAR="256x256:8"` hace que esa copia descarte sus dibujos pendientes y copie lo recién borrado). Arranque directo, 1260 cuadros, cuadro 1204:

| Copia | Cuándo | Qué es | Quitarla |
|---|---|---|---|
| 640×480 RGB565 (formato 4) | una por cuadro, tras ~153 dibujos | **la escena 3D entera**, que después va de fondo bajo la capa 2D (presentador, textos) | todo negro salvo la capa 2D → imprescindible. **No hay efectos de pantalla en Isla.** |
| 256×256 R8 (formato 8) copiada a mitad (128×128) | una por cuadro, tras ~19 dibujos | **las sombras proyectadas de los Mii** | se van solo esas sombras (franja de los pies); nada más cambia |
| 64×64 y 128×128 RGB5A3 (formato 5) | al cargar, 60 de cada una | caras de los Mii | — |

Además, bajo los pies hay manchas (`ch_base/options/op000_shadow.brres`, textura «marukage2») dibujadas como un modelo más: no se separan sin un dato del disco.

**Decisión (isla-opus 22:41):** «Efectos» y «Sombras» quedan como el original, apagados en el panel con su nota: ahorran poco y así es 1:1.
**Opción futura `wp_sombras(0|1)`**: con «Sombras: No», en `copy_to_texture` reconocer la copia 256×256 R8 a mitad (`finish_pending(false)` antes de `flush_pending()`, como `WP_QUITAR`) y exportarlo aparte de `wp_graficos` (un motor que llama `wp_graficos` con 3 argumentos no debe apagar nada). En el sitio: `graficosIsla` → `sombras`, `trabajador.js`/`dibujante.js` → `M._wp_sombras?.()`, y `limitesIsla` sin «sombras» cuando el motor lo tenga. Antes: registrar las copias en 3–4 minijuegos para confirmar que esa forma no sea otra cosa ahí. Ahorra ~19 dibujos y una copia por cuadro.

## Cómo seguir
- Guiones (fuera del repo, en el Asus): `~/isla-graf55/graf/graf-correr.sh` (casos por preset con cupo y turno; `B_ANTES`/`B_NUEVO` = builds, `NAV`, `CASOS`, `CUADROS`, `TRAMO`, `TOPE`, `ESPERAS`), `parpadeo.sh` (16 cuadros seguidos, dos trabajadores), `armar.sh` + `dentro.sh` (recompilar un .cpp en un árbol propio sin tocar el de isla-recomp). Capturas en `cap/png/` (`recorte-orig-alta-125.png`, `quitar-3.png`, `sombra-cmp.png`, `vivo-cmp.png`).
- Comparar huellas de corridas de distinto largo: las N primeras de la referencia (`grep -E '^[0-9]+ [0-9a-f]{16}$' | head -N`).
