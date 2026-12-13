# Grafo de módulos — OFSERCONT IA

Cómo se relacionan los módulos y de dónde sale cada pantalla. El eje de datos no usa modelos `Company` ni `Invoice`: la empresa es `Tenant`, el RUC operativo es `Emisor` y la factura es `Comprobante`.

El acceso visible es la intersección de módulos del rol y módulos del plan (`PlanModulo`). El catálogo de códigos vive en `src/lib/modules-catalog.ts`. El menú está en `src/components/layout/Sidebar.tsx`.

## Eje de datos

```mermaid
flowchart TD
  Cuenta[Cuenta billing y plan]
  Tenant[Tenant empresa]
  Emisor[Emisor RUC y certificado]
  Comprobante[Comprobante 01 03 04 05 06 07]
  Contacto[Contacto cliente o proveedor]
  CxC[CuentaPorCobrar]
  CxP[CuentaPorPagar]
  Asiento[Asiento y AsientoLinea]
  Kardex[InventarioMovimiento]
  Producto[Producto]
  Reporte[ReporteFiscal 103 104 ATS]
  Nomina[Empleado y PlanillaIESS]
  Panel[Panel]
  Asistente[Asistente IA]

  Cuenta --> Tenant
  Tenant --> Emisor
  Tenant --> Contacto
  Tenant --> Producto
  Tenant --> Reporte
  Tenant --> Nomina
  Emisor --> Comprobante
  Comprobante --> CxC
  Comprobante --> CxP
  Contacto --> CxC
  Contacto --> CxP
  Comprobante -.->|comprobanteId sin FK| Asiento
  Comprobante -.->|referencia texto| Kardex
  Producto --> Kardex
  Panel --> Comprobante
  Panel --> Asistente
```

Las flechas punteadas no son relaciones Prisma. `Asiento.comprobanteId` guarda el UUID del comprobante y el kardex guarda la referencia en `InventarioMovimiento.referencia`.

## Cómo fluye una venta

```mermaid
flowchart LR
  Config[Configuracion emisor y P12]
  Emitir[Emitir POS o comercio]
  Docs[Documentos y sync SRI]
  Stock[Inventario kardex]
  Cobro[Cuentas por cobrar]
  Libro[Contabilidad asientos]
  Iva[Control tributario y ATS]
  Panel[Panel KPIs]

  Config --> Emitir
  Emitir --> Docs
  Emitir --> Stock
  Docs --> Cobro
  Docs --> Libro
  Docs --> Iva
  Docs --> Panel
```

Emitir exige certificado y secuencial del emisor. El sync trae comprobantes del portal SRI (Playwright / captcha) hacia la misma tabla `Comprobante`. El panel no tiene un endpoint de KPIs: descarga los comprobantes del período y calcula importes en el cliente con `calculateTaxSummary`.

## Módulos

| Módulo | Ruta | Lee | Escribe hacia |
|---|---|---|---|
| Panel | `/panel` | `Comprobante` del rango, emisor, estado de sync | Nada. El chat abre `/asistente?q=` |
| Configuración | `/configuracion` | `Emisor`, certificado, clientes, preferencias | Emisor, ambiente SRI, pestañas móvil y WhatsApp |
| Emitir | `/emitir` | Emisor, secuencial, contactos | `Comprobante` tipos 01, 03, 04, 05, 06, 07. Resultado en `/facturacion/resultado` |
| Documentos | `/documentos` | `Comprobante`, jobs de scraping | Import XML, reintento, categorización, sync |
| Comprobantes | `/comprobantes` | `ReporteFiscal` / declaraciones | Import de XML de declaraciones. No lista facturas |
| POS | `/punto-de-venta` | Productos y emisor | Comprobante autorizado y descuento de stock |
| eCommerce | `/comercio` | `Producto`, facturas de comercio | Emisión y correo de la factura |
| Inventario | `/inventario` | `Producto`, `InventarioMovimiento` | Kardex. El producto vive en comercio |
| Guías | `/guias-remision` | Contactos, transportistas | Guía de remisión y PDF |
| Contactos | `/contactos` | `Contacto` | Maestro usado por CxC, CxP y emisión. `/clientes` filtra `tipo=cliente` y no está en el menú |
| CxC / CxP | `/cuentas-por-cobrar`, `/cuentas-por-pagar` | Comprobante, contacto, métodos de pago | `PagoCuenta` actualiza el saldo. Aging en la misma UI |
| Contabilidad | `/contabilidad` | Plan de cuentas, impuestos, posiciones, asientos | Asientos manuales o generados desde comprobantes. `/contabilidad/consulta-rag` no está en el sidebar |
| Control tributario | `/control-tributario` | Comprobantes, mensual, IR, obligaciones, planillas IESS | Recálculo y conciliación del período |
| Declaraciones | `/declaraciones` | `ReporteFiscal` | Formularios 103/104, ATS descargable, presentar |
| Nómina | `/nomina/empleados`, `/nomina/roles`, `/nomina/formulario-107` | `Empleado` | Roles de pago y F107. Las planillas IESS siguen en control tributario |
| [Asistente](ASISTENTE_IA.md) | `/asistente` y panel flotante | Operaciones según la empresa, el rol y el plan | Historial por sesión de navegador, propuestas y confirmaciones en la base de datos |
| Notificaciones | `/notificaciones` | `Notificacion` | Leído / no leído. WhatsApp solo si el bridge está conectado |
| Suscripción | `/suscripcion` | `Cuenta`, `PlanSuscripcion` | Plan de la cuenta de billing |
| Administración | `/administracion` | Cuentas, tenants, roles, planes, métodos de pago | Catálogos globales y asignación de plan |

WhatsApp no tiene ruta propia. La conexión está en la pestaña de integraciones de configuración y llama a `GET /api/whatsapp/status` y `POST /api/whatsapp/connect`. Si faltan `WHATSAPP_API_URL` o `WHATSAPP_CONNECT_URL`, el connect responde 503. El móvil entra por `/movil?code=` (código de un solo uso) e intercambia el token.

## Límites que el grafo no esconde

- El IVA del panel es el estimado del período cargado en el cliente (`IVA ventas − IVA compras deducibles − retenciones`, con neto en cero si el saldo es crédito). No es el estado de una declaración presentada.
- Presentar al SRI en modo `ASISTIDO`, o sin OTP verificado, guarda un borrador `ASISTIDO-*` y no envía el trámite al portal (`src/app/api/sri/declaraciones/route.ts`).
- El sync del portal SRI depende de captcha y del worker Playwright. No es una API local cerrada.
- `Asiento.comprobanteId` y `InventarioMovimiento.referencia` unen contabilidad e inventario con la factura sin relación Prisma.
