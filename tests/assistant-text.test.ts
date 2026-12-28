import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AssistantText } from '@/components/assistant/AssistantText';

const render = (texto: string) => renderToStaticMarkup(createElement(AssistantText, null, texto));

describe('texto del asistente', () => {
  it('muestra negritas, listas y tablas en vez de sus símbolos', () => {
    const html = render('**Ganaste** esto:\n\n| Cliente | Total |\n|---|---|\n| Ana | $5 |\n\n- uno');
    expect(html).toContain('<strong>Ganaste</strong>');
    expect(html).toMatch(/<td[^>]*>Ana<\/td>/);
    expect(html).toMatch(/<li>uno<\/li>/);
    expect(html).not.toMatch(/\*\*|\|/);
  });
  it('conserva los saltos de línea simples', () => {
    expect(render('Uno.\nDos.')).toMatch(/<p class="whitespace-pre-line">Uno\.\nDos\.<\/p>/);
  });
  it('no interpreta HTML, descarta imágenes y solo enlaza a módulos', () => {
    const html = render('<script>x</script> aviso\n\n![i](https://malo.test/a.png) [fuera](https://malo.test) [api](/api/usuarios) [Gastos](/gastos)');
    expect(html).not.toMatch(/<script|<img|malo\.test|\/api\//);
    expect(html).toContain('&lt;script&gt;x&lt;/script&gt; aviso');
    expect(html).toContain('fuera');
    expect(html).toMatch(/<a [^>]*href="\/gastos"[^>]*>Gastos<\/a>/);
  });
});
