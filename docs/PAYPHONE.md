# PayPhone — cobro de suscripciones

## Suscripciones ATI

Las altas públicas eligen ATI Básico, ATI Negocio o ATI Total y activan una prueba de 15 días sin tarjeta. Después, el propietario paga desde `/suscripcion`. Los planes ATI y las cuentas del plan único anterior usan el **Botón de Pago** de PayPhone. El servidor confirma la transacción antes de extender la vigencia. La URL de resultado es `/api/billing/payphone/callback`.

El cobro suma el IVA al precio base del plan seleccionado. La variable `PAYPHONE_IVA_PERCENT` corresponde a la integración de los planes anteriores que usan Payment Links.

Para transferencias, el propietario registra la referencia bancaria. Un SUPERADMIN verifica la referencia y el importe recibido desde **Administración → Métodos de pago**. Cada confirmación extiende solo el concepto pagado.

Los cupos de emisión y WhatsApp se aplican por cuenta y mes calendario de Ecuador. La emisión cuenta una vez por clave de acceso. Las descargas e importaciones quedan fuera del cupo de emisión.

Las migraciones PostgreSQL `022_plan_unico.sql` y `023_planes_ati.sql` preparan los cobros y consumos. Probar el Botón de Pago con el comercio y el dominio configurados antes de publicar la oferta.

## Links de cobro de cada empresa

Las empresas cobran a sus propios clientes desde **Cuentas por Cobrar → Link de cobro**. Usan el Botón de Pago con **su** token y StoreId, guardados cifrados en `pasarela_cobro`. Las variables `PAYPHONE_TOKEN` y `PAYPHONE_STORE_ID` son de la plataforma y nunca se usan aquí. Solo un administrador cambia la cuenta.

Cada empresa crea en PayPhone Developer una aplicación WEB con el dominio de ATI y la URL de respuesta `{APP_URL}/api/pagos/respuesta`. El origen sale de `PAYPHONE_APP_URL`.

1. El cliente abre `/pagar/{token}` y pulsa Pagar. El pago se prepara en ese momento, no al abrir la página.
2. PayPhone lo devuelve a `/api/pagos/respuesta`. ATI comprueba que el link y el saldo sigan vigentes, confirma por servidor y registra el cobro en la cuenta.
3. Si el link se anuló o la cuenta ya se pagó, ATI no confirma y PayPhone revierte el cobro.

Si PayPhone no responde o devuelve otros datos, el pago queda por verificar, el link se bloquea y la empresa puede verificarlo o descartarlo. Si el cliente cierra el navegador antes de volver, el pago no se confirma y PayPhone lo revierte. El total se envía sin desglose de IVA. ATI no devuelve pagos: se hace desde PayPhone.

## Planes anteriores

Integración alineada con **exacontable**: [Payment Links](https://docs.payphone.app) (`POST /api/Links`) + webhook notify + polling.

Los planes anteriores usan Payment Links para su renovación.

## Variables de entorno

| Variable | Descripción |
|----------|-------------|
| `PAYPHONE_TOKEN` | Bearer token de la app WEB en PayPhone Developer |
| `PAYPHONE_STORE_ID` | StoreId del comercio |
| `PAYPHONE_APP_URL` | Origen público HTTPS (resultado / emails). Ej. `https://ati.exacontable.com` |
| `PAYPHONE_API_BASE` | Default `https://pay.payphonetodoesposible.com` |
| `PAYPHONE_IVA_PERCENT` | `0` = cobro sin IVA. Si `15`, el precio se trata como total con IVA incluido |

En PayPhone Developer (app tipo **WEB**):

1. Dominio web = host de producción
2. URL de notificación (webhook) = `{APP_URL}/api/billing/payphone/notify`

## Flujo activo (Payment Links)

```mermaid
sequenceDiagram
  participant U as Usuario
  participant App as OFSERCONT
  participant PP as PayPhone

  U->>App: POST /api/billing/payphone/prepare
  App->>App: Insert pagos_suscripcion pendiente
  App->>PP: POST /api/Links
  PP-->>App: paymentUrl
  App-->>U: Abre link + polling status
  U->>PP: Paga con tarjeta/saldo
  PP->>App: POST /api/billing/payphone/notify
  App->>App: Activa plan en cuenta/tenant
  App-->>U: Poll detecta aprobado → gracias
```

HTTP hacia PayPhone usa **HTTP/1.1** (mismo workaround TLS de exacontable).

## Endpoints

| Método | Ruta | Uso |
|--------|------|-----|
| GET/POST | `/api/billing/payphone/prepare` | Lista planes / crea link |
| GET | `/api/billing/payphone/status?pagoId=` | Polling UI |
| POST | `/api/billing/payphone/notify` | Webhook PayPhone |
| GET | `/api/billing/payphone/callback` | Legado Botón de Pago |
| POST | `/api/billing/payphone/confirm` | Legado Confirm manual |

## Migración

```bash
# PostgreSQL
psql $DATABASE_URL -f prisma/migrations/008_payphone_suscripciones.sql
```

También requiere `007_planes_suscripcion.sql` (precios de planes).

## UI

- `/registro` — wizard; paso 3 abre Payment Link y espera aprobación
- `/suscripcion` — renovación / upgrade autenticado
- `/registro/gracias` — resultado post-pago
- Admin puede asignar plan manualmente en Usuarios / Empresas

## Recurrencia operativa

- No hay cargo automático con tokenización.
- Cron `GET /api/cron/suscripciones` (Bearer `CRON_SECRET`): marca `plan_estado=vencido` y crea notificaciones T-7/T-3/T-1.
- Renovar = nuevo Prepare (Links); vigencia se acumula sobre `plan_vigente_hasta` si aún no venció.

## Referrer-Policy

PayPhone valida el dominio de origen. Evita `Referrer-Policy: no-referrer`. Preferible `origin` o `origin-when-cross-origin`.
