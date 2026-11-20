import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE_NAME } from "@/lib/auth/session";
import { checkBodySize } from "@/lib/bodyLimits";
import { checkSameOrigin } from "@/lib/originCheck";

// Duas responsabilidades, ambas SEM consultar o banco:
//
// 1. Paginas protegidas: checagem "otimista" - so olha se o cookie de sessao
//    existe. A validacao completa (expiracao, existencia real da sessao)
//    acontece no layout de (app) antes de renderizar qualquer dado - essa e a
//    linha de defesa real.
// 2. /api/*: antes de a rota rodar, recusa escrita vinda de outro site
//    (Origin diferente do host, 403, ver src/lib/originCheck.ts) e corpos
//    grandes demais (413, ver src/lib/bodyLimits.ts). A autenticacao das
//    rotas continua em cada rota.
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith("/api/")) {
    const origin = checkSameOrigin(request.method, request.headers);
    if (!origin.ok) {
      return NextResponse.json({ error: origin.error }, { status: 403 });
    }

    const body = checkBodySize(request.method, pathname, request.headers);
    if (!body.ok) {
      return NextResponse.json({ error: body.error }, { status: body.status });
    }
    return NextResponse.next();
  }

  const hasSessionCookie = request.cookies.has(SESSION_COOKIE_NAME);

  if (!hasSessionCookie) {
    const loginUrl = new URL("/login", request.url);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/api/:path*",
    "/onboarding/:path*",
    "/dashboard/:path*",
    "/empresa/:path*",
    "/financeiro/:path*",
    "/clientes/:path*",
    "/agenda/:path*",
    "/vendas/:path*",
    "/insights/:path*",
    "/caixa/:path*",
    "/assistente/:path*",
    "/configuracoes/:path*",
  ],
};
