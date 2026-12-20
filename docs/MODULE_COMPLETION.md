# MODULE_COMPLETION — OFSERCONT IA / EXA-ATI

Goal: cada módulo usable de punta a punta (sin stubs engañosos).  
Verificación por oleada: `npx tsc --noEmit` · `npm test` · `npm run smoke:api`

## Estado

Relación entre módulos y flujo de datos: [MODULE_GRAPH.md](MODULE_GRAPH.md).

| # | Módulo | Wave | Estado |
|---|--------|------|--------|
| 1 | Configuración / emisor / certificado | 1 | done |
| 2 | Emisión (01/07/04 + 03/05/06) | 1 | done |
| 3 | Documentos / sync / scraping | 1 | done |
| 4 | Control tributario / ATS / presentar | 2 | done |
| 5 | CxC / CxP | 2 | done |
| 6 | Contabilidad (asientos) | 3 | done |
| 7 | Nómina / IESS | 3 | done |
| 8 | Inventario (kardex) | 4 | done |
| 9 | POS / ecommerce | 4 | done |
| 10 | WhatsApp / móvil / Chat IA | 4 | done |
| H | Hardening transversal | 1 | done |

## Criterios de hecho

### 1 Configuración
- [x] Wizard: vincular RUC → P12 → probar firma → ambiente
- [x] Password cert solo vía campo canónico (`password_certificado`)
- [x] Sin “Próximamente” engañoso en flujos críticos

### 2 Emisión
- [x] Sin DDL runtime en `/api/sri/emitir`
- [x] 01 / 07 / 04 con secuencial + estados SRI
- [x] 03 / 05 / 06 con mismos guards de certificado

### 3 Sync / documentos
- [x] `CRON_SECRET` obligatorio en cron
- [x] Jobs con progreso / cancel / error visibles

### 4 Control tributario
- [x] En sidebar
- [x] ATS descargable
- [x] Presentar sin `otpVerificado: true` hardcodeado (OTP real o modo asistido)

### 5 CxC / CxP
- [x] Pagos actualizan saldo
- [x] Aging básico en UI

### 6 Contabilidad
- [x] Modelos Asiento / AsientoLinea
- [x] Generación desde comprobantes
- [x] Balance de comprobación mínimo

### 7 Nómina
- [x] Empleados en menú + CRUD
- [x] Roles + F107 + planillas coherentes (maestro `empleados`)

### 8 Inventario
- [x] Movimientos de stock / kardex

### 9 POS / ecommerce
- [x] Emisión rápida + listado ventas
- [x] Descuento de stock en venta autorizada

### 10 WhatsApp / IA
- [x] Connect vía bridge real (no flag DB solo)
- [x] Mobile sin JWT en querystring (`code` de un solo uso)
- [x] Guardrails en tools mutantes del chat

### H Hardening
- [x] Registro público no puede ser ADMIN
- [x] `/api/test-env` protegido
- [x] Inserts UUID con `randomUUID()` donde falte

## Migraciones SQL (estado por confirmar en producción)
Antes de activar una nueva release, confirmar en la base de datos de producción que estén aplicadas las migraciones de `prisma/migrations/` (todas aditivas e idempotentes vía `npm run db:migrate:neon` sobre la rama correspondiente):

### Base e integraciones (`003`–`019`)
- `003_asientos_inventario.sql` (asientos/kardex)
- `004_roles_modulos.sql` (roles personalizados + módulos)
- `005_notificaciones.sql` (notificaciones persistentes + `notif_email`)
- `006_tenant_plan.sql` (plan de suscripción: emprendedor / contador / despacho)
- `007_planes_suscripcion.sql` (tabla planes + precios + módulos + re-seed roles)
- `008_payphone_suscripciones.sql` (pagos PayPhone + vigencia del plan)
- `009_multi_empresa_cuentas.sql` (cuenta billing + tenant_usuarios; 1 empresa = 1 tenant)
- `010_suscripcion_ciclo_vida.sql` (plan_estado, FKs, índices)
- `011_email_plantillas_registro.sql` (plantillas email + plan_estado pendiente + admin.emails)
- `012_metodos_pago_admin.sql` (aplicada en Neon según registro de Admin billing)
- `013_emisor_logo.sql` – `018_scraping_proxy_mode.sql` (logo emisor, RIDE, cuentas bancarias, establecimientos, catálogo productos, modo proxy)
- `019_sri_connector_key.sql` (key auto-emitida del conector SRI por tenant tras login ATI)

### Nuevas (`020`–`025`, planes ATI / Asistente / BENDO)
- `020_assistant_proposals.sql` (propuestas con confirmación del Asistente IA; PG + MySQL)
- `021_demos.sql` (agenda de demos comerciales; PG + MySQL)
- `022_plan_unico.sql` (RUC adicional y transferencias bancarias; PG)
- `023_planes_ati.sql` (planes ATI básico/negocio/total y `cuenta_consumos_ati`; PG)
- `024_bendo_pagos.sql` (campos BENDO en `pagos_suscripcion` y `bendo_webhook_eventos`; PG)
- `025_bendo_config.sql` (columnas heredadas `config`, `es_sandbox`, `validado_at` sin uso tras pasar BENDO a variables de entorno; PG)

### Admin billing / planes
- [x] CRUD planes de suscripción (`/administracion/planes`)
- [x] CRUD métodos de pago operativo + suscripción (`/administracion/metodos-pago`)
- [x] Asignar/cambiar plan a usuario vía cuenta de billing
- [x] Sync plan cuenta ↔ tenants al editar empresa
- [x] Dashboard admin con KPIs y gráficos de ingresos (`/api/admin/billing-stats`)
- [x] Aplicar migración `012_metodos_pago_admin.sql` en Neon (exa-ati)

### Notificaciones (funcional)
- [x] Persistencia en tabla `notificaciones` (sin lista efímera / mock)
- [x] Marcar leídas vía `PATCH /api/notificaciones` (estado en BD)
- [x] Preferencias App / WhatsApp / Email reales (email solo con `SMTP_HOST`)
- [x] Entrega WhatsApp vía bridge cuando canal=WhatsApp y sesión conectada
- [x] Consultas de sync/cron filtradas por tenant (sin `.catch(() => [])`)
