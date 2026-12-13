# Actualización del método de pago en la instancia pública

Fecha: 5 de noviembre de 2026. Alcance autorizado: actualizar la instancia pública existente conservando Docker, datos y configuración del entorno. No se realizó una migración a systemd ni un corte de entorno SRI.

## Resultado comprobado

```text
Dominio público:       https://ati.exacontable.com, accesible
SHA en origin/main:    5172ba0eecd82195e3f3d81c813f3dbf07a27380
SHA ejecutado:         5172ba0eecd82195e3f3d81c813f3dbf07a27380
Arquitectura real:     Docker, exa-ati-test-app, healthy
Entorno verificado:    test existente; SRI_ENVIRONMENT=development conservado
Release activa:        /opt/exa-ati/releases/5172ba0eecd82195e3f3d81c813f3dbf07a27380
Build y artefacto:     GitHub Actions 42126635023, success; checksums verificados
Puerto y proceso:      mismo mapeo Docker existente, 127.0.0.1:3101
Health y base:         HTTP 200, healthy, database=ok
Verificación externa:  páginas públicas y 14 chunks del login correctos
Sesión autenticada:    PENDIENTE, no se dispone de una cuenta legítima en esta sesión
Rollback preparado:    imagen y configuración anteriores, respaldo de base y archivos
Resultado:             actualización pública aplicada; verificación funcional autenticada INCOMPLETA
Pendientes:            publicar cuentas bancarias reales y validar el flujo con sesión legítima
```

## Evidencia

- Imagen activa: `exa-ati:5172ba0eecd82195e3f3d81c813f3dbf07a27380`.
- ID de imagen: `sha256:27a37570964e43173c1e0e4d93765498aa031b1f6f92c94f6d3d2194e15b9e8b`.
- [Compilación y prueba de Chrome](https://github.com/AngelvisYanez/Exa-ati/actions/runs/42126635023).
- Artefacto GitHub: `13461274051`; SHA-256 ZIP `9de4426abc4820abaf22df04590ee326a47fc45e134003c9e9868cc1789dcc4a`.
- SHA-256 del archivo de imagen: `ed8b183a023b6e58d7a7adf206c34d2c1d445ba6af2ce3e6530fbf23511080c4`.
- Migración `015_cuentas_bancarias_suscripcion.sql` probada primero en `br-square-dream-aif3bx0m`; luego aplicada y verificada en la base existente de la instancia pública.
- Respaldo previo de base: `br-billowing-band-air5xof8`, hija de `br-silent-bird-aisa2j7k`. Conservar al menos siete días.
- Registros protegidos de importación, despliegue, configuración anterior y copia de archivos: `/opt/exa-ati/private/payment-5172ba0eecd82195e3f3d81c813f3dbf07a27380/`. No publicar su contenido: algunos archivos contienen secretos o datos privados.
- Versión anterior conservada: `894971cf5204ed72cdc48b82011791ee6d5d032d`. No fue necesario ejecutar rollback. La migración es aditiva para el esquema; conserva la desactivación solicitada de PayPhone/BENDO.
- Se comprobó igualdad de volúmenes y del entorno antes/después, salvo `EXA_ATI_IMAGE_TAG`. La release del servidor no tiene cambios Git. Los cambios locales sin confirmar no se desplegaron.
- `/`, `/precios`, `/registro`, `/iniciar-sesion`: HTTP 200; todos los chunks de login HTTP 200 con tipo JavaScript. HTTP redirige con 301 a HTTPS.
- `/api/billing/cuentas-bancarias` y `/api/admin/metodos-pago/cuentas`: HTTP 401 sin sesión; no se fabricaron credenciales ni cookies.
- Consulta final: cero cuentas bancarias registradas; PayPhone/BENDO desactivados para suscripciones. No se inventaron datos bancarios ni se hicieron cobros o transferencias.
- Bloqueo de despliegue liberado y enlace temporal de descarga eliminado.

## Uso pendiente

Entrar con una cuenta autorizada en `/administracion/metodos-pago` y publicar las cuentas bancarias reales. Después validar su visualización y el flujo de transferencia en `/suscripcion`. La prueba autenticada y las señales de producción formal siguen pendientes; este despliegue no cambia los WSDL ni la rama de datos del entorno existente.
