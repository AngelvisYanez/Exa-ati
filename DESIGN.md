# DESIGN.md — OFSERCONT IA / EXA-ATI

Generated for Impeccable Operate mode. Source of truth alongside `PRODUCT.md` and `src/app/globals.css`.

## Mode

**Operate** — task-first product UI. Clarity and density over marketing expression.

## Visual identity

| Token | Value | Use |
|-------|-------|-----|
| Brand accent | `#a02525` (`brand-red`) | Primary CTAs, active nav, focus |
| Accent text | `acento` | Red text and icons on surfaces; `brand-red` is for fills with white text |
| Active item | `activo` + `acento` | Current nav item, selected option |
| Neutrals | `brand-gray-*` | Text, borders, surfaces |
| Status | `exito` / `success-pale`, `aviso` / `aviso-pale`, `acento` / `error-pale` | Status only; always with icon and text (`StatusBadge`) |
| Surface | `bg-card` on `brand-gray-50` | Never `bg-white` / raw hex: it breaks dark mode |
| Radius | ~8–12px (`rounded-lg` / `rounded-xl`) | Controls and panels |
| Shadow | `shadow-2xs` / `shadow-sm` | Subtle elevation only |

**Do not use:** purple/indigo gradients, glassmorphism, dark mode as default, nested cards, decorative glow.

### Light and dark

Light is the default. Dark is the `.dark` class on `<html>`, chosen by the user (never from the OS). All values live as variables in `globals.css` (`:root` and `.dark`). The switch is in the topbar and covers every screen under `src/app/(app)`; public pages stay light. Never use `bg-white` or raw amber/green/gray Tailwind classes in the app: use `bg-card`, `text-acento`, `aviso*`, `exito*`, `info*`. Behind white text use `exito-solido`, `aviso-solido`, `info-solido` or `panel-oscuro`. Wrap content that must stay light (QR, WhatsApp preview) in `.tema-claro`. Dialogs and drawers use a plain `bg-black/50` backdrop.

## Typography

- UI: **DM Sans** (sans)
- Mono (RUC, claves): **DM Mono**
- Scale: tight ~1.125 ratio; page titles ~base–lg semibold; labels 13–14px sentence case; nothing below 12px

## Layout patterns

- App shell: `Sidebar` + `Topbar` + content (`ui-page` padding)
- `Sidebar`: 248px open, 72px collapsed (icons, flyouts for submenus); the choice is remembered. Use the `encogido:` variant for collapsed styles
- `Topbar`: active company on the left; SRI status, assistant and notifications on the right. Pass `hideTitle` when the page renders its own H1
- `FranjaCifras` for period totals (one strip, not separate cards); `ListaComprobantes` for documents (table when it fits, list when it does not)
- Prefer shared primitives: `PageHeader`, `EmptyState`, `Button`, `Input`, `StatusBadge`, `KpiCard`
- One H1 per page (`PageHeader`); Topbar title = context/breadcrumb, avoid duplicating the same string as a second H1
- Tables are first-class; empty states explain the next action

## Navigation by plan

| Plan | Nav emphasis |
|------|----------------|
| Emprendedor | Dashboard, Emitir, Documentos, Contactos, CxC/CxP, Inventario/POS, Chat, Config |
| Contador | + Contabilidad, Control tributario, Declaraciones, eCommerce/Guías |
| Despacho | + Nómina, Auditoría IA, Admin roles/usuarios |

Hidden modules must not appear as dead links. Upgrade copy when a cupo or module is blocked.

## Motion

150–250ms, state-driven (hover, open, active). No orchestrated page-load choreography.

## Components checklist (ola 1+)

- [x] Filter featured modules by `hasModule` / plan
- [x] Logout via `AuthContext.logout` everywhere
- [ ] Adopt `PageHeader` on remaining hub pages
- [x] BottomNav: Inicio, Documentos, Emitir, Asistente, Más
- [ ] Plan badge in Topbar user menu
