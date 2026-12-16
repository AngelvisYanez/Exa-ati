# BENDO (Geopagos) — pago con tarjeta de suscripciones

Mismo modelo que Business Bot Center (`src/lib/bot-portal/bendo.ts`): BENDO es el único canal de
tarjeta y se configura solo con variables de entorno del servidor (`/opt/exa-ati/env/production.env`).

## Configuración

| Variable | Uso |
|---|---|
| `BENDO_ENV` | `production` o `staging` (sandbox) |
| `BENDO_CLIENT_ID` / `BENDO_CLIENT_SECRET` | Credenciales del comercio (las mismas de exacontable y Business Bot Center) |
| `BENDO_WEBHOOK_SECRET` | Propio de EXA ATI, 24+ caracteres aleatorios (no reutilizar el de otra app) |
| `BENDO_CHECKOUT_BASE_URL` | Respaldo si la API no devuelve `checkout_url`; obligatoria en production |
| `BENDO_POINT_OF_SALE` | Opcional; por defecto el primer punto de venta del comercio |

La URL pública es `NEXT_PUBLIC_APP_URL` y debe ser HTTPS. Si falta una credencial o el secreto del
webhook, el botón de tarjeta no aparece. Cambiar variables requiere reiniciar el servicio.

Migraciones: `024_bendo_pagos.sql`. (`025_bendo_config.sql` agregó columnas que ya no se usan.)

## Flujo

1. **Pagar con tarjeta** en `/comprar` (paso 3) o `/suscripcion`.
2. `POST /api/billing/payphone/prepare` con `metodo: "bendo"` crea el pago (`metodo_pago_codigo = 'BENDO'`)
   y el payment link: subtotal en `items`, IVA en `taxes`, un solo pago, 24 h, webhook V4
   `https://<app>/api/billing/bendo/webhook?pago=<id>&proof=HMAC(BENDO_WEBHOOK_SECRET, id)`.
3. El checkout (`transaction_data.checkout_url`) se abre en otra pestaña; la página consulta
   `GET /api/billing/bendo/status?pagoId=` cada 5 s y ofrece "Ya pagué, verificar".
4. El webhook valida la prueba HMAC y, ante `TransactionCompleted`, confirma con
   `GET /api/v4/payments/links/{id}` (el payload no trae firma). Responde 503 hasta que la API
   confirme, para que Geopagos reintente. `IntentCancelled` marca cancelado/expirado.
5. `aprobarPagoPlanUnico` activa la cuenta y extiende la vigencia. Es idempotente.
