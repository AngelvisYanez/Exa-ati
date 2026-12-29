# Asistente IA de EXA-ATI

El botón **Asistente IA** está disponible en el inicio público y en el dashboard. El panel flotante y `/asistente` comparten conversaciones en la pestaña del navegador, agrupadas por usuario, empresa y RUC. El inicio público orienta sobre registro, acceso y planes publicados.

El catálogo del servidor filtra por suscripción, empresa activa, rol y módulos del plan, incluidos los planes personalizados. Las propuestas de cambios vencen a los diez minutos. La confirmación revisa permisos y datos vigentes y reclama la propuesta una sola vez. Los trabajos del conector SRI conservan su identificador y el usuario puede consultar su estado en **Documentos**.

El panel **Acciones** permite buscar operaciones autorizadas y completarlas con formularios, incluso cuando el proveedor de IA no está disponible. El chat también puede preparar procesos de hasta cuatro pasos. Cuando todos los datos están disponibles, el servidor conserva los pasos restantes y solicita una confirmación distinta por cada cambio. Ante un trabajo externo en cola, muestra el estado y la acción para consultar su progreso.

Las respuestas usan los datos originales del módulo para mostrar métricas, tablas y comparaciones. Por ejemplo, los vencimientos de cartera se desglosan por tramo y un ATS guardado ofrece su descarga XML. Los datos de seguimiento y los estados pendientes se distinguen de las operaciones completadas.

## Inicio, pendientes y comparación

Una conversación vacía muestra las cifras del día y hasta cinco pendientes, según los módulos permitidos. Los datos vienen de `GET /api/chat/resumen` y no requieren proveedor de IA. Una consulta que falla se omite y se informa; nunca se muestra como cero. Los días se calculan en hora de Ecuador.

Las ventas suman facturas autorizadas con impuestos y restan notas de crédito. Si el emisor está en producción se excluyen los documentos de prueba. El Panel usa otro criterio (no filtra por estado ni resta notas de crédito), por lo que ambas cifras pueden diferir.

`comparar_meses` compara dos meses. Si uno está en curso, ambos se cortan en el mismo día. La diferencia entre ventas y compras no es la ganancia.

`mejores_clientes` ordena a los clientes por lo facturado. Solo cuenta facturas emitidas por la empresa y resta notas de crédito; las ventas a consumidor final se informan aparte. Sin fechas toma todo lo registrado.

El inicio ofrece preguntas frecuentes (ganancia, deudas, mejores clientes, gastos) que se responden sin proveedor de IA. Enter envía y Mayús + Enter baja de línea; en pantallas táctiles se envía con el botón. Si una pregunta falla se puede reintentar; una confirmación nunca se reintenta, porque pudo haberse ejecutado.

Las respuestas admiten negritas, listas y tablas. El HTML se muestra como texto, las imágenes se descartan y solo se enlaza a módulos de la aplicación.

Las cuentas abiertas ofrecen **Registrar cobro total** o **Registrar pago total**, que preparan una propuesta y requieren confirmación.

## Compras, costos y ganancia

Requiere la migración `026_compras_costos` (o `026_compras_costos_mysql`), aditiva y con rollback. Sin ella, el resto de la aplicación funciona igual y estas funciones avisan que falta.

En **Inventario → Registrar compra** se revisan las facturas de proveedores de los últimos 90 días. Importar o sincronizar comprobantes nunca cambia el stock: el usuario asigna cada línea a un producto o la marca como «No es inventario», indica cuántas unidades entran y elige entre sumar al stock o registrar solo el costo. Una factura se registra una sola vez. Las asignaciones se recuerdan por proveedor y código.

Al registrar una compra con mercadería se pregunta si la factura ya está pagada. Si se debe, se crea la cuenta por pagar por el total con impuestos y la fecha límite indicada, junto con la compra. Si esa factura ya tenía una cuenta por pagar, no se duplica. Requiere el módulo Cuentas por pagar; sin él no se pregunta. «Ya está pagada» no descuenta la caja. Las retenciones y notas de crédito no se restan de la cuenta.

El costo unitario es el valor de la línea con descuentos, sin IVA e incluido el ICE, dividido para las unidades. También puede registrarse a mano desde el kardex del producto.

`consultar_ganancia` estima la ganancia bruta del mes y exige los módulos Documentos e Inventario. Toma las líneas de las facturas emitidas, resta las notas de crédito y aplica a cada venta el último costo con fecha igual o anterior. Las ventas sin costo o sin detalle se informan aparte y nunca se calculan con costo cero. La primera consulta extrae el detalle de los XML guardados, hasta 300 documentos por vez.

Límites: las devoluciones a proveedores no ajustan stock ni costo, y no hay opción para que el IVA forme parte del costo (negocios sin crédito tributario).

## Caja, gastos y cotizaciones

Requiere la migración `027_caja_gastos_cotizaciones` (o su versión `_mysql`), posterior a la 026, aditiva y con rollback. Sin ella, vender y facturar funciona igual y estas pantallas avisan que falta.

**Caja** (`/punto-de-venta/caja`, módulo Punto de Venta). Cada usuario tiene como máximo un turno abierto por empresa. Las ventas del punto de venta se anotan en el turno de quien cobra; si no hay turno, la venta se hace igual y no se anota. El efectivo esperado es el inicial más ventas en efectivo e ingresos, menos retiros y gastos. Una venta que el SRI rechaza deja de sumar mientras el turno sigue abierto; al cerrarlo, la cifra queda fija. Las facturas hechas en Emitir y los cobros de cartera no entran solos: se registran como ingreso.

**Gastos** (`/gastos`, módulo Cuentas por Pagar). Una factura recibida cuenta como inventario o como gasto, nunca como ambos. Un gasto pagado con la caja abierta sale del turno y no se puede anular después de cerrarlo. La nómina y las cuentas por pagar no se suman solas.

**Cotizaciones** (`/cotizaciones`, módulo Emitir). Se numeran por empresa y sus totales se calculan en el servidor con la misma fórmula que la factura. «Facturar» abre Emitir con los datos cargados y nunca emite sola. Una cotización facturada no se puede cambiar ni volver a facturar, salvo que el SRI rechace la factura.

Con gastos registrados y el módulo Cuentas por Pagar, `consultar_ganancia` agrega la ganancia neta estimada: la bruta menos los gastos sin IVA, antes del impuesto a la renta. Sin gastos registrados lo dice y no calcula la neta.

## Archivos adjuntos

**Adjuntar** acepta Excel (`.xlsx`), CSV, Word (`.docx`), PDF, texto e imágenes de hasta 6 MB; también se pueden arrastrar o pegar. Los formatos antiguos (`.xls`, `.doc`) y los archivos con contraseña se rechazan con una explicación.

`POST /api/chat/archivo` convierte el archivo en texto (hasta 30 000 caracteres) y no lo guarda. Excel, CSV y Word se leen en el servidor; los PDF y las imágenes los transcribe el proveedor de IA de la empresa. En todos los casos el texto se envía a ese proveedor para responder. En las tablas, el número de filas y las sumas se calculan con todas las filas, aunque el modelo solo reciba las primeras.

Un archivo sin instrucciones se interpreta sin herramientas: el asistente explica qué es, propone acciones y espera. Los cambios siguen necesitando confirmación, con un máximo de cuatro operaciones por solicitud: no es una importación masiva. El texto queda en la sesión del navegador y acompaña a las preguntas siguientes hasta quitarlo o empezar otra conversación.

## Facturas por foto

Requiere la migración `028_compras_foto` (o su versión `_mysql`), posterior a la 026 y la 027, aditiva y con rollback. Sin ella, las compras desde XML y los gastos funcionan igual.

**Foto.** Sirve para facturas y notas de venta sin XML. Al adjuntar una imagen, el asistente también permite registrarla como gasto o mercadería, y abre el formulario del módulo con los datos leídos; también está en **Gastos** y en **Inventario → Registrar compra**. La foto se reduce en el navegador, se envía al proveedor de IA configurado (Gemini o Claude) y ATI no la guarda. Nada se registra hasta que el usuario revisa y confirma. El chat no recibe imágenes.

El RUC del proveedor y el número identifican el documento. Con ellos se evita registrar dos veces la misma factura, también cuando el XML llega después. Si el XML ya está, se usa ese. Las líneas de una compra deben sumar el total sin IVA.

## Cobertura operativa

| Módulo | Desde la conversación | Continuación en el módulo |
| --- | --- | --- |
| Emisión y documentos | Emitir factura, nota de crédito y retención. Consultar y crear cotizaciones. Consultar, verificar, categorizar, descargar XML/RIDE, reenviar comprobantes y sincronizar, consultar o cancelar trabajos SRI. | Carga de XML, exportaciones por lote, liquidaciones de compra y notas de débito. |
| Contactos e inventario | Consultar, crear y editar contactos y productos. Consultar y crear categorías, revisar kardex y registrar movimientos. Consultar compras por registrar y la ganancia bruta del mes. | Registro de compras y costos. Mantenimiento adicional del catálogo y fichas completas. |
| POS y comercio electrónico | Consultar productos y ventas, registrar ventas, facturar pedidos y preparar el envío del RIDE al receptor registrado. | Configuración avanzada del ticket. |
| Cartera | Consultar cuentas y vencimientos, crear y editar cuentas y registrar cobros y pagos. | Revisión del historial de pagos. |
| Guías y transportistas | Consultar y emitir guías, descargar el RIDE, y consultar, registrar y editar transportistas. | Gestión adicional de transportistas. |
| Contabilidad | Consultar diario, balance y plan de cuentas. Generar asientos desde comprobantes y crear cuentas contables. | Edición de cuentas, impuestos y posiciones fiscales. |
| Control tributario y declaraciones | Consultar obligaciones y renta anual, conciliar y recalcular el período, calcular resumen y proyección, validar, guardar y descargar ATS y consultar o generar reportes 103/104. | Preparar declaraciones y completar la presentación mediante el flujo de revisión y OTP correspondiente. |
| Nómina e IESS | Consultar y registrar empleados, consultar y generar roles de pago y consultar planillas IESS. | Gestión de planillas IESS y descarga del Formulario 107 con datos registrados. |
| Auditoría y notificaciones | Ejecutar y guardar auditorías, consultar notificaciones y marcarlas como leídas. | Revisar el detalle de los hallazgos. |
| Panel, equipo y configuración | Abrir el panel y guiar al flujo operativo autorizado. | Permisos, usuarios, vinculación de RUC, P12, proveedor de IA, integraciones y activación o renovación de planes. |

## Activación y verificación

Aplicar la migración `020_assistant_proposals` del motor correspondiente antes de habilitar operaciones con confirmación. Las consultas y confirmaciones usan `POST /api/chat`. Una operación directa recibe `action` con `name` y `args`. Una confirmación recibe `proposalId` y `decision`. La interfaz obtiene el catálogo y los campos de cada operación en `GET /api/chat/status`. La guía comercial usa `POST /api/marketing/asistente`.

En pruebas, verificar el panel en móvil y escritorio, la separación del historial al cambiar de empresa, la cobertura de cada plan y el registro de una sola acción ante dos confirmaciones simultáneas. Verificar los flujos con proveedores y conectores configurados antes de activar la versión en producción.
