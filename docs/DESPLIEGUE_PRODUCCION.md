# Despliegue de EXA-ATI en producción sobre Plesk

Fuente única para todos los agentes. Leer completa antes de desplegar. Actualizar estas reglas no autoriza ejecutar un corte de producción. Ningún procedimiento garantiza disponibilidad sin verificar el resultado real.

## 1. Alcance y arquitectura

- Repositorios autorizados (rama main): https://gitlab.com/exacontable1/exa-ati.git (fuente de despliegue CI) y https://github.com/AngelvisYanez/Exa-ati.git.
- Dominio: ati.exacontable.com. Plesk: 199.89.55.69. Proxy: 127.0.0.1:3101.
- Releases inmutables: /opt/exa-ati/releases/<sha>.
- Arquitectura objetivo del código actual: Node.js nativo con exa-ati.service (systemd), enlace /opt/exa-ati/current, entorno /opt/exa-ati/env/active.env y datos /opt/exa-ati/shared/{downloads,browser_session,logs,tmp}.

El 30/10/2026 se observó exa-ati-test-app activo, sin servicio nativo activo. Es evidencia histórica, no el estado actual. Descubrir siempre el proceso que sirve el puerto y el dominio. Los archivos Docker y plesk.sh están eliminados en la copia actual: no ejecutar órdenes históricas que dependan de ellos. Si sigue Docker, la migración nativa exige un plan, respaldo y autorización del corte; no cambiar arquitectura como efecto secundario de actualizar una versión.

No usar httpdocs, Vercel ni procedimientos de otros proyectos. No tocar gestion.exacontable.com (3010), waha ni /opt/exa-ati-test. Prohibidas podas globales Docker, reinicios del host y cambios globales de nginx como parte de este despliegue.

## 2. Acceso y secretos

Helper: ../exa-relavera-desarrollo-api/scripts/run_plesk.ps1 -Command <orden>. Nunca imprimir su contenido. Llamadas en serie; máximo 980 caracteres por orden. El scheduler elimina comillas dobles e interpreta porcentajes y sustituciones de shell: evitar esas construcciones y dividir órdenes largas.

El helper oculta stdout cuando la orden termina bien. Solo en diagnósticos de lectura puede terminarse con exit 1 para ver la salida: ese código por sí solo no demuestra fallo remoto. En mutaciones conservar el código real y verificar después con otra llamada de lectura.

Nunca imprimir .env*, entornos completos de procesos o contenedores, URLs de conexión, tokens ni cookies. Mostrar nombres, comparaciones booleanas y metadatos no sensibles. No fabricar sesiones ni usar secretos para saltarse el login.

## 3. Preflight obligatorio

Registrar fecha, objetivo production y SHA. Ejecutar comprobaciones de lectura:

```sh
docker ps --format '{{.Names}} {{.Image}} {{.Ports}}'
systemctl is-active exa-ati
ss -ltnp | grep 3101
readlink -f /opt/exa-ati/current
readlink -f /opt/exa-ati/env/active.env
grep proxy_pass /var/www/vhosts/system/ati.exacontable.com/conf/vhost_nginx.conf
free -m
df -h /
git ls-remote https://gitlab.com/exacontable1/exa-ati.git refs/heads/main
```

Interpretar ausencia de Docker o systemd según la arquitectura descubierta. Si contradice el plan o el puerto pertenece a otro sistema, detener la activación y resolverlo. No matar procesos sin identificarlos.

Solo desplegar el SHA completo de 40 caracteres publicado en main. Preparar un clon limpio con remoto autorizado; comprobar HEAD y git status --porcelain=v1 --untracked-files=all. Si la copia local tiene cambios, usar un clon limpio: no borrar ni confirmar trabajo ajeno automáticamente. Consultar main nuevamente antes de activar; si avanzó, preparar la release correcta.

Mantener un bloqueo exclusivo durante el despliegue: una sola ejecución puede modificar EXA-ATI. Registrar ejecución, SHA y versión anterior fuera de la release. No retirar bloqueos activos sin identificar a su propietario.

## 4. Identidad de producción

Comprobar el archivo preparado y el entorno efectivo del proceso real, sin imprimir secretos:

- EXA_ATI_ENV=production, EXA_ATI_PRODUCTION_READY=true y NODE_ENV=production.
- EXA_ATI_RELEASE_SHA igual al HEAD de la release y al SHA autorizado.
- NEXT_PUBLIC_APP_URL=https://ati.exacontable.com.
- DATABASE_URL y DIRECT_DATABASE_URL válidas y de la misma rama normalizando hosts pooled/directos. Comparar contra la rama de pruebas y el origen cPanel: ambas deben ser distintas de producción. EXA_ATI_DB_ISOLATED=true por sí solo no demuestra aislamiento.
- Ambos WSDL presentes y correspondientes a endpoints oficiales del SRI de producción. Rechazar celcer.sri.gob.ec, URLs arbitrarias y placeholders. Revisar SRI_ENVIRONMENT y proxies para impedir mezcla de ambientes.
- Secretos e integraciones requeridos configurados; datos persistentes accesibles por el usuario del servicio y respaldados fuera de la release.

Reportar por separado dominio público accesible y producción verificada. DNS en Plesk o health 200 no prueban identidad del entorno. Un contenedor de pruebas o señales contradictorias impiden declarar producción. No renombrar recursos ni cambiar flags para aparentar una migración.

## 5. Primer corte desde cPanel o pruebas

Con autorización explícita del corte y evidencia persistida, realizar en orden:

1. Preparar TTL 300 y esperar la expiración del anterior; HTTPS con renovación automática comprobada.
2. Respaldar base y archivos y comprobar su recuperación. Identificar procesos y trabajos que escriben.
3. Congelar escrituras y trabajos del origen; registrar la hora.
4. Capturar archivos finales y crear una rama Neon nueva desde el origen actualizado. No promover los datos de pruebas.
5. Preparar y validar configuración e integraciones reales. Verificar aislamiento y conteos de datos sin información personal.
6. Importar y verificar archivos persistentes finales antes de admitir usuarios o trabajos que escriban en el destino.
7. Solo entonces establecer EXA_ATI_PRODUCTION_READY=true, activar y verificar. Mantener el origen en mantenimiento durante la propagación.

Si ya existe producción, conservar su base y datos. Una actualización ordinaria no copia cPanel ni crea una base vacía. Migraciones y seeds nunca se ejecutan automáticamente: requieren plan compatible, respaldo y verificación de la rama correcta.

## 6. Preparar y compilar

Clonar el repositorio autorizado en /opt/exa-ati/releases/<sha> y hacer checkout separado del SHA. Comprobar clon limpio antes de introducir artefactos y enlaces. Nunca compilar sobre la release activa.

Construir una vez por SHA con `npm ci` y `npm run build`, versión Node soportada y variables públicas correctas para producción. Next.js puede incrustarlas en el build. No promover un build con configuración pública de pruebas. No imprimir secretos en logs.

En Plesk se requieren al menos 2560 MiB disponibles al iniciar el build. El script limita cada fase de preparación y compilación a 2304 MiB de RAM mediante un scope de systemd, con swap deshabilitado para ese scope y un límite de 1792 MiB para el heap antiguo de V8. Next.js usa un solo worker para generar páginas y activa las optimizaciones de memoria de Webpack. Si falta memoria o el build alcanza su límite y falla, preparar un artefacto compatible en otro entorno y verificar procedencia, SHA y checksum.

Exigir salida de build cero, .next/BUILD_ID y manifiesto con SHA, Node, checksum y resultado. node_modules/next no demuestra un build terminado. Un archivo de salida de un intento anterior no demuestra éxito del actual. El checksum del manifiesto (`artifactHash`) cubre el artefacto de runtime: `BUILD_ID`, `package-lock.json`, `.next/standalone` y `.next/static`; no incluye intermediarios de webpack (cache, diagnostics, trace, types). Si el `package-lock.json` coincide con la release activa, el build puede reutilizar su `node_modules` y registrar `deps=reuse` en el log/manifiesto.

Preparar production.env fuera de Git, permisos restrictivos y propietario adecuado. La unidad nativa debe ejecutar como exaati, escuchar solo en 127.0.0.1:3101, usar Restart=always, límite de memoria 1 GiB y estar habilitada al reiniciar. Comprobar versión Node, Chrome y permisos de datos.

`scripts/deploy/deploy.mjs` implementa los controles de despliegue nativo descritos abajo. Requiere un servicio nativo previamente aprovisionado y recuperable: no crea unidades ni migra Docker. La verificación de systemd, permisos, sockets y recuperación real en Plesk sigue siendo obligatoria; las pruebas locales no la sustituyen.

### Uso del script nativo

Ejecutar en Linux/Plesk con permisos para leer el entorno efectivo y reiniciar exclusivamente exa-ati. Preparar primero el usuario exaati, la unidad habilitada, los directorios persistentes y sus permisos. La release debe ser escribible por exaati para compilar; npm se ejecuta con ese usuario. El script no ejecuta migraciones ni modifica nginx, DNS u otros servicios.

Los archivos test.env y production.env requieren permisos 600, NODE_ENV=production y valores literales en una sola línea. No se admiten duplicados, escapes ni comillas internas; no hay expansión de variables. test.env es obligatorio para comparar las bases. Las URLs SRI deben coincidir exactamente con los endpoints oficiales usados por la aplicación; los proxies requieren revisión separada.

```sh
node scripts/deploy/deploy.mjs validate --mode production --sha <sha>
node scripts/deploy/deploy.mjs build --mode production --sha <sha>
node scripts/deploy/deploy.mjs activate --mode production --sha <sha> --approval /ruta/protegida/aprobacion.json
node scripts/deploy/deploy.mjs status --mode production --sha <sha>
```

Si se compila fuera de Plesk, usar un clon limpio del mismo SHA en Linux compatible con el host, la misma versión de Node y las mismas variables `NEXT_PUBLIC_*`. Ejecutar `npm ci --include=dev` y `npm run build`. Copiar `public` y `.next/static` al servidor standalone. Registrar `external-build.json` con `sha`, `nodeVersion`, `platform`, `arch`, `publicEnv` y `artifactHash` (funciones `publicBuildEnv` y `artifactHash` de `deploy.mjs`). Mantener el build aislado de los datos y secretos de producción.

Transferir por un canal autorizado y comparar la suma del archivo antes de extraer. Preparar `/opt/exa-ati/private/artifact-<sha>` con permisos 700 para el operador. Incluir solo `external-build.json`, `package-lock.json` y `.next/{BUILD_ID,standalone,static}`. Preparar `.next` con los permisos y propietario de ejecución de `exaati`. El importador compara el artefacto con el clon publicado y la configuración de destino y genera el manifiesto bajo bloqueo. Después se aplican las mismas comprobaciones de respaldo y activación.

```sh
node scripts/deploy/deploy.mjs import-build --mode production --sha <sha>
```

build es síncrono: para ejecutarlo en segundo plano usar una sesión del operador con log protegido y conservar el código real. No anuncia éxito antes de terminar. Rechaza una release activa, artefactos previos o un manifiesto existente; un fallo requiere investigar y preparar una release limpia durante una intervención controlada, no recompilar a ciegas. El manifiesto protegido guarda SHA, modo, huellas de configuración y artefacto (runtime), modo de deps (`reuse`|`npm-ci`) y versión Node. Emite marcas de tiempo de progreso (deps, next-build, artifact-hash) hacia la salida del proceso para seguimiento en CI. No editarlo para superar una validación. Cambiar configuración después del build invalida su evidencia.

### Retención de despliegue

- Al terminar cada intento de compilación, retirar `.next/cache/webpack`, `.next/cache/swc` y `/opt/exa-ati/shared/npm-cache`. Conservar las cachés del servidor standalone, los artefactos de ejecución y los logs de compilación. Si la limpieza queda incompleta, revisar el aviso en la salida del despliegue.
- Después de una activación técnicamente verificada, aplicar la retención bajo el mismo bloqueo. Conservar la release activa, sus dos predecesoras verificadas y las releases reemplazadas hace menos de siete días. Retirar solo releases anteriores de esa cadena comprobada y los respaldos de CI asociados que consten en su registro de activación. Las releases pendientes, los respaldos sin asociación comprobada y los intentos que aún requieren recuperación se revisan por separado. Conservar los manifiestos, los registros y los snapshots de entorno.
- En una actualización ordinaria, CI guarda únicamente el estado necesario para rollback después de compilar y antes de activar. La retención se limita a EXA-ATI y excluye los respaldos de Plesk, las bases de datos y los datos persistentes. Los respaldos de un primer corte o una migración siguen su propio procedimiento.

Para activate, el JSON de aprobación debe incluir sha, mode, previousSha, backupReference, backupVerified=true, rollbackCompatible=true, productionGateVerified=true y expiresAt como fecha ISO futura a menos de 24 horas. El operador crea esa evidencia solo tras comprobar respaldo, compatibilidad y compuerta; el script valida la declaración, no demuestra por sí mismo la existencia o restaurabilidad del respaldo. Ver scripts/deploy/approval.example.json. En CI, `scripts/deploy/from-gitlab.sh` genera esa evidencia solo después de crear un respaldo real bajo `/opt/exa-ati/private/ci-backup-*`.

El script conserva snapshots de entorno con permisos y propietario, reemplaza los enlaces individualmente de forma atómica y restaura ambos si falla la activación o la verificación técnica. No existe una transacción atómica conjunta de los dos enlaces: el bloqueo serializa despliegues y el reinicio se hace después de ambos reemplazos. Los registros protegidos quedan en shared/logs. No eliminar snapshots mientras una release pueda necesitarlos.

El resultado TECHNICAL_CHECKS_OK deja pendientes la sesión legítima, las integraciones y la comprobación desde fuera del servidor. La comprobación pública ejecutada por activate sale desde Plesk; ejecutar también preflight desde una máquina externa. LOCAL_CHECKS_OK de status tampoco declara producción completa. Un pipeline CI verde tampoco declara PRODUCCIÓN VERIFICADA. Pruebas del script: npm run test:deploy.

### CI GitLab (push a main)

Cada push a `main` en https://gitlab.com/exacontable1/exa-ati.git dispara `.gitlab-ci.yml` → job `deploy_production`, que por SSH ejecuta `/opt/exa-ati/bin/from-gitlab.sh <CI_COMMIT_SHA>` en Plesk.

Flujo remoto: clone limpio del SHA desde GitLab → confirma que `active.env` apunta a un snapshot independiente → fija `EXA_ATI_RELEASE_SHA` → `deploy.mjs validate` → `build` y limpieza de cachés → respaldo de enlaces y estado → approval → `activate` y retención → `status`. No ejecuta migraciones ni toca otros servicios.

Variables CI protegidas y enmascaradas (rama `main` protected):

| Variable | Uso |
|---|---|
| `PLESK_SSH_HOST` | Host Plesk (p. ej. 199.89.55.69) |
| `PLESK_SSH_USER` | Usuario SSH con permiso para el script de deploy |
| `PLESK_SSH_PRIVATE_KEY` | Clave privada OpenSSH (contenido PEM completo) |
| `PLESK_SSH_PORT` | Opcional; default 22 |

En el servidor debe existir `/opt/exa-ati/bin/from-gitlab.sh` (instalado desde la release) y el servicio nativo ya aprovisionado. El clone usa SSH (`git@gitlab.com:exacontable1/exa-ati.git`) con la clave `/opt/exa-ati/private/gitlab-ci/id_ed25519_clone`; su clave pública debe estar como Deploy Key de solo lectura en el proyecto GitLab. `resource_group: exa-ati-production` evita solapes de pipeline.

Claves en Plesk (`/opt/exa-ati/private/gitlab-ci/`):

| Archivo | Uso |
|---|---|
| `id_ed25519_clone` | Clone/fetch del repo desde el servidor |
| `id_ed25519_ci` | Privada que GitLab CI usa para SSH al host (`PLESK_SSH_PRIVATE_KEY`) |

### Agentes del asistente

Para habilitar Claude Agent, configurar `CLAUDE_AGENT_BIN=/opt/plesk/node/26/bin/claude` y `CLAUDE_AGENT_CONFIG_DIR` con la ruta absoluta de un perfil dedicado a EXA-ATI. El perfil y sus credenciales se aprovisionan fuera de Git con permisos restrictivos para `exaati` y un método de autenticación autorizado para este uso. Opcionalmente, `CLAUDE_AGENT_MODEL` establece el modelo predeterminado del agente.

Para habilitar ChatGPT (Codex), configurar `CODEX_AGENT_BIN=/opt/plesk/node/26/bin/codex` y `CODEX_AGENT_HOME` con un perfil dedicado a EXA-ATI, escribible solo para `exaati`. Autenticarlo con `codex login --device-auth` desde ese perfil. Opcionalmente, `CODEX_AGENT_MODEL` establece su modelo predeterminado.

En **Configuración → Inteligencia IA**, un administrador puede activar cada agente para la empresa. Al activarlo, la aplicación le hace una consulta breve y rechaza el cambio si no responde o no tiene sesión. Con ambos activos, Claude atiende primero y Codex recibe la consulta si Claude alcanza su límite, pierde la sesión o tiene todos los turnos ocupados. La aplicación vuelve a comprobar Claude después de un minuto. Validar cada perfil con una consulta sintética antes de desplegar y luego comprobar una consulta de solo lectura con una sesión legítima. Los agentes procesan texto y el contenido extraído de Excel, CSV y Word. Los PDF y las fotos se leen con la clave de Gemini o Claude de la empresa o del servidor; sin ninguna, se rechazan con un aviso.

`AGENT_MAX_CONCURRENT` limita los procesos simultáneos de cada agente en el servidor (2 por defecto, máximo 16). Las demás consultas esperan hasta 15 segundos. Medir la memoria de Plesk antes de aumentarlo.

## 7. Activación y recuperación

Antes de interrumpir la versión actual, registrar y comprobar release, entorno y configuración anteriores, respaldos y procedimiento de restauración compatible con los datos actuales. Conservar la configuración anterior protegida sin sobrescribirla durante la preparación.

Activar enlaces por reemplazo atómico y bajo bloqueo; no borrar primero current o active.env. En una migración, detener únicamente el proceso de EXA-ATI identificado. Verificar cada mutación con una llamada posterior independiente de lectura.

Dentro de un plazo acotado exigir servicio activo, HTTP 200, JSON status=healthy y checks.database=ok. Confirmar que el proceso que responde es el nuevo y ejecuta el SHA y entorno esperados; la versión anterior también puede responder al health.

Si falla la activación o la verificación, marcar FALLIDO y restaurar release y entorno anteriores solo cuando sean compatibles con los datos actuales; reiniciar únicamente EXA-ATI y verificar recuperación. Si existen escrituras o esquema incompatibles, congelar escrituras y ejecutar el plan de recuperación aprobado. Nunca revertir datos o DNS a ciegas ni reiniciar repetidamente para ocultar un fallo.

## 8. Verificación externa y cierre

Desde fuera de Plesk, comprobar:

- DNS hacia 199.89.55.69; cadena TLS válida y certificado vigente para el dominio. Renovación programada comprobada por separado.
- HTTP redirige a HTTPS. Health 200 con healthy y database=ok.
- /, /precios, /registro e /iniciar-sesion responden 200. Todos los chunks del login responden 200 y tipo JavaScript; descubrir assets del build real sin asumir nombres de webpack o Turbopack.
- SHA remoto igual al ejecutado, release limpia y señales de producción de la sección 4.
- Login legítimo y acceso a /panel, /emitir, /comprobantes, descargas y aislamiento entre empresas. Sin cuenta disponible: PENDIENTE, nunca fabricar sesión.
- Trabajos programados ejecutados por una sola instancia. Integraciones y SRI mediante operaciones expresamente autorizadas; verificar un despliegue no autoriza emitir comprobantes reales, cobrar ni enviar mensajes.

node scripts/deploy/preflight.mjs --sha <sha> aporta comprobaciones externas de solo lectura, pero no certifica entorno ni SHA del proceso servido. No reemplaza las comprobaciones remotas. Investigar pruebas fallidas; no omitirlas para lograr un resultado verde.

Entregar siempre fecha, evidencia y este reporte:

```text
Dominio público:       accesible | fallo | PENDIENTE
SHA en origin/main:    <sha>
SHA ejecutado:         <sha o PENDIENTE>
Arquitectura real:     <servicio o contenedor>
Entorno verificado:    production | test | PENDIENTE
Release activa:        <ruta>
Build y artefacto:     <resultado y referencia>
Puerto y proceso:      <resultado>
Health y base:         <resultado>
Verificación externa:  <resultado>
Sesión autenticada:    OK | PENDIENTE (motivo)
Rollback preparado:    <referencia y compatibilidad>
Resultado:             PRODUCCIÓN VERIFICADA | INCOMPLETO | FALLIDO
Pendientes:            <lista>
```

PRODUCCIÓN VERIFICADA exige todas las comprobaciones obligatorias correctas. Si faltan credenciales o evidencia, reportar INCOMPLETO y el bloqueo exacto. Conservar origen y respaldos al menos siete días después del primer corte, y releases anteriores con sus evidencias para recuperar actualizaciones.
