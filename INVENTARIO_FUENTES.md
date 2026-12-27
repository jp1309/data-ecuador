# Inventario de fuentes

Estado comprobado el 23 de diciembre de 2026 (hora de Ecuador), desde el entorno de desarrollo. El estado vigente se publica en `sitio/datos/estado.json` y en la página de metodología.

| Fuente | Acceso | Formato | Series | Estado | Lector |
|---|---|---|---|---|---|
| BCEData, Banco Central del Ecuador (BCE). Mismos cuadros que el boletín Información Estadística Mensual | `contenido.bce.fin.ec/wp-json/bcedata/v1` | JSON, sin documentación pública | 410 | Funciona | `descarga/bcedata.py` |
| Reporte Monetario Semanal, BCE. Datos del Boletín Monetario Semanal | `contenido.bce.fin.ec/reporte-monetario-semanal-indices/` | Excel | 26 | Funciona, con 5 archivos vacíos en la fuente | `descarga/semanal.py` |
| Series de datos de la portada, BCE. Datos diarios, PIB interanual y pagos | `contenido.bce.fin.ec/wp-content/uploads/ESTADISTICAS-ECONOMICAS/indicadores/` | JSON | 15 | Funciona | `descarga/indicadores.py` |
| Cuentas nacionales trimestrales, BCE | `contenido.bce.fin.ec/boletin-de-cuentas-nacionales-trimestrales/` | Dos Excel por edición, con la serie completa | 27 | Funciona | `descarga/cnt.py` |
| Indicador Mensual de Actividad Económica del Ecuador (IMAEc), BCE | `contenido.bce.fin.ec/imaec-cuadros-de-resultados/` | Excel | 17 | Funciona | `descarga/imaec.py` |
| Empleo (ENEMDU), Instituto Nacional de Estadística y Censos (INEC) | `www.ecuadorencifras.gob.ec` | Excel, un enlace nuevo por mes o trimestre | 59 | Funciona | `descarga/inec.py` |
| Canasta familiar básica, INEC | `www.ecuadorencifras.gob.ec/canasta/` | Excel mensual con la serie completa | 1 | Funciona | `descarga/inec.py` |
| Pobreza y desigualdad, INEC | `www.ecuadorencifras.gob.ec/pobreza-por-ingresos/` | Excel comprimido, junio y diciembre | 9 | Funciona | `descarga/inec.py` |
| Recaudación desde 2017 y vehículos desde 2018, Servicio de Rentas Internas (SRI) | `descargas.sri.gob.ec` | CSV, alrededor de 100 MB por archivo | 9 | Funciona | `descarga/sri.py` |
| Calendario de publicaciones, BCE | `contenido.bce.fin.ec` | CSV separado por punto y coma | No aplica | Funciona, hasta el 31 de diciembre de 2026 | `descarga/calendario.py` |

ENEMDU: Encuesta Nacional de Empleo, Desempleo y Subempleo. Las captaciones y el crédito por entidad se toman del Reporte Monetario Semanal porque llega dos meses más allá que BCEData; en los meses comunes los valores coinciden.

## Auditoría de cobertura

El boletín mensual tiene 81 cuadros. El portal cubre 56: usa 52 desde BCEData y los otros 4 con una fuente más reciente (captaciones, crédito, mercado laboral mensual y mercado laboral por ciudad).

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
| Recaudación y vehículos | Desde 2024 | Recaudación desde 2017 y vehículos desde 2018. El archivo de vehículos de 2017 no trae la fecha de proceso |

Incorporaciones de la segunda etapa: tasas por segmento (1.10.2a), encaje legal (1.11.1), financiamiento del sector público (2.3), subsectores públicos (2.2.3 a 2.2.5), caja del Estado (2.4 a 2.4.3), detalle de la deuda (2.5, 3.3.1 y 3.3.2), índices de comercio exterior (3.5.1 a 3.5.3), exportación de crudo y derivados (4.1.2 a 4.1.3), derivados importados (4.1.4), salarios (4.2.2 y 4.2.3), empleo por ciudad (4.2.6) y agregados del PIB (4.3.3 a 4.3.5).

Los 25 cuadros que no se incluyen:

- Once balances y panoramas monetarios (1.1.2 a 1.7.2): detalle contable, con lo principal ya cubierto.
- Operaciones de consolidación (2.2.1): registra transacciones entre entidades públicas que se eliminan al consolidar. La inversión por nivel de gobierno se toma de los cuadros 2.2.2 a 2.2.5 y suma exactamente el total del cuadro 2.2.
- Tasas y montos con la segmentación anterior a 2021 (1.10.2 y 1.10.3): no son comparables con la actual.
- Comercio por intensidad tecnológica, regímenes aduaneros e importaciones CIF (3.1.3, 3.1.5, 3.1.7, 3.1.9 y 3.1.10).
- Cotizaciones de monedas (3.4.2), detalle de precios al productor (4.2.4b) y variantes de confianza del consumidor (4.5.1a y 4.5.2).
- Previsiones del BCE (4.4.1 y 4.4.2): el portal publica datos observados.

## Historia anterior a la fuente vigente

`descarga/historia.py` leyó una sola vez estos archivos del BCE y los guardó en `estado/historia.json`. Al publicar, se agregan los periodos que la fuente vigente ya no entrega.

| Grupo | Archivo | Desde | Unión |
|---|---|---|---|
| Sector público no financiero y gobierno central | `OperSPNF_Historico.xlsx` | 2000 | Cambio de metodología en 2012 |
| Cuenta corriente de la balanza de pagos | `boletin69/1_BdPNormalizada.xls`, quinto manual | 2002 | Cambio de manual en 2016. Los servicios son los que más difieren |
| Remesas | `Serie_histórica_remesas_de_trabajadores.xlsx` | 2000 | Coincide en 40 trimestres |
| Inversión extranjera directa | `ID.xlsx` | 2000 | Coincide en 42 trimestres |
| Tasas referenciales y máxima convencional | `TasasVigentesMMAAAA.htm` | Agosto y octubre de 2007 | Coincide en 24 meses. La página de febrero de 2008 no trae la tasa máxima |

## Cuadros de BCEData

| Grupo | Cuadro | Frecuencia | Último periodo |
|---|---|---|---|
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
| 49 y 51 | 1.10.1 y 1.10.2a Tasas referenciales y por segmento | Mensual | Diciembre de 2026 |
| 54 | 1.11.1 Encaje legal | Semanal | 25 de noviembre de 2026 |
| 13, 14 y 15 | 2.2.3 a 2.2.5 Seguridad social, gobiernos locales y empresas públicas | Mensual | Septiembre de 2026 |
| 16 | 2.3 Flujos de financiamiento | Trimestral | T2 2026 |
| 17 a 20 | 2.4 a 2.4.3 Caja del Estado | Mensual | Octubre de 2026 |
| 5 | 3.3.2 Deuda externa privada | Mensual | Octubre de 2026 |
| 132, 133 y 134 | 3.5.1 a 3.5.3 Índices de comercio exterior | Mensual | Octubre de 2026 |
| 56, 96, 100 y 101 | 4.1.2 a 4.1.4 Exportación petrolera y derivados importados | Mensual | Octubre de 2026 |
| 64 y 65 | 4.2.2 y 4.2.3 Salarios | Mensual | Noviembre de 2026 |
| 92 y 93 | 4.3.3 y 4.3.4 PIB por ingreso y agregados | Anual | 2024 |
| 94 | 4.3.5 Indicadores por habitante | Anual | 2025 |
| 8 | 3.4.3 Riesgo país y tasas internacionales | Mensual | Noviembre de 2026 |

## Valores de control

Entregados por el autor y consultados el 23 de diciembre de 2026. El BCE puede revisarlos.

| Indicador | Periodo | Esperado | Descargado |
|---|---|---|---|
| Reservas internacionales, millones de USD | Noviembre de 2026 | 10.565,87 | 10.565,87 |
| Crudo Oriente, USD por barril | Octubre de 2026 | 90,84 | 90,84 |
| Producción petrolera, miles de barriles por día | Octubre de 2026 | 448,7 | 448,7 |
| Riesgo país, fin de periodo, puntos básicos | Noviembre de 2026 | 587,25 | 587,25 |
| PIB, variación frente al trimestre anterior, % | T2 2026 | -1,3 | -1,3; revisado a -1,1 en la edición del tercer trimestre |

## Problemas conocidos de las fuentes

- **BCEData se retrasa frente a los Excel.** El PIB del tercer trimestre de 2026 salió en Excel el 24 de diciembre y el 27 no estaba en BCEData ni en las series diarias. La edición anterior del Excel coincide con BCEData en los 105 trimestres de las 26 series. Por eso el PIB trimestral se lee del Excel.
- **Reportes semanales vacíos.** Los Excel del 6 de marzo, 22 y 29 de mayo, y 5 y 12 de junio de 2026 llegan sin contenido. Los depósitos y la composición de las reservas se completan con el Boletín Monetario Semanal en PDF (`descarga/boletin.py`), solo si sus demás semanas coinciden con el Excel. El crédito por entidad y la cartera vencida de las semanas del 15 y 22 de mayo siguen sin dato.
- **Año mal escrito.** En la hoja de reservas semanales, el 6 de febrero de 2026 figura como 2025. Se corrige con el año del bloque y se comprueba el orden de las semanas.
- **Vehículos repetidos.** El archivo del SRI repite un vehículo cuando su trámite tiene varias fechas de proceso. En 2026 hay 568.425 filas y 459.387 códigos distintos. Se cuentan códigos. Cerca de 0,5 % de los códigos aparece también en el archivo del año siguiente.
- **Encabezados cambiantes.** Los archivos del SRI cambian de codificación, tildes y formato de fecha de un año a otro.
- **Calendario.** Incluye nombres y correos de funcionarios. Se lee una lista cerrada de columnas y la descarga falla si aparece un correo en ellas.
- **Subsidios a los combustibles.** La fuente registra cero en todos los meses anteriores a enero de 2018.
- **Riesgo país.** El BCE informa que J.P. Morgan cambió la metodología desde septiembre de 2026 y que la serie incorpora el recálculo histórico.
- **Fines de semana.** Las series financieras diarias repiten el viernes en sábados y domingos. Se omiten esos dos días.
- **Confianza del consumidor.** Los archivos de datos se detienen en mayo de 2026, aunque el calendario prevé publicaciones posteriores. El portal las marca como atrasadas.
- **Deuda externa acumulada.** Los desembolsos, amortizaciones e intereses de la deuda externa pública y privada vienen acumulados desde enero. Se comprobó en toda la historia. Los de la deuda interna vienen por mes. `tests/test_publicado.py` avisa si eso cambia.
- **Salario real.** El cuadro 4.2.2 divide para el índice de precios el total del mes, que incluye los décimos en los meses de pago. Por eso tiene picos en agosto y diciembre y el portal no lo presenta como salario básico real.
- **Empleo por ciudad.** El cuadro del BCE llega al primer trimestre de 2026 y el tabulado del Instituto Nacional de Estadística y Censos (INEC) al tercero. Se usa el del INEC.
- **Índices de comercio exterior.** Los índices por producto empiezan en diciembre de 2023. El volumen por el precio reproduce el valor publicado.
- **Formatos antiguos del SRI.** De 2018 a 2023 cambian el nombre de una columna y el formato de fecha. El encabezado de 2018 y 2019 dice mes, día y año, pero los datos vienen con el día primero.

## Dominios

Todos los que usa la descarga responden: `contenido.bce.fin.ec`, `www.ecuadorencifras.gob.ec` y `descargas.sri.gob.ec`. Los dos tableros en `jp1309.github.io` también. El tablero de Streamlit no se pudo comprobar: redirige a `share.streamlit.io`, bloqueado en el entorno de desarrollo.

No se ha comprobado que los servidores de GitHub Actions puedan leer estas fuentes. Algunos sitios públicos restringen direcciones del exterior.

## Pendientes

- Series de electricidad. El tablero de CELEC tiene producción diaria desde 2020, solo de algunas centrales. No se halló una serie nacional.
- Morosidad de la Superintendencia de Bancos: su sitio está bloqueado en el entorno de desarrollo. Se usa la cartera vencida del BCE.
- Índice semanal de actividad (segunda fase).
- Calendario 2027 del BCE, cuando se publique.
