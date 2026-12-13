# GitLab CI/CD → servidor Plesk (Node y PHP nativo)

Cómo montar un pipeline de despliegue a **cualquier** VPS/Plesk, para apps **Node.js** o **PHP nativo** (PHP-FPM + nginx/Apache de Plesk), sin acoplarlo a un dominio concreto.

El patrón es el mismo en ambos stacks: **GitLab solo orquesta por SSH**; el **servidor prepara la release y activa**.

> Guía genérica. Para EXA-ATI (Node) en producción concreta, la fuente de procedimiento sigue siendo [DESPLIEGUE_PRODUCCION.md](./DESPLIEGUE_PRODUCCION.md).

---

## 1. Arquitectura común

```text
Developer ──push──► GitLab (main)
                      │
                      │ job deploy (Alpine + ssh)
                      ▼
              SSH BatchMode ──► Plesk (root u operador)
                                  │
                                  ▼
                         /opt/<app>/bin/from-gitlab.sh <SHA40>
                                  │
              clone → validate → build/deps → activate → verify
```

**Principios (valen para Node y PHP)**

| Principio | Por qué |
|-----------|---------|
| Un SHA completo (40 hex) por release | Reproducible; nada de `latest` |
| Releases inmutables `/opt/<app>/releases/<sha>` | Rollback = cambiar enlace |
| Activación por symlink (no copiar a ciegas sobre prod) | Menos ventana rota |
| Env / secretos fuera de Git | `.env` y DB no van al repo |
| Datos persistentes fuera de la release (`shared/` o rutas Plesk) | Uploads y storage sobreviven |
| Un solo deploy a la vez (`resource_group` + lock) | Evita pipelines cruzados |
| CI no imprime secretos | PEM, `.env`, tokens nunca en logs |
| Verificar desde fuera del servidor | Job verde ≠ producción OK |

**Qué no hacer**

- Desplegar con contraseña SSH en CI (solo clave sin passphrase).
- Dejar `PubkeyAuthentication no`.
- Compilar o `composer install` sobre el document root que está sirviendo tráfico.
- Declarar éxito solo porque GitLab puso el check verde.

---

## 2. Layout en el servidor

### 2.1 Núcleo compartido (recomendado)

```text
/opt/<app>/
  bin/
    from-gitlab.sh              # entrada que llama CI
  current -> releases/<sha>     # código activo
  env/
    production.env              # 600, fuera de Git
  private/
    gitlab-ci/
      id_ed25519_ci(.pub)       # CI → Plesk (pública en authorized_keys)
      id_ed25519_clone(.pub)    # Plesk → GitLab (Deploy Key read-only)
    ci-backup-*/                # respaldos del pipeline
  releases/
    <sha40>/                    # clon + deps/build por commit
  shared/
    logs/
    storage/                    # uploads, cache de app, etc.
  .deploy.lock
```

### 2.2 Cómo se conecta al dominio en Plesk

| Stack | Cómo sirve tráfico |
|-------|--------------------|
| **Node** | Proceso (systemd) en `127.0.0.1:<puerto>`; nginx del vhost hace `proxy_pass` |
| **PHP nativo** | PHP-FPM del dominio; el **document root** del sitio apunta (symlink) a `current/public` o `current` |

Ejemplo PHP (document root del dominio `ejemplo.com`):

```text
/var/www/vhosts/ejemplo.com/httpdocs  ->  /opt/<app>/current/public
# o, si no hay carpeta public:
/var/www/vhosts/ejemplo.com/httpdocs  ->  /opt/<app>/current
```

En Plesk: **Hosting Settings → Document root**. Preferible que `httpdocs` sea un **symlink** gestionado por el script de activate (no un `rsync` a medias sobre archivos vivos).

Usuario de archivos típico del dominio: `<subscription_user>:psacln`. Composer y escritura en `shared/` deben respetar ese propietario.

---

## 3. Claves SSH (igual para Node y PHP)

Dos pares distintos. No reutilices la misma clave.

### A) CI → Plesk (`id_ed25519_ci`)

```sh
ssh-keygen -t ed25519 -f id_ed25519_ci -N "" -C "gitlab-ci-<app>-plesk"
# Pública → ~/.ssh/authorized_keys del usuario SSH del deploy
# Privada → variable GitLab PLESK_SSH_PRIVATE_KEY (Protected)
```

Comprobar `PubkeyAuthentication yes` en `sshd`.

Variables CI:

| Variable | Uso |
|----------|-----|
| `PLESK_SSH_HOST` | IP o hostname Plesk |
| `PLESK_SSH_USER` | Usuario SSH |
| `PLESK_SSH_PRIVATE_KEY` | PEM completa |
| `PLESK_SSH_PORT` | Opcional (22) |

### B) Plesk → GitLab clone (`id_ed25519_clone`)

```sh
ssh-keygen -t ed25519 -f /opt/<app>/private/gitlab-ci/id_ed25519_clone -N "" -C "plesk-clone-<app>"
chmod 600 /opt/<app>/private/gitlab-ci/id_ed25519_clone
```

Pública → GitLab **Deploy keys** (read-only). Prueba:

```sh
GIT_SSH_COMMAND='ssh -i /opt/<app>/private/gitlab-ci/id_ed25519_clone -o IdentitiesOnly=yes -o BatchMode=yes' \
  git ls-remote git@gitlab.com:<grupo>/<proyecto>.git HEAD
```

---

## 4. Script de entrada (común)

```sh
/opt/<app>/bin/from-gitlab.sh <CI_COMMIT_SHA>
```

Contrato mínimo:

1. Validar SHA `^[a-f0-9]{40}$`; permisos suficientes (root o sudo acotado).
2. Lock: rechazar si ya hay deploy.
3. Clone/fetch detach a `releases/<sha>` con Deploy Key; remoto autorizado; tree limpio.
4. Respaldo (`current`, document root, env, estado PHP-FPM/systemd) en `private/ci-backup-*`.
5. `validate` → `build`/`deps` → `activate` → `verify`.
6. Refrescar `bin/from-gitlab.sh` desde la release.
7. Timestamps en logs; exit ≠ 0 si falla; sin secretos en stdout.

```bash
#!/usr/bin/env bash
set -euo pipefail
ROOT=/opt/<app>
REPO=git@gitlab.com:<grupo>/<proyecto>.git
CLONE_KEY=$ROOT/private/gitlab-ci/id_ed25519_clone
SHA=${1:-}
STACK=${STACK:-node}   # node | php  — o detectar por composer.json / package.json
export GIT_SSH_COMMAND="ssh -i $CLONE_KEY -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=accept-new"

[[ $SHA =~ ^[a-f0-9]{40}$ ]] || { echo "SHA inválido"; exit 1; }
# clone → deps/build según STACK → activate → verify
echo "CI deploy TECHNICAL_CHECKS_OK sha=$SHA stack=$STACK"
```

La primera vez instala el script **antes** del primer pipeline.

---

## 5. `.gitlab-ci.yml` (plantilla común)

El job de GitLab **no cambia** entre Node y PHP: solo SSH al entrypoint.

```yaml
stages:
  - deploy

workflow:
  rules:
    - if: $CI_COMMIT_BRANCH == "main" && $CI_PIPELINE_SOURCE == "push"
    - if: $CI_COMMIT_BRANCH == "main" && $CI_PIPELINE_SOURCE == "web"

deploy_production:
  stage: deploy
  image: alpine:3.20
  resource_group: <app>-production
  timeout: 120 minutes
  before_script:
    - apk add --no-cache openssh-client bash
    - mkdir -p ~/.ssh && chmod 700 ~/.ssh
    - |
      if [ -z "${PLESK_SSH_HOST:-}" ] || [ -z "${PLESK_SSH_USER:-}" ] || [ -z "${PLESK_SSH_PRIVATE_KEY:-}" ]; then
        echo "Faltan PLESK_SSH_*" >&2
        exit 1
      fi
    - printf '%s\n' "$PLESK_SSH_PRIVATE_KEY" > ~/.ssh/id_deploy
    - chmod 600 ~/.ssh/id_deploy
    - ssh-keyscan -p "${PLESK_SSH_PORT:-22}" -H "$PLESK_SSH_HOST" >> ~/.ssh/known_hosts 2>/dev/null
  script:
    - |
      set -euo pipefail
      ssh -i ~/.ssh/id_deploy -p "${PLESK_SSH_PORT:-22}" \
        -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes \
        "${PLESK_SSH_USER}@${PLESK_SSH_HOST}" \
        "/opt/<app>/bin/from-gitlab.sh ${CI_COMMIT_SHA}"
  after_script:
    - rm -f ~/.ssh/id_deploy
  rules:
    - if: $CI_COMMIT_BRANCH == "main"
```

Opcional: stage `test` (PHPUnit / Vitest) antes de `deploy`; `when: manual` en producción; environment `production`.

---

## 6. Camino Node.js (nativo / systemd)

### Build / deps

En la release (`releases/<sha>`), con el usuario de runtime:

```sh
npm ci --omit=dev          # o --include=dev si el build lo necesita
npm run build              # Next, Nuxt, etc.
# Si usas standalone: copiar .next/static y public al artefacto que arranca el proceso
```

Variables públicas de build (`NEXT_PUBLIC_*`, etc.) deben ser las de **producción**; no mezclar URLs de staging.

### Activate

1. Escribir/enlazar env (`active.env` → production).
2. `ln -sfn /opt/<app>/releases/<sha> /opt/<app>/current`.
3. `systemctl restart <servicio>`.
4. Health: `curl -fsS http://127.0.0.1:<puerto>/health` (o la ruta que uses).

### Verify

```sh
systemctl is-active <servicio>
readlink -f /opt/<app>/current
ss -ltnp | grep <puerto>
```

Nginx del dominio: `proxy_pass http://127.0.0.1:<puerto>;` (no servir Node desde `httpdocs` como archivos PHP).

---

## 7. Camino PHP nativo (PHP-FPM en Plesk)

“PHP nativo” aquí = **código PHP en el document root del dominio**, servido por **PHP-FPM** del handler de Plesk (no un contenedor Docker como runtime principal).

### 7.1 Handler y versión

En Plesk, el dominio debe tener un handler fijo (p. ej. `FPM application served by nginx` / Apache + FPM) y una versión PHP conocida (`8.2`, `8.3`, …).

```sh
# Binario típico en Plesk (ajusta versión)
PHP_BIN=/opt/plesk/php/8.3/bin/php
COMPOSER=/usr/local/psa/var/modules/composer/composer.phar   # o composer global
$PHP_BIN -v
```

Fija la misma versión en el script de deploy que en el panel (evitar `composer` con PHP 8.1 y FPM 8.3).

### 7.2 Deps / build en la release

Ejecutar **dentro de** `/opt/<app>/releases/<sha>`, no en `httpdocs` vivo:

```sh
cd /opt/<app>/releases/<sha>

# Dependencias
$PHP_BIN $COMPOSER install --no-dev --optimize-autoloader --no-interaction

# Si hay frontend embebido (Vite/Mix) y Node está disponible:
# npm ci && npm run build

# Frameworks (ejemplos; solo los que apliquen)
# Laravel:
#   $PHP_BIN artisan config:cache
#   $PHP_BIN artisan route:cache
#   $PHP_BIN artisan view:cache
# Symfony:
#   $PHP_BIN bin/console cache:warmup --env=prod
```

Secretos: `.env` / `production.env` fuera del árbol público. Enlazar desde la release:

```sh
ln -sfn /opt/<app>/env/production.env /opt/<app>/releases/<sha>/.env
# storage/uploads → shared
ln -sfn /opt/<app>/shared/storage /opt/<app>/releases/<sha>/storage
```

(Ajusta rutas a tu framework; la idea es **no** versionar uploads ni `.env`.)

### 7.3 Activate (document root)

1. Respaldo del enlace actual de `httpdocs` (o del document root real).
2. Actualizar symlink de código:

```sh
ln -sfn /opt/<app>/releases/<sha> /opt/<app>/current
# Document root del dominio → public de la app (Laravel/Symfony) o raíz
ln -sfn /opt/<app>/current/public /var/www/vhosts/<dominio>/httpdocs
```

Si Plesk no permite que `httpdocs` sea symlink, alternativas:

- Document root apuntando a una ruta bajo `/opt/<app>/current/public` (Hosting Settings), o
- `httpdocs` como directorio fijo y `rsync -a --delete` **atómico vía directorio staging + rename** (más frágil; documenta rollback).

3. Permisos al usuario del dominio:

```sh
chown -R <subscription_user>:psacln /opt/<app>/releases/<sha>
chown -R <subscription_user>:psacln /opt/<app>/shared/storage
# writable solo donde haga falta (storage, bootstrap/cache, etc.)
```

4. Recargar PHP-FPM del dominio (opcache limpio):

```sh
# Según versión / servicio real en el host:
systemctl reload plesk-php83-fpm    # ejemplo
# o:
# /usr/local/psa/bin/php_handler --get-path ...
# Evita reiniciar todo el servidor; solo el pool del sitio si es posible.
```

5. No ejecutes migraciones destructivas en el pipeline sin plan y respaldo explícito.

### 7.4 Verify PHP

```sh
readlink -f /opt/<app>/current
readlink -f /var/www/vhosts/<dominio>/httpdocs
$PHP_BIN -r 'echo "ok\n";'
# Health HTTP (ajusta ruta)
curl -fsS -o /dev/null -w "%{http_code}\n" https://<dominio>/
# Opcional: endpoint /health.php que no filtre secretos
```

Comprobar que el pool FPM del dominio está up y que el document root resuelve al SHA nuevo.

---

## 8. Tabla comparativa rápida

| Tema | Node | PHP nativo |
|------|------|------------|
| Runtime | `node` + systemd (u otro process manager) | PHP-FPM Plesk |
| Entrada HTTP | nginx → `127.0.0.1:puerto` | nginx/Apache → FPM → document root |
| Deps | `npm ci` / `pnpm` / `yarn` | `composer install --no-dev` |
| Build | `npm run build` (casi siempre) | Autoload optimize + caches; a veces assets Node |
| Activate | symlink `current` + restart servicio | symlink `current` + document root + reload FPM |
| Persistencia | `shared/` montado o rutas absolutas | `storage`/`uploads` → `shared/` |
| Rollback | `current` → SHA anterior + restart | `current` + `httpdocs` → SHA anterior + reload FPM |
| Timeout CI típico | Alto (build JS) | Medio (Composer + caches) |

---

## 9. Checklist de bootstrap

### Común

1. [ ] `/opt/<app>/{bin,releases,shared,private,env}` creados y endurecidos.
2. [ ] `PubkeyAuthentication yes`; clave CI en `authorized_keys`.
3. [ ] Deploy Key clone; `git ls-remote` OK.
4. [ ] `from-gitlab.sh` instalado (`755`).
5. [ ] Variables CI protected; `main` protected.
6. [ ] Prueba manual con un SHA de `main` en ventana de mantenimiento.

### Solo Node

7. [ ] Servicio systemd (o equivalente) + puerto local.
8. [ ] Nginx `proxy_pass` al puerto.
9. [ ] Node en ruta estable (`/opt/plesk/node/...` o similar).
10. [ ] Espacio libre para `node_modules` + build.

### Solo PHP

7. [ ] Dominio con handler FPM y versión PHP fijada.
8. [ ] Document root → `current/public` (o política documentada).
9. [ ] Composer usable con **esa** versión PHP.
10. [ ] Usuario del subscription con ownership correcto en release + `shared/storage`.
11. [ ] Cómo se recarga el pool FPM documentado en el script.
12. [ ] `.env` de producción `600` fuera de Git.

---

## 10. Fallos frecuentes

| Síntoma | Node / PHP | Qué mirar |
|---------|------------|-----------|
| `Permission denied (password/publickey)` | Ambos | Clave CI, `sshd`, Deploy Key clone |
| Job largo sin salida | Ambos | Timestamps en el script remoto |
| 502 Bad Gateway | Node | Proceso caído / puerto / `proxy_pass` |
| 502 / empty response | PHP | Pool FPM caído, document root roto, permisos |
| Código viejo tras deploy | Ambos | Symlink `current` / `httpdocs` no actualizado; OPcache sin reload |
| `vendor/` o `node_modules` en prod a medias | Ambos | Deps corridas sobre el árbol vivo o `--no-dev` mal usado |
| Assets 404 (CSS/JS) | PHP+Vite o Node | Build de frontend no corrido o `public/build` no enlazado |
| Writable errors en Laravel/etc. | PHP | `storage` / `bootstrap/cache` no apuntan a `shared/` o mal `chown` |

---

## 11. Seguridad

- PEM de CI solo en Variables protected / ficheros `600`.
- `.env` PHP y `production.env` Node nunca en el repo ni en artifacts públicos.
- Document root PHP **no** debe servir `.env`, `.git`, `vendor/bin` sensibles: usa `public/` como raíz cuando el framework lo permita.
- Rotar Deploy Keys y claves CI si hay fuga.
- Migraciones / `artisan migrate` / seeds: fuera del camino feliz del CI salvo plan explícito.

---

## 12. Criterio de cierre

1. Pipeline verde para el SHA esperado.
2. `current` (y document root PHP, si aplica) apuntan a ese SHA.
3. Runtime sano: servicio Node **o** pool PHP-FPM del dominio.
4. Health / homepage OK **desde fuera** (HTTPS).
5. Release anterior intacta para rollback.

---

## 13. Variante: build en el runner

- **Node:** tarball `standalone`/`dist` + checksum → activate en Plesk.
- **PHP:** CI puede hacer `composer install` y empaquetar `vendor` + código; el servidor solo verifica checksum y cambia symlinks. OPcache/reload sigue siendo en el host.

No mezcles a medias: o el host construye, o activa un artefacto verificado.

---

## Resumen

**Misma tubería GitLab→SSH→`from-gitlab.sh` para Node y PHP.**  
Node se activa con **proceso + proxy_pass**; PHP nativo con **Composer + symlink de document root + reload PHP-FPM**. Releases por SHA, secretos fuera de Git, un lock, verificación externa.
