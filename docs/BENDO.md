# BENDO (Geopagos) — pago con tarjeta de suscripciones

Mismo modelo que exacontable (`exacontable/lib/bendo.ts`, `app/api/bendo/*`).

## Configuración (Administración → Métodos de pago → BENDO, solo SUPERADMIN)

- Client ID, Client Secret, punto de venta (opcional) y URL de checkout (obligatoria en producción).
- Modo sandbox: endpoints `stg` y checkout de preproducción. Sin sandbox: endpoints de producción.
- **Probar conexión** pide un token y el punto de venta, y guarda la fecha de validación.
- Se guarda en `metodos_pago.config` (JSONB), `es_sandbox` y `activo`. La API nunca devuelve
  `clientSecret` ni `webhookSecret`; el secreto del webhook se genera en el servidor al guardar.
- Sin credenciales guardadas en la base, se usan las variables de entorno y BENDO queda activo:
  `BENDO_ENV` (`production` o `staging`), `BENDO_CLIENT_ID`, `BENDO_CLIENT_SECRET`,
  `BENDO_CHECKOUT_BASE_URL` (obligatoria en producción), `BENDO_POINT_OF_SALE` (opcional) y
  `BENDO_ENABLED=false` para apagarlo. Usa un `BENDO_WEBHOOK_SECRET` propio de EXA ATI
  (24+ caracteres aleatorios, distinto del de Business Bot Center); si falta, se deriva del Client Secret.

Migraciones: `024_bendo_pagos.sql` y `025_bendo_config.sql`.

## Flujo

1. **Pagar con tarjeta** en `/comprar` (paso 3) o `/suscripcion` (aparece si BENDO está activo y con credenciales).
2. `POST /api/billing/payphone/prepare` con `metodo: "bendo"` crea el pago (`metodo_pago_codigo = 'BENDO'`)
   y el payment link: subtotal en `items`, IVA en `taxes`, un solo pago, 24 h, webhook V4
   `https://<app>/api/billing/bendo/webhook?pago=<id>&proof=HMAC(BENDO_WEBHOOK_SECRET, id)`
   (igual que Business Bot Center; el secreto no viaja en la URL).
3. El checkout (`transaction_data.checkout_url`) se abre en otra pestaña; la página consulta
   `GET /api/billing/bendo/status?pagoId=` cada 5 s.
4. El webhook valida la prueba HMAC del pago, y ante `TransactionCompleted` confirma con
   `GET /api/v4/payments/links/{id}` (el payload no trae firma). Responde 503 hasta que la API
   confirme, para que Geopagos reintente. `IntentCancelled` marca cancelado/expirado.
5. `aprobarPagoPlanUnico` activa la cuenta y extiende la vigencia. Es idempotente.

La URL pública de la app (`NEXT_PUBLIC_APP_URL`) debe ser HTTPS para crear links.
