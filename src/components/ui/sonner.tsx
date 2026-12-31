"use client"

import { useTemaVisible } from "@/lib/preferencias-ui"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"

// En claro, los textos de Sonner no llegan a 4.5:1 sobre su fondo.
const TEXTOS_CLAROS = { "--success-text": "#166534", "--warning-text": "#854d0e", "--error-text": "#b91c1c" }

const Toaster = ({ ...props }: ToasterProps) => {
  const oscuro = useTemaVisible()
  return (
    <Sonner
      theme={oscuro ? "dark" : "light"}
      className="toaster group"
      icons={{
        success: (
          <CircleCheckIcon className="size-4" />
        ),
        info: (
          <InfoIcon className="size-4" />
        ),
        warning: (
          <TriangleAlertIcon className="size-4" />
        ),
        error: (
          <OctagonXIcon className="size-4" />
        ),
        loading: (
          <Loader2Icon className="size-4 animate-spin" />
        ),
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
          ...(oscuro ? {} : TEXTOS_CLAROS),
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: "cn-toast",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
