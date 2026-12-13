"use client";

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { AssistantSurface } from '@/components/assistant/AssistantSurface';
import Topbar from '@/components/layout/Topbar';

function FullAssistant() {
  const question = useSearchParams().get('q')?.trim();
  return <AssistantSurface key={question ?? ''} initialQuestion={question} />;
}

export default function AssistantPage() {
  return (
    <>
      <Topbar title="Asistente IA" />
      <main className="h-[calc(100dvh-8rem)] min-h-80 md:h-[calc(100dvh-4.5rem)]">
        <Suspense fallback={<p className="p-4 text-sm text-muted-foreground">Cargando asistente…</p>}>
          <FullAssistant />
        </Suspense>
      </main>
    </>
  );
}
