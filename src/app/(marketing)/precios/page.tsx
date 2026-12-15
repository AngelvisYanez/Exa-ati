import Link from "next/link";
import PreciosPlanes from "@/components/marketing/PreciosPlanes";
import AccountantPricing from "@/components/marketing/AccountantPricing";

export default function PreciosPage() {
  return (
    <main id="main-content" className="pb-12 pt-28 sm:pt-32">
      <h1 className="px-4 text-center text-3xl font-extrabold tracking-tight sm:text-4xl">Planes EXA ATI</h1>
      <div className="mt-4 flex justify-center px-4">
        <Link href="#contadores" className="inline-flex min-h-11 items-center rounded-full border border-brand-gray-200 bg-white px-4 text-sm font-bold text-brand-red hover:border-brand-red">
          Ver planes para contadores
        </Link>
      </div>
      <PreciosPlanes titulo={false} />
      <AccountantPricing />
      <p className="mt-8 px-4 text-center text-sm text-brand-gray-600">
        ¿Ya tienes cuenta? <Link href="/iniciar-sesion" className="font-bold text-brand-red underline">Inicia sesión</Link> para gestionar tu suscripción.
      </p>
    </main>
  );
}
