"use client";

import { useState } from "react";
import type { FieldErrors, UseFormRegister } from "react-hook-form";
import { Building2, Eye, EyeOff, Lock, Mail, MapPin, Phone, User } from "lucide-react";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import type { RegisterInput } from "@/lib/schemas/auth";

const INPUT_CLASS = "h-11 w-full rounded-lg border border-brand-gray-200 bg-white text-base sm:text-sm text-brand-gray-900 focus:outline-2 focus:outline-offset-1 focus:outline-brand-red";

/** Datos de la cuenta y la empresa, compartidos por la prueba gratis y la compra de un plan. */
export default function DatosCuentaFields({
  register,
  errors,
}: {
  register: UseFormRegister<RegisterInput>;
  errors: FieldErrors<RegisterInput>;
}) {
  const [showPassword, setShowPassword] = useState(false);
  return (
    <FieldGroup>
      <div className="grid gap-4 md:grid-cols-2">
        <Field data-invalid={!!errors.nombre || undefined}>
          <FieldLabel htmlFor="register-nombre">Nombre completo</FieldLabel>
          <div className="relative group">
            <User
              className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-brand-gray-400 group-focus-within:text-brand-red transition-colors"
              aria-hidden
            />
            <input
              id="register-nombre"
              type="text"
              autoComplete="name"
              className={`${INPUT_CLASS} pl-9 pr-3`}
              placeholder="Tu nombre"
              {...register("nombre")}
            />
          </div>
          <FieldError errors={[errors.nombre]} />
        </Field>

        <Field data-invalid={!!errors.email || undefined}>
          <FieldLabel htmlFor="register-email">Correo electrónico</FieldLabel>
          <div className="relative group">
            <Mail
              className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-brand-gray-400 group-focus-within:text-brand-red transition-colors"
              aria-hidden
            />
            <input
              id="register-email"
              type="email"
              autoComplete="email"
              inputMode="email"
              className={`${INPUT_CLASS} pl-9 pr-3`}
              placeholder="tu@email.com"
              {...register("email")}
            />
          </div>
          <FieldError errors={[errors.email]} />
        </Field>
      </div>

      <Field data-invalid={!!errors.razonSocial || undefined}>
        <FieldLabel htmlFor="register-empresa">Razón social / empresa</FieldLabel>
        <div className="relative group">
          <Building2
            className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-brand-gray-400 group-focus-within:text-brand-red transition-colors"
            aria-hidden
          />
          <input
            id="register-empresa"
            type="text"
            autoComplete="organization"
            className={`${INPUT_CLASS} pl-9 pr-3`}
            placeholder="Nombre de tu negocio"
            {...register("razonSocial")}
          />
        </div>
        <FieldError errors={[errors.razonSocial]} />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field data-invalid={!!errors.ruc || undefined}>
          <FieldLabel htmlFor="register-ruc">RUC (opcional)</FieldLabel>
          <input
            id="register-ruc"
            type="text"
            inputMode="numeric"
            autoComplete="off"
            className={`${INPUT_CLASS} px-3 font-mono`}
            placeholder="13 dígitos"
            {...register("ruc")}
          />
          <FieldError errors={[errors.ruc]} />
        </Field>
        <Field data-invalid={!!errors.telefono || undefined}>
          <FieldLabel htmlFor="register-tel">Teléfono</FieldLabel>
          <div className="relative">
            <Phone
              className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-brand-gray-400"
              aria-hidden
            />
            <input
              id="register-tel"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              className={`${INPUT_CLASS} pl-9 pr-3`}
              placeholder="09xxxxxxxx"
              {...register("telefono")}
            />
          </div>
          <FieldError errors={[errors.telefono]} />
        </Field>
        <Field
          data-invalid={!!errors.ciudad || undefined}
          className="sm:col-span-2 lg:col-span-1"
        >
          <FieldLabel htmlFor="register-ciudad">Ciudad</FieldLabel>
          <div className="relative">
            <MapPin
              className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-brand-gray-400"
              aria-hidden
            />
            <input
              id="register-ciudad"
              type="text"
              autoComplete="address-level2"
              className={`${INPUT_CLASS} pl-9 pr-3`}
              placeholder="Quito"
              {...register("ciudad")}
            />
          </div>
          <FieldError errors={[errors.ciudad]} />
        </Field>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Field data-invalid={!!errors.password || undefined}>
          <FieldLabel htmlFor="register-password">Contraseña</FieldLabel>
          <div className="relative group">
            <Lock
              className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-brand-gray-400 group-focus-within:text-brand-red transition-colors"
              aria-hidden
            />
            <input
              id="register-password"
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              className={`${INPUT_CLASS} pl-9 pr-11`}
              placeholder="Mínimo 6 caracteres"
              {...register("password")}
            />
            <button
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 size-9 flex items-center justify-center text-brand-gray-400 hover:text-brand-gray-600 cursor-pointer rounded-md"
              aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
            >
              {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
            </button>
          </div>
          <FieldError errors={[errors.password]} />
        </Field>
        <Field data-invalid={!!errors.confirmPassword || undefined}>
          <FieldLabel htmlFor="register-confirm">Confirmar contraseña</FieldLabel>
          <div className="relative group">
            <Lock
              className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-brand-gray-400 group-focus-within:text-brand-red transition-colors"
              aria-hidden
            />
            <input
              id="register-confirm"
              type="password"
              autoComplete="new-password"
              className={`${INPUT_CLASS} pl-9 pr-3`}
              placeholder="Repite tu contraseña"
              {...register("confirmPassword")}
            />
          </div>
          <FieldError errors={[errors.confirmPassword]} />
        </Field>
      </div>
    </FieldGroup>
  );
}
