import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";
const isProd = process.env.NODE_ENV === "production";

// Content-Security-Policy no modelo "sem nonce" do guia do Next
// (node_modules/next/dist/docs/01-app/02-guides/content-security-policy.md).
// 'unsafe-inline' em script-src e necessario hoje pelo script inline da
// sidebar (src/app/layout.tsx) e pelo next-themes - trocar por nonce e uma
// etapa futura. 'unsafe-eval' so em dev (React usa eval para as pilhas de
// erro). Fontes de next/font/google sao servidas pelo proprio app, entao
// 'self' basta. upgrade-insecure-requests so em producao: em dev ele
// quebraria o acesso pela LAN via http (allowedDevOrigins abaixo).
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isProd ? ["upgrade-insecure-requests"] : []),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  // Redundante com frame-ancestors 'none', mas cobre navegadores antigos
  // (protecao contra clickjacking: o app nao pode ser embutido em iframe).
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  // HSTS so em producao: em dev (http://localhost) ele faria o navegador
  // exigir https para o host inteiro.
  ...(isProd ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }] : []),
];

const nextConfig: NextConfig = {
  // Headers de seguranca. A regra de /reset-password vem DEPOIS de proposito:
  // quando duas regras definem a mesma chave, a ultima vence (doc de
  // headers do Next). O token de recuperacao esta no caminho da URL, entao
  // essa pagina nao envia Referer para lugar nenhum.
  async headers() {
    return [
      { source: "/(.*)", headers: securityHeaders },
      { source: "/reset-password/:path*", headers: [{ key: "Referrer-Policy", value: "no-referrer" }] },
    ];
  },
  // So o servidor do Playwright define NEXT_DIST_DIR (".next-test"): dois
  // `next dev` nao compartilham a mesma pasta de build (lock em .next/dev).
  distDir: process.env.NEXT_DIST_DIR || ".next",
  // Permite acessar o dev server via IP da LAN (ex.: celular testando touch)
  // - sem isso o Next 16 bloqueia em silêncio requisições cross-origin a
  // recursos internos de dev (HMR, navegação RSC), então o login parecia
  // "não autenticar" sem nenhum erro visível.
  allowedDevOrigins: ["192.168.0.233"],
  // Default é bottom-left, que colide com os controles fixos do rodapé da
  // Sidebar (tema/Sair/recolher) nessa esquina; top-right colide com o botão
  // "Sair" fixo do onboarding (OnboardingWizard.tsx). bottom-right é a única
  // esquina sem nenhum elemento fixo hoje (só afeta o dev overlay, não
  // existe em produção, mas quebrava cliques nos testes E2E, que rodam
  // contra `next dev`).
  devIndicators: {
    position: "bottom-right",
  },
  // A aba "Visao geral" do Financeiro foi removida (o Dashboard ja mostra o
  // mesmo conteudo) - a raiz do modulo cai na primeira aba. Temporario (307)
  // de proposito: o destino pode mudar, e um 308 ficaria em cache no
  // navegador/CDN. A query string (ex.: ?period=LAST_MONTH) e repassada.
  async redirects() {
    return [{ source: "/financeiro", destination: "/financeiro/receitas", permanent: false }];
  },
};

export default nextConfig;
