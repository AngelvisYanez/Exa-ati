# BENDO (Geopagos) — pago con tarjeta de suscripciones

Port del flujo de exacontable (`exa-ofsercont/Librerias/Bendo`, `administrador/api/bendo_pago.php`, `bendo_webhook.php`).

## Flujo

1. El usuario pulsa **Pagar con tarjeta** en `/comprar` (paso 3) o en `/suscripcion`.
2. `POST /api/billing/payphone/prepare` con `metodo: "bendo"` crea la fila en `pagos_suscripcion`
   (`metodo_pago_codigo = 'BENDO'`) y llama a `src/services/billing/bendo.ts`:
   token `client_credentials` → primer punto de venta → `POST /api/v4/payments/links`
   (total con IVA, `successful_payment_quantity_limit: 1`, expira en 24 h, webhook V4).
3. El checkout (`checkout_url` que devuelve la API) se abre en otra pestaña y la página consulta
   `GET /api/billing/bendo/status?pagoId=` cada 5 s.
4. `POST /api/billing/bendo/webhook` recibe `TransactionCompleted` / `IntentCancelled`.
   Antes de aprobar **siempre** verifica con `GET /api/v4/payments/links/{id}` (el webhook no trae firma).
   Es idempotente por `transaction_id` (`bendo_webhook_eventos`).
5. Al aprobarse, `aprobarPagoPlanUnico` activa la cuenta y extiende la vigencia.

La consulta de estado también verifica contra Geopagos, así que el plan se activa aunque el webhook
no llegue (por ejemplo, en localhost).

## Configuración

Variables en `.env` (ver `.env.plesk.example`): `BENDO_ENV`, `BENDO_CLIENT_ID`, `BENDO_CLIENT_SECRET`,
`BENDO_CHECKOUT_BASE_URL`, `BENDO_WEBHOOK_URL`, `BENDO_POINT_OF_SALE`.
El webhook debe ser HTTPS público. Migración: `prisma/migrations/024_bendo_pagos.sql`.

Si BENDO está configurado, reemplaza al botón de PayPhone en los planes ATI. La transferencia sigue disponible.
