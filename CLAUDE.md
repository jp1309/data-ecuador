# Data Ecuador

Portal público con las estadísticas económicas más actualizadas de Ecuador. Público: economistas, periodistas y ciudadanía. Proyecto personal e independiente: no lleva marca ni mención de ninguna institución empleadora.

## Decisiones tomadas

- Descarga y validación en Python; actualización diaria con GitHub Actions; sitio estático para GitHub Pages, sin compilación ni dependencias externas en el navegador.
- Diseño editorial y sobrio, con color, tipografía sans-serif, etiquetas directas, modo claro y oscuro, y pensado también para celular.
- Solo datos y notas metodológicas. Sin comentarios interpretativos.
- Todo gráfico responde al filtro de tiempo, también las barras y las tablas: las barras muestran el último periodo de la ventana y una marca en el periodo inicial. El mapa de calor muestra la variación de la suma móvil de 12 meses, solo con flujos mensuales e índices de volumen.
- El índice semanal de actividad queda para una segunda fase.

## Reglas de datos

1. Nunca inventar, estimar ni rellenar datos. Si algo falta, se dice en pantalla.
2. Cada cifra lleva fuente, periodo y fecha de actualización.
3. Cada descarga se valida antes de reemplazar la anterior (`descarga/validar.py`). Si una fuente falla, se conserva el último dato válido y se avisa en pantalla.
4. Los servidores públicos se consultan con pausas (`descarga/red.py`) y nunca en paralelo.
5. Cada dato se consulta según su frecuencia (`descarga/agenda.py`): lo diario cada día; lo semanal, mensual y trimestral en sus fechas; todo los domingos, para captar revisiones. No pedir a diario lo que no cambia a diario.
6. Los archivos crudos del Servicio de Rentas Internas (SRI) pesan más de 80 MB: se agregan al vuelo y no se suben al repositorio.
7. No se publican nombres ni correos de funcionarios que aparecen en el calendario del Banco Central del Ecuador (BCE).
8. La lectura de BCEData está aislada en `descarga/bcedata.py`, con pruebas. Es un servicio sin documentación pública y puede cambiar.

## Reglas de presentación

- Títulos de gráficos descriptivos (variable, unidad, periodo), nunca interpretativos.
- Verificar el signo de toda comparación. El cambio de una tasa se expresa en puntos porcentuales; el de un saldo que puede ser negativo, en unidades y no en porcentaje.
- Los colores de variación indican dirección, no si el cambio es bueno o malo.
- Español con tildes correctas, sin rayas largas, y cada sigla definida en su primer uso en cada página.
- Las series con valores de 1.000 o más se muestran sin decimales (`dec`, calculado en `descarga/actualizar.py`). Las descargas llevan el valor completo.
- Todos los gráficos de sector tienen la misma estructura y altura: título, unidad, vigencia ("Dato mensual hasta octubre de 2026"), clave con valores, gráfico, fuente y acciones (`figura` en `sitio/js/marco.js`).
- Un vacío no se rellena ni se disimula: se une con puntos y la clave dice "sin dato en la fuente".
- La portada tiene doce indicadores en cuatro grupos (`PORTADA` en `descarga/catalogo.py`), cada uno con una serie de apoyo. `portada.json` trae solo los años recientes: con "Todo" o fechas antiguas se carga la serie completa.
- No se publica nada anterior a 2000 (`PRIMER_ANIO` en `descarga/almacen.py`). La meta es que toda serie empiece en 2007 o antes. La historia oficial está en `estado/historia.json` (`descarga/historia.py`). Si cambió la metodología, `empalme` marca el corte y nada se compara ni se suma a través de él.
- El buscador (`sitio/js/buscador.js`) entiende sinónimos, plurales y errores de escritura. Al agregar un tema, sume las palabras que usaría un lector.
- En encuestas y en flujos sin ajuste estacional, la comparación anual va primero y un aviso explica por qué (`cambios` en `sitio/js/marco.js`).
- Todo gráfico se puede descargar como imagen (`sitio/js/imagen.js`) y tiene un enlace que guarda el periodo (`rangoAUrl` en `sitio/js/ventana.js`).
- `sitio/datos/novedades.json` anota los periodos nuevos de 45 días, sin los datos diarios.
- Los valores reales usan el IPC general y solo se ofrecen para montos internos en dólares corrientes (`conPrecios` en `sitio/js/marco.js`).
- En los sectores, las secciones se pliegan (en celular solo abre la primera) y toda serie sin gráfico aparece en "Más series" sin tener que declararla.
- Frecuencia semestral (`B`): el periodo lleva el mes de la medición, 2026-06 o 2026-12.
- Al publicar, `descarga/paginas.py` crea una página propia por serie y sector, y el mapa del sitio. No se guardan en el repositorio. `serie.html` y `sector.html` son sus plantillas.
- Un dato puede salir en un Excel del BCE antes que en BCEData. Antes de decir que no se ha publicado, revisar la página de esa publicación. El PIB trimestral se lee de `descarga/cnt.py`.
- Cada serie va en el sector que le da el capítulo del BCE: 1 dinero, 2 y deuda externa pública fiscal, 3 externo, 4 real (petróleo, precios y empleo tienen sector propio). Todo gráfico usa solo series de su sector. Lo vigila `tests/test_publicado.py`.
- Donde hay crédito, van los depósitos al lado, en saldo y en variación anual (sección "Crédito y depósitos" y portada). Un panel con `modo` calcula la variación en el navegador; no se publica una serie aparte.
- Un solo eje vertical por gráfico. Series de unidades distintas se comparan con índice base 100, variación o paneles separados.

## Requiere confirmación del autor

Hacer público el repositorio, publicar el sitio, fusionar un pull request o usar un servicio de pago.
