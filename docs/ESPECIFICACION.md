# Pet Health Record (Cartilla de animales) · Especificación de desarrollo v1

Versión del documento: 15 dic 2026 · Esquema de datos: `src/lib/schema.ts` (versión 4)
Mockup de referencia: https://claude.ai/artifact/XnPFPGMWi6sF1g9NK4MqF2
Versión en inglés (referencia del repositorio): `SPECIFICATION.md`

## 1. Objetivo y contexto

Aplicación web para el móvil que sirve de cartilla digital de los animales de una casa (5 de serie: 3 gatos y 2 perros, y se pueden cambiar). Recoge el historial médico, los recordatorios, la dieta, los seguimientos de salud y el cuidado por terceros.

- La usan **dos personas, cada una con su móvil**. No hay servidor: los datos se guardan en cada móvil y se sincronizan a mano exportando e importando un fichero JSON (por ejemplo, a través de Google Drive).
- Primero se valida como **web instalable (PWA)** en la v1 y la v2. La v3 la empaqueta como APK con Capacitor sin rehacer el código.

## 2. Versiones y alcance

| v1 · web (PWA) | v2 · web (PWA) | v3 · APK |
|---|---|---|
| Vista general, fichas y peso | Costes y seguro | Empaquetado con Capacitor |
| Recordatorios (lista, calendario y completar) | Analíticas (gráfico, tabla, importación con prompt, catálogo) | Notificaciones locales |
| Historial médico (resumen corto y extendido) | Cambios y sugerencias que surjan del uso de la v1 | |
| Dieta (variantes y calendario) | | |
| Seguimientos: digestivo, respiratorio, otros, bultos y heridas | | |
| Cuidado por terceros | | |
| Exportar, importar y fusionar entre dos móviles | | |
| Interfaz en español e inglés | | |
| Apariencia clara, oscura o del sistema | | |
| Animales: 5 de serie (3 gatos y 2 perros); se pueden añadir, editar, archivar o eliminar | | |

El esquema ya incluye las tablas de costes y analíticas, para no tener que migrar después. Esas pantallas no se construyen en la v1.

**Animales de serie**: en el primer arranque la app crea 5 animales (Gato 1, Gato 2, Gato 3, Perro 1 y Perro 2) con **ids fijos** (`PREDEFINED_PETS` en `schema.ts`). A partir de ahí la lista es del usuario (§5.1).
- Se crean una sola vez (marca `firstRun` en `meta`), así que un animal eliminado no vuelve a aparecer, ni siquiera tras «Reemplazar todo».
- Los ids fijos mantienen a los dos móviles a la par: si ambos parten de los de serie, la fusión nunca los duplica. Los animales semilla llevan una fecha de modificación antigua fija, de modo que cualquier edición real gane al fusionar.
- Los animales añadidos después reciben un UUID aleatorio y llegan al otro móvil con la siguiente copia, como cualquier otro registro.

## 3. Arquitectura

- **Tecnología**: **Svelte 5** con Vite y TypeScript, como aplicación de una sola página (sin SvelteKit). Dexie sobre IndexedDB, Zod para validar, `vite-plugin-pwa` para que funcione offline e instalada. Los gráficos son pequeños componentes SVG propios (sin librería de gráficos); solo se añadirá una si un gráfico futuro lo necesita.
- **Por qué Svelte**: genera paquetes pequeños y rápidos en el móvil, necesita menos código repetitivo para formularios y listas, y encaja sin cambios con Capacitor para la APK de la v3. Vue habría servido igual; lo decisivo es mantener la lógica en `schema.ts`, independiente del framework.
- **Rutas**: con almohadilla (`#/pet/…`), para que recargar cualquier pantalla funcione en GitHub Pages y luego en la APK.
- **Capas**: pantallas → lógica de dominio (las funciones de `schema.ts`) → repositorio (único punto de acceso a Dexie) → IndexedDB.
- **Organización**: una carpeta por módulo (`pets`, `weight`, `reminders`, `history`, `diet`, `health`, `sitting`, `backup`, `i18n`, y más adelante `costs` y `lab`).
- **Alojamiento**: GitHub Pages, desplegado automáticamente con GitHub Actions (ver §10). Los datos nunca salen del móvil salvo cuando se exporta.
- **Persistencia**: pedir `navigator.storage.persist()` al arrancar. Avisar si han pasado más de 15 días desde la última exportación.
- **Tema y foto**: la paleta de cada animal (clara y oscura) se elige entre 8 paletas (§4) y se guarda en el campo `theme`. La **foto se sube desde «Editar ficha»** y se guarda en la base de datos (tabla `photos`), no en el código. Así viaja en las copias a los dos móviles y no queda publicada en el repositorio. Sin foto se muestra la silueta de su especie.

## 4. Navegación y diseño

- **Barra inferior**: Vista general · Recordatorios · **botón de animal** · Cuidados · Ajustes. Mientras hay un animal en contexto, la primera pestaña pasa a ser su **Ficha** (icono de carné, en el color del animal); sin él es la **Vista general**. El botón central va elevado y muestra siempre el animal en contexto, o ninguno (una huella, «Animales»). Al tocarlo se abre un selector sencillo: los animales activos y, si se muestra un animal, «Quitar filtro»; nada más. «Quitar filtro» quita el animal en contexto: en recordatorios y cuidados la lista vuelve a mostrarlo todo, en las pantallas de un animal se vuelve a Vista general y en Ajustes la primera pestaña vuelve a ser Vista general. Lo que hace elegir un animal depende de la pantalla:
  - **Vista general y Ajustes**: se abre la ficha del elegido (Vista general nunca tiene animal; Ajustes muestra el que está en contexto).
  - **Pantallas de un animal** (ficha, peso, historial y su resumen, dieta y, más adelante, el resto): muestra ese animal y es la pestaña activa. Al elegir otro se sigue en la misma sección (peso → peso) y se sustituye la pantalla en vez de apilar historial, así que su enlace de volver sube a la pantalla padre.
  - **Recordatorios y Cuidados**: filtra. Sin filtro dice «Filtrar»; con filtro, la pantalla toma los colores del animal y muestra «Solo <animal> ×». El filtro se quita con esa ×, con «Quitar filtro» o eligiendo otra vez el mismo animal. No hay opción «Todos»: sin animal elegido se ve todo.
  - **Formularios y flujos** (editar ficha, nuevo animal, pesos, importar): el botón se desactiva para no perder cambios sin guardar.
  - **El animal te acompaña**: al visitar un animal queda en contexto; al ir desde él a Recordatorios o Cuidados se llega ya filtrado, y la primera pestaña lleva de vuelta a su ficha. Solo lo quita Vista general (o «Quitar filtro»). Solo dura la sesión (no se guarda ni se exporta).
  - **Deslizar**: al deslizar el botón central a izquierda o derecha se pasa al animal siguiente o anterior (orden de Vista general, en bucle) y se hace lo mismo que al elegirlo en el selector. Solo con dos o más animales activos; nunca en formularios.
  - **Las acciones con un filtro puesto siempre dejan elegir los animales**: el detalle se abre con el animal filtrado marcado y los demás disponibles (ver §5.2 y §5.6).
- **Tema por animal**: en las pantallas de un animal, el fondo es pastel, el color de acento es el suyo y la cabecera muestra su foto y su nombre. En las vistas globales, cada animal se identifica con su color y su foto en etiquetas y filas. El color nunca es la única pista: siempre va acompañado del nombre.

| Paleta | Fondo claro | Acento claro | Fondo oscuro | Acento oscuro |
|---|---|---|---|---|
| Coral (`cat1`) | `#FBE4DF` | `#9A3624` | `#2A1D1A` | `#F4A592` |
| Azul (`cat2`) | `#E3EEFB` | `#204A8C` | `#171F2B` | `#A3C4F3` |
| Lila (`cat3`) | `#EAE3F7` | `#52358F` | `#201B2A` | `#C6B6F2` |
| Verde (`dog1`) | `#DDF0E6` | `#185A3D` | `#15221C` | `#8FD3B0` |
| Ámbar (`dog2`) | `#FCEFD0` | `#6F4700` | `#29220F` | `#F2CC74` |
| Turquesa (`teal`) | `#DDF1F1` | `#1D5B5E` | `#132324` | `#86D2D3` |
| Rosa (`rose`) | `#FBE3EC` | `#8E2A52` | `#2A1A21` | `#F2A6C3` |
| Pizarra (`slate`) | `#E6E9EE` | `#38465A` | `#1B1F26` | `#B5C3D8` |

Los ids `cat1`…`dog2` son nombres históricos (eran las paletas de los animales de serie); cualquier animal puede usar cualquier paleta y dos animales pueden compartirla. A un animal nuevo se le propone la primera paleta que no use ningún animal activo.

Todos los colores (de la app y de cada animal, claros y oscuros) están en `src/lib/themes.ts`; una prueba comprueba el contraste WCAG AA de cada par texto/fondo en los dos modos.

- **Menús que ocupan parte de la pantalla** (la lista de Repetición, el selector de animal): llevan un **tirador** arriba; arrastrarlo hacia abajo cierra el menú (un arrastre corto lo devuelve a su sitio; un gesto rápido lo cierra). **Tocar fuera** de cualquier menú o diálogo superpuesto lo cierra, como el botón de atrás (una confirmación queda cancelada). Escape y el gesto de atrás también los cierran.
- **Al volver atrás se vuelve a donde se estaba** (`src/lib/viewMemory.ts`), con el botón o el gesto del móvil, con los enlaces «‹ …» o al salir de un formulario (guardando o cancelando): cada pantalla se reabre a la misma altura y tal como estaba: filtros (tipo, animal, solo relevantes), mes y día de los calendarios, periodo del peso, resumen corto o extendido y, en Dieta, el día de la tarjeta y las listas desplegadas. Entrar en una pantalla de cualquier otra forma (la barra inferior, un enlace hacia delante, cambiar de animal) la abre desde el principio, arriba. Solo dura la sesión, también si el móvil recarga la app en segundo plano; nunca se guarda en la base de datos ni se exporta.
- **Accesibilidad**: zonas táctiles de al menos 44 px y contraste mínimo de 4,5:1 para el texto.

## 5. Módulos y reglas de negocio

### 5.1 Vista general, fichas y peso
- **Vista general** (antes Inicio): los animales activos en una cuadrícula de tres columnas, cada uno con su foto (o la silueta de su especie) en grande y su nombre, nada más, y una casilla «Añadir»; después, los recordatorios de los próximos 7 días (§5.2), el **calendario** con los recordatorios de todos los animales (el mismo que en Recordatorios, §5.2) y, desde la fase 5, los seguimientos abiertos.
- **Enlace de volver de la ficha**: «Vista general» (arriba a la izquierda), que además quita el animal en contexto.
- **Ficha**: especie y edad (calculada con la fecha de nacimiento: «6 años», «1 año y 3 meses», «8 meses»), peso actual con la variación desde el registro anterior y un minigráfico de los últimos 6 meses, los datos, y accesos a historial, recordatorios, seguimientos, dieta y, en la v2, analíticas y costes.
- **Tratamiento actual** (en los datos, donde antes estaba «medicación crónica»): los recordatorios activos del animal de tipo **Tratamiento**, cada uno con su nombre, repetición, horas de las tomas y fin («cada 8 horas · 00:00, 08:00 y 16:00 · hasta el 18 dic», o «empieza el …»); al tocarlo se abre. El antiguo campo de texto libre `chronicMedication` ya no se muestra ni se edita (se conserva en los datos para no perder nada).
- **Editar ficha**: nombre (obligatorio), especie (gato o perro), raza, sexo, esterilizado, fecha de nacimiento (no futura), chip, alergias y paleta de color. Al guardar se vuelve a la pantalla anterior.
- **Añadir un animal** («Añadir» en Vista general): el mismo formulario, con especie y sexo obligatorios y sin valor por defecto, y ya marcada la primera paleta que no use ningún animal activo. Se añade al final de la lista y se abre su ficha (al volver se llega a Vista general). La foto se añade después desde «Editar ficha».
- **Cambiar la especie** de un animal existente pide confirmación y enumera lo que afecta: sin foto se muestra la otra silueta; la raza probablemente ya no corresponda (una casilla la borra, desmarcada por defecto); los bultos y heridas ya marcados conservan la silueta en la que se marcaron (la comprobación de coherencia solo avisa); todo lo demás se conserva, con el recordatorio de revisar las vacunas; el cambio llega al otro móvil con la siguiente copia.
- **Archivar** (en «Editar ficha», con confirmación): el animal desaparece de Vista general, del botón de animal y de todas las listas, pero conserva todos sus datos. Los archivados aparecen en Ajustes, desde donde se abren y se recuperan; la ficha de un animal archivado muestra un aviso con «Recuperar». Pensado para un animal que ha fallecido o ya no vive en casa.
- **Eliminar** (en «Editar ficha», con una confirmación que indica cuántos registros de cada tipo se van con él): borra lógicamente el animal y, en cascada, todo lo que apunta a él (pesos, foto, recordatorios y sus realizaciones, historial, dieta, suplementos, seguimientos, marcas…); se quita de los cuidados compartidos con otros animales y un cuidado que se queda sin animales se borra. Se sincroniza como cualquier borrado y solo se deshace importando una copia anterior. La misma cascada se aplica al importar, de modo que un registro que el otro móvil añada a un animal eliminado aquí nunca queda huérfano.
- **Foto** (en «Editar ficha»): «Cambiar foto» abre la galería o la cámara del móvil. La imagen se recorta en cuadrado, se reduce a 512 px y se guarda como WebP (o JPEG si el navegador no codifica WebP) con calidad 0,8, unos 30–80 KB. Hay una foto viva por animal: al cambiarla se actualiza el mismo registro y «Quitar foto» lo marca como borrado. Los cambios de foto se guardan al momento, aparte del formulario.
- **Peso**: historial por animal con gráfico (6 meses / 1 año / todo; al tocar o con las flechas se ve cada valor y su fecha) y la lista de registros con la variación respecto al anterior, que hace de vista en tabla del gráfico. Los registros se pueden añadir, editar o borrar (borrado lógico). El **registro global** anota los pesos de varios animales en la misma fecha; los que se dejan vacíos se omiten. Se llega con «Registrar varios animales a la vez» desde «Nuevo peso» (con la fecha y el peso ya escritos) y desde la pantalla de peso de cada animal.
- **Peso de referencia** (igual en el formulario individual y en el global): cada casilla de peso vacía muestra, en gris y cursiva, el último peso del animal **anterior** a la fecha elegida. No se rellena nada hasta que el usuario toca la casilla vacía: entonces se copia ese peso, seleccionado y listo para ajustarlo. Así nunca se guarda un peso antiguo por error, pero siempre se puede consultar. Un valor copiado que el usuario no ha editado sigue a la fecha si esta cambia; sin peso anterior la casilla muestra «—».
- El peso admite coma o punto («4,5» o «4.5»), hasta 2 decimales y como máximo 200 kg. Avisos (no bloquean): peso fuera de 0,2–120 kg, o un segundo peso del mismo animal el mismo día.

### 5.2 Recordatorios
- **Campos**: nombre, tipo, animales, cuándo (una fecha, todo el día o a una hora), repetición, qué pasa si no se hace a tiempo, y notas. Los recordatorios funcionan **como en Google Calendar**: un recordatorio es una fecha que puede repetirse; repetirse es una característica del recordatorio, no una clase aparte.
- **Repetición** (`recurrence`): la fila «Repetición» abre una lista hecha a partir de la fecha del recordatorio: *No se repite*, *Cada día*, *Cada semana, el <día>*, *Cada mes, el día N*, *Cada mes, el <n-ésimo> <día>* (primer a cuarto, o *último* si es el quinto: «cada mes, el segundo sábado»), *Cada año, el <fecha>*, y **Personalizado…**: cada N horas, días, semanas, meses o años; en semanas, qué días (uno o varios); en meses, el día del mes o el n-ésimo día de la semana; y **Termina**: nunca, el día que se elija (`endDate`) o tras N veces (`endCount`). Los meses sin día 29–31 usan su último día; el 29 de febrero cae el 28 los demás años. Una repetición personalizada aparece como una opción más de la lista. Al cambiar la fecha, una repetición habitual la sigue («cada semana, el sábado» pasa a lunes).
- **Cada N horas** (tomas, para medicación): se cuentan desde la hora de inicio, así que el recordatorio deja de ser de todo el día. Si N divide el día (24, 12, 8, 6, 4…), las tomas caen todos los días a las mismas horas y el formulario las muestra («Tomas: 00:00, 08:00 y 16:00»). Cada registro guarda la hora de su próxima toma (`nextTime`), y cada realización la toma a la que corresponde (`scheduledTime`) y, si se hizo en una serie que se desplaza, la hora a la que se hizo (`doneTime`).
- **Si no se hace a tiempo** (`onLate`, solo cuando el recordatorio se repite), solo con sus nombres: **Se salta** — las fechas no se mueven nunca: una que no se marca sigue pendiente, y queda saltada cuando se marca una posterior; o **Se desplaza** — la siguiente fecha se cuenta desde que se hace, así que un retraso (o adelanto) de N días mueve toda la serie. Un recordatorio nuevo lo toma de su tipo (Tratamiento: se salta; los demás: se desplaza) hasta que se elige a mano.
- **Inicio y fin**: la serie empieza en su fecha (en una serie que se salta, en la primera fecha de la regla desde entonces, que se muestra como «Primera fecha: …») y termina en su fecha de fin o tras su número de veces (realizaciones, hechas o saltadas, contadas por animal; la tarjeta dice «Quedan N de M»); sin fin se repite siempre. Cuando la última se hace o se salta, la serie termina y sale de la lista. En cuanto se ha hecho algo, el inicio es historia: el formulario de edición muestra «Empezó el …» y «Próxima: … · Cambiar».
- **Hora** (opcional, por serie): «Todo el día» por defecto, o una hora (en las tomas, la primera toma). Las tarjetas se ordenan por fecha y luego por hora (en las tomas, la de la próxima), y la hora se muestra junto a la repetición («Tratamiento · Cada semana, lunes y miércoles · 09:00», «Tratamiento · Cada 8 horas · 00:00, 08:00 y 16:00»). Un recordatorio con hora está **vencido** en cuanto pasa esa hora, no solo al día siguiente.
- **Varios animales**: se crea un registro por animal, unidos por `groupId`, para que cada uno tenga su propio estado de «hecho».
- **Tarjetas**: la lista muestra una tarjeta por grupo y próxima fecha. Los animales de un grupo empiezan en una tarjeta y se separan en varias cuando se hacen en días distintos (p. ej. Perro 1 vacunado hoy y Perro 2 aún pendiente). No se muestran los recordatorios de animales archivados.
- **Editar una tarjeta**: todo menos la próxima fecha (nombre, tipo, repetición, inicio, fin, hora y notas) se aplica a todos los animales del grupo; si la serie se salta (mantiene sus fechas), las demás tarjetas del grupo pasan a la primera fecha de la regla desde su próxima fecha, y una tarjeta cuya próxima fecha queda después de un nuevo fin termina (el formulario lo avisa cuando alguno está en otra fecha); la próxima fecha, solo a los de la tarjeta. Marcar un animal lo añade al grupo con la fecha de la tarjeta (si ya estaba en el grupo con otra fecha, pasa a esta); desmarcarlo lo quita.
- **Tipos**: vacuna, antiparasitario, **tratamiento** (medicación o tratamiento; aparece en la ficha del animal como su tratamiento actual), comida, coprológico, revisión, analítica y **los tipos propios** («Collar», «Medicación»…), guardados en la tabla `reminderTypes` y ofrecidos como un tipo más en el formulario y en los filtros. «+ Nuevo tipo» añade uno (si el nombre ya existe, sin distinguir mayúsculas, se usa ese; se crea al guardar el recordatorio). Con un tipo propio elegido, «Renombrar «…»» cambia su nombre en todas partes a la vez (no puede haber dos tipos vivos con el mismo nombre) y, si ningún recordatorio lo usa, ofrece «Eliminar tipo». Los recordatorios apuntan al tipo por id (`type: 'other'` + `customTypeId`); un tipo eliminado conserva su nombre para los recordatorios que aún lo muestren.
- **Filtros**: por animal (con el botón de animal de la barra inferior, §4) y por tipo, con botones solo para los tipos en uso.
- **Lista**: secciones **Vencidos** (ya pasaron y siguen sin resolver, «Ya pasaron: márcalos como hechos o sáltalos»; uno con hora vence en cuanto pasa esa hora), **Hoy**, Esta semana (vencen en 7 días o menos) y Más adelante, por fecha y hora. Las tarjetas vencidas van **teñidas de rojo con un borde rojo**; las de hoy, **teñidas del color de acento con un borde de acento** (un tinte del 9 % del acento de la app o del animal sobre la superficie, con el contraste comprobado). Cada tarjeta muestra el tipo y la repetición («Comida · Cada mes, el día 15»; una serie que se desplaza no dice el día, que se mueve con ella: «Vacuna · Cada año»), el fin si lo hay («Hasta el 28 feb 2027» o «Quedan N de M»), y «Marcar como hecho», «Editar» y un **«Saltar»** más pequeño y discreto (un enlace de texto). Una serie que se salta con varias fechas pasadas sin marcar dice «N sin marcar».
- **Marcar como hecho** (pantalla propia), recordatorios que no se repiten o que se desplazan: los animales a los que se aplica, la fecha real (no posterior a hoy; con la hora en las tomas), una nota opcional y lo que supone: retraso o adelanto y la próxima fecha («Próxima: 10 dic 2027, en lugar del 2 dic 2027»). Se guarda junto a la fecha programada. **La siguiente fecha se cuenta desde la fecha real**, así que un retraso o adelanto de N días desplaza toda la serie N días (`completeReminder`); con varios días de la semana, es el siguiente de ellos tras esa fecha. Un recordatorio sin repetición queda inactivo y sale de la lista. Vienen marcados todos los animales de la tarjeta, salvo si la lista está filtrada por un animal: entonces solo viene marcado ese y los demás siguen pendientes si no se marcan.
- **Marcar como hecho, series que se saltan** (fechas y tomas que no se mueven): no se pide fecha. La pantalla lista las **fechas pendientes** (la próxima y todas las siguientes hasta hoy) o las **tomas pendientes** (con su hora, hasta ahora), todas marcadas; se desmarcan las que no se hicieron. **Marcar una fecha deja como saltadas las pendientes anteriores; las posteriores sin marcar siguen pendientes** (textos: «Hecha», «Sin marcar: quedará como saltada», «Sin marcar: sigue pendiente»). La serie sigue después de la última fecha marcada («Próxima: 14 dic. Las fechas son fijas: no se desplazan»), y el botón dice lo que se va a guardar («Confirmar: 1 hecha y 1 saltada»). En el modo «Saltar esta vez» las fechas marcadas se guardan como saltadas. Cada fecha se guarda como una realización propia en esa fecha (`completeFixed`); la próxima fecha también se puede marcar por adelantado.
- **Saltar** (todos los recordatorios, en la misma pantalla: «Saltar esta vez» en su selector, o «Saltar» en la tarjeta, que la abre en ese modo): en una serie que se salta, las fechas pendientes marcadas se guardan como saltadas; en un **recordatorio que no se repite**, se salta y el recordatorio termina («No se hará la del 20 dic: el recordatorio termina»), igual que al hacerlo, y se puede deshacer; en una serie que se desplaza, ver el punto siguiente.
- **Saltar esta vez** (series que se desplazan): una repetición que no se va a hacer (p. ej. el collar antiparasitario de invierno) se salta para los animales elegidos. No se pide fecha; **la serie mantiene su ritmo**: la siguiente se cuenta desde la fecha programada («Se salta la del 1 dic. Próxima: 1 abr 2027»). Se guarda como una realización con `skipped`. Los saltos se deciden cuando llega la repetición, no se planifican por adelantado, porque un retraso posterior movería la fecha marcada.
- **Realizaciones anteriores**: se ven en el formulario de edición, una línea por día con sus animales y cómo fue (a tiempo, N días tarde o antes, o saltada, con la fecha programada). La última de cada animal se puede **deshacer**: se borra y el recordatorio vuelve a su fecha anterior. Los saltos no cuentan como «última vez» en el historial extendido.
- **Eliminar** (en el formulario de edición, con confirmación): borra los recordatorios de los animales de la tarjeta y sus realizaciones.
- **Calendario**: cuadrícula mensual (empieza en lunes) con un punto del color de cada animal en cada fecha, incluidas las **repeticiones previstas** (marcadas «Repetición prevista» en las series que se desplazan, que se mueven si se hacen tarde; las que se saltan son seguras) hasta la fecha de fin o la última vez; al tocar un día se listan sus recordatorios (las tomas, con sus horas de ese día). Los meses **se deslizan**: la cuadrícula sigue al dedo de lado y se asienta en el mes anterior o siguiente con una animación corta (ninguna con movimiento reducido); un arrastre corto o vertical no cambia nada. Con las flechas se cambia de mes y «Hoy» vuelve al actual.
- **Añadir a Google Calendar** (formulario de edición, una serie cada vez): un enlace de «añadir evento» de Google Calendar (`calendar/render?action=TEMPLATE`) que en Android abre el editor de la app Google Calendar ya relleno: título con los animales, evento de día completo en la próxima fecha (o, con hora, un evento de 30 minutos a esa hora en la zona horaria del móvil, `ctz`), tipo, repetición y notas en la descripción, y la repetición como `recur=RRULE:…` (`FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,WE`, `FREQ=MONTHLY;BYMONTHDAY=15`, los días 29–31 como `BYMONTHDAY=28,…,31;BYSETPOS=-1`, el segundo sábado como `FREQ=MONTHLY;BYDAY=2SA` y el último viernes como `BYDAY=-1FR`, `FREQ=YEARLY;BYMONTH=1;BYMONTHDAY=1`, y `UNTIL` si hay fecha de fin o `COUNT` con las veces que quedan). En una serie que se desplaza, la regla se lleva a la próxima fecha. Google Calendar no puede repetir un evento varias veces al día, así que **las tomas tienen un enlace por cada hora de toma**, cada uno una serie diaria de 30 minutos desde su primera toma (si termina tras N veces, las tomas que quedan se reparten entre ellos); cada N horas que no dividen el día dan un solo evento, la próxima toma. Una app web no puede abrir directamente el editor de calendario del móvil (Chrome solo abre apps que aceptan enlaces desde el navegador). El evento es una copia: los retrasos o saltos posteriores en la app no le llegan (un salto allí es «eliminar solo este evento»). Se sustituirá por acceso nativo al calendario en la APK (v3).
- **Formulario**: el mismo para crear y editar. Uno nuevo viene con el animal del filtro marcado si lo hay; se pueden añadir otros.
- **Vista general**: «Próximos 7 días» lista los recordatorios vencidos y los que vencen en 7 días («N sin marcar» en las series que se saltan), con las filas vencidas teñidas de rojo y las de hoy del color de acento, como en la lista, cada una con un botón para marcarla como hecha (con la hora si es hoy o mañana) y otro más pequeño para saltarla; debajo, el calendario (§5.1). La ficha del animal tiene una tarjeta Recordatorios con sus vencidos o su próxima fecha, que abre Recordatorios filtrado por ese animal.

### 5.3 Historial médico
- **Entrada** (`history`): tipo (consulta, diagnóstico, tratamiento, vacuna, prueba, cirugía u otro), título, fecha (no posterior a hoy), descripción, clínica y si es **relevante** (aparece en el resumen corto; desmarcado por defecto). Solo el tipo Tratamiento añade **Hasta** (opcional, no anterior al inicio) y **Pauta**.
- **Documentos** (`documents`, hasta 20 por entrada): enlaces a los informes o resultados de la entrada, cada uno con un nombre opcional («Bioquímica»; sin él se lee «Documento»). Los archivos siguen en Google Drive (o en cualquier otra dirección `https://`): la app solo guarda el enlace, así que para abrirlo hacen falta conexión y una cuenta con acceso al archivo. En la cronología, una entrada con documentos tiene un botón al final de su fila: si hay uno, lo abre; si hay varios (se ve cuántos), abre una hoja para elegir. No aparecen en los resúmenes para el veterinario. Una serie de tratamiento no los tiene: van en la entrada de su diagnóstico o prueba.
- **Los tratamientos son un mismo concepto con dos vistas**: un tratamiento con tomas que dar es un recordatorio de tipo **Tratamiento** (§5.2), con su inicio, fin, repetición y tomas; la pauta va en el nombre o en las notas. Recordatorios lo muestra como tomas que dar; el historial muestra esa misma serie como un **periodo de tratamiento** (inicio → fin, «3 hechas, 1 saltada»), **En curso** mientras está activa y «Próximo» antes de empezar. Su fin es la fecha de fin o, en una serie terminada, su última realización. Al tocarlo se abre el recordatorio. Una **entrada** de tipo Tratamiento sirve para un tratamiento sin tomas que seguir (uno pasado, o uno puesto en la clínica); el formulario lo explica y enlaza a «Crear recordatorio de tratamiento». Está en curso mientras hoy esté entre su inicio y su fin. Nada se mete dos veces.
- **Pantalla** (desde la ficha, tarjeta «Historial médico» con «N entradas · N en curso»): «Resumen para el veterinario», **Tratamientos en curso** (los que están en curso y luego los que van a empezar) y la **Cronología**, de lo más reciente a lo más antiguo (por inicio), con botones de tipo (solo los tipos en uso) y «Solo relevantes» (las entradas marcadas como relevantes). Cada fila: cuándo («14 nov 2026», «10 dic → 16 dic 2026», «desde el …»), título, pauta y clínica o repetición y tomas, tipo, y «En curso», «Relevante» o «Recordatorio». «+ Nueva entrada» abre el formulario; una entrada abre el suyo (editar, eliminar con confirmación). El botón central de animal cambia al historial de otro animal.
- **Problemas activos** (para los resúmenes): seguimientos sin fin (o que terminan más adelante) y bultos o heridas cuyo último estado no es extraído, desaparecido o cerrada. De un seguimiento se da su nombre, la nota y cuántos eventos tiene de cada clase, con la fecha del último; de un bulto o herida, su estado, descripción y último tamaño.
- **Resumen corto**: paciente (nombre, especie, raza, edad, sexo y esterilización, chip), alergias, último peso, tratamiento actual (en curso y a punto de empezar), problemas activos e hitos relevantes.
- **Resumen extendido**: lo mismo sin los hitos, más la **cronología completa con la descripción de cada uno** (y la repetición, tomas y notas de cada tratamiento) y la **última fecha por tipo de recordatorio** (`lastDatesByType`; ni tratamientos, que ya están en la cronología, ni comida).
- **Compartir**, en el idioma actual de la app: **como texto** (el menú de compartir del sistema, o copiado al portapapeles si no lo hay) y **en PDF o en papel** con la ventana de impresión del móvil («Guardar como PDF»): la página impresa lleva un título con el animal y la fecha, colores claros y nada de la interfaz; el archivo se llama «Resumen <animal> <fecha>».

### 5.4 Dieta
Se llega desde el recuadro **Dieta** de la ficha, que muestra qué come hoy y cuánto («Food4Joe cerdo · 850 g al día»). La pantalla tiene dos pestañas, **Dieta** y **Calendario**; el botón central de animal cambia de animal y se queda en la misma pestaña.
- **Variante**: lo que come un animal. Nombre, **gramos al día** y alimentos con su % de mezcla, que debe sumar 100 %. Cada alimento lleva el tamaño del envase en gramos y su precio, los dos **opcionales** (los precios se suelen añadir después; los costes se calculan con lo que tiene precio e indican qué queda fuera). **Cada sabor de un alimento es su propia variante** («Food4Joe pollo», «Food4Joe pavo»…), para que el calendario distinga cuál se comió. **Duplicar (otro sabor)** abre una variante nueva rellena con los datos de la actual. Al escribir un producto ya usado en cualquier animal se rellenan su envase y su precio.
- **Tomas al día**: se fijan por animal con − / + en la pestaña Dieta. La cantidad del día se reparte entre las tomas como se quiera (p. ej. 850 g en 2 × 425 g o en 300 + 300 + 250 g). Cambiar el número de tomas nunca mueve lo ya anotado. Al cambiar los gramos de una variante, una casilla aplica los mismos gramos a las demás variantes activas del animal.
- **Activas e inactivas**: las inactivas no se ofrecen en el calendario, pero conservan su historial y se pueden reactivar. Una variante que nunca se anotó en el calendario se puede borrar; si ya se anotó, solo se puede desactivar.
- **Etiqueta corta y color**: cada variante recibe un color (por orden de creación, ocho huecos que existen en modo claro y oscuro) y una etiqueta corta sacada de lo que distingue los nombres: se omiten las palabras con las que empiezan todos y se toman las iniciales del resto, o sus dos primeras letras («pollo» → Po, «toro y conejo» → TC). Las etiquetas repetidas llevan un número. La etiqueta acompaña siempre al color, así que el color nunca es la única pista.
- **La tarjeta del día** (arriba de la pestaña Dieta, hoy por defecto, ‹ › para otros días): qué come (con su etiqueta, o toma a toma si las tomas difieren), los gramos del día y el número de tomas, y los suplementos de ese día agrupados por toma («1.ª toma: caldo de huesos 60 g, condroprotector 1 comprimido, Omega 3 1 cápsula»; la última toma lo indica) y «Sin toma fija». «Anotar qué come desde este día» abre la hoja de cambio en ese día.
- **Listas de la pestaña Dieta**: variantes activas (etiqueta, gramos al día, coste al día o «sin precio» («0,45 € al día sin contar …» si solo tiene precio parte de la mezcla), alimentos, **última toma**, `lastVariantDate`) y suplementos (sus tomas, cantidad a la semana, coste al día y el próximo día que toca cuando no es diario); las inactivas, plegadas debajo de cada lista. Después, la tabla de coste medio de los últimos 30 días, con una nota debajo que dice qué queda fuera.
- **Calendario mensual** (pestaña Calendario): cada día toma el color y la etiqueta de lo que se comió, partido en diagonal si sus tomas difieren, con una banda de la misma superficie por toma, desde la esquina superior izquierda y en el orden de las tomas (dos mitades con 2 tomas, tres bandas con 3), y las etiquetas de todas; los días futuros planificados llevan borde discontinuo; los cambios llevan una etiqueta corta; los meses se deslizan. Una leyenda recoge las variantes y los cambios del mes. Debajo, el **resumen de 30 días**: % de las tomas anotadas de cada variante y tomas con cambios. (Los eventos digestivos se superpondrán desde la fase 5, como coincidencia temporal y no como causa.)
- **Tocar un día** abre una hoja: lo anotado ese día, los cambios que empiezan ese día (cada uno se puede borrar), desde qué toma, qué come (variantes activas), un cambio opcional, hasta cuándo (**el siguiente cambio**, **durante N tomas** o, en días pasados, **hasta hoy**) y una nota. Un cambio que empieza en la misma toma que otro ya anotado lo sustituye.
- **Cambios** con su etiqueta: Otra comida (**Otra**), Menos cantidad (**−**), Fácil digestión (**FD**). (En inglés: Other, −, ED.) «Repartida en 3» (**3×**) ya no se ofrece (las tomas al día la sustituyen), pero los registros antiguos la siguen mostrando.
- **Modelo de tramos** (`DietSegment`, `resolveMeals`): cada anotación es un tramo «desde el día D, toma T, hasta el día E, toma N (o hasta un cambio posterior)». Para cada toma rige el tramo que empieza más tarde (a igualdad, el anotado más tarde) y la cubre. Cuando un tramo se acaba, **vuelve a regir el anterior**, así que una excepción de unos días no obliga a reescribir la dieta habitual. El fin se guarda como una toma, no como un número de tomas; terminar en la última toma de un día se guarda como toma 6 («el día entero»), de modo que si después se añade una toma sigue quedando dentro.
- **Coste** (`totalCost`): tabla con filas Comida, Suplementos y **Total**, y columnas **por día, por semana y por mes**. Se calcula siempre **con los precios que se conocen**: las filas que dejan algo fuera llevan un **asterisco**, y la nota de debajo de la tabla enumera los productos de cada parte sin precio o sin tamaño de envase (solo los comidos o dados en el periodo).
  - Comida (`foodCost`): media del coste diario de las variantes de las tomas resueltas del periodo, sin contar las de «otra comida». Las variantes son alternativas, así que una sin precio **queda fuera de la media** en vez de contar como gratis: la media es la de las tomas cuya variante tiene todos los precios o, mientras no haya ninguna, la de los alimentos con precio de las demás. «—» si no hay nada anotado o no se conoce ningún precio; la nota también avisa si no hay nada anotado.
  - Suplementos (`supplementsDailyCost`): media diaria de lo que se da cada día, desde el primer día que se da alguno. Uno sin precio no suma. «—» si ninguno de los que se dan tiene precio.
  - Total: comida + suplementos, con lo que se conozca de cada uno. Por semana = por día × 7; por mes = por día × 30,44.
- **Suplementos**, con el mismo concepto que las variantes:
  - **Suplemento**: producto, unidad libre (cápsula, comprimido, g, ml, cm, sobre…; se ofrecen como sugerencias), unidades por envase y precio del envase (los dos opcionales), y si está activo o inactivo.
  - **Pautas** (`SupplementDosage`): cada periodo, desde y hasta, tiene una o varias **tomas**: una dosis, **con qué toma** (la primera, la última, cada una o sin toma fija) y **qué días** (todos, cada N días contando desde el inicio de la pauta, o algunos días de la semana). Por ejemplo, Omega 3 «1 cápsula con la última toma todos los días» más «1 cápsula con la 1.ª toma los lunes, miércoles, viernes y domingos» (11 a la semana), o malta «1 cm, sin toma fija, cada 2 días». El **historial** de un suplemento es su lista de pautas.
  - Al cambiar las tomas se pregunta «Pauta nueva desde» (hoy por defecto): la vigente se cierra el día anterior y se abre otra (`changeDosage`); desde el mismo día en que empezó la vigente, simplemente se sustituye. Desactivar el suplemento cierra la pauta vigente con la fecha de hoy; reactivarlo abre una nueva hoy con las últimas tomas.
  - Pantalla «Editar suplemento»: datos del producto, las tomas actuales, el historial de pautas y el estado.

### 5.5 Seguimientos
Hay dos clases de cosas: **seguimientos** con eventos (digestivo, respiratorio, neurológico, urinario y otros) y **bultos y heridas** situados en el cuerpo. La pantalla (desde la ficha, tarjeta «Seguimientos» con «N abiertos») tiene un **desplegable** para ver todo o un solo tipo, los seguimientos abiertos, el mapa del cuerpo con su lista y los seguimientos terminados. La Vista general lista los seguimientos abiertos de todos los animales.

- **Anotar rápido** («Anotar algo» en la ficha, «Anotar» en las pantallas de seguimientos): una hoja con lo que suele pasar en cada tipo; **un toque lo anota con la hora actual**. Va al seguimiento abierto de ese tipo (si hay varios, al que empezó más tarde) o, si no hay ninguno, abre uno nuevo (`noteEvent`). La confirmación dice dónde ha ido y permite añadir detalles, deshacerlo (con el seguimiento, si se creó para él) o anotar otra cosa. Se abre por el tipo del último evento del animal. Desde la pantalla de un seguimiento, la nota va a ese. La misma hoja lleva a un bulto, una herida o un seguimiento nuevos, y al formulario completo para otra fecha.
- **Seguimiento** (`HealthLog`): tipo, **nombre** opcional («Asma»; sin él se ve su tipo), inicio, fin y nota. Sigue abierto hasta que se termina («Terminar» pone hoy como fin; «Reabrir» lo quita); uno terminado hoy ya no está abierto. Su pantalla muestra un gráfico, cuántos eventos hay de cada clase y los eventos, del más reciente al más antiguo.
- **Evento** (`HealthLogEvent`): fecha (no futura), hora opcional, qué ha pasado (uno de los `EVENT_SUBTYPES` de su tipo o las palabras del usuario), **duración** opcional (p. ej. de una convulsión), nota y documentos. Un evento fuera de las fechas de su seguimiento las amplía. Se puede mover a otro seguimiento del mismo tipo.
- **Gráfico de eventos**: por mes en los últimos 12 meses, o todo desde el primer evento: por mes hasta dos años y por año a partir de ahí (`eventsPerPeriod`).
- **Bultos y heridas** comparten un único modelo, la **marca en el cuerpo** (`BodyMark` y `BodyMarkNote`):
  - **Datos de la marca**: tipo (bulto o herida), ubicación en una de las 4 vistas (lado izquierdo, lado derecho, desde arriba y desde abajo), fecha de detección, tamaño inicial, descripción o causa, tratamiento en texto libre y documentos.
  - **Tipo editable**: un bulto que resulta ser una herida (o al revés) se puede cambiar; sus anotaciones toman el estado más parecido del tipo nuevo (`statusForKind`).
  - **Subtipos de herida**: corte, arañazo, mordedura, abrasión, quemadura, quirúrgica, reacción alérgica, autoinfligida u otra.
  - **Ubicación**: se toca la silueta (de perro o gato, según la especie) para marcar un punto, que luego se ajusta arrastrándolo (o con las flechas), con zoom (botones o dos dedos, hasta 4×) y, con el dibujo ampliado, moviéndolo. Las vistas desde arriba y desde abajo indican cuál es el lado izquierdo y cuál el derecho. Se guardan coordenadas relativas (0–1) a la vista. Las siluetas son dibujos originales de `src/lib/silhouettes.ts`; una que ya está en uso no se cambia nunca: un dibujo nuevo lleva otro id (`dog-v2`), y cada marca conserva aquel en el que se puso.
  - **Anotaciones** (`BodyMarkNote`): fecha (no anterior a la detección), texto («qué se hizo y cómo está»), estado, **tamaño** opcional (para ver si crece: la marca muestra «1 cm → 1,3 cm») y documentos. **El estado de la marca es el de su última anotación** (`bodyMarkStatus`).
  - **Estados**: en heridas, abierta, en curación y cerrada. En bultos, en observación, en estudio (por ejemplo, con citología enviada), **benigno** (se sabe que no es malo y sigue ahí), extraído y **desaparecido** (se fue solo). Si no hay anotaciones, el estado inicial es «abierta» o «en observación».
  - **Colores comunes** (`MARK_COLOURS`, claro y oscuro), siempre junto al estado escrito: rojo (abierta / en estudio), ámbar (en curación / en observación), verde (benigno) y gris (cerrada / extraído / desaparecido). En el mapa, cada marca lleva su número en la lista de debajo. Las que ya no están se ocultan hasta que se piden.
- **Documentos**: los eventos, las marcas y las anotaciones pueden tener enlaces a sus informes y resultados, como las entradas del historial (§5.3).
- **Los bultos benignos** cuentan como problemas activos en los resúmenes para el veterinario, pero no en los «N abiertos» de la ficha ni en la Vista general.

### 5.6 Cuidado por terceros
- Menú propio en la barra inferior, con filtro por animal (botón de animal, §4) y por modalidad, separado en próximos y pasados. Un cuidado nuevo creado con filtro por un animal viene con ese animal marcado; se pueden añadir otros.
- **Registro**: animales a cargo, modalidad (a domicilio, estancia fuera o con nosotros), nombre y contacto del cuidador, fechas, **indicaciones particulares** y **observaciones durante el cuidado**.
- En el detalle hay un botón para copiar las indicaciones y mandárselas al cuidador.

### 5.7 Copias y sincronización entre dos móviles
- **Exportar**: genera un JSON con `app`, `schemaVersion`, `exportedAt`, `deviceId`, `hash` (SHA-256 del contenido canónico) y `tables`. Se guarda en Drive o se comparte con el menú del sistema.
- **Importar**:
  1. Lectura y validación (`readFile`): formato, aplicación, versión (si es de una versión más nueva, se rechaza; si es más antigua, se migra), huella y validación de cada registro.
  2. Simulación de la fusión (`planMerge`). Los registros se emparejan por UUID y gana el que tiene la fecha `updatedAt` más reciente. Si los dos móviles cambiaron el mismo registro desde la última sincronización, es un **conflicto** y se muestra para que el usuario elija.
  3. Coherencia del estado final (`checkConsistency`). Los errores bloquean la importación y los avisos se muestran.
  4. Resumen previo con nuevos, actualizados, conflictos y avisos, y elección entre **Fusionar** y **Reemplazar todo** (este último pide confirmación).
  5. Aplicación en una sola transacción, con **copia previa automática** para poder deshacer (`apply`).
- **Borrado lógico**: nunca se borra un registro físicamente. Se marca `deletedAt` para que el borrado también llegue al otro móvil.

### 5.8 Idioma
- **Ajustes › Idioma**: español (por defecto) o inglés. El cambio se aplica al momento, sin recargar.
- **Por móvil**: la preferencia se guarda en `meta.language` (`readLanguage` / `saveLanguage`). No se exporta ni se fusiona, así que cada persona puede usar su idioma.
- **Qué se traduce**: todos los textos de la interfaz, las etiquetas de los valores fijos (tipos, estados, subtipos, cambios de dieta…), los resúmenes para el veterinario y el texto que se envía a Google Calendar. Las etiquetas cortas de los cambios de dieta también: Otra/Other, −, 3×, FD/ED.
- **Qué no se traduce**: lo que escribe el usuario (nombres, notas, tipos personalizados). Los animales de serie se crean con nombres en español y se renombran en la ficha.
- **Datos independientes del idioma**: la base de datos y los ficheros exportados guardan códigos (`vaccine`, `healing`…), nunca textos traducidos. Un fichero exportado en un idioma se importa igual en el otro.
- **Formatos**: fechas, números e importes con `Intl` según el idioma (`es-ES` o `en-GB`; los importes siempre en euros).
- **Implementación**: un diccionario por idioma (`src/i18n/es.ts` y `en.ts`) con las mismas claves. TypeScript obliga a que el inglés tenga todas las claves del español, y una prueba lo comprueba también. Ningún texto visible se escribe directamente en los componentes.
- **Añadir un idioma** en el futuro es añadir un diccionario y su entrada en `LANGUAGES`.

### 5.9 Apariencia
- **Ajustes › Apariencia**: Sistema (por defecto), Claro u Oscuro. «Sistema» sigue el modo claro u oscuro del móvil o del navegador y cambia con él, sin recargar.
- **Por móvil**, como el idioma: se guarda en `meta.appearance` (`readAppearance` / `saveAppearance`) y no se exporta ni se fusiona. Se copia también en `localStorage` solo para que `index.html` la aplique antes de pintar la pantalla y no haya un destello blanco en modo oscuro.
- **Todas las pantallas tienen las dos paletas**: la de la app y la de cada animal existen en claro y en oscuro (§4). En oscuro, las pantallas de un animal mantienen su identidad con un fondo oscuro teñido y un acento claro.
- **Implementación**: los colores son variables CSS construidas con `light-dark()` a partir de `src/lib/themes.ts`; la elección solo cambia `color-scheme` en el elemento raíz. El color de la barra del navegador o del sistema (`theme-color`) sigue la pantalla y el modo actuales.
- **Navegadores antiguos** sin `light-dark()` (Chrome < 123, Safari < 17.5) muestran la paleta clara.

### 5.10 Compatibilidad entre versiones
Lo registrado en la v1 tiene que poder recuperarse en la v2 y en la v3. Reglas:
- **Todo fichero exportado lleva `schemaVersion`**. Una app más nueva acepta cualquier versión anterior y una más antigua rechaza las más nuevas, con un mensaje claro.
- **Cambios aditivos**, como una tabla nueva o un campo opcional con valor por defecto, no rompen nada: las tablas que faltan en un fichero antiguo se toman como vacías.
- **Cualquier otro cambio** (renombrar, cambiar el tipo o hacer obligatorio un campo, dividir una tabla…) sube `SCHEMA_VERSION` y añade un paso en `MIGRATIONS` que convierte la versión n en la n+1. **Los pasos nunca se borran**: un fichero de la v1 se migra encadenando pasos hasta la versión actual.
- **La base de datos local** sigue la misma lógica con las versiones de Dexie (`db.version(n).upgrade(...)`), de modo que actualizar la app no pierde lo guardado.
- **Nunca se reutilizan** nombres de campos ni valores de enumeraciones con otro significado. Los ids de registros y animales se conservan siempre.
- **Pruebas de compatibilidad**: antes de cada cambio de esquema se guarda como muestra un fichero exportado real del esquema anterior (`samples/schema-1.json`…). Las pruebas automáticas comprueban que todos se importan y validan en la versión actual, y que la base de datos del propio móvil se actualiza a los mismos registros.
- **Esquema 2** (ajustes de la fase 2): el `repeat` de los recordatorios pasa a ser `schedule` (sin repetición → una vez; cada N → cada cierto tiempo), con `startDate` (la fecha más antigua conocida del grupo: sus próximas fechas y realizaciones), `endDate: null` y `time: null`; el texto `customType` pasa a ser un registro de `reminderTypes`, referenciado por `customTypeId`. Para que los dos móviles migren a **exactamente los mismos registros** (y fusionarlos no cambie nada), el id de cada tipo sale de su nombre (un UUID v8 a partir de un hash del nombre en minúsculas) y sus fechas son un 2020-01-01 fijo; los recordatorios conservan su `updatedAt`. Hay que actualizar los dos móviles antes de volver a sincronizar; los ficheros exportados antes de actualizar se siguen importando.
- **Esquema 3** (antes de la fase 3): el tipo **Tratamiento** y las tomas (`schedule` `hourly`, `reminders.nextTime`, `completions.scheduledTime`, ambos null hasta ahora). Los recordatorios de un tipo propio cuyo nombre lo signifique («Medicación», «Medicamentos», «Tratamiento»…, sin tildes ni mayúsculas) pasan a Tratamiento, y ese tipo propio se elimina con su propio `updatedAt` como fecha de borrado; nada más cambia sus fechas, así que los dos móviles vuelven a migrar a los mismos registros. Se guarda `samples/schema-2.json` como muestra.
- **Esquema 4** (recordatorios como en Google Calendar): `schedule` pasa a ser `recurrence` + `onLate`, conservando cómo se comporta cada serie: una vez → sin repetición; cada N (intervalo) → cada N de su unidad, **se desplaza**, con su día tomado de la próxima fecha (día de la semana, día del mes, o día y mes); fechas fijas semanales, mensuales y anuales y tomas cada N horas → la misma regla, **se salta**. Un recordatorio que no se repite recibe el valor por defecto de su tipo. La fecha de fin se conserva (ninguna sin repetición), `endCount` queda a null y las realizaciones reciben `doneTime: null`. Se conservan las fechas de modificación, así que los dos móviles vuelven a migrar a los mismos registros. Se guarda `samples/schema-3.json` como muestra.
- **Esquema 5** (fase 4, dieta): las variantes indican **gramos al día** (`gramsPerDay` = los antiguos gramos por toma × las tomas al día del animal); los tramos terminan en una toma (`toDate`, `toMeal`) en vez de durar N tomas (`meals`), contadas con las tomas al día del animal; el precio y el tamaño del envase pueden ser null; la `dose` × `timesPerDay` de una pauta pasa a ser una lista de `takes`: con cada toma si las veces eran las tomas del animal, si no una toma sin toma fija con la cantidad del día, cada N días si era menos de una vez al día. Se conservan las fechas de modificación, así que los dos móviles migran a los mismos registros. Se guarda `samples/schema-4.json` como muestra (los recordatorios de la muestra de esquema 3 más registros de dieta con la forma del esquema 4, que ninguna pantalla podía crear).
- **Esquema 6** (documentos del historial médico): cada entrada de `history` recibe `documents`, una lista vacía. Se conservan las fechas de modificación. Se guarda `samples/schema-5.json` como muestra (la de esquema 4 migrada, más entradas de historial).
- **Esquema 7** (fase 5, seguimientos): los seguimientos reciben `title` y los tipos neurológico y urinario; los eventos, `durationSeconds` y `documents`; las marcas, `documents`; las anotaciones, `sizeMm` y `documents`; los bultos, los estados `benign` y `gone`. Los campos nuevos empiezan vacíos y se conservan las fechas de modificación. Se guarda `samples/schema-6.json` como muestra (la de esquema 5 migrada, más seguimientos con la forma del esquema 6, que ninguna pantalla podía crear).
- **Fusión entre versiones**: los dos móviles deben tener la misma versión de la app para fusionar. Si no la tienen, la app pide actualizar el que va por detrás.
- **Prueba con Google Drive** (temporal: Ajustes → «Prueba con Google Drive», `src/lib/drive.ts`): comprueba, antes de construirlo, si sincronizar por una carpeta compartida puede funcionar: entrar desde la app instalada, guardar y leer lo que el otro móvil guarda después. La idea es **un archivo fijo por móvil**, que se actualiza cada vez que se guarda, y que cada persona elija una sola vez el del otro. Usa el permiso limitado `drive.file`, así que la app solo llega a los archivos que crea y a los que se eligen en el selector de Google. La prueba usa archivos sin datos de los animales; su configuración se queda en el móvil (no se exporta) y el permiso de acceso solo se guarda en memoria.

## 6. Modelo de datos

La definición completa está en `schema.ts`. Resumen de tablas:

| Tabla | Para qué |
|---|---|
| `pets` | Ficha, especie, paleta (`theme`), orden, `archived` y tomas al día |
| `weights` | Registros de peso |
| `reminders`, `completions` | Recordatorios (repetición, qué pasa si no se hace a tiempo, inicio, fecha de fin o número de veces, hora; próxima fecha y, en las tomas, hora de la próxima) y cada vez que se completan (fecha real y programada, hora de la toma y hora a la que se hizo; `skipped` si es una repetición saltada) |
| `reminderTypes` | Tipos de recordatorio propios (nombre) |
| `history` | Hitos médicos y tratamientos con periodo, con los enlaces a sus documentos |
| `dietVariants`, `variantFoods` | Variantes de dieta (una por sabor, gramos al día) y su mezcla (envase y precio opcionales) |
| `dietSegments` | Qué se comió o se comerá, por tramos de una toma a otra (o sin fin) |
| `supplements`, `supplementDosages` | Suplementos (activos o inactivos) y su historial de pautas; cada pauta es una lista de tomas (dosis, toma y días) |
| `photos` | Foto de cada animal (base64, 512 px) |
| `healthLogs`, `healthLogEvents` | Seguimientos (digestivo, respiratorio, neurológico, urinario y otros) y sus eventos |
| `bodyMarks`, `bodyMarkNotes` | Bultos y heridas, con su registro de anotaciones |
| `sittings` | Cuidado por terceros (varios animales por registro) |
| `policies`, `policyPeriods`, `expenses` | Después de v1 |
| `labs`, `labParameters`, `labTests`, `labResults` | Después de v1 |
| `meta` | `deviceId`, `lastSync`, `lastExport`, `language`, `appearance` (no se exporta) |

**Convenciones**: UUID, `createdAt`, `updatedAt` y `deletedAt` en todos los registros. Fechas `AAAA-MM-DD`, importes en céntimos, comida en gramos. Nada derivado se guarda.

## 7. Fases de desarrollo (v1)

| Fase | Contenido | Hecho cuando… |
|---|---|---|
| 0 | Proyecto, PWA, Dexie, repositorio, temas, navegación, idiomas (es/en) y apariencia (sistema/claro/oscuro) con sus selectores en Ajustes, siembra de los animales de serie, exportar e importar con validación, fusión y copia previa, estructura de migraciones | Se exporta en un móvil, se importa en otro y una edición cruzada se fusiona bien, sin animales duplicados; la interfaz cambia de idioma y de modo claro/oscuro al momento |
| 1 | Ficha (editar datos y foto), peso (individual y global) | Los 5 animales con sus datos, foto y pesos, con gráfico; la foto llega al otro móvil al importar |
| 2 | Recordatorios: formulario, lista, filtros, completar con desplazamiento, saltar una repetición, calendario, añadir a Google Calendar. Deslizar el botón de animal para cambiar de animal (§4). Ajustes: series de fechas fijas, fechas de inicio y fin, hora, tipos propios (esquema 2); Vista general con fotos grandes; primera pestaña «Ficha». Después: tomas varias veces al día, tipo Tratamiento como tratamiento actual en la ficha, calendario en la Vista general, meses que se deslizan (esquema 3). Después: recordatorios como en Google Calendar, una fecha que puede repetirse (opciones habituales y personalizado: cada N horas, días, semanas, meses o años, días de la semana, n-ésimo día, termina un día o tras N veces) y, si se repite, se salta o se desplaza si no se hace a tiempo (esquema 4) | Completar con retraso desplaza una serie que se desplaza; una que se salta mantiene sus fechas |
| 3 | Historial: entradas, tratamientos desde los recordatorios de tipo Tratamiento, tratamientos en curso, filtros, resúmenes corto y extendido para compartir como texto o PDF. Con ella, ajustes de recordatorios: los de hoy resaltados y los vencidos diferenciados, Saltar en todas las tarjetas (también los de una vez), menús con tirador que se cierran arrastrando hacia abajo o tocando fuera | El resumen extendido muestra descripciones y últimas fechas |
| 4 | Dieta: variantes (una por sabor, gramos al día), tomas al día, tarjeta del día, calendario, hoja de cambio, suplementos con tomas por comida y día, coste total con precios opcionales (esquema 5) | Una excepción de N tomas vuelve sola a la variante anterior, y el coste total suma comida y suplementos |
| 5 | Seguimientos con eventos, anotar rápido, gráfico, y bultos y heridas sobre siluetas del cuerpo con zoom y arrastre (esquema 7) | Las marcas se ven en las 4 vistas con su color de estado |
| 6 | Cuidado por terceros | Las indicaciones se copian para enviarlas |

Cada fase añade sus textos en los dos idiomas. Al terminar cada fase: exportar una copia de seguridad y probar en el móvil instalado como PWA. Antes de cualquier cambio de esquema, guardar en `samples/` un fichero exportado real del esquema actual (ver §5.10).

## 8. Versiones siguientes

### v2 (web)
- **Costes y seguro**: cobertura con tres estados (cubierto, no cubierto o pendiente) más el importe reembolsado. Si el reembolso es menor que el importe, se muestra «cubierto en parte». Resumen con selector «este animal / todos», y póliza con periodos de coste anual y lo cubierto calculado a partir de los gastos.
- **Analíticas**: con la complejidad ya definida (catálogo con alias y conversiones, rango por laboratorio, vista normalizada, tabla por grupos e importación con prompt y vista previa).
- **Cambios y sugerencias** que surjan del uso real de la v1.
- Importa sin pérdidas los ficheros de la v1.

### v3 (APK)
- Empaquetado con Capacitor a partir del mismo código, con notificaciones locales para los recordatorios y mejor acceso a ficheros.
- Importa sin pérdidas los ficheros de la v1 y la v2.

## 9. Decisiones tomadas
- Comida principal en gramos; suplementos en cualquier unidad.
- Los suplementos funcionan como las variantes (activos o inactivos) y su coste entra en el total por día, semana y mes.
- Las fotos de los animales se suben desde la ficha y viven en la base de datos, no en el código.
- Svelte 5 + Vite + TypeScript, con rutas por almohadilla.
- Nombres internos, código y modelo de datos siempre en inglés, aunque la interfaz aparezca en español por defecto.
- Interfaz en español (por defecto) e inglés, elegible en Ajustes y guardada por móvil. Los datos guardan códigos, no textos traducidos.
- Apariencia: Sistema (por defecto), Claro u Oscuro, elegible en Ajustes y guardada por móvil; todas las paletas existen en los dos modos.
- Nombre del proyecto en inglés: «Pet Health Record»; repositorio `pet-health-record`. La documentación de referencia del repositorio está en inglés.
- Sin porcentajes de alternancia: el calendario decide qué se come. Cada sabor es su propia variante, así que el calendario registra cuál se comió.
- Una variante indica los gramos al día; las tomas al día del animal dicen cuántas tomas hay ahora, y se reparte la cantidad como se quiera.
- Los precios y los tamaños de envase son opcionales: el coste se calcula con los que se conocen e indica cuáles faltan.
- El tratamiento de las heridas es texto libre; su evolución se sigue con anotaciones.
- En recordatorios no hay «aviso previo». Se repiten como en Google Calendar; que un retraso mueva la serie es una elección aparte de cada recordatorio (se salta o se desplaza, por defecto según su tipo: los tratamientos se saltan). La hora es opcional.
- Los tipos de recordatorio propios son registros (se pueden renombrar), no texto libre.
- Las tomas cada N horas se cuentan desde una primera toma. Como tratamientos, por defecto se saltan (una toma que no se da se salta y las siguientes mantienen su hora), pero también pueden desplazarse.
- Tratamiento es un tipo propio de la app y la única fuente de los tratamientos actuales y en curso (ficha, recordatorios e historial). Las entradas de historial de tipo Tratamiento solo recogen tratamientos sin tomas que seguir.
- Los resúmenes para el veterinario se comparten como texto o se imprimen a PDF con la ventana de impresión del móvil (sin librería de PDF: la app sigue siendo ligera y sin conexión).
- Sin gravedad en los eventos ni tipos de seguimiento personalizados; un evento se puede escribir con palabras propias y un seguimiento puede tener su nombre.
- Sin estado activo/resuelto en el historial: los problemas activos salen de los seguimientos y marcas abiertos.
- Una póliza por animal.
- 5 animales de serie con ids fijos creados en el primer arranque; después se pueden añadir, editar (especie y paleta incluidas), archivar o eliminar. Eliminar es un borrado lógico que se propaga a los registros del animal, también al importar. Especies: gato o perro.
- Los ficheros exportados se pueden importar en cualquier versión posterior.
- Navegación: un botón de animal elevado en el centro de la barra inferior cambia de animal manteniendo la sección y filtra recordatorios y cuidados; Inicio pasa a ser «Vista general».
- Licencia MIT (`LICENSE`).

## 10. Despliegue en GitHub Pages

### Qué hace falta
- Una cuenta de GitHub. Con la cuenta gratuita, **GitHub Pages solo publica repositorios públicos**. El código será visible, pero tus datos no, porque viven en cada móvil (las fotos también, en la base de datos). Para un repositorio privado con Pages hace falta GitHub Pro.

### Pasos (una sola vez)
1. En GitHub, **New repository**: nombre `pet-health-record`, público, sin plantilla.
2. Sube el proyecto: `git init`, `git add .`, `git commit -m "Fase 0"`, `git branch -M main`, `git remote add origin https://github.com/<tu-usuario>/pet-health-record.git` y `git push -u origin main`. También se puede hacer desde la web con **Add file › Upload files**.
3. En el repositorio, **Settings › Pages › Build and deployment › Source: GitHub Actions**.
4. El proyecto incluye `.github/workflows/deploy.yml` (abajo). Cada pull request se comprueba, se prueba y se compila; cada `push` a `main` además se publica. El progreso se ve en la pestaña **Actions**.
5. La app queda en `https://<tu-usuario>.github.io/pet-health-record/`.
6. En cada móvil: abre esa dirección en **Chrome › menú ⋮ › Añadir a pantalla de inicio** (o «Instalar aplicación»). Desde ahí funciona sin conexión.

### Configuración del proyecto que lo hace posible
- `vite.config.ts`: `base: '/pet-health-record/'` (el nombre del repositorio).
- `vite-plugin-pwa`: `scope` y `start_url` relativos (`'./'`) para que la app instalada funcione en esa subcarpeta.
- Rutas con almohadilla, para que recargar una pantalla no dé error 404.

### `.github/workflows/deploy.yml`
```yaml
name: Build and deploy

on:
  push:
    branches: [main]
  pull_request:
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: pages-${{ github.ref }}
  cancel-in-progress: true

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm run check
      - run: npm test
      - run: npm run build
      - uses: actions/configure-pages@v5
        if: github.event_name != 'pull_request'
      - uses: actions/upload-pages-artifact@v5
        if: github.event_name != 'pull_request'
        with:
          path: dist

  deploy:
    # Pull requests are only built and tested; pushes to main are published.
    if: github.event_name != 'pull_request'
    needs: build
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - id: deployment
        uses: actions/deploy-pages@v4
```

### Actualizaciones
Cada vez que se publica una versión nueva, la app instalada la descarga en segundo plano y muestra un aviso «Hay una versión nueva · Actualizar» (`registerType: 'prompt'` en `vite-plugin-pwa`). Los datos no se tocan al actualizar: las migraciones de §5.10 se encargan de los cambios de esquema.
