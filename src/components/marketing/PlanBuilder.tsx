import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Check, Minus, Plus } from "lucide-react";
import { getPlanPrice, type PlanPeriod } from "@/lib/plans";
import { PLAN_FEATURES, recommendPlan, type PlanFeature, type PublicPlan } from "@/lib/public-plans";
import { formatPlanPrice, planRegistrationHref } from "./plan-display";

const STEPPER_BUTTON =
  "grid size-11 shrink-0 place-items-center rounded-xl border border-brand-gray-200 bg-white text-brand-gray-900 hover:border-brand-red hover:text-brand-red focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red disabled:opacity-40";

export default function PlanBuilder({
  plans,
  period,
  loading,
}: {
  plans: readonly PublicPlan[];
  period: PlanPeriod;
  loading: boolean;
}) {
  const [companyInput, setCompanyInput] = useState("1");
  const [features, setFeatures] = useState<PlanFeature[]>([]);
  const companies = Number(companyInput);
  const validCompanies = Number.isSafeInteger(companies) && companies >= 1;
  const recommendation =
    validCompanies && !loading ? recommendPlan(plans, companies, features, period) : undefined;
  const selectedFeatures = PLAN_FEATURES.filter((feature) => features.includes(feature.id));
  const periodLabel = period === "anual" ? "año" : "mes";

  function toggleFeature(feature: PlanFeature) {
    setFeatures((current) =>
      current.includes(feature) ? current.filter((id) => id !== feature) : [...current, feature],
    );
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
      <div className="rounded-[1.75rem] bg-white p-5 ring-1 ring-brand-gray-200 sm:p-8">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-brand-gray-200 pb-6">
          <div>
            <label htmlFor="plan-companies" className="text-lg font-extrabold text-brand-gray-900">
              ¿Cuántas empresas administras?
            </label>
            <p id="plan-companies-hint" className="mt-1 text-sm text-brand-gray-600">
              Cuenta una empresa por cada RUC.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className={STEPPER_BUTTON}
              aria-label="Quitar una empresa"
              disabled={!validCompanies || companies === 1}
              onClick={() => setCompanyInput(String(companies - 1))}
            >
              <Minus className="size-4" aria-hidden="true" />
            </button>
            <input
              id="plan-companies"
              type="number"
              inputMode="numeric"
              min={1}
              max={Number.MAX_SAFE_INTEGER}
              step={1}
              value={companyInput}
              onChange={(event) => setCompanyInput(event.target.value)}
              aria-invalid={!validCompanies}
              aria-describedby={
                validCompanies ? "plan-companies-hint" : "plan-companies-hint plan-companies-error"
              }
              className="h-11 w-24 appearance-none rounded-xl border border-brand-gray-200 bg-brand-gray-50 px-2 text-center text-base font-bold tabular-nums text-brand-gray-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
            />
            <button
              type="button"
              className={STEPPER_BUTTON}
              aria-label="Añadir una empresa"
              disabled={companies === Number.MAX_SAFE_INTEGER}
              onClick={() => setCompanyInput(String(validCompanies ? companies + 1 : 1))}
            >
              <Plus className="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <fieldset className="mt-6 min-w-0">
          <legend className="mb-3 text-lg font-extrabold text-brand-gray-900">
            ¿Qué funciones necesitas?
          </legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {PLAN_FEATURES.map((feature) => (
              <label
                key={feature.id}
                className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border border-brand-gray-200 px-3 py-2 text-sm font-semibold text-brand-gray-800 has-checked:border-brand-red has-checked:bg-brand-red-subtle"
              >
                <input
                  type="checkbox"
                  checked={features.includes(feature.id)}
                  onChange={() => toggleFeature(feature.id)}
                  className="size-4 shrink-0 accent-brand-red focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-red"
                />
                {feature.label}
              </label>
            ))}
          </div>
        </fieldset>
      </div>

      <div className="flex flex-col rounded-[1.75rem] bg-brand-gray-900 p-5 text-white sm:p-8">
        <h3 className="text-xl font-extrabold">Tu plan</h3>
        <div role="status" aria-atomic="true" className="mt-4 flex-1">
          {recommendation ? (
            <>
              <p className="text-sm font-semibold text-white/75">Recomendado para ti</p>
              <p className="mt-1 text-2xl font-extrabold">{recommendation.nombre}</p>
              <p className="mt-3">
                <span className="text-4xl font-extrabold tracking-tight tabular-nums">
                  {formatPlanPrice(getPlanPrice(recommendation, period))}
                </span>{" "}
                <span className="text-sm font-semibold text-white/75">/ {periodLabel}</span>
              </p>
              <p className="mt-4 border-t border-white/20 pt-4 text-sm text-white/85">
                Incluye hasta {recommendation.maxEmpresas}{" "}
                {recommendation.maxEmpresas === 1 ? "empresa" : "empresas"}
              </p>
              {selectedFeatures.length > 0 && (
                <ul className="mt-3 space-y-2">
                  {selectedFeatures.map((feature) => (
                    <li key={feature.id} className="flex items-center gap-2 text-sm text-white/85">
                      <Check className="size-4 shrink-0" aria-hidden="true" />
                      {feature.label}
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : !validCompanies ? (
            <p id="plan-companies-error" className="text-sm text-white/85">Ingresa una cantidad entera de empresas, mayor o igual a uno.</p>
          ) : loading ? (
            <p className="text-sm text-white/85">Cargando planes…</p>
          ) : (
            <p className="text-sm text-white/85">Ningún plan publicado cubre tu selección. Un asesor puede ayudarte a encontrar una opción.</p>
          )}
        </div>
        {validCompanies && !loading && (
          <Link
            href={recommendation ? planRegistrationHref(recommendation.codigo, period) : "#contacto"}
            className="mt-6 inline-flex min-h-11 items-center justify-between gap-3 rounded-full bg-white px-4 py-2 text-sm font-bold text-brand-gray-900 hover:bg-brand-gray-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            {recommendation ? `Comprar ${recommendation.nombre}` : "Hablar con un asesor"}
            <ArrowUpRight className="size-4 shrink-0 text-brand-red" aria-hidden="true" />
          </Link>
        )}
      </div>
    </div>
  );
}
