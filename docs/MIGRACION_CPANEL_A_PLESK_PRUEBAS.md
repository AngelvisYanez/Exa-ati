# Migración de EXA-ATI de cPanel a Plesk de pruebas

## Actualización del 29 de octubre de 2026

El usuario confirmó migrar `ati.exacontable.com` como servicio real, usando una rama Neon nueva, y publicar únicamente `main` más ajustes de despliegue. El helper de la regla de `exa-tareas-app` da acceso root al Plesk. Gestion sigue separado en el puerto 3010; EXA-ATI utilizará 3101.

Se publicaron los commits de infraestructura `b40abf1cbd0e1b2bdcdf80f74c90e4de4b8109e7` y `682a4eae6af62842a37454b434dfde50cd9edff8`, desde una copia limpia en `tmp/plesk-release-20261029`, sin incluir cambios locales de funcionalidades. Se prepararon copias independientes bajo `/opt/exa-ati/releases/`. La carpeta antigua `/opt/exa-ati-test` conserva los ajustes de preparación; no sobrescribirla ni hacer reset. El paquete local de código descrito más abajo es una captura anterior con cambios sin confirmar y no se utilizará para el despliegue definitivo.

Neon ya está autenticado. El endpoint de cPanel corresponde a la rama `main`, ID `br-delicate-bar-ai7yqf6y`, del proyecto `super-silence-54251296`. Se creó `plesk-staging-20261029`, ID `br-silent-bird-aisa2j7k`, desde ese origen; una consulta de lectura confirmó 61 tablas públicas. El endpoint de pruebas es distinto del origen. La cuenta exige conservar su política predeterminada de suspensión.

Plesk tiene aproximadamente 1,6 GiB de RAM disponible, por lo que la compilación se trasladó a GitHub Actions. La primera ejecución falló por el límite de 2 GiB del builder. El segundo commit amplía solo el builder de GitHub a 6 GiB; ejecución: https://github.com/AngelvisYanez/Exa-ati/actions/runs/40889072895. Esa compilación superó la falta de memoria, pero falló por la incidencia intermitente de URLs de Google Fonts sin extensión en Next.js (https://github.com/vercel/next.js/issues/99114). Se lanzó un reintento del mismo commit, sin cambiar las fuentes de la aplicación. No se compiló ni arrancó EXA-ATI en el Plesk compartido.

Pendientes: autorización específica para transferir claves de cifrado y credenciales de la rama de pruebas al archivo privado del Plesk; autorización para crear la suscripción `ati.exacontable.com` y la cuenta técnica `exaati`, que Plesk exige incluso sin SSH; acceso a DNS o coordinación del ajuste manual del TTL y del registro A. La revisión automática rechazó las dos operaciones sensibles y no se ejecutaron. La creación de dominio intentada sin contraseña falló sin dejar cuenta ni suscripción parcial.

La zona autoritativa está en `dns1/2.namecheaphosting.com`. La herramienta UAPI dentro del SSH enjaulado de cPanel no funciona. No hay navegador conectado. El dominio continúa apuntando a `66.29.132.199`. Se verificó HTTP 200 para un archivo temporal en `/.well-known/acme-challenge/`, demostrando que cPanel puede servir una validación HTTP de certificado; el archivo de prueba se retiró. No se modificó DNS ni se transfirieron secretos.

El procedimiento vigente publicado es `docs/PLESK_MIGRATION.md` dentro del commit desplegable. El resto de este documento conserva el inventario y la preparación anteriores.

El reintento de `682a4ea` compiló la imagen, pero la prueba real de Chrome detectó permisos incorrectos en sus directorios de configuración. Se publicó `894971cf5204ed72cdc48b82011791ee6d5d032d`: Chrome usa directorios escribibles en `/app/tmp`, se restaura la propiedad del directorio de trabajo para el usuario de aplicación y los contenedores tienen un límite de 1 GiB sin swap adicional. La nueva compilación y prueba de navegador con ese mismo límite se ejecutan en https://github.com/AngelvisYanez/Exa-ati/actions/runs/40891920022. No se modificaron las funcionalidades ni las fuentes de la aplicación.

La imagen de `894971c` compiló y pasó la prueba real de Chrome y de escritura en los directorios de datos como usuario sin privilegios, con límite de 1 GiB. La copia `/opt/exa-ati/releases/894971cf5204ed72cdc48b82011791ee6d5d032d` está limpia y ambos Compose se validaron con Docker en Plesk usando únicamente ejemplos sin secretos. La exportación/importación de la imagen se verificará aparte antes de arrancar.

GitHub Actions terminó con éxito y publicó el artefacto `12904214317`, de 1.996.450.979 bytes, con SHA-256 `1c5d15cbb857d257e4eba20cc65b860853cc4d323c6663051cb14e30d97eb9b4`. Se inició su descarga e importación en segundo plano en Plesk mediante un enlace temporal; el token de GitHub permanece local. El script verifica ese hash, el checksum de la imagen y la etiqueta de commit, y elimina el enlace al finalizar. Estado y log en `/opt/exa-ati/artifacts/894971cf5204ed72cdc48b82011791ee6d5d032d/import.exit` e `import.log`. No reiniciar la importación sin consultar antes ese estado. La operación no arranca contenedores.

Importación terminada y verificada: `import.exit` contiene `0`, ambos hashes coinciden y Docker cargó `exa-ati:894971cf5204ed72cdc48b82011791ee6d5d032d` con la etiqueta de ese mismo commit. La arquitectura `amd64` coincide con `x86_64` del servidor. Se comprobó la eliminación del enlace temporal y que el login local de Gestion responde. EXA-ATI no está arrancado, no se transfirieron sus secretos y DNS sigue pendiente. Se solicitó autorización consolidada para copiar las claves de cifrado y credenciales de la rama al `.env.plesk-test` privado de esta versión `894971c` y para crear la suscripción y cuenta técnica `exaati` exigidas por Plesk.

### Avance tras autorización expresa del usuario

El usuario autorizó ambas operaciones con «si+». Se creó la suscripción `ati.exacontable.com` y la cuenta `exaati` con shell `/bin/false`, PHP, correo y DNS local desactivados. Se transfirió el entorno privado autorizado, permisos `600`, sin imprimir ni guardar secretos en Git. Su SHA-256 es `0df6148412b3a0b68e02f9c0a3df71dc80549045e4fd4a37aada6e1cca3d7fc2`; validación de aislamiento correcta.

Se arrancó `exa-ati-test-app` en `127.0.0.1:3101`, con estado healthy y base de datos ok; `/login` responde correctamente y Gestion sigue disponible. Se configuró exclusivamente su vhost Nginx como proxy a 3101 y `nginx -t` pasó. La copia de 25 XML y 13 PDF fue rechazada por revisión automática por requerir consentimiento específico para esos datos tributarios y destino; no se ejecutó y se solicitó esa autorización.

Para HTTPS se generaron clave privada y CSR en `/opt/exa-ati/private/tls` de Plesk. Solo se envió el CSR público a cPanel. Su cuenta ACME existente emitió un certificado válido hasta el 27 de enero de 2027, conservado aparte del certificado actual de cPanel. Se está transfiriendo únicamente el certificado público y su cadena a Plesk. DNS y corte de producción continúan pendientes; la rama de pruebas sigue usando los WSDL de pruebas.

Certificado instalado en Plesk como `exa-ati-2026` y asignado a la suscripción. La clave permaneció en Plesk; se verificó coincidencia de claves públicas. La prueba externa `curl --resolve ati.exacontable.com:443:199.89.55.69` pasó sin desactivar TLS: `/api/health` healthy con database ok, `/iniciar-sesion` HTTP 200 y tres chunks HTTP 200 con application/javascript. `/login` redirige 307 a la ruta real `/iniciar-sesion`; no confundir esa redirección con una sesión autenticada. Gestion responde HTTP 200. Queda pendiente comprobar funcionalidades con una cuenta legítima.

Pendientes actuales: consentimiento específico de copia de los 25 XML y 13 PDF al volumen del contenedor de pruebas; acceso DNS o confirmación manual del TTL 300 conservando aún 66.29.132.199. No congelar cPanel ni cambiar la IP hasta completar los datos y validaciones. Tras el corte debe habilitarse la renovación gestionada por Let's Encrypt en Plesk: este certificado inicial se emitió mediante el cliente de cPanel para preparar HTTPS antes de mover DNS. El entorno actual sigue siendo staging; antes del servicio real se requiere captura final, nueva rama de producción y configuración real de SRI e integraciones según el procedimiento publicado.

### Estado tras autorización de archivos y copia verificada

El usuario autorizó expresamente los 25 XML y 13 PDF con «si». Se transfirieron mediante un paquete AES-256-CBC con PBKDF2 y clave aleatoria temporal. El primer intento falló por permisos 700 de los directorios públicos ACME creados por el transporte; se comprobó que no había importación parcial, se corrigieron solo esos directorios a 755 y el reintento terminó correctamente.

Origen y destino tienen 38 archivos. El SHA-256 del conjunto ordenado de sus hashes coincide: `0f53a865f1303269045899da507ea2124a1bd8384845b2de907b14ef422673ee`. Se confirmó la eliminación de clave y paquetes temporales en ambos servidores. La comprobación HTTPS contra Plesk sigue healthy con database ok; cPanel y Gestion responden HTTP 200. Todas las autorizaciones específicas solicitadas hasta este punto están concedidas y ejecutadas.

Bloqueo actual: DNS autoritativo `dns1.namecheaphosting.com` devuelve A `66.29.132.199`, TTL `14400`. Falta acceso DNS operativo o que el usuario reduzca manualmente el TTL a 300 manteniendo esa IP y comunique cuándo se guardó. Esperar el TTL anterior antes del corte. No cambiar todavía a `199.89.55.69`: antes se requieren pruebas autenticadas con una cuenta legítima, mantenimiento del origen, captura final de archivos y nueva rama Neon de producción, promover configuración real e integraciones y comprobar la instancia definitiva. Gestion continúa separado.

## Inventario y preparación anteriores

Estado: preparación local; todavía no se ha instalado EXA-ATI en Plesk. La instancia actual `ati.exacontable.com` resuelve a `66.29.132.199` (cPanel); `gestion.exacontable.com` resuelve a `199.89.55.69` (servidor Plesk). No se ha cambiado DNS ni tocado el servicio de Gestion. El acceso SSH disponible para Plesk no autentica como `root` y el CLI de Neon solicita iniciar sesión; se requiere acceso a ambos antes de instalar el entorno aislado.

Inventario de origen comprobado por SSH: `ati.exacontable.com/api/health` respondió 200; las cuatro rutas de XML, certificados, PDF y plantillas son subdirectorios de `./downloads`; `downloads` contiene 38 archivos y ocupa aproximadamente 636 KB. El cPanel usa Neon y no configura `WHATSAPP_API_URL`. Su crontab no apunta a EXA-ATI. El build local de Next.js terminó correctamente con una advertencia de importación de `@sparticuz/chromium/package.json`.

Los 38 archivos se copiaron a `tmp/plesk-migration/downloads` (482.741 bytes útiles); la comparación de hashes SHA-256 de origen y copia coincide, verificada de nuevo el 26 de octubre de 2026. La carpeta está ignorada por Git. Antes de un corte definitivo habrá que repetir la copia para incluir los archivos creados desde esta captura.

El código actual se empaquetó en `tmp/plesk-migration/exa-ati-code.tar.gz` (3.842.403 bytes, SHA-256 `5be77f5f11ca6cb93e83acd3e68896fe1bdb14e076d1e5dc5599c14bb5c62ce0`). El paquete incluye la configuración de pruebas y excluye `.env`, sesiones y descargas. Debe extraerse en un directorio nuevo del Plesk, nunca sobre el árbol de Gestion.

Las descargas copiadas se empaquetaron aparte en `tmp/plesk-migration/exa-ati-downloads.tar.gz` (229.438 bytes, SHA-256 `1dc010f2df6f9f5faef9bb5446e80a60222d05fa48b15a526ff0d05992ad11ff`). Contiene 25 XML y 13 PDF, con rutas relativas dentro de `downloads`; no contiene certificados ni sesiones. Ambos paquetes deben verificarse con `sha256sum` tras transferirlos al servidor.

El paquete de código procede del árbol local, que tiene cambios aún sin confirmar; no es una copia byte a byte del código desplegado en cPanel. El manifiesto `package.json` de cPanel y el local usan las mismas dependencias, pero difieren en dos scripts. Validar las funciones afectadas en Plesk antes de considerar un corte definitivo.

## Diseño del entorno de pruebas

- EXA-ATI corre en un contenedor propio con puerto `127.0.0.1:3101` del host. Plesk termina HTTPS y hace proxy a ese puerto.
- El stack se llama `exa-ati-test`; sus volúmenes de descargas, perfil de navegador, temporales de scraping y logs son propios. No publica PostgreSQL ni usa puertos 80/443.
- La aplicación usa una rama aislada de Neon. El servidor cPanel sigue usando su base y dominio actuales mientras se prueba la nueva instancia.
- El proceso web no ejecuta migraciones ni seeds al arrancar. Las migraciones se revisan y ejecutan aparte, con URL directa de la rama de pruebas.

## Preparación de datos y secretos

1. Identificar en Neon la rama usada por cPanel mediante el host de `DATABASE_URL`. Crear una rama de pruebas desde esa rama. La copia de Neon incluye el esquema y los datos; si contienen datos reales, limitar el acceso y anonimizar los necesarios para pruebas.
2. Obtener `DATABASE_URL` con el host `-pooler` de la nueva rama y `DIRECT_DATABASE_URL` sin `-pooler`. Comprobar que ambos hosts corresponden a la rama de pruebas, nunca a la rama de cPanel. El script compara ambas URLs con `EXA_ATI_SOURCE_DB_HOST` y rechaza el host de origen o dos ramas distintas.
3. Si se clonan datos cifrados que se deban leer en pruebas, conservar `ENCRYPTION_KEY` y `ENCRYPTION_SALT` originales dentro del archivo privado del servidor. Usar secretos propios para JWT y cron; las sesiones existentes no tienen que migrarse.
4. El `.env.plesk-test` real debe residir solo en el servidor y tener permisos `600`. Partir de `.env.plesk-test.example`, completar el dominio elegido y las URLs/secretos. El cPanel tiene `SCRAPELESS_API_KEY` y proxy configurados; trasladarlos solo si se va a probar scraping, sin exponer su valor. Mantener PayPhone, SMTP y WhatsApp sin configurar hasta probar sus callbacks y destinatarios en el dominio de pruebas. Fijar ambos WSDL de emisión al host de pruebas `celcer.sri.gob.ec`; `SRI_AMBIENTE=1` por sí solo no controla las llamadas SOAP de esta aplicación. El script de despliegue verifica los WSDL y rechaza `SRI_PROXY_HOST`.
5. Copiar los archivos necesarios de `downloads` (XML/RIDE) desde cPanel al volumen de pruebas, preservando estructura y permisos. La base de Neon no incluye estos archivos. No copiar los perfiles de navegador ni las sesiones WhatsApp de producción a pruebas.

## Preparación del Plesk compartido

1. Crear un subdominio exclusivo de pruebas dentro de Plesk. No modificar el vhost de `gestion.exacontable.com`.
   Verificar en Plesk el directorio raíz real de ese subdominio antes de configurar el proxy, como indica `Despliegue .md`; no asumir que coincide con `httpdocs` de Gestion.
2. Verificar que `3101` está libre en el host. Si no lo está, asignar otro puerto local en `EXA_ATI_TEST_PORT`.
3. Crear un directorio nuevo para este repositorio, fuera del árbol de Gestion. Llevar el código revisado, incluido `compose.plesk-test.yaml` y `scripts/deploy/plesk-test.sh`. No subir `.env` local, `.wwebjs_auth`, `browser_session`, logs ni archivos temporales del equipo.
4. Instalar el certificado HTTPS del subdominio desde Plesk. Configurar un proxy inverso de ese subdominio a `http://127.0.0.1:3101` con `Host`, `X-Forwarded-For`, `X-Forwarded-Proto`, upgrade de WebSocket y timeout de 300 s. Aplicar el ajuste al vhost elegido, no a un dominio detectado automáticamente.

## Despliegue y comprobación

Con el código y el archivo privado ya en el servidor:

```sh
chmod 600 .env.plesk-test
sh scripts/deploy/plesk-test.sh
docker compose --env-file .env.plesk-test -f compose.plesk-test.yaml ps
curl --fail http://127.0.0.1:3101/api/health
```

Con el contenedor de pruebas ya levantado y `exa-ati-downloads.tar.gz` verificado en el servidor, importar sus archivos al volumen exclusivo de EXA-ATI:

```sh
docker compose --env-file .env.plesk-test -f compose.plesk-test.yaml exec -T -u 0 app sh -c 'tar -xz -C /app/downloads && chown -R 1001:1001 /app/downloads' < exa-ati-downloads.tar.gz
docker compose --env-file .env.plesk-test -f compose.plesk-test.yaml exec -T app find /app/downloads -type f | wc -l
```

El resultado esperado de la segunda orden es `38`. Ejecutar estas órdenes únicamente dentro del directorio nuevo de EXA-ATI, con el archivo de descargas en ese directorio.

El script valida configuración, construye el contenedor y espera a que `/api/health` confirme conectividad con la base. No crea tablas ni importa datos. Antes de abrir acceso a usuarios, verificar la página pública, inicio de sesión, aislamiento de tenant, descarga de un XML y un RIDE existente, escritura de archivos, y jobs de scraping en ambiente SRI de pruebas. Validar que los enlaces de la app muestran el dominio de pruebas.

Si se requieren migraciones SQL, ejecutarlas sobre una rama de pruebas con respaldo y `DIRECT_DATABASE_URL`. Comparar el esquema actual antes de usar `scripts/admin/apply-all-migrations.mjs`; ese script reejecuta SQL idempotente y registra advertencias, por lo que no es un migrador transaccional con historial. No usar `prisma db push --accept-data-loss` para la migración.

## Paso posterior

Una vez validada la instancia de pruebas, decidir si se migra el dominio `ati.exacontable.com` o si se mantiene un subdominio permanente. Ese cambio exige plan de corte: respaldo, congelar escrituras, copiar archivos recientes, verificar callbacks de PayPhone/cron, cambiar DNS y comprobar HTTPS y salud pública. Mantener cPanel disponible para reversión hasta cerrar la comprobación.

## Scripts anteriores

`scripts/deploy/deploy-plesk-nginx.sh` borra el directorio del stack y elige el primer dominio de `/var/www/vhosts`; no usarlo en el servidor compartido. `PLESK_DEPLOYMENT.md` apuntaba a una ruta inexistente. El entrypoint de Docker fue corregido para no mutar el esquema al iniciar.

`Despliegue .md` es una referencia general para cPanel/Plesk: se siguen sus verificaciones de SSH, directorio raíz y SSL. Sus pasos de MySQL y PHP no corresponden a EXA-ATI, que usa Neon/PostgreSQL y Next.js dentro de Docker.
