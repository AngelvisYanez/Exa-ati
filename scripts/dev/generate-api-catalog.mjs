/** Generate the HTTP route inventory from Next.js route handlers. */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const apiDir = path.join(root, 'src/app/api');
const outputPath = path.join(root, 'docs/API_ENDPOINTS.md');
const methods = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'];

function filesIn(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(dir, entry.name);
    return entry.isDirectory() ? filesIn(fullPath) : entry.name === 'route.ts' ? [fullPath] : [];
  });
}

function isExported(node) {
  return node.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword);
}

function exportedMethods(filePath) {
  const source = ts.createSourceFile(filePath, readFileSync(filePath, 'utf8'), ts.ScriptTarget.Latest, true);
  const found = new Set();
  for (const statement of source.statements) {
    if (!isExported(statement)) continue;
    if (ts.isFunctionDeclaration(statement) && statement.name && methods.includes(statement.name.text)) {
      found.add(statement.name.text);
    }
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (ts.isIdentifier(declaration.name) && methods.includes(declaration.name.text)) {
          found.add(declaration.name.text);
        }
      }
    }
  }
  return methods.filter((method) => found.has(method));
}

const routes = filesIn(apiDir).map((filePath) => {
  const relative = path.relative(apiDir, filePath).replaceAll('\\', '/');
  const segments = relative.split('/').slice(0, -1);
  return {
    group: segments[0],
    route: `/api/${segments.map((segment) => segment.replace(/^\[(.+)\]$/, ':$1')).join('/')}`,
    source: `../src/app/api/${relative.replaceAll('[', '%5B').replaceAll(']', '%5D')}`,
    methods: exportedMethods(filePath),
  };
}).sort((a, b) => a.route.localeCompare(b.route, 'en'));

const missingMethods = routes.filter((route) => route.methods.length === 0);
if (missingMethods.length) {
  throw new Error(`Routes without exported HTTP methods: ${missingMethods.map((route) => route.route).join(', ')}`);
}

const operationCount = routes.reduce((sum, route) => sum + route.methods.length, 0);
const lines = [
  '# Catálogo de endpoints HTTP',
  '',
  '> Generado desde `src/app/api/**/route.ts` por `npm run docs:api`. No editar manualmente.',
  '> Este catálogo cubre rutas y métodos. Para contratos de solicitud y respuesta ver [API_REFERENCE.md](API_REFERENCE.md) y el código enlazado.',
  '',
  `**${routes.length} rutas; ${operationCount} operaciones HTTP declaradas.**`,
  '',
];

for (const group of [...new Set(routes.map((route) => route.group))]) {
  lines.push(`## ${group}`, '', '| Métodos | Ruta | Implementación |', '|---|---|---|');
  for (const route of routes.filter((entry) => entry.group === group)) {
    lines.push(`| ${route.methods.join(', ')} | \`${route.route}\` | [route.ts](${route.source}) |`);
  }
  lines.push('');
}

const output = `${lines.join('\n')}\n`;
if (process.argv.includes('--check')) {
  let current = '';
  try { current = readFileSync(outputPath, 'utf8'); } catch { /* missing catalog */ }
  if (current !== output) {
    console.error('docs/API_ENDPOINTS.md is out of date. Run npm run docs:api.');
    process.exitCode = 1;
  } else {
    console.log(`API catalog current: ${routes.length} routes, ${operationCount} operations.`);
  }
} else {
  writeFileSync(outputPath, output);
  console.log(`Wrote docs/API_ENDPOINTS.md: ${routes.length} routes, ${operationCount} operations.`);
}
