import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/** Rutas públicas (marketing + auth + móvil QR). */
const PUBLIC_PATHS = [
  "/",
  "/precios",
  "/agendar-demo",
  "/iniciar-sesion",
  "/registro",
  "/comprar",
  "/movil",
  "/renovar",
];

const TOKEN_COOKIE = "sri_access_token";

/**
 * Next.js 16+ network boundary (formerly middleware).
 * Gates app pages via httpOnly JWT cookie; API routes use verifyAuth().
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const token = request.cookies.get(TOKEN_COOKIE)?.value;

  const isExactPublic = pathname === "/";
  const isPublicPrefix = PUBLIC_PATHS.some(
    (p) => p !== "/" && (pathname === p || pathname.startsWith(`${p}/`))
  );
  const isPublic =
    isExactPublic ||
    isPublicPrefix ||
    pathname.startsWith("/api") ||
    pathname === "/precios";

  if (isPublic) {
    // Autenticado en login/registro/home → dashboard
    if (
      token &&
      (pathname === "/" ||
        pathname === "/iniciar-sesion" ||
        pathname === "/registro")
    ) {
      return NextResponse.redirect(new URL("/panel", request.url));
    }
    // Con sesión, la compra del plan se completa desde Suscripción
    if (token && pathname === "/comprar") {
      const url = new URL("/suscripcion", request.url);
      const periodo = request.nextUrl.searchParams.get("periodo");
      if (periodo) url.searchParams.set("periodo", periodo);
      return NextResponse.redirect(url);
    }
    // Autenticado en precios puede seguir viendo marketing
    return NextResponse.next();
  }

  if (!token) {
    const loginUrl = new URL("/iniciar-sesion", request.url);
    loginUrl.searchParams.set("next", pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\..*).*)"],
};
