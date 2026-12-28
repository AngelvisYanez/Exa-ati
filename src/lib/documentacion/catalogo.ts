import type { ModuleCode } from "@/lib/modules-catalog";

export const documentationPath = "/documentacion";

export const guideGroups = [
  "Primeros pasos",
  "Facturación y ventas",
  "Finanzas y cumplimiento",
  "Equipo e integraciones",
] as const;

type GuideGroup = (typeof guideGroups)[number];

type Destination = {
  href: string;
  label: string;
  module?: ModuleCode;
  roles?: readonly string[];
  public?: true;
};

type Section = {
  id: string;
  title: string;
  body: string;
  steps?: readonly string[];
};

export type Guide = {
  slug: string;
  group: GuideGroup;
  title: string;
  summary: string;
  keywords: string;
  links: readonly Destination[];
  sections: readonly Section[];
};

const [start, sales, finance, team] = guideGroups;
const admins = ["ADMIN", "SUPERADMIN"];
const superadmins = ["SUPERADMIN"];

export const guides: readonly Guide[] = [
  {
    slug: "cuenta-y-suscripcion", group: start, title: "Cuenta y suscripción",
    summary: "Registra tu cuenta, activa un plan y revisa el acceso de tus empresas.",
    keywords: "registro login ingresar pago renovación vencido cupo precios contratar",
    links: [
      { href: "/precios", label: "Comparar planes", public: true },
      { href: "/registro", label: "Crear cuenta", public: true },
      { href: "/suscripcion", label: "Abrir suscripción", module: "configuracion" },
    ],
    sections: [
      { id: "crear-cuenta", title: "Crear una cuenta y elegir un plan", body: "Consulta los planes publicados para comparar módulos, cupo de empresas y periodicidad. El acceso efectivo combina los permisos de tu rol con los módulos de tu plan.", steps: ["Abre Registro y completa los datos que solicita el formulario.", "Selecciona un plan y sigue las instrucciones del método de pago disponible.", "Inicia sesión y revisa el estado en Suscripción. Si el pago requiere aprobación, el acceso operativo se habilita al aprobarse."] },
      { id: "renovar", title: "Consultar el estado o renovar", body: "En Suscripción puedes revisar el plan y las opciones de activación o renovación. Si aparece un aviso de pago pendiente o vencimiento, abre Suscripción desde el aviso y sigue las instrucciones. Puedes seguir consultando las guías mientras se activa el acceso." },
    ],
  },
  {
    slug: "empresa-ruc-y-certificado", group: start, title: "Empresa, RUC y certificado",
    summary: "Selecciona la empresa, vincula el RUC y prepara la firma electrónica.",
    keywords: "P12 PFX firma electrónica ambiente pruebas producción emisor establecimiento punto emisión secuencial clave",
    links: [{ href: "/configuracion?tab=general", label: "Abrir General & SRI", module: "configuracion" }],
    sections: [
      { id: "empresa-activa", title: "Crear o cambiar de empresa", body: "El selector del panel muestra las empresas disponibles para tu cuenta. Cambia de empresa antes de consultar o guardar información. El cupo depende del plan.", steps: ["Abre el menú de empresa en la barra superior.", "Selecciona una empresa existente o pulsa Añadir si tienes cupo.", "Confirma el nombre y el RUC activo antes de trabajar."] },
      { id: "vincular-ruc", title: "Vincular el RUC al SRI", body: "Usa General & SRI dentro de Configuración para vincular el RUC de la empresa activa. Introduce las credenciales únicamente en el formulario del sistema. Si falla la vinculación, revisa que el RUC y el acceso al portal correspondan a esa empresa." },
      { id: "certificado-ambiente", title: "Cargar el P12 y revisar el ambiente", body: "La firma y la emisión requieren un certificado vigente y datos de emisión configurados. Usa el ambiente de pruebas para comprobar el flujo. Antes de emitir en producción, verifica la empresa, el certificado y los datos del establecimiento, punto de emisión y secuencial.", steps: ["Carga el certificado P12 y su contraseña en el formulario de firma.", "Prueba la firma y revisa cualquier mensaje sobre contraseña, vigencia o formato.", "Verifica el ambiente SRI antes de enviar un comprobante."] },
    ],
  },
  {
    slug: "panel", group: start, title: "Panel y período de trabajo",
    summary: "Interpreta los indicadores y verifica desde qué empresa y período estás trabajando.",
    keywords: "dashboard inicio métricas KPI IVA ventas compras rango fechas estimado",
    links: [{ href: "/panel", label: "Abrir panel", module: "dashboard" }],
    sections: [
      { id: "indicadores", title: "Consultar los indicadores", body: "El panel resume comprobantes del período consultado. El IVA que aparece allí es una estimación basada en los documentos cargados. Revisa Control tributario y Declaraciones para consultar los flujos de revisión y presentación.", steps: ["Confirma la empresa seleccionada y el rango de fechas.", "Revisa las cifras del período y abre Documentos para verificar el detalle.", "Si faltan comprobantes, revisa la sincronización o la importación de XML."] },
    ],
  },
  {
    slug: "cotizaciones", group: sales, title: "Cotizaciones",
    summary: "Ofrece precios a un cliente y conviértelos en factura cuando acepte.",
    keywords: "cotización proforma presupuesto oferta precio cliente PDF",
    links: [{ href: "/cotizaciones", label: "Abrir Cotizaciones", module: "emitir", roles: admins }],
    sections: [
      { id: "crear-cotizacion", title: "Crear y enviar una cotización", body: "Una cotización no es una factura ni se envía al SRI. Usa productos activos de tu inventario.", steps: ["Pulsa Nueva cotización y escribe el nombre del cliente.", "Agrega los productos y revisa cantidades, precios y descuentos.", "Guarda y pulsa Descargar PDF para enviarla."] },
      { id: "facturar-cotizacion", title: "Facturar una cotización", body: "Abre la cotización y pulsa Facturar. Se cargan el cliente y los productos en Emitir: revisa los datos y emite la factura. Después la cotización ya no se puede cambiar." },
    ],
  },
  {
    slug: "emision-y-autorizaciones", group: sales, title: "Emisión y autorizaciones",
    summary: "Emite comprobantes electrónicos y verifica la respuesta del SRI.",
    keywords: "factura retención nota crédito nota débito liquidación guía rechazada pendiente clave acceso XML RIDE",
    links: [
      { href: "/emitir", label: "Abrir Emisión", module: "emitir", roles: admins },
      { href: "/autorizaciones", label: "Abrir Autorizaciones", module: "emitir", roles: admins },
    ],
    sections: [
      { id: "emitir-factura", title: "Emitir una factura", body: "Verifica el RUC activo, el certificado, el establecimiento y el ambiente antes de emitir.", steps: ["En Emitir, elige Factura y selecciona o ingresa al cliente.", "Agrega los productos o servicios. Revisa cantidades, precios, impuestos y forma de pago.", "Envía el comprobante y consulta el resultado. Si queda pendiente, verifica su estado en Autorizaciones o Documentos antes de intentar otra emisión."] },
      { id: "otros-comprobantes", title: "Emitir otros tipos de comprobante", body: "En Emitir también puedes abrir Liquidación de Compra, Nota de Crédito, Nota de Débito, Guía de Remisión y Comprobante de Retención. El formulario pide datos según el tipo. Para notas y retenciones, revisa el documento de sustento, el motivo o los valores que requiera el formulario antes de enviar." },
      { id: "estados-sri", title: "Verificar autorización o rechazo", body: "Autorizado indica que el SRI devolvió la autorización. Si el resultado está pendiente, espera la respuesta o consulta la clave de acceso. Si fue rechazado o devuelto, abre el detalle y corrige la causa indicada. Desde el comprobante puedes consultar o descargar los archivos disponibles, como XML y RIDE." },
    ],
  },
  {
    slug: "documentos-y-sincronizacion", group: sales, title: "Documentos y sincronización SRI",
    summary: "Consulta comprobantes, importa XML y sigue el progreso de una sincronización.",
    keywords: "descarga masiva recibidos emitidos trabajo job conector local RIDE CSV importar exportar cancelar",
    links: [{ href: "/documentos", label: "Abrir Documentos", module: "documentos" }],
    sections: [
      { id: "consultar", title: "Encontrar, descargar o reenviar un comprobante", body: "En Documentos puedes consultar comprobantes electrónicos. El detalle y el estado determinan qué archivos y acciones están disponibles.", steps: ["Selecciona la empresa y el período. Usa los filtros de tipo, estado u origen disponibles.", "Abre el comprobante para revisar el estado y la clave de acceso.", "Usa las opciones disponibles para descargar XML o RIDE, categorizar o reenviar. Para un listado, usa la exportación CSV si está habilitada."] },
      { id: "importar-xml", title: "Importar comprobantes XML", body: "Abre Importar XMLs en Documentos, selecciona los archivos de la empresa activa y revisa el resultado de la carga. Si hay errores, revisa el tipo de XML y el RUC antes de volver a intentar." },
      { id: "sincronizar-sri", title: "Sincronizar con el SRI y seguir el trabajo", body: "La sincronización depende del acceso al SRI, de la configuración del conector y de los permisos del plan. Un trabajo en cola o en progreso está pendiente de completar.", steps: ["Selecciona el período y abre la opción de sincronizar disponible en Documentos.", "Revisa el progreso y el mensaje final del trabajo. Si falla, verifica el estado del conector y de la vinculación del RUC.", "Usa la opción de cancelar cuando esté disponible. Consulta el listado al finalizar para confirmar qué comprobantes se incorporaron."] },
      { id: "comprobantes-de-declaracion", title: "Consultar comprobantes de declaraciones", body: "La pantalla Comprobantes se usa para comprobantes de declaraciones y la importación de sus XML. Para buscar facturas de venta, compra o retenciones electrónicas, abre Documentos." },
    ],
  },
  {
    slug: "contactos-y-transporte", group: sales, title: "Contactos, transportistas y guías",
    summary: "Registra clientes y proveedores y prepara una guía de remisión.",
    keywords: "cliente proveedor identificación cédula registro ficha traslado guía remisión transporte placa",
    links: [
      { href: "/contactos", label: "Abrir Contactos", module: "contactos" },
      { href: "/transportistas", label: "Abrir Transportistas", module: "transportistas", roles: admins },
      { href: "/guias-remision", label: "Abrir Guías de Remisión", module: "guias-remision", roles: admins },
    ],
    sections: [
      { id: "crear-contacto", title: "Crear o actualizar un contacto", body: "El mismo contacto puede actuar como cliente, proveedor o ambos. Se usa en emisión y cartera.", steps: ["Busca primero por identificación o razón social para evitar fichas repetidas.", "En Contactos, abre una ficha existente o crea una nueva. Completa identificación, razón social y tipo.", "Guarda y verifica que el contacto aparezca al seleccionarlo desde el módulo correspondiente."] },
      { id: "transportista-y-guia", title: "Registrar el transportista y emitir la guía", body: "Verifica el emisor, la firma y los datos del traslado. Si falta el transportista, regístralo en Transportistas antes de completar la guía.", steps: ["Abre Guías de Remisión y crea una nueva.", "Revisa destinatario, transportista, origen, destino, fechas y artículos trasladados.", "Emite y revisa la autorización. Desde el detalle, descarga el RIDE cuando esté disponible."] },
    ],
  },
  {
    slug: "inventario", group: sales, title: "Inventario y kardex",
    summary: "Consulta existencias y registra o revisa movimientos de productos.",
    keywords: "stock SKU producto categoría catálogo entrada salida ajuste kardex compra foto factura",
    links: [{ href: "/inventario", label: "Abrir Inventario", module: "inventario", roles: admins }],
    sections: [
      { id: "productos", title: "Buscar productos y revisar existencias", body: "Usa el código o nombre para ubicar el producto. Revisa su estado y stock en la empresa activa. Si trabajas con artículos inactivos, activa el filtro correspondiente." },
      { id: "kardex", title: "Consultar el kardex y registrar movimientos", body: "El kardex muestra movimientos que explican el saldo. Verifica el producto y la unidad antes de registrar un ajuste.", steps: ["Selecciona el producto y revisa los movimientos existentes.", "Si tu acceso lo permite, registra el tipo de movimiento y la cantidad, con una referencia que permita identificar el origen.", "Confirma que el movimiento aparezca en el kardex y que el stock resultante sea el esperado."] },
      { id: "compra-foto", title: "Registrar una compra con una foto", body: "Úsala para facturas o notas de venta que no tienes en XML. La foto se envía al proveedor de IA de tu empresa y ATI no la guarda.", steps: ["Pulsa Registrar compra y luego Usar una foto. También puedes usar la cámara del Asistente IA.", "Compara cada dato con tu factura y corrige lo que esté mal.", "Asigna cada línea a un producto y pulsa Registrar compra."] },
    ],
  },
  {
    slug: "punto-de-venta-y-comercio", group: sales, title: "Punto de Venta y eCommerce",
    summary: "Registra ventas, revisa el catálogo y factura pedidos de comercio.",
    keywords: "POS caja ticket venta carrito catálogo comercio electrónico ecommerce pedido stock RIDE",
    links: [
      { href: "/punto-de-venta", label: "Abrir Punto de Venta", module: "pos", roles: admins },
      { href: "/punto-de-venta/ventas", label: "Consultar ventas", module: "pos", roles: admins },
      { href: "/punto-de-venta/caja", label: "Abrir o cerrar caja", module: "pos", roles: admins },
      { href: "/comercio", label: "Abrir eCommerce", module: "ecommerce", roles: admins },
    ],
    sections: [
      { id: "venta-pos", title: "Registrar una venta en Punto de Venta", body: "Necesitas productos disponibles y un emisor habilitado para facturar.", steps: ["Agrega los productos y revisa las cantidades y el total.", "Confirma el cliente y la forma de pago antes de registrar la venta.", "Revisa el resultado y el historial de ventas. Consulta el kardex si necesitas comprobar el efecto sobre el stock."] },
      { id: "turno-caja", title: "Abrir y cerrar la caja", body: "La caja suma las ventas en efectivo de tu turno y te dice cuánto dinero debería haber. Puedes vender sin abrirla, pero esas ventas no se suman.", steps: ["En Punto de Venta pulsa Caja y escribe el efectivo con el que empiezas.", "Registra como ingreso o retiro el dinero que entre o salga sin ser una venta.", "Al terminar, cuenta el efectivo y pulsa Cerrar caja para ver si sobra o falta."] },
      { id: "facturar-pedido", title: "Facturar un pedido de comercio", body: "En eCommerce consulta el catálogo y abre el flujo de facturación. Verifica los datos del receptor y del pedido antes de emitir. Tras comprobar la autorización, utiliza las opciones disponibles para descargar o enviar el RIDE." },
    ],
  },
  {
    slug: "gastos", group: finance, title: "Gastos del negocio",
    summary: "Registra arriendo, servicios, sueldos y otros gastos para conocer tu ganancia.",
    keywords: "foto factura gasto egreso arriendo luz agua sueldo combustible ganancia neta caja chica",
    links: [{ href: "/gastos", label: "Abrir Gastos", module: "cuentas-por-pagar", roles: admins }],
    sections: [
      { id: "registrar-gasto", title: "Registrar un gasto", body: "La mercadería para vender se registra en Inventario, no aquí. Una factura puede ser inventario o gasto, no ambos.", steps: ["Pulsa Registrar gasto. Si tienes la factura en el sistema, elígela para llenar los datos. Si no, usa una foto y revisa lo leído.", "Escribe en qué se gastó, elige la categoría y cómo se pagó.", "Revisa el IVA y pulsa Guardar gasto. Si pagaste con efectivo de tu caja, se descuenta del turno abierto."] },
      { id: "anular-gasto", title: "Anular un gasto", body: "Pulsa Anular junto al gasto. Si salió de una caja que ya se cerró no se puede anular: registra la devolución como un ingreso en tu caja." },
    ],
  },
  {
    slug: "cuentas-por-cobrar-y-pagar", group: finance, title: "Cuentas por cobrar y por pagar",
    summary: "Controla vencimientos, saldos, cobros y pagos a proveedores.",
    keywords: "link de cobro PayPhone tarjeta cartera CxC CxP aging morosidad abono vencido deuda saldo historial forma pago",
    links: [
      { href: "/cuentas-por-cobrar", label: "Abrir Cuentas por Cobrar", module: "cuentas-por-cobrar", roles: admins },
      { href: "/cuentas-por-pagar", label: "Abrir Cuentas por Pagar", module: "cuentas-por-pagar", roles: admins },
    ],
    sections: [
      { id: "vencimientos", title: "Consultar saldos y vencimientos", body: "Usa Cuentas por Cobrar para saldos de clientes y Cuentas por Pagar para saldos de proveedores. Consulta los vencimientos por cuenta y el resumen por antigüedad. Una factura a crédito puede originar una cuenta por cobrar desde el flujo de emisión." },
      { id: "registrar-abono", title: "Registrar un cobro, pago o abono", body: "Localiza primero la cuenta y verifica el tercero y el saldo. El registro actualiza el saldo de la cuenta seleccionada.", steps: ["Abre la cuenta correspondiente y elige la acción para registrar el cobro o pago.", "Ingresa importe, fecha, método y referencia cuando corresponda.", "Verifica el nuevo saldo y el historial antes de registrar otro movimiento."] },
      { id: "link-cobro", title: "Cobrar con un link", body: "Tu cliente paga con tarjeta y el dinero entra a la cuenta de PayPhone de tu empresa. Un administrador la conecta la primera vez.", steps: ["En Cuentas por Cobrar pulsa el icono de link junto a la cuenta.", "Revisa el monto y la vigencia y pulsa Crear link.", "Cópialo o envíalo por WhatsApp. Al pagarse, el cobro se registra solo.", "Si un pago queda por verificar, pulsa Verificar en PayPhone antes de pedir otro."] },
    ],
  },
  {
    slug: "contabilidad", group: finance, title: "Contabilidad",
    summary: "Trabaja con el plan de cuentas, el diario y el balance de comprobación.",
    keywords: "asiento contable diario balance debe haber mayor impuestos posiciones fiscales catálogo",
    links: [
      { href: "/contabilidad", label: "Abrir Contabilidad", module: "contabilidad" },
      { href: "/contabilidad/diario", label: "Abrir Diario", module: "contabilidad", roles: admins },
      { href: "/contabilidad/balance", label: "Abrir Balance", module: "contabilidad", roles: admins },
    ],
    sections: [
      { id: "plan-cuentas", title: "Preparar el plan de cuentas e impuestos", body: "Usa Plan de Cuentas para consultar o crear las cuentas que alimentan el diario. Revisa también Impuestos, Posiciones Fiscales y los catálogos disponibles según tu acceso. Comprueba los códigos y las cuentas asociadas antes de contabilizar." },
      { id: "diario-y-balance", title: "Consultar asientos y comprobar el balance", body: "Los asientos pueden registrarse en el diario o generarse a partir de comprobantes mediante el flujo disponible.", steps: ["Abre Diario y revisa el período, las cuentas y los importes en debe y haber.", "Antes de generar un asiento, verifica el comprobante de origen y si ya existe un asiento asociado.", "En Balance, selecciona el mismo período para contrastar los movimientos y saldos."] },
    ],
  },
  {
    slug: "control-tributario", group: finance, title: "Control tributario",
    summary: "Revisa obligaciones y concilia la información fiscal del período.",
    keywords: "IVA IR renta impuesto obligaciones resumen conciliación recalcular mensual documentos planillas",
    links: [{ href: "/control-tributario", label: "Abrir Control Tributario", module: "control-tributario", roles: admins }],
    sections: [
      { id: "conciliar-periodo", title: "Conciliar el período mensual", body: "La revisión parte de los comprobantes disponibles en la empresa. Si el resumen no coincide con los documentos, verifica fechas, categorías y sincronización antes de recalcular.", steps: ["Selecciona la empresa y abre el período mensual.", "Contrasta comprobantes y totales en las vistas disponibles.", "Ejecuta la conciliación o recálculo cuando corresponda y vuelve a revisar el resultado."] },
      { id: "obligaciones-y-renta", title: "Consultar obligaciones y resumen de renta", body: "Abre Obligaciones para revisar los registros del contribuyente. Usa Resumen IR para consultar la información anual y verifica que la empresa y el ejercicio sean correctos. La presentación se gestiona en Declaraciones." },
    ],
  },
  {
    slug: "declaraciones-y-ats", group: finance, title: "Declaraciones y ATS",
    summary: "Prepara formularios 103 y 104, valida el ATS y revisa la presentación al SRI.",
    keywords: "formulario F103 F104 103 104 anexo transaccional simplificado ATS XML OTP borrador asistido",
    links: [
      { href: "/declaraciones/reportes", label: "Abrir reportes fiscales", module: "declaraciones", roles: admins },
      { href: "/declaraciones/ats", label: "Abrir ATS", module: "declaraciones", roles: admins },
      { href: "/declaraciones/presentar", label: "Abrir Presentar al SRI", module: "declaraciones", roles: admins },
    ],
    sections: [
      { id: "formularios-103-104", title: "Generar y revisar formularios 103 y 104", body: "Prepara el reporte a partir del período y los comprobantes revisados. La generación crea un reporte que puedes inspeccionar antes de la presentación.", steps: ["Abre Declaraciones y entra a Formularios 103/104.", "Elige tipo y período en Nuevo Reporte.", "Revisa el detalle del reporte y resuelve diferencias antes de continuar."] },
      { id: "generar-ats", title: "Validar y descargar el ATS", body: "El Anexo Transaccional Simplificado se prepara para un período. Revisa los datos observados en la validación antes de descargar el XML.", steps: ["Abre ATS y selecciona el período del nuevo anexo.", "Valida y corrige las observaciones en los registros de origen cuando corresponda.", "Guarda el ATS y descarga el XML desde el registro generado."] },
      { id: "presentar-sri", title: "Verificar si una declaración fue presentada", body: "En Presentar al SRI, revisa empresa, formulario y período. El modo asistido guarda un borrador identificado como ASISTIDO. Para enviar al portal se requiere completar el flujo de verificación correspondiente, incluido el OTP cuando lo solicita. Confirma el estado y el comprobante de recepción antes de dar el trámite por presentado." },
    ],
  },
  {
    slug: "nomina-e-iess", group: finance, title: "Nómina e IESS",
    summary: "Mantén la ficha del empleado, genera roles y consulta IESS y Formulario 107.",
    keywords: "empleados trabajador roles pago sueldo planilla IESS formulario 107 F107",
    links: [
      { href: "/nomina/empleados", label: "Abrir Empleados", module: "nomina", roles: admins },
      { href: "/nomina/roles", label: "Abrir Roles de pago", module: "nomina", roles: admins },
      { href: "/nomina/formulario-107", label: "Abrir Formulario 107", module: "nomina", roles: admins },
      { href: "/control-tributario/planillas-iess", label: "Abrir Planillas IESS", module: "control-tributario", roles: admins },
    ],
    sections: [
      { id: "empleados-y-roles", title: "Registrar empleados y generar roles", body: "Los roles y formularios usan la ficha del empleado de la empresa activa.", steps: ["En Empleados, crea o actualiza la ficha y verifica que corresponda al período trabajado.", "En Roles de pago, elige empleado y período e ingresa los datos que solicite el formulario.", "Revisa los importes y el resultado generado. Si hay diferencias, contrasta la ficha y los conceptos del período."] },
      { id: "planillas-y-formulario-107", title: "Consultar planillas IESS y Formulario 107", body: "Consulta las planillas desde Control Tributario → Planillas IESS. Para Formulario 107, abre Nómina → Formulario 107, selecciona el empleado y ejercicio y verifica los datos antes de descargar el documento." },
    ],
  },
  {
    slug: "auditoria-y-notificaciones", group: team, title: "Auditoría y notificaciones",
    summary: "Revisa hallazgos por nivel de riesgo y configura los avisos.",
    keywords: "auditoría IA alerta hallazgo riesgos aviso email notificación recordatorio",
    links: [
      { href: "/auditoria", label: "Abrir Auditoría IA", module: "auditoria-ia", roles: admins },
      { href: "/notificaciones", label: "Abrir Notificaciones", module: "notificaciones" },
      { href: "/configuracion?tab=notificaciones", label: "Configurar avisos", module: "configuracion" },
    ],
    sections: [
      { id: "auditoria", title: "Ejecutar y revisar una auditoría", body: "Selecciona el período y ejecuta el análisis si el módulo está disponible. Prioriza los hallazgos según su nivel de riesgo y contrasta cada observación con los documentos del módulo correspondiente." },
      { id: "avisos", title: "Consultar avisos y elegir canales", body: "Abre Notificaciones para revisar avisos y marcar los atendidos como leídos. En Configuración, revisa las preferencias disponibles. La entrega por correo o WhatsApp depende de que el canal esté configurado y operativo." },
    ],
  },
  {
    slug: "integraciones", group: team, title: "Conector SRI, móvil y WhatsApp",
    summary: "Identifica qué integración usar y cómo comprobar su conexión.",
    keywords: "conector windows conector local offline QR app móvil bridge WhatsApp sincronización",
    links: [
      { href: "/configuracion?tab=integraciones", label: "Abrir Móvil & WhatsApp", module: "configuracion" },
      { href: "/documentos", label: "Ver trabajos en Documentos", module: "documentos" },
    ],
    sections: [
      { id: "conector-sri", title: "Preparar y comprobar el conector SRI local", body: "Si tu flujo de sincronización usa el conector local para Windows, descarga el paquete desde los controles del sistema y sigue el proceso de vinculación para la empresa activa. Mantén el conector abierto durante el trabajo. Si está fuera de línea, comprueba que siga ejecutándose y revisa el estado del trabajo desde Documentos." },
      { id: "movil", title: "Vincular el acceso móvil", body: "En Móvil & WhatsApp, genera el código QR de acceso móvil cuando la opción esté disponible y escanéalo desde el dispositivo. El código es de un solo uso. Si expiró o ya se usó, genera uno nuevo desde la sesión de escritorio." },
      { id: "whatsapp", title: "Conectar y verificar WhatsApp", body: "Abre Móvil & WhatsApp y sigue la instrucción de conexión. Confirma el estado del servicio antes de esperar avisos por ese canal. Si la integración no está disponible, consulta con el administrador de la cuenta." },
    ],
  },
  {
    slug: "asistente-operativo", group: team, title: "Asistente operativo",
    summary: "Consulta la empresa activa y revisa propuestas de cambios antes de confirmarlas.",
    keywords: "chat acciones IA inteligencia proveedor gemini claude propuesta confirmación consultar operar",
    links: [
      { href: "/asistente", label: "Abrir Asistente IA", module: "chat" },
      { href: "/configuracion?tab=ia", label: "Abrir Inteligencia IA", module: "configuracion" },
    ],
    sections: [
      { id: "consultas-y-acciones", title: "Consultar o preparar una acción", body: "El asistente operativo y su panel Acciones muestran capacidades según empresa, rol y plan. Puedes consultar disponibilidad desde el panel Acciones aunque el proveedor de IA esté indisponible.", steps: ["Confirma la empresa activa y abre Asistente IA.", "Haz una consulta o selecciona una operación en Acciones.", "Si se prepara una propuesta, revisa los datos, el efecto y la empresa antes de confirmar. Los cambios pueden requerir confirmaciones separadas y las propuestas vencen."] },
      { id: "proveedor", title: "Revisar la configuración de IA", body: "En Configuración → Inteligencia IA, revisa el proveedor que usa el asistente operativo cuando tengas acceso. Introduce las claves solo en los campos de configuración. Para instrucciones del sistema, usa el chat de la documentación, que responde a partir de las guías." },
    ],
  },
  {
    slug: "administracion", group: team, title: "Administración de EXA-ATI",
    summary: "Gestiona acceso al equipo, empresas y catálogos operativos desde Administración.",
    keywords: "superadmin administrador permisos RBAC roles usuarios empresa planes suscripción pago emails plantillas diseño RIDE auditoría",
    links: [
      { href: "/administracion", label: "Abrir Administración", module: "admin", roles: admins },
      { href: "/administracion/usuarios", label: "Abrir Usuarios", module: "admin", roles: admins },
      { href: "/administracion/roles", label: "Abrir Roles", module: "admin.roles", roles: admins },
      { href: "/administracion/empresas", label: "Abrir Empresas", module: "admin.empresas", roles: admins },
      { href: "/administracion/planes", label: "Abrir Planes", module: "admin.planes", roles: superadmins },
    ],
    sections: [
      { id: "usuarios-y-roles", title: "Administrar usuarios y permisos", body: "Usa Usuarios para revisar las cuentas que administra tu rol y Roles para consultar o editar permisos de los módulos autorizados. Comprueba que el usuario pertenezca a la empresa y que su plan incluya los módulos asignados." },
      { id: "empresas-y-planes", title: "Revisar empresas y planes", body: "En Empresas, abre la ficha correspondiente y revisa sus datos y plan. En Planes, los usuarios autorizados administran el catálogo, su cupo y sus módulos. Distingue los cambios al catálogo de la suscripción de una empresa concreta." },
      { id: "metodos-email-ride", title: "Gestionar métodos de pago, emails y diseños RIDE", body: "Administración reúne catálogos de métodos de pago, plantillas de email y diseños RIDE. Abre el catálogo correspondiente, comprueba el alcance del registro y revisa su vista previa cuando esté disponible. La auditoría administrativa permite consultar acciones registradas para el acceso autorizado." },
    ],
  },
];

export function findGuide(slug: string) {
  return guides.find((guide) => guide.slug === slug);
}

export function guideHref(slug: string, section?: string) {
  return `${documentationPath}/${slug}${section ? `#${section}` : ""}`;
}

export type GuideDestination = Guide["links"][number];
