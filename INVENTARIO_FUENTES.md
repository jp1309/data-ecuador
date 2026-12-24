# Inventario de fuentes

Estado comprobado el 23 de diciembre de 2026 (hora de Ecuador), desde el entorno de desarrollo. El estado vigente se publica en `sitio/datos/estado.json` y en la página de metodología.

| Fuente | Acceso | Formato | Series | Estado | Lector |
|---|---|---|---|---|---|
| BCEData, Banco Central del Ecuador (BCE). Mismos cuadros que el boletín Información Estadística Mensual | `contenido.bce.fin.ec/wp-json/bcedata/v1` | JSON, sin documentación pública | 237 | Funciona | `descarga/bcedata.py` |
| Reporte Monetario Semanal, BCE. Datos del Boletín Monetario Semanal | `contenido.bce.fin.ec/reporte-monetario-semanal-indices/` | Excel | 21 | Funciona, con 5 archivos vacíos en la fuente | `descarga/semanal.py` |
| Series de datos de la portada, BCE. Datos diarios, PIB interanual y pagos | `contenido.bce.fin.ec/wp-content/uploads/ESTADISTICAS-ECONOMICAS/indicadores/` | JSON | 15 | Funciona | `descarga/indicadores.py` |
| Indicador Mensual de Actividad Económica del Ecuador (IMAEc), BCE | `contenido.bce.fin.ec/imaec-cuadros-de-resultados/` | Excel | 17 | Funciona | `descarga/imaec.py` |
| Empleo (ENEMDU), Instituto Nacional de Estadística y Censos (INEC) | `www.ecuadorencifras.gob.ec` | Excel, un enlace nuevo por mes | 35 | Funciona | `descarga/inec.py` |
| Recaudación y vehículos desde 2018, Servicio de Rentas Internas (SRI) | `descargas.sri.gob.ec` | CSV, alrededor de 100 MB por archivo | 9 | Funciona | `descarga/sri.py` |
| Calendario de publicaciones, BCE | `contenido.bce.fin.ec` | CSV separado por punto y coma | No aplica | Funciona, hasta el 31 de diciembre de 2026 | `descarga/calendario.py` |

ENEMDU: Encuesta Nacional de Empleo, Desempleo y Subempleo. Las captaciones y el crédito por entidad se toman del Reporte Monetario Semanal porque llega dos meses más allá que BCEData; en los meses comunes los valores coinciden.

## Auditoría de cobertura

El boletín mensual tiene 81 cuadros. El portal usa 29 desde BCEData y cubre otros 3 con una fuente más reciente (captaciones, crédito y mercado laboral).

| Tema | Situación anterior | Situación actual |
|---|---|---|
| Riesgo país | Solo mensual | Diario desde 2007. El último dato de cada mes coincide con la serie mensual del BCE |
| Balanza de pagos trimestral | 7 series | 25 series, más 5 de la posición de inversión internacional, desde el primer trimestre de 2016 |
| Inflación | 18 series | Se mantienen, y se agregan precios al productor y tipo de cambio real |
| Cemento | Producción, despachos e inventarios | Se agregan los despachos por segmento. La fuente empieza en enero de 2023 |
| Actividad mensual | No había | IMAEc total y por actividad desde 2018 |
| Producto interno bruto (PIB) | Trimestral frente al trimestre anterior y anual | Se agrega la variación interanual trimestral |
| Petróleo | Mensual | Se agregan la producción y el precio del West Texas Intermediate (WTI) por día |
| Crédito y captaciones por entidad | Hasta septiembre de 2026 | Hasta noviembre de 2026, con dato semanal, y crédito nuevo por segmento |
| Comercio exterior | Producto y uso | Se agregan los principales países y los productos mineros |
| Recaudación y vehículos | Desde 2024 | Desde 2018 |

Cuadros del boletín que quedan por incorporar, en orden sugerido: tasas de interés por segmento (1.10.2a), situación financiera del Estado en base caja (2.4 a 2.4.3), índices de volumen de comercio exterior (3.5.1 a 3.5.3), importación de derivados (4.1.4), encaje legal (1.11.1), deuda externa privada (3.3.2), salarios (4.2.2 y 4.2.3) y gobiernos locales, seguridad social y empresas públicas (2.2.3 a 2.2.5). Las previsiones del BCE (4.4) no se incluyen porque el portal publica datos observados.

## Cuadros de BCEData

| Grupo | Cuadro | Frecuencia | Último periodo |
|---|---|---|---|
| 95 | 4.3.6 Indicadores macroeconómicos trimestrales | Trimestral | T2 2026 |
| 90 | 4.3.1 Producto interno bruto (PIB), enfoque del gasto | Anual | 2025 |
| 91 | 4.3.2 PIB, enfoque de la producción | Anual | 2025 |
| 86 | 4.5.4 Índice de Expectativas de la Economía | Mensual | Octubre de 2026 |
| 85 | 4.5.3 Cemento | Mensual | Noviembre de 2026 |
| 63 | 4.2.1 Índice de precios al consumidor | Mensual | Noviembre de 2026 |
| 71 | 3.2.3 Balanza comercial | Mensual | Octubre de 2026 |
| 60 | 3.1.1 Exportaciones por producto principal | Mensual | Octubre de 2026 |
| 57 | 3.1.6 Importaciones por uso o destino económico | Mensual | Octubre de 2026 |
| 2 | 3.2.1 Balanza de pagos | Trimestral | T2 2026 |
| 55 | 4.1.1 Producción de petróleo crudo y derivados | Mensual | Octubre de 2026 |
| 99 | 4.1.2b Precios del crudo | Mensual | Octubre de 2026 |
| 10 y 9 | 2.2 y 2.1 Sector público no financiero | Mensual y anual | Septiembre de 2026 y 2025 |
| 12 | 2.2.2 Gobierno central | Mensual | Septiembre de 2026 |
| 4 | 3.3.1 Deuda externa pública | Mensual | Octubre de 2026 |
| 35 | 1.1.1 Oferta monetaria y liquidez | Mensual | Noviembre de 2026 |
| 36 | 1.2.1 Reservas internacionales | Mensual | Noviembre de 2026 |
| 53 | 1.10.3a Monto de operaciones activas por segmento | Mensual | Noviembre de 2026 |
| 21 | 2.5 Deuda pública interna | Mensual | Septiembre de 2026 |
| 3 | 3.2.2 Posición de inversión internacional | Trimestral | T2 2026 |
| 58 | 3.1.2 Exportaciones por grupos de productos | Mensual | Octubre de 2026 |
| 80 | 3.1.4 Exportaciones por país | Mensual | Octubre de 2026 |
| 87 | 3.1.8 Importaciones por país | Mensual | Octubre de 2026 |
| 6 | 3.4.1 Tipo de cambio real | Mensual | Noviembre de 2026 |
| 66 | 4.2.4a Precios al productor | Mensual | Noviembre de 2026 |
| 82 | 4.5.1 Índice de confianza del consumidor | Mensual | Mayo de 2026 |
| 49 | 1.10.1 Tasas de interés referenciales | Mensual | Diciembre de 2026 |
| 8 | 3.4.3 Riesgo país y tasas internacionales | Mensual | Noviembre de 2026 |

## Valores de control

Entregados por el autor y consultados el 23 de diciembre de 2026. El BCE puede revisarlos.

| Indicador | Periodo | Esperado | Descargado |
|---|---|---|---|
| Reservas internacionales, millones de USD | Noviembre de 2026 | 10.565,87 | 10.565,87 |
| Crudo Oriente, USD por barril | Octubre de 2026 | 90,84 | 90,84 |
| Producción petrolera, miles de barriles por día | Octubre de 2026 | 448,7 | 448,7 |
| Riesgo país, fin de periodo, puntos básicos | Noviembre de 2026 | 587,25 | 587,25 |
| PIB, variación frente al trimestre anterior, % | T2 2026 | -1,3 | -1,3 |

## Problemas conocidos de las fuentes

- **Reportes semanales vacíos.** Los Excel del 6 de marzo, 22 y 29 de mayo, y 5 y 12 de junio de 2026 llegan sin contenido. Faltan esas semanas de depósitos y crédito.
- **Año mal escrito.** En la hoja de reservas semanales, el 6 de febrero de 2026 figura como 2025. Se corrige con el año del bloque y se comprueba el orden de las semanas.
- **Vehículos repetidos.** El archivo del SRI repite un vehículo cuando su trámite tiene varias fechas de proceso. En 2026 hay 568.425 filas y 459.387 códigos distintos. Se cuentan códigos. Cerca de 0,5 % de los códigos aparece también en el archivo del año siguiente.
- **Encabezados cambiantes.** Los archivos del SRI cambian de codificación, tildes y formato de fecha de un año a otro.
- **Calendario.** Incluye nombres y correos de funcionarios. Se lee una lista cerrada de columnas y la descarga falla si aparece un correo en ellas.
- **Subsidios a los combustibles.** La fuente registra cero en todos los meses anteriores a enero de 2018.
- **Riesgo país.** El BCE informa que J.P. Morgan cambió la metodología desde septiembre de 2026 y que la serie incorpora el recálculo histórico.
- **Fines de semana.** Las series financieras diarias repiten el viernes en sábados y domingos. Se omiten esos dos días.
- **Confianza del consumidor.** Los archivos de datos se detienen en mayo de 2026, aunque el calendario prevé publicaciones posteriores. El portal las marca como atrasadas.
- **Formatos antiguos del SRI.** De 2018 a 2023 cambian el nombre de una columna y el formato de fecha. El encabezado de 2018 y 2019 dice mes, día y año, pero los datos vienen con el día primero.

## Dominios

Todos los que usa la descarga responden: `contenido.bce.fin.ec`, `www.ecuadorencifras.gob.ec` y `descargas.sri.gob.ec`. Los dos tableros en `jp1309.github.io` también. El tablero de Streamlit no se pudo comprobar: redirige a `share.streamlit.io`, bloqueado en el entorno de desarrollo.

No se ha comprobado que los servidores de GitHub Actions puedan leer estas fuentes. Algunos sitios públicos restringen direcciones del exterior.

## Pendientes

- Series de electricidad.
- Índice semanal de actividad (segunda fase).
- Calendario 2027 del BCE, cuando se publique.
