# Conector local SRI

El conector ejecuta Playwright en la computadora del cliente. Así, las consultas al portal SRI salen por la conexión a Internet de esa computadora. EXA-ATI conserva la cola de trabajos y los XML sincronizados. El conector solo abre conexiones HTTPS salientes al dominio de EXA-ATI; no necesita acceso a la base de datos ni abrir puertos en el router del cliente.

## Alcance

El filtro de **Documentos** encola descargas de recibidos, emitidos, ambos o retenciones. Cuando la empresa ya registró el conector (login ATI desde el instalador o panel), el servidor deja el trabajo en `PENDING`; el conector lo reclama, usa la clave SRI del emisor, consulta el portal y envía cada XML al servidor. El servidor valida que la clave de acceso y el RUC correspondan al trabajo y guarda el XML en el tenant. El listado existente se actualiza cuando el trabajo termina.

La integración se activa **por empresa (tenant)** al autorizar el equipo. No hace falta una clave manual del administrador: el cliente ingresa su **correo o RUC + contraseña de EXA-ATI** y el servidor emite la key automáticamente. No cubre todavía declaraciones, obligaciones ni ATS. Los PDF/RIDE que el scraper produzca quedan en la computadora local; la sincronización actual sube XML.

## Preparación

1. Aplicar la migración `prisma/migrations/019_sri_connector_key.sql` (o la variante MySQL) en el servidor.
2. Instalar Node.js 20.9 o superior y Chrome en la computadora del cliente. Desde el encabezado de EXA-ATI, pulsar **Conector SRI** para descargar `conector-sri-windows.zip`. Extraer todo el ZIP en una carpeta local.
3. Abrir `scripts\connector\distribution\Instalar-Conector.cmd`, dejar `https://ati.exacontable.com` y escribir correo/RUC y contraseña de EXA-ATI. El instalador llama a `/api/sri/local-connector/register`, guarda la key cifrada para esa cuenta de Windows y ejecuta `npm ci`. No necesita `DATABASE_URL`.
4. Abrir `scripts\connector\distribution\Iniciar-Conector.cmd` con la misma cuenta de Windows. El navegador se abre visible por defecto. Si Chrome no se detecta, establecer `PLAYWRIGHT_CHROME_PATH` con la ruta local de `chrome.exe` antes de iniciar.
5. Abrir **Documentos**, elegir el RUC y el filtro de fecha, y observar el estado del trabajo. El mensaje final debe indicar cuántos XML se sincronizaron. Confirmar que los documentos aparecen en el listado y que se puede abrir el XML.

Para ejecución continua en Windows, registrar el comando como tarea de inicio de sesión o servicio con una cuenta dedicada. Esa cuenta debe poder abrir Chrome, escribir en `downloads/` y acceder tanto al SRI como a EXA-ATI. Mantener el equipo encendido mientras se procesan trabajos.

## Operación y seguridad

- El registro valida la cuenta EXA-ATI y asocia la key al **tenant** del usuario. Varios RUC de la misma empresa usan la misma autorización; el RUC concreto lo elige el usuario al filtrar Documentos.
- Cada registro **rota** la key anterior de esa empresa. La API del conector exige `x-sri-connector-key` (no la contraseña del usuario en cada poll).
- El cliente exige HTTPS, salvo `localhost` para pruebas. La contraseña SRI solo se entrega al conector cuando este reclama un trabajo del tenant autorizado.
- Opcional de operaciones: `SRI_LOCAL_CONNECTOR_KEYS` sigue funcionando como respaldo manual (`tenant-uuid=clave`), sin sustituir el registro por login.
- Si el usuario cancela el trabajo, el conector cierra el navegador en la siguiente comprobación de estado. Si el equipo se apaga mientras procesa, el trabajo puede quedar en `PROCESSING`; un operador debe cancelarlo y repetir el filtro. No hay recuperación automática de trabajos abandonados en esta versión.
- La salida local de `downloads/` contiene XML y otros archivos tributarios. Proteger esa carpeta y limpiar las descargas según la política de la empresa.
- El ZIP se sirve por una ruta que exige sesión de usuario y se genera a partir de archivos explícitos; no contiene credenciales ni archivos `.env`. Para actualizarlo tras cambios en el conector, ejecutar `npm run connector:package` y comprobar `npm run connector:package:check`.
- La activación en producción requiere seguir íntegramente `docs/DESPLIEGUE_PRODUCCION.md`. Implementar el conector en el repositorio no publica ni activa cambios en Plesk.
