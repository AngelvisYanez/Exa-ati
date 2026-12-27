# Asistente IA de EXA-ATI

El botón **Asistente IA** está disponible en el inicio público y en el dashboard. El panel flotante y `/asistente` comparten conversaciones en la pestaña del navegador, agrupadas por usuario, empresa y RUC. El inicio público orienta sobre registro, acceso y planes publicados.

El catálogo del servidor filtra por suscripción, empresa activa, rol y módulos del plan, incluidos los planes personalizados. Las propuestas de cambios vencen a los diez minutos. La confirmación revisa permisos y datos vigentes y reclama la propuesta una sola vez. Los trabajos del conector SRI conservan su identificador y el usuario puede consultar su estado en **Documentos**.

El panel **Acciones** permite buscar operaciones autorizadas y completarlas con formularios, incluso cuando el proveedor de IA no está disponible. El chat también puede preparar procesos de hasta cuatro pasos. Cuando todos los datos están disponibles, el servidor conserva los pasos restantes y solicita una confirmación distinta por cada cambio. Ante un trabajo externo en cola, muestra el estado y la acción para consultar su progreso.

Las respuestas usan los datos originales del módulo para mostrar métricas, tablas y comparaciones. Por ejemplo, los vencimientos de cartera se desglosan por tramo y un ATS guardado ofrece su descarga XML. Los datos de seguimiento y los estados pendientes se distinguen de las operaciones completadas.

## Inicio, pendientes y comparación

Una conversación vacía muestra las cifras del día y hasta cinco pendientes, según los módulos permitidos. Los datos vienen de `GET /api/chat/resumen` y no requieren proveedor de IA. Una consulta que falla se omite y se informa; nunca se muestra como cero. Los días se calculan en hora de Ecuador.

Las ventas suman facturas autorizadas con impuestos y restan notas de crédito. Si el emisor está en producción se excluyen los documentos de prueba. El Panel usa otro criterio (no filtra por estado ni resta notas de crédito), por lo que ambas cifras pueden diferir.

`comparar_meses` compara dos meses. Si uno está en curso, ambos se cortan en el mismo día. No calcula ganancia porque los productos no registran costo.

Las cuentas abiertas ofrecen **Registrar cobro total** o **Registrar pago total**, que preparan una propuesta y requieren confirmación.

## Cobertura operativa

| Módulo | Desde la conversación | Continuación en el módulo |
| --- | --- | --- |
| Emisión y documentos | Emitir factura, nota de crédito y retención. Consultar, verificar, categorizar, descargar XML/RIDE, reenviar comprobantes y sincronizar, consultar o cancelar trabajos SRI. | Carga de XML, exportaciones por lote, liquidaciones de compra y notas de débito. |
| Contactos e inventario | Consultar, crear y editar contactos y productos. Consultar y crear categorías, revisar kardex y registrar movimientos. | Mantenimiento adicional del catálogo y fichas completas. |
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
