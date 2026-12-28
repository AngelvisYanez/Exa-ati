import type { ReactNode } from 'react';
import Link from 'next/link';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { moduleLink } from '@/lib/assistant-results';

const heading = ({ children }: { children?: ReactNode }) => <p className="font-semibold">{children}</p>;

/** Respuesta del asistente con formato. El HTML se muestra como texto, las imágenes se descartan y solo se enlaza a módulos de la aplicación. */
export function AssistantText({ children, onNavigate }: { children: string; onNavigate?: () => void }) {
  return (
    <div className="min-w-0 space-y-3 break-words text-sm leading-relaxed">
      <ReactMarkdown
        disallowedElements={['img']}
        remarkPlugins={[[remarkGfm, { singleTilde: false }]]}
        components={{
          h1: heading, h2: heading, h3: heading, h4: heading, h5: heading, h6: heading,
          p: ({ children }) => <p className="whitespace-pre-line">{children}</p>,
          ul: ({ children }) => <ul className="list-disc space-y-1 pl-5">{children}</ul>,
          ol: ({ children, start }) => <ol start={start} className="list-decimal space-y-1 pl-5">{children}</ol>,
          a: ({ href, children }) => href && moduleLink(href)
            ? <Link href={href} onClick={onNavigate} className="font-semibold text-brand-red underline">{children}</Link>
            : <>{children}</>,
          pre: ({ children }) => <pre className="overflow-x-auto">{children}</pre>,
          table: ({ children }) => <div tabIndex={0} role="region" aria-label="Tabla de la respuesta" className="overflow-x-auto rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-brand-red"><table className="w-full border-collapse text-left tabular-nums">{children}</table></div>,
          th: ({ children }) => <th scope="col" className="border-b border-border px-2 py-1.5 font-semibold">{children}</th>,
          td: ({ children }) => <td className="border-b border-border px-2 py-1.5">{children}</td>,
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
