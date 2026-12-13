# Skills: Deploy en cPanel y Plesk

Guía de referencia para desplegar proyectos PHP/Node.js en servidores cPanel y Plesk.

---

## Tabla de Contenidos

1. [Credenciales y Conexión](#1-credenciales-y-conexión)
2. [cPanel - Flujo Completo de Despliegue](#2-cpanel---flujo-completo-de-despliegue)
3. [cPanel - API Reference](#3-cpanel---api-reference)
4. [cPanel - SSH y MySQL](#4-cpanel---ssh-y-mysql)
5. [Plesk - Flujo de Despliegue](#5-plesk---flujo-de-despliegue)
6. [SSL / HTTPS](#6-ssl--https)
7. [PHP Configuration](#7-php-configuration)
8. [Troubleshooting](#8-troubleshooting)
9. [Archivos del Proyecto](#9-archivos-del-proyecto)

---

## 1. Credenciales y Conexión

### Variables de entorno (`.env`)

```env
CPANEL_SERVER=IP_DEL_SERVIDOR
CPANEL_USER=usuario_cpanel
CPANEL_TOKEN=TOKEN_API_CPANEL
ROOT_DOMAIN=dominio.com
SSH_PORT=21098
SSH_KEY_PATH=ssh/nombre_llave
```

### Cómo obtener el Token API cPanel

1. Login al panel cPanel → `Seguridad` → `Tokens API`
2. Generar nuevo token con vida larga
3. El token se usa así: `Authorization: cpanel usuario:token`

### SSH

```bash
# Conexión
ssh -o StrictHostKeyChecking=no -i "ruta/llave_ssh" -p PUERTO usuario@IP

# Ejemplo real
ssh -o StrictHostKeyChecking=no -i "ssh/codex_cpanel_exa" -p 21098 exackbqq@66.29.132.199
```

> **NOTA:** cPanel típicamente usa puertos no estándar (21098, 22098, etc.)
> La llave SSH debe tener permisos `600` en Linux/Mac.

---

## 2. cPanel - Flujo Completo de Despliegue

### Paso 1: Crear Subdominio

```javascript
import { CpanelAPI } from './src/api.js';

const api = new CpanelAPI({
  server: 'IP', username: 'user', token: 'TOKEN', rootDomain: 'dominio.com'
});

// Crear subdominio
await api.createSubdomain('sistema', 'dominio.com');
// → Crea /home/usuario/sistema y DNS A record
```

**Document root por defecto:** `/home/usuario/subdominio`
**NO usar:** `/home/usuario/public_html/subdominio` (a menos que se configure así)

### Paso 2: Crear Bases de Datos

```javascript
// Crear BD (cPanel agrega prefijo automáticamente: usuario_BD)
await api.createDatabase('exa');
// → Crea: usuario_exa

// Crear usuario BD
await api.createDatabaseUser('exa_user', 'password_seguro');

// Asignar permisos
await api.grantPrivileges('exa_user', 'usuario_exa');
```

> **IMPORTANTE:** cPanel requiere nombres de BD con prefijo del usuario.
> Si tu usuario es `exackbqq`, la BD `exa` se convierte en `exackbqq_exa`.

### Paso 3: Subir Código

```bash
# Crear tarball local excluyendo cosas innecesarias
tar czf deploy.tgz \
  --exclude='frontend-next' \
  --exclude='.git' \
  --exclude='node_modules' \
  --exclude='db' \
  --exclude='.next' \
  -C "ruta/proyecto" .

# Subir vía SSH SCP
scp -i ssh/llave -P PUERTO deploy.tgz usuario@IP:/tmp/

# Extraer en servidor
ssh -i ssh/llave -p PUERTO usuario@IP "tar xzf /tmp/deploy.tgz -C /home/usuario/subdominio"
```

**Alternativa vía API cPanel:**
```javascript
const buffer = readFileSync('deploy.tgz');
await api.uploadFileBinary('/home/usuario/subdominio', buffer, 'deploy.tgz');
await api.extractArchive('/home/usuario/subdominio/deploy.tgz', '/home/usuario/subdominio');
```

### Paso 4: Configurar PHP

Crear `.htaccess` en la raíz del proyecto:

```apache
DirectoryIndex index.php

<IfModule mod_php.c>
  php_value upload_max_filesize 512M
  php_value post_max_size 512M
  php_value max_execution_time 300
  php_value max_input_time 300
  php_value memory_limit 512M
</IfModule>

ErrorDocument 404 /index.php
ErrorDocument 500 /index.php
```

### Paso 5: Configurar Perfiles de BD

Editar `conexion-produccion/database.php`:

```php
<?php
return [
    'driver' => 'mysql',
    'host' => 'localhost',        // SIEMPRE localhost en cPanel
    'database' => 'usuario_exa',  // Nombre COMPLETO con prefijo
    'username' => 'usuario_exa',  // Mismo que database
    'password' => 'tu_password',
    'charset' => 'utf8mb4',
    'port' => 3306,
];
```

### Paso 6: Instalar Composer

```bash
ssh -i ssh/llave -p PUERTO usuario@IP \
  "cd /home/usuario/subdominio && composer install --no-dev --optimize-autoloader"
```

### Paso 7: Verificar Login

```bash
# Test rápido de conectividad
curl -k https://subdominio.dominio.com/

# Test de login
curl -k -X POST https://subdominio.dominio.com/administrador/LOGICA/adm_sql_login.php \
  -d "usuario=admin&password=1234"
```

---

## 3. cPanel - API Reference

### Archivo: `src/api.js`

| Método | Descripción | Endpoint |
|--------|-------------|----------|
| `listDomains()` | Listar dominios | `/execute/DomainInfo/domains_data` |
| `createSubdomain(sub, root)` | Crear subdominio | `/execute/SubDomain/addsubdomain` |
| `deleteSubdomain(sub, root)` | Eliminar subdominio | `/execute/SubDomain/delsubdomain` |
| `saveFile(dir, file, content)` | Guardar archivo | `/execute/Fileman/save_file_content` |
| `listFiles(dir)` | Listar archivos | `/execute/Fileman/list_files` |
| `uploadFileBinary(dir, buf, name)` | Subir archivo binario | `/execute/Fileman/upload_files` |
| `extractArchive(file, dest)` | Extraer tarball | `/execute/Fileman/extract_files` |
| `deleteFile(path)` | Eliminar archivo | `/execute/Fileman/delete_files` |
| `createDatabase(name)` | Crear BD | `/execute/Mysql/create_database` |
| `createDatabaseUser(user, pass)` | Crear usuario BD | `/execute/Mysql/create_user` |
| `grantPrivileges(user, db)` | Asignar permisos | `/execute/Mysql/set_privileges_on_database` |
| `listDatabases()` | Listar BDs | `/execute/Mysql/list_databases` |
| `deleteDatabase(name)` | Eliminar BD | `/execute/Mysql/delete_database` |
| `registerPassengerApp(...)` | Registrar app Node.js | `/execute/PassengerApps/register_application` |
| `restartPassengerApp(name)` | Reiniciar app | Disable + Enable |
| `addDnsRecord(name, type, addr)` | Agregar registro DNS | API2 ZoneEdit |

### Autenticación

```
Header: Authorization: cpanel {username}:{token}
Puerto: 2083 (HTTPS) o 2087 (HTTP)
```

---

## 4. cPanel - SSH y MySQL

### Conexión SSH

```javascript
import { Client } from 'ssh2';
import { readFileSync } from 'node:fs';

const conn = new Client();
await new Promise((resolve, reject) => {
  conn.on('ready', resolve);
  conn.on('error', reject);
  conn.connect({
    host: 'IP', port: 21098, username: 'usuario',
    privateKey: readFileSync('ssh/llave'),
    readyTimeout: 20000,
  });
});
```

### Ejecutar comandos remotos

```javascript
function sshExec(conn, cmd) {
  return new Promise((resolve, reject) => {
    conn.exec(cmd, (err, stream) => {
      if (err) return reject(err);
      let stdout = '', stderr = '';
      stream.on('close', (code) => resolve({ code, stdout, stderr }));
      stream.on('data', (d) => { stdout += d.toString(); });
      stream.stderr.on('data', (d) => { stderr += d.toString(); });
    });
  });
}

const result = await sshExec(conn, 'ls -la /home/usuario/');
console.log(result.stdout);
```

### Upload de archivos vía SFTP

```javascript
function sftpUpload(conn, localPath, remotePath) {
  return new Promise((resolve, reject) => {
    conn.sftp((err, sftp) => {
      if (err) return reject(err);
      const fileSize = statSync(localPath).size;
      const startTime = Date.now();

      sftp.fastPut(localPath, remotePath, {
        concurrency: 6,
        chunkSize: 256 * 1024
      }, (err2) => {
        sftp.end();
        if (err2) reject(err2);
        else resolve({ size: fileSize, timeMs: Date.now() - startTime });
      });
    });
  });
}
```

### MySQL en cPanel

**IMPORTANTE:** cPanel usa `mariadb` (no `mysql` como cliente CLI).

```bash
# Conectar (usuario con prefijo cPanel)
mariadb -u usuario_BD -pPASSWORD usuario_BD

# Importar archivo SQL
mariadb -u usuario_BD -pPASSWORD usuario_BD < archivo.sql

# Importar con filtrado (saltar CREATE DATABASE)
sed '/^CREATE DATABASE/d; /^USE /d' archivo.sql | mariadb -u usuario_BD -pPASSWORD usuario_BD

# Verificar tablas
mariadb -u usuario_BD -pPASSWORD usuario_BD -N -e "SHOW TABLES;"

# Contar registros
mariadb -u usuario_BD -pPASSWORD usuario_BD -N -e "SELECT COUNT(*) FROM tabla;"

# Verificar estructura
mariadb -u usuario_BD -pPASSWORD usuario_BD -e "DESCRIBE tabla;"
```

### Importar dumps grandes (>100MB)

```bash
# Método 1: SCP + importación local (más rápido)
scp -i ssh/llave -P PUERTO dump.sql.gz usuario@IP:/tmp/
ssh -i ssh/llave -p PUERTO usuario@IP \
  "gunzip -c /tmp/dump.sql.gz | mariadb -u user -pPASS db_name"

# Método 2: Pipe directo (si el dump es muy grande para SCP)
cat dump.sql | ssh -i ssh/llave -p PUERTO usuario@IP \
  "mariadb -u user -pPASS db_name"

# Método 3: Subir vía SFTP y ejecutar
# (ver sftpUpload arriba)
```

> **PATRÓN COMÚN DE ERROR:** Los dumps SQL pueden contener `CREATE DATABASE nombre_real`
> pero cPanel usa nombres con prefijo. Usar `sed` para filtrar esas líneas.

---

## 5. Plesk - Flujo de Despliegue

### Conexión SSH

```bash
ssh -o StrictHostKeyChecking=no usuario@IP
# Plesk usa puertos estándar (22) o personalizados
```

### Crear Base de Datos vía CLI

```bash
# Plesk tiene su propio CLI: plesk bin
plesk bin database --create mydb -type mysql -server localhost
plesk bin database --create-user myuser -password 'mypassword'
plesk bin database --grant-access mydb -user myuser -server localhost
```

### Crear Dominio/Subdominio vía CLI

```bash
# Subdominio
plesk bin subdomain --create subdomain \
  -domain dominio.com \
  -home /var/www/vhosts/dominio.com/subdominio \
  -php true

# Dominio adicional
plesk bin domain --create dominio2.com \
  -ip IP_DEL_SERVIDOR \
  -home /var/www/vhosts/dominio2.com
```

### Estructura de Directorios Plesk

```
/var/www/vhosts/
  dominio.com/
    httpdocs/              ← Document root del dominio
    subdominio/
      httpdocs/            ← Document root del subdominio
    logs/
    stat/
```

### Subir Código vía SSH

```bash
# SCP directo
scp -r ./proyecto/* usuario@IP:/var/www/vhosts/dominio.com/httpdocs/

# O vía tarball
tar czf deploy.tgz -C ./proyecto .
scp deploy.tgz usuario@IP:/tmp/
ssh usuario@IP "tar xzf /tmp/deploy.tgz -C /var/www/vhosts/dominio.com/httpdocs/"
```

### Configurar PHP en Plesk

```bash
# Versión PHP
plesk bin php_handler --get-handlers
plesk bin domain --update dominio.com -php_handler_id plesk-php83-fpm

# php.ini personalizado
cat > /var/www/vhosts/dominio.com/etc/php.ini << 'EOF'
upload_max_filesize = 512M
post_max_size = 512M
max_execution_time = 300
memory_limit = 512M
EOF
```

### MySQL en Plesk

```bash
# Conectar
mysql -u usuario -pPASS nombre_bd

# Mismo patrón que cPanel pero sin prefijo de usuario
# Plesk NO agrega prefijo automáticamente
```

### SSL en Plesk

```bash
# Let's Encrypt vía Plesk
plesk bin certificate --install -domain dominio.com \
  -letsencrypt true

# O vía panel web:
# Dominios → dominio.com → Certificados SSL/TLS → Let's Encrypt
```

---

## 6. SSL / HTTPS

### cPanel - Let's Encrypt vía acme.sh

**Problema común:** cPanel con LiteSpeed NO soporta `.htaccess` para AutoSSL.

```bash
# Instalar acme.sh
ssh usuario@IP "curl https://get.acme.sh | sh"

# Emitir certificado
ssh usuario@IP "~/.acme.sh/acme.sh --issue -d sub.dominio.com -w /home/usuario/subdominio --force"

# Instalar certificado
ssh usuario@IP "~/.acme.sh/acme.sh --install-cert -d sub.dominio.com \
  --key-file /home/usuario/subdominio/ssl.key \
  --fullchain-file /home/usuario/subdominio/ssl.crt \
  --reloadcmd 'systemctl restart lsws'"

# Auto-renewal (cron automático de acme.sh)
# Verificar: crontab -l
```

### cPanel - AutoSSL (si funciona)

```bash
# Forzar renovación AutoSSL
ssh usuario@IP "/usr/local/cpanel/bin/autossl_check --notify-if-failing"

# Verificar estado
ssh usuario@IP "/usr/local/cpanel/bin/autossl_check --check-all"
```

### Plesk - Let's Encrypt

```bash
plesk bin certificate --install -domain dominio.com -letsencrypt true
```

### Forzar HTTPS con .htaccess

```apache
RewriteEngine On
RewriteCond %{HTTPS} off
RewriteRule ^(.*)$ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]
```

---

## 7. PHP Configuration

### Verificar versión PHP

```bash
# En servidor
php -v

# cPanel: puede haber múltiples versiones
# Seleccionar vía panel: MultiPHP Manager
```

### Configuración recomendada para ERP

```ini
upload_max_filesize = 512M
post_max_size = 512M
max_execution_time = 300
max_input_time = 300
memory_limit = 512M
display_errors = Off
log_errors = On
error_log = /home/usuario/logs/php-error.log
date.timezone = America/Guayaquil
```

### Composer

```bash
# Instalar composer si no existe
ssh usuario@IP "curl -sS https://getcomposer.org/installer | php"
ssh usuario@IP "mv composer.phar /usr/local/bin/composer"

# Instalar dependencias
ssh usuario@IP "cd /home/usuario/subdominio && composer install --no-dev --optimize-autoloader"
```

---

## 8. Troubleshooting

### Login falla

1. **Verificar que la tabla `access` o `usuarios` existe:**
   ```bash
   mariadb -u user -pPASS db -e "SHOW TABLES LIKE 'access';"
   mariadb -u user -pPASS db -e "SELECT COUNT(*) FROM access;"
   ```

2. **Verificar que el usuario existe:**
   ```bash
   mariadb -u user -pPASS db -e "SELECT * FROM access WHERE Usu_Ced='admin';"
   ```

3. **Verificar conexión a BD desde PHP:**
   ```php
   // Crear test.php temporal
   <?php
   $conn = new mysqli('localhost', 'user', 'pass', 'db');
   if ($conn->connect_error) die('Error: ' . $conn->connect_error);
   echo 'Conexión OK';
   ?>
   ```

4. **Verificar que `conexion-produccion/database.php` apunta a la BD correcta**

### Error 1044 Access Denied

```bash
# El usuario BD no tiene permisos. Re-asignar:
mariadb -u root -pROOTPASS -e "GRANT ALL ON usuario_bd.* TO 'usuario_bd'@'localhost';"
# O vía cPanel API:
api.grantPrivileges('usuario_bd', 'usuario_bd')
```

### Error 1146 Table doesn't exist

```bash
# La tabla no existe en la BD. Verificar que el dump correcto fue importado.
# Los dumps "backup_*.sql" suelen ser los correctos.
ls -la /ruta/proyecto/db/
```

### LiteSpeed no lee .htaccess

- LiteSpeed SÍ lee `.htaccess` por defecto (compatibilidad Apache)
- Si no funciona, verificar que el archivo está en el document root correcto
- Verificar sintaxis: `ls -la /home/usuario/subdominio/.htaccess`

### Document root incorrecto

```bash
# Verificar dónde están los archivos
ls -la /home/usuario/subdominio/
ls -la /home/usuario/public_html/subdominio/

# cPanel crea subdominios en /home/usuario/subdominio
# NO en /home/usuario/public_html/subdominio (a menos que se configure)
```

### Puerto SSH incorrecto

```bash
# Verificar puerto SSH desde cPanel:
# Seguridad → SSH Access → Ver puerto

# cPanel típicamente usa puertos no estándar
# Probar: 21098, 22098, 2222, etc.
```

### Permisos de archivos

```bash
# Establecer permisos correctos
ssh usuario@IP "find /home/usuario/subdominio -type f -exec chmod 644 {} \;"
ssh usuario@IP "find /home/usuario/subdominio -type d -exec chmod 755 {} \;"
```

---

## 9. Archivos del Proyecto

### Estructura

```
cpanel-exa/
├── .env                    ← Credenciales (NO commitear)
├── .env.example            ← Template de credenciales
├── src/
│   └── api.js              ← CpanelAPI class (272 líneas)
├── ssh/
│   └── codex_cpanel_exa    ← Llave SSH privada
├── deploy/
│   └── deploy.tgz          ← Último deploy
├── workflows/
│   ├── deploy-nextjs.mjs   ← Deploy Next.js
│   ├── quick-deploy.mjs    ← Deploy rápido
│   └── destroy-subdomain.mjs
├── deploy_erp.js           ← Script deploy ERP PHP
├── import_databases.js     ← Importación de dumps SQL
├── fix-master-import.mjs   ← Fix para dumps con CREATE DATABASE
├── skills.md               ← Este archivo
└── package.json
```

### Scripts de Deploy

| Archivo | Descripción |
|---------|-------------|
| `deploy_erp.js` | Deploy completo: subdominio + BD + archivos + config |
| `import_databases.js` | Importa dumps SQL vía SSH/SFTP |
| `fix-master-import.mjs` | Importa dumps filtrando CREATE DATABASE |
| `workflows/quick-deploy.mjs` | Deploy rápido vía API |

### Flujo típico de deploy

```bash
# 1. Preparar entorno
cp .env.example .env
# Editar .env con credenciales reales

# 2. Deploy completo
node deploy_erp.js

# 3. Importar BDs (si es necesario)
node import_databases.js

# 4. Verificar
curl -k https://subdominio.dominio.com/
```

---

## Notas Importantes

1. **cPanel siempre usa prefijos** en nombres de BD y usuarios: `usuario_BD`
2. **Los dumps SQL pueden fallar** si contienen `CREATE DATABASE nombre_real` — usar `sed` para filtrar
3. **LiteSpeed** (común en cPanel) lee `.htaccess` pero no soporta AutoSSL vía .htaccess
4. **acme.sh** es la forma más confiable de instalar SSL en servidores LiteSpeed
5. **Plesk** NO agrega prefijos a BDs, a diferencia de cPanel
6. **Siempre verificar** que el document root del subdominio apunta al directorio correcto
7. **Composer** debe ejecutarse en el servidor, no localmente, para dependencias nativas
