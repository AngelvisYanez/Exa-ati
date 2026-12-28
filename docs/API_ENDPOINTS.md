# Catálogo de endpoints HTTP

> Generado desde `src/app/api/**/route.ts` por `npm run docs:api`. No editar manualmente.
> Este catálogo cubre rutas y métodos. Para contratos de solicitud y respuesta ver [API_REFERENCE.md](API_REFERENCE.md) y el código enlazado.

**186 rutas; 294 operaciones HTTP declaradas.**

## admin

| Métodos | Ruta | Implementación |
|---|---|---|
| GET | `/api/admin/auditoria` | [route.ts](../src/app/api/admin/auditoria/route.ts) |
| GET | `/api/admin/auditoria/export` | [route.ts](../src/app/api/admin/auditoria/export/route.ts) |
| GET | `/api/admin/billing-stats` | [route.ts](../src/app/api/admin/billing-stats/route.ts) |
| GET, POST, PATCH | `/api/admin/demos` | [route.ts](../src/app/api/admin/demos/route.ts) |
| GET, POST, PUT | `/api/admin/emails` | [route.ts](../src/app/api/admin/emails/route.ts) |
| GET | `/api/admin/emails/:codigo` | [route.ts](../src/app/api/admin/emails/%5Bcodigo%5D/route.ts) |
| GET, POST | `/api/admin/metodos-pago` | [route.ts](../src/app/api/admin/metodos-pago/route.ts) |
| GET, PUT, DELETE | `/api/admin/metodos-pago/:codigo` | [route.ts](../src/app/api/admin/metodos-pago/%5Bcodigo%5D/route.ts) |
| GET, POST | `/api/admin/metodos-pago/cuentas` | [route.ts](../src/app/api/admin/metodos-pago/cuentas/route.ts) |
| PUT, DELETE | `/api/admin/metodos-pago/cuentas/:id` | [route.ts](../src/app/api/admin/metodos-pago/cuentas/%5Bid%5D/route.ts) |
| GET, POST | `/api/admin/metodos-pago/transferencias` | [route.ts](../src/app/api/admin/metodos-pago/transferencias/route.ts) |
| GET | `/api/admin/modulos` | [route.ts](../src/app/api/admin/modulos/route.ts) |
| GET, POST | `/api/admin/planes` | [route.ts](../src/app/api/admin/planes/route.ts) |
| GET, PUT, DELETE | `/api/admin/planes/:codigo` | [route.ts](../src/app/api/admin/planes/%5Bcodigo%5D/route.ts) |
| PUT | `/api/admin/planes/:codigo/modulos` | [route.ts](../src/app/api/admin/planes/%5Bcodigo%5D/modulos/route.ts) |
| GET, POST | `/api/admin/proxies` | [route.ts](../src/app/api/admin/proxies/route.ts) |
| GET, POST, PUT, PATCH | `/api/admin/ride-diseno` | [route.ts](../src/app/api/admin/ride-diseno/route.ts) |
| GET, DELETE | `/api/admin/ride-diseno/:codigo` | [route.ts](../src/app/api/admin/ride-diseno/%5Bcodigo%5D/route.ts) |
| POST | `/api/admin/ride-diseno/preview` | [route.ts](../src/app/api/admin/ride-diseno/preview/route.ts) |
| GET, POST | `/api/admin/roles` | [route.ts](../src/app/api/admin/roles/route.ts) |
| GET, PUT, DELETE | `/api/admin/roles/:codigo` | [route.ts](../src/app/api/admin/roles/%5Bcodigo%5D/route.ts) |
| PUT | `/api/admin/roles/:codigo/modulos` | [route.ts](../src/app/api/admin/roles/%5Bcodigo%5D/modulos/route.ts) |
| GET | `/api/admin/sales-funnel` | [route.ts](../src/app/api/admin/sales-funnel/route.ts) |
| GET | `/api/admin/stats` | [route.ts](../src/app/api/admin/stats/route.ts) |
| GET, POST | `/api/admin/tenants` | [route.ts](../src/app/api/admin/tenants/route.ts) |
| GET, PUT, DELETE | `/api/admin/tenants/:id` | [route.ts](../src/app/api/admin/tenants/%5Bid%5D/route.ts) |
| POST | `/api/admin/test-payload` | [route.ts](../src/app/api/admin/test-payload/route.ts) |
| GET, POST | `/api/admin/usuarios` | [route.ts](../src/app/api/admin/usuarios/route.ts) |
| GET, PUT, DELETE | `/api/admin/usuarios/:id` | [route.ts](../src/app/api/admin/usuarios/%5Bid%5D/route.ts) |

## auth

| Métodos | Ruta | Implementación |
|---|---|---|
| GET, POST, PUT | `/api/auth/empresas` | [route.ts](../src/app/api/auth/empresas/route.ts) |
| POST | `/api/auth/login` | [route.ts](../src/app/api/auth/login/route.ts) |
| POST | `/api/auth/logout` | [route.ts](../src/app/api/auth/logout/route.ts) |
| GET | `/api/auth/me` | [route.ts](../src/app/api/auth/me/route.ts) |
| POST | `/api/auth/refresh` | [route.ts](../src/app/api/auth/refresh/route.ts) |
| POST | `/api/auth/register` | [route.ts](../src/app/api/auth/register/route.ts) |

## billing

| Métodos | Ruta | Implementación |
|---|---|---|
| GET | `/api/billing/bendo/status` | [route.ts](../src/app/api/billing/bendo/status/route.ts) |
| POST | `/api/billing/bendo/webhook` | [route.ts](../src/app/api/billing/bendo/webhook/route.ts) |
| GET | `/api/billing/cuentas-bancarias` | [route.ts](../src/app/api/billing/cuentas-bancarias/route.ts) |
| GET, POST | `/api/billing/empresas` | [route.ts](../src/app/api/billing/empresas/route.ts) |
| POST | `/api/billing/equipo` | [route.ts](../src/app/api/billing/equipo/route.ts) |
| GET | `/api/billing/payphone/callback` | [route.ts](../src/app/api/billing/payphone/callback/route.ts) |
| POST | `/api/billing/payphone/confirm` | [route.ts](../src/app/api/billing/payphone/confirm/route.ts) |
| POST | `/api/billing/payphone/notify` | [route.ts](../src/app/api/billing/payphone/notify/route.ts) |
| GET, POST | `/api/billing/payphone/prepare` | [route.ts](../src/app/api/billing/payphone/prepare/route.ts) |
| GET | `/api/billing/payphone/status` | [route.ts](../src/app/api/billing/payphone/status/route.ts) |

## caja

| Métodos | Ruta | Implementación |
|---|---|---|
| GET, POST | `/api/caja` | [route.ts](../src/app/api/caja/route.ts) |
| POST | `/api/caja/cerrar` | [route.ts](../src/app/api/caja/cerrar/route.ts) |
| POST | `/api/caja/movimientos` | [route.ts](../src/app/api/caja/movimientos/route.ts) |

## certificates

| Métodos | Ruta | Implementación |
|---|---|---|
| POST | `/api/certificates/upload-cert` | [route.ts](../src/app/api/certificates/upload-cert/route.ts) |

## chat

| Métodos | Ruta | Implementación |
|---|---|---|
| POST | `/api/chat` | [route.ts](../src/app/api/chat/route.ts) |
| GET | `/api/chat/resumen` | [route.ts](../src/app/api/chat/resumen/route.ts) |
| GET | `/api/chat/status` | [route.ts](../src/app/api/chat/status/route.ts) |

## clientes

| Métodos | Ruta | Implementación |
|---|---|---|
| GET, POST | `/api/clientes` | [route.ts](../src/app/api/clientes/route.ts) |
| PUT, DELETE | `/api/clientes/:id` | [route.ts](../src/app/api/clientes/%5Bid%5D/route.ts) |

## configuracion

| Métodos | Ruta | Implementación |
|---|---|---|
| GET, PUT | `/api/configuracion` | [route.ts](../src/app/api/configuracion/route.ts) |
| GET, PUT | `/api/configuracion/ia` | [route.ts](../src/app/api/configuracion/ia/route.ts) |
| POST | `/api/configuracion/ia/test` | [route.ts](../src/app/api/configuracion/ia/test/route.ts) |

## contabilidad

| Métodos | Ruta | Implementación |
|---|---|---|
| GET, POST | `/api/contabilidad/asientos` | [route.ts](../src/app/api/contabilidad/asientos/route.ts) |
| POST | `/api/contabilidad/asientos/generar` | [route.ts](../src/app/api/contabilidad/asientos/generar/route.ts) |
| GET | `/api/contabilidad/balance` | [route.ts](../src/app/api/contabilidad/balance/route.ts) |
| POST | `/api/contabilidad/embeddings/query` | [route.ts](../src/app/api/contabilidad/embeddings/query/route.ts) |
| POST | `/api/contabilidad/embeddings/reindex` | [route.ts](../src/app/api/contabilidad/embeddings/reindex/route.ts) |
| GET | `/api/contabilidad/embeddings/status` | [route.ts](../src/app/api/contabilidad/embeddings/status/route.ts) |
| GET, POST | `/api/contabilidad/impuestos` | [route.ts](../src/app/api/contabilidad/impuestos/route.ts) |
| GET, PUT, DELETE | `/api/contabilidad/impuestos/:id` | [route.ts](../src/app/api/contabilidad/impuestos/%5Bid%5D/route.ts) |
| GET, POST | `/api/contabilidad/plan-cuentas` | [route.ts](../src/app/api/contabilidad/plan-cuentas/route.ts) |
| GET, PUT, DELETE | `/api/contabilidad/plan-cuentas/:id` | [route.ts](../src/app/api/contabilidad/plan-cuentas/%5Bid%5D/route.ts) |
| GET | `/api/contabilidad/plan-cuentas/arbol` | [route.ts](../src/app/api/contabilidad/plan-cuentas/arbol/route.ts) |
| POST | `/api/contabilidad/plan-cuentas/estandar` | [route.ts](../src/app/api/contabilidad/plan-cuentas/estandar/route.ts) |
| GET, POST | `/api/contabilidad/posiciones-fiscales` | [route.ts](../src/app/api/contabilidad/posiciones-fiscales/route.ts) |
| GET, PUT, DELETE | `/api/contabilidad/posiciones-fiscales/:id` | [route.ts](../src/app/api/contabilidad/posiciones-fiscales/%5Bid%5D/route.ts) |
| GET | `/api/contabilidad/tipos-documento` | [route.ts](../src/app/api/contabilidad/tipos-documento/route.ts) |
| GET | `/api/contabilidad/tipos-sustento` | [route.ts](../src/app/api/contabilidad/tipos-sustento/route.ts) |

## contactos

| Métodos | Ruta | Implementación |
|---|---|---|
| GET, POST | `/api/contactos` | [route.ts](../src/app/api/contactos/route.ts) |
| GET, PUT, DELETE | `/api/contactos/:id` | [route.ts](../src/app/api/contactos/%5Bid%5D/route.ts) |
| GET | `/api/contactos/validar/:tipo/:numero` | [route.ts](../src/app/api/contactos/validar/%5Btipo%5D/%5Bnumero%5D/route.ts) |

## control-tributario

| Métodos | Ruta | Implementación |
|---|---|---|
| GET, POST | `/api/control-tributario/comprobantes-sri` | [route.ts](../src/app/api/control-tributario/comprobantes-sri/route.ts) |
| GET | `/api/control-tributario/conciliar` | [route.ts](../src/app/api/control-tributario/conciliar/route.ts) |
| GET, POST, DELETE | `/api/control-tributario/documentos` | [route.ts](../src/app/api/control-tributario/documentos/route.ts) |
| GET, POST | `/api/control-tributario/mensual` | [route.ts](../src/app/api/control-tributario/mensual/route.ts) |
| GET, POST, PATCH | `/api/control-tributario/obligaciones` | [route.ts](../src/app/api/control-tributario/obligaciones/route.ts) |
| GET, POST | `/api/control-tributario/parametros` | [route.ts](../src/app/api/control-tributario/parametros/route.ts) |
| GET, POST, DELETE | `/api/control-tributario/planillas` | [route.ts](../src/app/api/control-tributario/planillas/route.ts) |
| POST | `/api/control-tributario/recalcular` | [route.ts](../src/app/api/control-tributario/recalcular/route.ts) |
| GET, POST | `/api/control-tributario/resumen-ir` | [route.ts](../src/app/api/control-tributario/resumen-ir/route.ts) |
| POST | `/api/control-tributario/scrapear` | [route.ts](../src/app/api/control-tributario/scrapear/route.ts) |

## cotizaciones

| Métodos | Ruta | Implementación |
|---|---|---|
| GET, POST | `/api/cotizaciones` | [route.ts](../src/app/api/cotizaciones/route.ts) |
| GET, PUT, PATCH | `/api/cotizaciones/:id` | [route.ts](../src/app/api/cotizaciones/%5Bid%5D/route.ts) |
| GET | `/api/cotizaciones/:id/pdf` | [route.ts](../src/app/api/cotizaciones/%5Bid%5D/pdf/route.ts) |

## cron

| Métodos | Ruta | Implementación |
|---|---|---|
| GET | `/api/cron/sri-check` | [route.ts](../src/app/api/cron/sri-check/route.ts) |
| GET | `/api/cron/suscripciones` | [route.ts](../src/app/api/cron/suscripciones/route.ts) |

## cuentas-por-cobrar

| Métodos | Ruta | Implementación |
|---|---|---|
| GET, POST | `/api/cuentas-por-cobrar` | [route.ts](../src/app/api/cuentas-por-cobrar/route.ts) |
| GET, PUT, DELETE | `/api/cuentas-por-cobrar/:id` | [route.ts](../src/app/api/cuentas-por-cobrar/%5Bid%5D/route.ts) |
| GET, POST | `/api/cuentas-por-cobrar/:id/links` | [route.ts](../src/app/api/cuentas-por-cobrar/%5Bid%5D/links/route.ts) |
| POST, DELETE | `/api/cuentas-por-cobrar/:id/links/:linkId` | [route.ts](../src/app/api/cuentas-por-cobrar/%5Bid%5D/links/%5BlinkId%5D/route.ts) |
| GET, POST | `/api/cuentas-por-cobrar/:id/pagos` | [route.ts](../src/app/api/cuentas-por-cobrar/%5Bid%5D/pagos/route.ts) |
| GET | `/api/cuentas-por-cobrar/aging` | [route.ts](../src/app/api/cuentas-por-cobrar/aging/route.ts) |
| GET, PUT, DELETE | `/api/cuentas-por-cobrar/pasarela` | [route.ts](../src/app/api/cuentas-por-cobrar/pasarela/route.ts) |

## cuentas-por-pagar

| Métodos | Ruta | Implementación |
|---|---|---|
| GET, POST | `/api/cuentas-por-pagar` | [route.ts](../src/app/api/cuentas-por-pagar/route.ts) |
| GET, PUT, DELETE | `/api/cuentas-por-pagar/:id` | [route.ts](../src/app/api/cuentas-por-pagar/%5Bid%5D/route.ts) |
| GET, POST | `/api/cuentas-por-pagar/:id/pagos` | [route.ts](../src/app/api/cuentas-por-pagar/%5Bid%5D/pagos/route.ts) |
| GET | `/api/cuentas-por-pagar/aging` | [route.ts](../src/app/api/cuentas-por-pagar/aging/route.ts) |

## declaraciones

| Métodos | Ruta | Implementación |
|---|---|---|
| GET, POST, DELETE | `/api/declaraciones/ats` | [route.ts](../src/app/api/declaraciones/ats/route.ts) |
| GET | `/api/declaraciones/ats/:id/xml` | [route.ts](../src/app/api/declaraciones/ats/%5Bid%5D/xml/route.ts) |
| POST | `/api/declaraciones/ats/generar` | [route.ts](../src/app/api/declaraciones/ats/generar/route.ts) |
| GET, POST | `/api/declaraciones/reportes` | [route.ts](../src/app/api/declaraciones/reportes/route.ts) |
| GET, PUT, DELETE | `/api/declaraciones/reportes/:id` | [route.ts](../src/app/api/declaraciones/reportes/%5Bid%5D/route.ts) |

## ecommerce

| Métodos | Ruta | Implementación |
|---|---|---|
| GET, POST | `/api/ecommerce/invoices` | [route.ts](../src/app/api/ecommerce/invoices/route.ts) |
| POST | `/api/ecommerce/invoices/:id/send-email` | [route.ts](../src/app/api/ecommerce/invoices/%5Bid%5D/send-email/route.ts) |
| GET, POST | `/api/ecommerce/productos` | [route.ts](../src/app/api/ecommerce/productos/route.ts) |
| GET, PUT, DELETE | `/api/ecommerce/productos/:id` | [route.ts](../src/app/api/ecommerce/productos/%5Bid%5D/route.ts) |

## gastos

| Métodos | Ruta | Implementación |
|---|---|---|
| GET, POST | `/api/gastos` | [route.ts](../src/app/api/gastos/route.ts) |
| DELETE | `/api/gastos/:id` | [route.ts](../src/app/api/gastos/%5Bid%5D/route.ts) |
| GET | `/api/gastos/facturas` | [route.ts](../src/app/api/gastos/facturas/route.ts) |
| POST | `/api/gastos/foto` | [route.ts](../src/app/api/gastos/foto/route.ts) |

## health

| Métodos | Ruta | Implementación |
|---|---|---|
| GET | `/api/health` | [route.ts](../src/app/api/health/route.ts) |

## inventario

| Métodos | Ruta | Implementación |
|---|---|---|
| GET, POST | `/api/inventario/categorias` | [route.ts](../src/app/api/inventario/categorias/route.ts) |
| PATCH, DELETE | `/api/inventario/categorias/:id` | [route.ts](../src/app/api/inventario/categorias/%5Bid%5D/route.ts) |
| GET | `/api/inventario/codigo-sugerido` | [route.ts](../src/app/api/inventario/codigo-sugerido/route.ts) |
| GET, POST | `/api/inventario/compras` | [route.ts](../src/app/api/inventario/compras/route.ts) |
| GET | `/api/inventario/compras/:claveAcceso` | [route.ts](../src/app/api/inventario/compras/%5BclaveAcceso%5D/route.ts) |
| POST, PUT | `/api/inventario/compras/foto` | [route.ts](../src/app/api/inventario/compras/foto/route.ts) |
| GET, POST | `/api/inventario/costos` | [route.ts](../src/app/api/inventario/costos/route.ts) |
| GET, POST | `/api/inventario/movimientos` | [route.ts](../src/app/api/inventario/movimientos/route.ts) |

## marketing

| Métodos | Ruta | Implementación |
|---|---|---|
| POST | `/api/marketing/asistente` | [route.ts](../src/app/api/marketing/asistente/route.ts) |
| GET | `/api/marketing/demos` | [route.ts](../src/app/api/marketing/demos/route.ts) |
| POST | `/api/marketing/demos/reservas` | [route.ts](../src/app/api/marketing/demos/reservas/route.ts) |
| POST | `/api/marketing/leads` | [route.ts](../src/app/api/marketing/leads/route.ts) |

## metodos-pago

| Métodos | Ruta | Implementación |
|---|---|---|
| GET | `/api/metodos-pago` | [route.ts](../src/app/api/metodos-pago/route.ts) |

## nomina

| Métodos | Ruta | Implementación |
|---|---|---|
| GET, POST | `/api/nomina/empleados` | [route.ts](../src/app/api/nomina/empleados/route.ts) |
| POST | `/api/nomina/formulario-107` | [route.ts](../src/app/api/nomina/formulario-107/route.ts) |
| GET, POST | `/api/nomina/roles` | [route.ts](../src/app/api/nomina/roles/route.ts) |

## notificaciones

| Métodos | Ruta | Implementación |
|---|---|---|
| GET, PATCH | `/api/notificaciones` | [route.ts](../src/app/api/notificaciones/route.ts) |

## pagos

| Métodos | Ruta | Implementación |
|---|---|---|
| POST | `/api/pagos/:token` | [route.ts](../src/app/api/pagos/%5Btoken%5D/route.ts) |
| POST | `/api/pagos/aviso/:aviso` | [route.ts](../src/app/api/pagos/aviso/%5Baviso%5D/route.ts) |

## sri

| Métodos | Ruta | Implementación |
|---|---|---|
| GET, POST | `/api/sri/auditoria` | [route.ts](../src/app/api/sri/auditoria/route.ts) |
| GET | `/api/sri/comprobantes` | [route.ts](../src/app/api/sri/comprobantes/route.ts) |
| GET | `/api/sri/comprobantes/:claveAcceso` | [route.ts](../src/app/api/sri/comprobantes/%5BclaveAcceso%5D/route.ts) |
| PUT | `/api/sri/comprobantes/:claveAcceso/categorize` | [route.ts](../src/app/api/sri/comprobantes/%5BclaveAcceso%5D/categorize/route.ts) |
| GET | `/api/sri/comprobantes/:claveAcceso/pdf` | [route.ts](../src/app/api/sri/comprobantes/%5BclaveAcceso%5D/pdf/route.ts) |
| POST | `/api/sri/comprobantes/:claveAcceso/reenviar` | [route.ts](../src/app/api/sri/comprobantes/%5BclaveAcceso%5D/reenviar/route.ts) |
| GET | `/api/sri/comprobantes/:claveAcceso/xml` | [route.ts](../src/app/api/sri/comprobantes/%5BclaveAcceso%5D/xml/route.ts) |
| POST | `/api/sri/comprobantes/import` | [route.ts](../src/app/api/sri/comprobantes/import/route.ts) |
| POST | `/api/sri/comprobantes/retry-pending` | [route.ts](../src/app/api/sri/comprobantes/retry-pending/route.ts) |
| POST | `/api/sri/comprobantes/sync` | [route.ts](../src/app/api/sri/comprobantes/sync/route.ts) |
| GET, POST | `/api/sri/declaraciones` | [route.ts](../src/app/api/sri/declaraciones/route.ts) |
| POST | `/api/sri/desvincular` | [route.ts](../src/app/api/sri/desvincular/route.ts) |
| GET, PATCH | `/api/sri/emisor` | [route.ts](../src/app/api/sri/emisor/route.ts) |
| GET | `/api/sri/emisor/logo` | [route.ts](../src/app/api/sri/emisor/logo/route.ts) |
| GET | `/api/sri/emisores` | [route.ts](../src/app/api/sri/emisores/route.ts) |
| POST | `/api/sri/emitir` | [route.ts](../src/app/api/sri/emitir/route.ts) |
| POST | `/api/sri/emitir/factura` | [route.ts](../src/app/api/sri/emitir/factura/route.ts) |
| POST | `/api/sri/emitir/nota-credito` | [route.ts](../src/app/api/sri/emitir/nota-credito/route.ts) |
| POST | `/api/sri/emitir/retencion` | [route.ts](../src/app/api/sri/emitir/retencion/route.ts) |
| GET, POST | `/api/sri/guia-remision` | [route.ts](../src/app/api/sri/guia-remision/route.ts) |
| GET, DELETE | `/api/sri/guia-remision/:id` | [route.ts](../src/app/api/sri/guia-remision/%5Bid%5D/route.ts) |
| GET | `/api/sri/guia-remision/:id/ride` | [route.ts](../src/app/api/sri/guia-remision/%5Bid%5D/ride/route.ts) |
| POST | `/api/sri/local-connector` | [route.ts](../src/app/api/sri/local-connector/route.ts) |
| GET | `/api/sri/local-connector/download` | [route.ts](../src/app/api/sri/local-connector/download/route.ts) |
| POST | `/api/sri/local-connector/register` | [route.ts](../src/app/api/sri/local-connector/register/route.ts) |
| GET | `/api/sri/local-connector/status` | [route.ts](../src/app/api/sri/local-connector/status/route.ts) |
| POST | `/api/sri/mobile-exchange` | [route.ts](../src/app/api/sri/mobile-exchange/route.ts) |
| GET | `/api/sri/mobile-qr` | [route.ts](../src/app/api/sri/mobile-qr/route.ts) |
| GET | `/api/sri/motivos-traslado` | [route.ts](../src/app/api/sri/motivos-traslado/route.ts) |
| GET, POST | `/api/sri/pos` | [route.ts](../src/app/api/sri/pos/route.ts) |
| POST | `/api/sri/ride` | [route.ts](../src/app/api/sri/ride/route.ts) |
| GET, POST, PATCH, DELETE | `/api/sri/scraping` | [route.ts](../src/app/api/sri/scraping/route.ts) |
| GET | `/api/sri/scraping/:id/logs` | [route.ts](../src/app/api/sri/scraping/%5Bid%5D/logs/route.ts) |
| GET, PUT | `/api/sri/scraping/proxy-mode` | [route.ts](../src/app/api/sri/scraping/proxy-mode/route.ts) |
| GET, PUT | `/api/sri/series` | [route.ts](../src/app/api/sri/series/route.ts) |
| POST | `/api/sri/sync` | [route.ts](../src/app/api/sri/sync/route.ts) |
| GET | `/api/sri/sync/status` | [route.ts](../src/app/api/sri/sync/status/route.ts) |
| POST | `/api/sri/test-connection` | [route.ts](../src/app/api/sri/test-connection/route.ts) |
| GET, POST | `/api/sri/validar-xsd` | [route.ts](../src/app/api/sri/validar-xsd/route.ts) |
| GET | `/api/sri/verificar/:claveAcceso` | [route.ts](../src/app/api/sri/verificar/%5BclaveAcceso%5D/route.ts) |
| POST | `/api/sri/vincular` | [route.ts](../src/app/api/sri/vincular/route.ts) |

## system

| Métodos | Ruta | Implementación |
|---|---|---|
| POST | `/api/system/restart-chrome` | [route.ts](../src/app/api/system/restart-chrome/route.ts) |

## test-env

| Métodos | Ruta | Implementación |
|---|---|---|
| GET | `/api/test-env` | [route.ts](../src/app/api/test-env/route.ts) |

## transportistas

| Métodos | Ruta | Implementación |
|---|---|---|
| GET, POST | `/api/transportistas` | [route.ts](../src/app/api/transportistas/route.ts) |
| GET, PUT, DELETE | `/api/transportistas/:id` | [route.ts](../src/app/api/transportistas/%5Bid%5D/route.ts) |

## whatsapp

| Métodos | Ruta | Implementación |
|---|---|---|
| POST | `/api/whatsapp/connect` | [route.ts](../src/app/api/whatsapp/connect/route.ts) |
| POST | `/api/whatsapp/disconnect` | [route.ts](../src/app/api/whatsapp/disconnect/route.ts) |
| PUT | `/api/whatsapp/preferences` | [route.ts](../src/app/api/whatsapp/preferences/route.ts) |
| GET | `/api/whatsapp/qr` | [route.ts](../src/app/api/whatsapp/qr/route.ts) |
| POST | `/api/whatsapp/send-test` | [route.ts](../src/app/api/whatsapp/send-test/route.ts) |
| GET | `/api/whatsapp/status` | [route.ts](../src/app/api/whatsapp/status/route.ts) |

