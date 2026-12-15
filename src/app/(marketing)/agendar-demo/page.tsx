import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { ArrowUpRight, CalendarDays, Check, Video } from "lucide-react";
import DemoBooking from "@/components/marketing/DemoBooking";
import { currentDemoDate } from "@/lib/demo-agenda";

const title = "Agenda una demo en vivo";
const description = "Reserva un cupo para conocer la facturación electrónica SRI, el punto de venta y el inventario de EXA ATI.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/agendar-demo" },
  openGraph: { title, description, url: "/agendar-demo" },
  twitter: { title, description },
};

export default async function AgendarDemoPage() {
  await connection();
  const today = currentDemoDate();

  return (
    <main id="main-content" className="bg-[#f5f2ee] px-4 pb-16 pt-24 text-brand-gray-900 sm:px-6 sm:pb-24 sm:pt-32">
      <div className="mx-auto grid max-w-7xl items-start gap-4 lg:grid-cols-[minmax(0,0.75fr)_minmax(0,1.25fr)] lg:gap-6">
        <section className="overflow-hidden rounded-[1.75rem] bg-[#281a1a] bg-[radial-gradient(ellipse_at_top_right,#6d2a2b,transparent_70%)] p-6 text-white sm:p-9 lg:p-10">
          <p className="inline-flex items-center gap-2 text-sm font-medium text-[#f5d4ce]">
            <Video className="size-4" aria-hidden /> En vivo, en español
          </p>
          <h1 className="mt-5 max-w-md text-4xl font-bold leading-[1.05] tracking-tight sm:text-5xl">
            Agenda una demo <span className="text-[#ffc0ae]">de EXA ATI</span>
          </h1>
          <p className="mt-5 max-w-sm text-base leading-relaxed text-[#f4dfda]">
            Conoce la plataforma con nuestro equipo y resuelve tus preguntas durante la sesión.
          </p>
          <ul className="mt-8 grid gap-4 border-t border-white/20 pt-6 text-sm sm:text-base">
            {["Facturación electrónica y comprobantes del SRI", "Punto de venta e inventario", "Cobros y asistente tributario con IA"].map((topic) => (
              <li key={topic} className="flex items-start gap-3">
                <Check className="mt-0.5 size-4 shrink-0 text-[#ffc0ae]" aria-hidden /> {topic}
              </li>
            ))}
          </ul>
          <p className="mt-9 flex items-center gap-2 text-sm text-[#f5d4ce]">
            <CalendarDays className="size-4 shrink-0" aria-hidden /> Sesiones gratuitas con cupos limitados
          </p>
        </section>

        <div className="min-w-0">
          <DemoBooking today={today} />
          <p className="mt-5 px-1 text-sm text-brand-gray-700">
            ¿Tienes una consulta?{" "}
            <Link href="/#contacto" className="inline-flex items-center gap-1 font-semibold text-brand-red underline underline-offset-4">
              Escríbenos <ArrowUpRight className="size-3.5" aria-hidden />
            </Link>
          </p>
        </div>
      </div>
    </main>
  );
}
