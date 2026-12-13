# Asistente IA de EXA-ATI

El botón **Asistente IA** está disponible en el inicio público y en el dashboard. El panel flotante y `/asistente` comparten conversaciones en la pestaña del navegador, agrupadas por usuario, empresa y RUC. El inicio público orienta sobre registro, acceso y planes publicados.

El catálogo del servidor filtra por suscripción, empresa activa, rol y módulos del plan, incluidos los planes personalizados. Las propuestas de cambios vencen a los diez minutos. La confirmación revisa permisos y datos vigentes y reclama la propuesta una sola vez. Los trabajos del conector SRI conservan su identificador y el usuario puede consultar su estado en **Documentos**.

## Cobertura operativa

| Módulo | Desde la conversación | Continuación en el módulo |
| --- | --- | --- |
| Emisión y documentos | Emitir factura, nota de crédito y retención. Consultar, verificar, categorizar, descargar XML/RIDE, reenviar comprobantes y sincronizar, consultar o cancelar trabajos SRI. | Carga de XML, exportaciones por lote, liquidaciones de compra y notas de débito. |
| Contactos e inventario | Consultar, crear y editar contactos y productos. Consultar y crear categorías, revisar kardex y registrar movimientos. | Mantenimiento adicional del catálogo y fichas completas. |
| POS y comercio electrónico | Consultar productos y ventas, registrar ventas y facturar pedidos. | Configuración avanzada del ticket y envío de facturas. |
| Cartera | Consultar cuentas y vencimientos, crear cuentas y registrar cobros y pagos. | Edición y revisión del historial de pagos. |
| Guías y transportistas | Consultar y emitir guías, consultar y registrar transportistas. | RIDE de guías y mantenimiento de transportistas. |
| Contabilidad | Consultar diario, balance y plan de cuentas. Generar asientos desde comprobantes. | Edición de plan de cuentas e impuestos y posiciones fiscales. |
| Control tributario y declaraciones | Consultar obligaciones y control mensual, calcular resumen y proyección, validar y guardar ATS y generar reportes 103/104. | Descargar ATS, preparar declaraciones y completar la presentación mediante el flujo de revisión y OTP correspondiente. |
| Nómina e IESS | Consultar y registrar empleados, consultar y generar roles de pago. | Planillas IESS y descarga del Formulario 107 con datos registrados. |
| Auditoría y notificaciones | Ejecutar y guardar auditorías, consultar notificaciones y marcarlas como leídas. | Revisar el detalle de los hallazgos. |
| Panel, equipo y configuración | Abrir el panel y guiar al flujo operativo autorizado. | Permisos, usuarios, vinculación de RUC, P12, proveedor de IA, integraciones y activación o renovación de planes. |

## Activación y verificación

Aplicar la migración `020_assistant_proposals` del motor correspondiente antes de habilitar operaciones con confirmación. Las consultas y confirmaciones usan `POST /api/chat`. Una confirmación recibe `proposalId` y `decision`. La interfaz consulta las capacidades en `GET /api/chat/status`. La guía comercial usa `POST /api/marketing/asistente`.

En pruebas, verificar el panel en móvil y escritorio, la separación del historial al cambiar de empresa, la cobertura de cada plan y el registro de una sola acción ante dos confirmaciones simultáneas. Verificar los flujos con proveedores y conectores configurados antes de activar la versión en producción.
