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

Migraciones: `024_bendo_pagos.sql` y `029_pago_en_revision.sql` (sin ella, la base rechaza el estado `en_revision` del paso 4). (`025_bendo_config.sql` agregó columnas heredadas —`config`, `es_sandbox`, `validado_at`— que ya no se usan.)

## Flujo

1. **Pagar con tarjeta** en `/comprar` (paso 3) o `/suscripcion`.
2. `POST /api/billing/pagos` con `metodo: "bendo"` crea el pago (`metodo_pago_codigo = 'BENDO'`)
   y el payment link: total con IVA incluido en `items[].unit_price` (sin `taxes`, porque BENDO devolvió
   solo `unit_price` como total al enviar `taxes` aparte), un solo pago, 24 h, webhook V4
   `https://<app>/api/billing/bendo/webhook?pago=<id>&proof=HMAC(BENDO_WEBHOOK_SECRET, id)`.
   Si la respuesta de creación incluye `total_amount` distinto al esperado, se rechaza antes de mostrar el link.
3. El checkout (`transaction_data.checkout_url`, HTTPS sin credenciales embebidas) se abre en otra pestaña;
   la página consulta `GET /api/billing/bendo/status?pagoId=` cada 5 s y ofrece "Ya pagué, verificar".
4. El webhook valida la prueba HMAC y, ante `TransactionCompleted`, confirma con
   `GET /api/v4/payments/links/{id}` (el payload no trae firma). Exige estado aprobado y un identificador
   de transacción. Si `total_amount` no coincide con `monto_centavos`, el pago queda en `en_revision` y no
   activa la cuenta (el webhook responde 200 para evitar reintentos infinitos). Responde 503 mientras la API
   no confirme, para que Geopagos reintente. `IntentCancelled` marca cancelado/expirado.
   Un SUPERADMIN lo resuelve en **Administración → Pagos en revisión**: **Activar el plan** acepta el importe recibido
   y extiende la vigencia; **Cerrar sin activar** deja el pago en `cancelado` y el cliente puede volver a pagar. Ninguna de
   las dos mueve dinero: la devolución se hace en BENDO. Queda registrado quién lo resolvió (`revisado_por`).
5. `aprobarPagoPlanUnico` activa la cuenta y extiende la vigencia. Es idempotente.

## Renovación con link por correo

BENDO cobra solo el plan de EXA ATI y sus renovaciones. No cobra a los clientes de las empresas.

- `GET /api/cron/suscripciones` (Bearer `CRON_SECRET`) avisa 7, 3 y 1 día antes del vencimiento y, en las
  pruebas gratis, cuando terminan. Con cada aviso envía al propietario un correo con
  `https://<app>/renovar/<token>`. Si el correo falla, se reintenta en la siguiente corrida del mismo día
  (en el fin de prueba, durante dos días).
- Requisitos: el cron programado una vez al día, BENDO configurado, `SMTP_*` y la plantilla
  `notificacion_sistema` activa. Si falta algo, queda solo el aviso dentro de ATI.
- El token lleva la cuenta y su vigencia, firmadas con `BENDO_WEBHOOK_SECRET`. No da acceso a la cuenta:
  solo permite pagar su plan. Deja de cobrar cuando la vigencia cambia. Rotar el secreto invalida los links enviados.
- La página muestra plan, periodo y total. **Pagar** (`POST /api/billing/bendo/renovar/:token`) crea el pago
  con `iniciarPagoPlanUnico`, o reutiliza el que siga abierto, y redirige a BENDO. Al volver, consulta el
  resultado aunque el webhook no llegue.
- El cliente paga cada renovación. No hay débito automático: la integración no guarda tarjetas y falta
  confirmar con BENDO si ofrece cobros recurrentes.
- Los RUC adicionales se renuevan desde `/suscripcion`.

## Transferencias, IVA y cupos

- BENDO y la transferencia bancaria son las únicas formas de pagar el plan. PayPhone se retiró: ya no hay
  código, rutas ni variables `PAYPHONE_*`. En la base quedan sus columnas y su método de pago por los pagos antiguos,
  y las cuentas con `plan_origen = 'payphone'` siguen venciendo en su fecha.
- Al precio del plan se le suma el IVA. La prueba gratis dura 15 días y no pide tarjeta.
- Para transferir, el propietario registra la referencia bancaria. Un SUPERADMIN verifica la referencia y el importe
  en **Administración → Métodos de pago**. Cada confirmación extiende solo el concepto pagado.
- Los planes anteriores a ATI no se pagan en línea: el cliente ve las cuentas bancarias y administración los renueva
  en **Usuarios** o **Empresas**.
- Los cupos de emisión y WhatsApp se aplican por cuenta y mes calendario de Ecuador. La emisión cuenta una vez por
  clave de acceso; descargar o importar no consume cupo.
