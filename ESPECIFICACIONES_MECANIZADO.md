# Especificaciones de mecanizado — sellos de bronce (Alcohn)

Resumen para reutilizar en otro proyecto. Sale de la app de Alcohn (chequeo de fresa + placa de prueba sellada en cuero y madera, 2026-10-31).

**Leyenda:** ✅ medido o confirmado por el equipo · 🔶 inferido, falta confirmar · ❓ no se sabe.

> ⚠️ Todo esto es para **sellos en relieve (positivo) en bronce, tallados en V-carve con Aspire**, que se usan para marcar **cuero y madera**. Para sellos macho/hembra (estampado en seco, por ejemplo) los límites de marca pueden ser otros: los de la herramienta sí sirven; los de «cómo marca» hay que volver a probarlos.

---

## 1. Convención del vector

- **Negro = relieve** (lo que queda y marca).
- **Blanco = lo que saca la fresa.**
- Todas las medidas de este documento son **en el sello, a la medida final de fabricación** (no en el archivo original).
- El espejo lo hace el CAM: el vector se guarda al derecho.

---

## 2. Fresas (✅)

| # | Fresa | Nombre en el taller | Cómo está configurada en Aspire | Para qué |
|---|---|---|---|---|
| 1 | Recta (plana) 6 mm | «6 mm» | 6 mm | Desbaste general y corte perimetral (Alimento) |
| 2 | Cónica punta 1 mm, **15° por lado** | «1 mm» | punta 1 mm 🔶 (interpretada como punta plana) | Cajeado |
| 3 | Cónica **15° por lado** (30° total) | «0,5» | **punta 0,6 mm** | Perfilado principal (V-carve) |
| 4 | Cónica **30° por lado** (60° total) | «0,1» | **punta 0,2 mm** (física 0,1) | Repaso fino (V-carve), solo donde hace falta |

- La fina es **física 0,1 mm**, pero se configura a **0,2 mm a propósito**: deja margen si está gastada o algo rota. Los cálculos usan la configurada.
- La «0,5» se llama así pero está configurada en **0,6 mm**.

### Secuencia de mecanizado (✅)

1. **Planeado** previo: baja **0,5 mm**. Hay un solo Z0 y todas las profundidades se miden **desde la superficie ya planeada**.
2. **Desbaste** con la recta de 6 mm.
3. **Cajeado** con la cónica de 1 mm / 15°.
4. **Perfilado** con la «0,5» (0,6 / 15°).
5. **Repaso fino** con la «0,1» (0,2 / 30°), hasta **0,6 mm**, solo en las piezas que lo necesitan.
6. (Solo Alimento) **Corte de forma** con la recta de 6 mm: inicio 3,5 mm, pasada 5,5 mm, después del repaso.

Las pasadas 2 a 4 van a la profundidad de la receta.

### Recetas (profundidad del relieve) (✅)

| Receta | Profundidad principal | Repaso fino (final) |
|---|---|---|
| **Clásico** | 1,7 mm | 0,6 mm |
| **3 mm** | 3 mm | 0,6 mm |
| **Alimento** | 3 mm + corte perimetral (fresa 6 mm) | 0,6 mm (buscar que llegue a 0,4–0,5) |

❓ **No tenemos documentado**: RPM, avances, pasadas en Z ni stepover. Eso está en las plantillas de Aspire, no en la app.

---

## 3. Cómo se calcula hasta dónde baja una cónica (V-carve)

Con V-carve la fresa nunca «deja de pasar»: **pierde profundidad**. Donde el blanco se angosta, sube sola.

Radio de corte a profundidad *d*:

```
r(d) = punta/2 + d · tan(ángulo por lado)
ancho del canal = 2 · r(d)
```

- Fina (0,2 mm configurada, 30°): `r(d) = 0,1 + d · 0,577`
  - a 0,22 mm → canal ≈ 0,45 mm
  - a 0,3 mm → canal ≈ 0,55 mm
  - a 0,6 mm → canal ≈ 0,89 mm
- Principal (0,6 mm configurada, 15°): `r(d) = 0,3 + d · 0,268`
  - a 0,37 mm → canal ≈ 0,8 mm

Al revés: dado un hueco de ancho *w*, la fresa baja `d = (w/2 − punta/2) / tan(ángulo)`. Si da negativo, no entra.

✅ La simulación sin repaso coincidió **exacto** con lo que marcó la placa.

---

## 4. Tolerancias: qué marca bien (✅, placa sellada en cuero y madera)

**Criterio:** importa cómo **marca**, no cómo se ve el bronce.

| Qué medir en el vector | Con repaso 0,2 | Solo primera fresa (0,6) |
|---|---|---|
| **Espacio blanco entre dos piezas** (el punto más angosto) | **OK ≥ 0,45 mm** · se nota (rayita) 0,35–0,45 · grave < 0,35 | **OK ≥ 0,8 mm** · se nota 0,65–0,8 · grave < 0,65 |
| **Ojo de letra** (círculo más grande que entra en a, e, o, 8…) | **OK ≥ 0,70 mm** · puntito 0,45–0,70 · tapado < 0,45 | **OK ≥ 0,95 mm** · puntito 0,75–0,95 · tapado < 0,75 |
| **Texto calado** (blanco sobre negro), ancho del trazo blanco | Limpio ≥ 0,5 mm · apenas se lee ~0,42 · 🔶 no se lee < 0,4 | 0,5 no aparece |
| **Trazo negro fino** (relieve) | Marca entero desde **0,15 mm** | Igual |
| **Puntas negras** (estrellas, serifas) | Enteras hasta 20° | Igual |
| **V blancas / rincones** | Se rellenan donde miden < ~0,4 mm de ancho; no afecta la lectura | Donde miden < ~0,7 mm |

Datos clave:

- **Sin repaso todo se corre ~0,35 mm.** Lo que con la fina se separa a 0,45, con la principal recién a 0,8.
- **Un ojo necesita ~0,2 mm más que un espacio** para verse igual (es un cono: el material entra menos en un agujero redondo que en una ranura larga).
- 🔶 Al sellar, el material se hunde y «achica» cada blanco ~0,3 mm de ancho (~0,15 por lado).
- En profundidad de fresa fina: un espacio se separa desde **~0,22 mm**; un ojo se ve bien desde **~0,43 mm**.
- Cuero y madera dan casi lo mismo. La madera es apenas peor en ojos chicos.

### Tamaño de letra (Times, alto de mayúscula) — atajo, no regla

| Alto | Con repaso | Sin repaso |
|---|---|---|
| 3,2 mm | Muy bien | Se lee, toda pegada |
| 2,5 mm | Bien | Se lee por las panzas |
| 2,0 mm | Bien, letras pegadas | Mancha |
| 1,6 mm | Con esfuerzo (ojos tapados) | Mancha |
| 1,3 mm | Solo la silueta | — |
| 1,0 mm | No se lee | — |

Lo que manda de verdad son el **espacio** y el **ojo**. Una negrita o palo seco tiene ojos más chicos al mismo tamaño. El primer ojo que se pierde es el de la **e**, después el de la **a**.

---

## 5. Cuándo es grave

La pregunta siempre es: **¿la marca se lee como el diseño?**

- **Grave**: ojo tapado en letras que se reconocen por el ojo (e, a, o, 0, 6, 8, 9, B, g); letras unidas y además chicas (< ~1,6 mm) o con ojos tapados; espacio que la fresa no saca (queda bronce plano y la zona marca como bloque); texto calado de < ~0,45 mm; rayado con blanco < 0,45 mm.
- **Se nota** (se lee igual): letras que se tocan en un punto si la letra mide ≥ 1 mm y el tramo pegado es ≤ 50 % de su altura; espacio de 0,35–0,45; ojo de 0,45–0,7; ojo tapado en R, P, b, d, p, q dentro de una palabra.
- **OK**: rincones, V internas, puntas negras, trazos negros ≥ 0,15 mm.

---

## 6. Reglas que usa la corrección automática del vector (✅)

- **Nunca afinar un trazo negro por debajo de 0,4 mm** (prudencia: no sabemos cuánto dura uno más fino con el uso).
- Para separar letras se **mueven letras enteras** (no se deforman). Corrimiento máximo 0,8 mm; abrir espaciado de un renglón hasta 0,5 mm entre letras.
- Si agrandar el sello resuelve el problema: hasta **+6 %**, y solo si lo confirma una persona.
- El repaso fino se aplica **por palabras enteras**: si una letra lo necesita, lo lleva toda la palabra (si no, la marca queda despareja).
- El repaso se elige donde la fina talla **≥ 0,10 mm más hondo** que la principal.

---

## 7. Material y medidas útiles (✅)

| Planchuela (nombre) | Lado menor del sello hasta | Tope útil del diseño |
|---|---|---|
| 12 | 1,2 cm | 11,5 mm |
| 19 | 1,8 cm | 18 mm |
| 25 | 2,5 cm | 24 mm |
| 38 (40 mm real) | 4,0 cm | 36,5 mm |
| 63 | más de 4,0 cm | sin tope |

- **8 mm** entre sellos en la misma planchuela.
- Pérdida de corte por sello: **0,8 cm** (para estimar consumo).

---

## 8. Qué NO sabemos (no inventar)

- ❓ RPM, avances y pasadas: están en las plantillas de Aspire.
- ❓ Durabilidad de trazos negros de 0,15–0,3 mm con el uso.
- ❓ Otras tipografías (palo seco, negrita, cursiva), espacios entre palabras y renglones.
- ❓ Datos entre celdas: ojos de 0,6–0,8 y espacios de 0,40–0,50.
- ❓ Madera solo con la primera fresa.
- ❓ Cómo se selló (temperatura, presión): los límites valen para esa forma de sellar.
- ❓ Qué se acepta entregar cuando algo «se nota».
- ❓ **Macho/hembra**: nada de esto se probó en estampado con contramatriz. Las fórmulas de la fresa (§3) valen; las tolerancias de marca (§4–5) hay que medirlas de nuevo, idealmente con una placa de prueba similar (filas de espacios, ojos, trazos, puntas y letras a distintos tamaños).

---

Fuentes en el repo de Alcohn: `docs/02-modules/vectorizacion/limites-de-marca.md`, `docs/02-modules/vectorizacion/chequeo-de-fresa.md`, `prueba-mecanizado/README.md`, `docs/04-business-rules/politicas-confirmadas.md` (POL-082 a POL-089), `src/lib/fresa/config.ts`.
