# Data Ecuador

Portal con las estadísticas económicas más recientes de Ecuador: portada con datos diarios y doce indicadores, ocho sectores, ficha por serie, mapa de calor, explorador, calendario de publicaciones y metodología. Proyecto personal e independiente.

## Ver el sitio en su computadora

```bash
python3 -m http.server 8000 --directory sitio
```

Luego abra http://localhost:8000. No requiere compilación ni librerías externas.

## Actualizar los datos

```bash
pip install -r requirements.txt
```

```bash
python3 -m descarga.actualizar
```

Consulta solo lo que toca hoy según la frecuencia de cada dato (`descarga/agenda.py`). Para ver qué toca sin consultar nada:

```bash
python3 -m descarga.actualizar plan
```

Para consultar todo, use `todo` en lugar de `plan`. Para una sola fuente, use su nombre: `bcedata`, `cnt`, `semanal`, `indicadores`, `imaec`, `inec`, `sri` o `calendario`. La consulta completa tarda varios minutos porque hace pausas entre pedidos.

## Pruebas

```bash
python3 -m pytest -q
```

```bash
npm test
```

## Organización

| Carpeta | Contenido |
|---|---|
| `descarga/` | Lectura de cada fuente, validación y catálogo de series |
| `sitio/` | Sitio estático. `sitio/datos/` contiene las series publicadas |
| `estado/` | Memoria entre corridas: agregados del SRI y semanas ya leídas |
| `tests/` | Pruebas de Python y de JavaScript |

Las fuentes y sus problemas conocidos están en [INVENTARIO_FUENTES.md](INVENTARIO_FUENTES.md). Las reglas del proyecto están en [CLAUDE.md](CLAUDE.md).

## Automatización

- **Pruebas:** corren en cada pull request.
- **Aviso de fallas:** si una fuente lleva dos días con problemas, o si la actualización se interrumpe, se abre un aviso en la pestaña Issues y GitHub envía un correo. Se cierra solo cuando todo vuelve a funcionar.
- **Actualizar datos:** todos los días a las 17:37 de Ecuador. Consulta lo diario cada día, lo semanal, mensual y trimestral en sus fechas, y todo los domingos. También se puede ejecutar a mano.
- **Publicar sitio:** apagado. Se activa con la variable de repositorio `PUBLICAR_SITIO` en `si` y GitHub Pages con origen "GitHub Actions".

La tipografía Archivo se distribuye con la licencia incluida en `sitio/fuentes/`.
