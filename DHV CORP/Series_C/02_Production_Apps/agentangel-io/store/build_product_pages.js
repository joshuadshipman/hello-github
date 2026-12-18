#!/usr/bin/env node
/**
 * build_product_pages.js — SD-STORE-SEO-04 (2026-08-19)
 * Generates per-SKU indexable product pages (EN + ES, hreflang-paired),
 * an ES store index, sitemap.xml and robots.txt into public/.
 *
 * Regenerate, never hand-edit the output pages. public/index.html is generated too (from
 * index_template.html, cards gated per SKU on release_state + stripe_link_status).
 * Only SKUs whose release_state.json entry is released:true AND whose
 * stripe_link_status.json entry is link_active:true are emitted.
 * Excluded SKUs are printed with the reason (silent-skip ban).
 */
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const PUB = path.join(ROOT, 'public');
const ORIGIN = 'https://whitelabelstore.vercel.app';

const links = JSON.parse(fs.readFileSync(path.join(ROOT, 'stripe_links.json'), 'utf8'));
const release = JSON.parse(fs.readFileSync(path.join(ROOT, 'release_state.json'), 'utf8')).skus;
const linkStatus = JSON.parse(fs.readFileSync(path.join(ROOT, 'stripe_link_status.json'), 'utf8')).skus;

// ---------------------------------------------------------------- content ---
const PRODUCTS = [
  {
    sku: 'axirate_demo',
    slug: 'call-transcript-audit-tool',
    en: {
      title: 'Offline Call Transcript Audit Tool | AgentAngel.io',
      metaDesc: 'Browser-based call transcript audit tool. Score FNOL and call-center transcripts against a weighted QA rulepack, 100% offline. One-time $39.',
      h1: 'Offline Call Transcript Audit Utility',
      tagline: 'Score call transcripts against a configurable weighted QA rulepack - entirely in your browser, entirely offline.',
      whoFor: 'For QA leads, claims-intake managers and call-center supervisors who need transcript scoring without sending call data to a vendor cloud.',
      inside: [
        'Single-file browser tool - open it locally, no install, no server, no account',
        '9-rule FNOL-intake rulepack included, editable in-page as validated JSON',
        'English and Spanish cues on every rule, with per-call language detection',
        'No score floor and no fabricated defaults - unreadable calls are withheld as NOT_AUDITABLE, never guessed',
        'Bilingual interface, CSV export, and the same engine usable from Node',
        '15-test suite included so you can prove it works before you rely on it',
      ],
      delivery: 'Instant download after Stripe checkout. Your download link is issued the moment Stripe confirms payment and can be re-issued any time from your receipt page.',
      cta: 'Buy and download - $39',
    },
    es: {
      title: 'Herramienta de Auditoria de Transcripciones | AgentAngel.io',
      metaDesc: 'Herramienta de auditoria de transcripciones de llamadas en el navegador. Evalue transcripciones FNOL y de call center sin conexion. Pago unico $39.',
      h1: 'Utilidad de Auditoria de Transcripciones de Llamadas sin Conexion',
      tagline: 'Evalue transcripciones de llamadas con un paquete de reglas ponderado y configurable - todo en su navegador, todo sin conexion.',
      whoFor: 'Para lideres de calidad, gerentes de admision de reclamos y supervisores de call center que necesitan puntuar transcripciones sin enviar datos de llamadas a la nube de un proveedor.',
      inside: [
        'Herramienta de un solo archivo para el navegador - abrala localmente, sin instalacion, sin servidor, sin cuenta',
        'Paquete de 9 reglas de admision FNOL incluido, editable en la pagina como JSON validado',
        'Senales en ingles y espanol en cada regla, con deteccion de idioma por llamada',
        'Sin piso de puntuacion ni valores inventados - las llamadas ilegibles se retienen como NOT_AUDITABLE, nunca se adivinan',
        'Interfaz bilingue, exportacion CSV, y el mismo motor utilizable desde Node',
        'Suite de 15 pruebas incluida para comprobar que funciona antes de confiar en ella',
      ],
      delivery: 'Descarga instantanea despues del pago con Stripe. Su enlace de descarga se emite en cuanto Stripe confirma el pago y puede reemitirse en cualquier momento desde su pagina de recibo.',
      cta: 'Comprar y descargar - $39',
    },
  },
  {
    sku: 'prompt_mastery',
    slug: 'ai-prompts-for-software-engineers',
    en: {
      title: '50 AI Prompts for Software Engineers | AgentAngel.io',
      metaDesc: 'Prompt engineering pack for software engineers: 50 production-grade system prompts for TypeScript, SQL, OpenAPI specs and Jest. One-time $49.',
      h1: 'Developer Prompt Engineering Mastery Pack',
      tagline: '50 production-grade system prompts for working software engineers - copy, paste, ship.',
      whoFor: 'For developers who use AI assistants daily and want repeatable, reviewed prompts instead of improvising the same request every time.',
      inside: [
        '50 full system prompts in one organized pack (62 KB of prompt text, counted by an automated gate)',
        'TypeScript conversion and strict-typing prompts',
        'SQL query optimization and review prompts',
        'OpenAPI spec generation prompts',
        'Jest test-suite generation prompts',
        'Each prompt states its intended model context and expected output shape',
      ],
      delivery: 'Instant download after Stripe checkout. Your download link is issued the moment Stripe confirms payment and can be re-issued any time from your receipt page.',
      cta: 'Buy and download - $49',
    },
    es: {
      title: '50 Prompts de IA para Ingenieros de Software | AgentAngel.io',
      metaDesc: 'Pack de prompt engineering para desarrolladores: 50 prompts de sistema de nivel produccion para TypeScript, SQL, OpenAPI y Jest. Pago unico $49.',
      h1: 'Pack Maestro de Prompt Engineering para Desarrolladores',
      tagline: '50 prompts de sistema de nivel produccion para ingenieros de software en activo - copiar, pegar, entregar.',
      whoFor: 'Para desarrolladores que usan asistentes de IA a diario y quieren prompts repetibles y revisados en lugar de improvisar la misma peticion cada vez.',
      inside: [
        '50 prompts de sistema completos en un pack organizado (62 KB de texto de prompts, contados por una puerta automatizada)',
        'Prompts de conversion a TypeScript y tipado estricto',
        'Prompts de optimizacion y revision de consultas SQL',
        'Prompts de generacion de especificaciones OpenAPI',
        'Prompts de generacion de suites de pruebas Jest',
        'Cada prompt indica su contexto de modelo previsto y la forma esperada de la salida',
      ],
      delivery: 'Descarga instantanea despues del pago con Stripe. Su enlace de descarga se emite en cuanto Stripe confirma el pago y puede reemitirse en cualquier momento desde su pagina de recibo.',
      cta: 'Comprar y descargar - $49',
    },
  },
  {
    sku: 'saas_starter',
    slug: 'micro-saas-starter-kit',
    en: {
      title: 'Micro-SaaS Starter Kit - Node.js & Stripe | AgentAngel.io',
      metaDesc: 'Zero-dependency Node.js micro-SaaS starter: HMAC session auth, scrypt password hashing, Stripe Checkout with verified webhooks. One-time $49.',
      h1: 'Micro-SaaS Production Starter',
      tagline: 'Zero-dependency Node.js + HTML starter with real auth and real Stripe checkout. 13 files, no npm install.',
      whoFor: 'For builders who want to charge money from day one without dragging in a framework, an ORM and 400 transitive dependencies.',
      inside: [
        'HMAC-SHA256 session tokens with constant-time verification',
        'scrypt password hashing - no external auth service',
        'Stripe Checkout sessions with signature-verified webhooks',
        'A gated paid route you can put real product behind immediately',
        '69 CSS design tokens with a dark theme',
        '32-test suite that runs on plain Node 18+ - no test framework to install',
      ],
      delivery: 'Instant download after Stripe checkout. Your download link is issued the moment Stripe confirms payment and can be re-issued any time from your receipt page.',
      cta: 'Buy and download - $49',
    },
    es: {
      title: 'Kit Inicial Micro-SaaS - Node.js y Stripe | AgentAngel.io',
      metaDesc: 'Starter micro-SaaS en Node.js sin dependencias: sesiones HMAC, hash de contrasenas scrypt, Stripe Checkout con webhooks. Pago unico de $49.',
      h1: 'Starter Micro-SaaS de Produccion',
      tagline: 'Starter Node.js + HTML sin dependencias, con autenticacion real y checkout real de Stripe. 13 archivos, sin npm install.',
      whoFor: 'Para creadores que quieren cobrar desde el primer dia sin cargar con un framework, un ORM y 400 dependencias transitivas.',
      inside: [
        'Tokens de sesion HMAC-SHA256 con verificacion en tiempo constante',
        'Hash de contrasenas con scrypt - sin servicio de autenticacion externo',
        'Sesiones de Stripe Checkout con webhooks de firma verificada',
        'Una ruta de pago protegida donde puede poner producto real de inmediato',
        '69 tokens de diseno CSS con tema oscuro',
        'Suite de 32 pruebas que corre en Node 18+ puro - sin framework de pruebas que instalar',
      ],
      delivery: 'Descarga instantanea despues del pago con Stripe. Su enlace de descarga se emite en cuanto Stripe confirma el pago y puede reemitirse en cualquier momento desde su pagina de recibo.',
      cta: 'Comprar y descargar - $49',
    },
  },
  {
    sku: 'b2b_ai_workflow',
    slug: 'b2b-ai-workflow-automation',
    en: {
      title: 'B2B AI Workflow Engine - Lead & RFP Triage | AgentAngel.io',
      metaDesc: 'Three ready-to-run back-office AI workflows on any OpenAI-compatible API. Schema-validated outputs, retry backoff, 19-test suite. One-time $97.',
      h1: 'B2B AI Workflow Engine',
      tagline: 'Three ready-to-run back-office AI workflows as declarative JSON, on any OpenAI-compatible API. Node 18+, zero npm install.',
      whoFor: 'For operations and engineering teams automating lead qualification, RFP triage and invoice matching without committing to a workflow SaaS.',
      inside: [
        'Lead qualification, RFP analysis, and invoice-to-PO matching workflows - complete and editable',
        'Step engine: schema-validated JSON outputs with one automatic repair pass',
        'Provider client with 429/5xx backoff, timeouts, and token accounting',
        'Works with OpenAI, Groq, or a fully local Ollama model',
        'CLI with a token-free dry-run validation mode',
        '19-test offline suite - proves the kit works with no API key at all',
      ],
      delivery: 'Instant download after Stripe checkout. Your download link is issued the moment Stripe confirms payment and can be re-issued any time from your receipt page.',
      cta: 'Buy and download - $97',
    },
    es: {
      title: 'Motor de Flujos de Trabajo de IA B2B | AgentAngel.io',
      metaDesc: 'Tres flujos de trabajo de IA para back-office listos para ejecutar sobre cualquier API compatible con OpenAI. Salidas validadas. Pago unico $97.',
      h1: 'Motor de Flujos de Trabajo de IA B2B',
      tagline: 'Tres flujos de trabajo de IA para back-office listos para ejecutar, como JSON declarativo, sobre cualquier API compatible con OpenAI. Node 18+, sin npm install.',
      whoFor: 'Para equipos de operaciones e ingenieria que automatizan calificacion de leads, triaje de RFP y conciliacion de facturas sin atarse a un SaaS de workflows.',
      inside: [
        'Flujos de calificacion de leads, analisis de RFP y conciliacion factura-orden de compra - completos y editables',
        'Motor de pasos: salidas JSON validadas por esquema con una pasada de reparacion automatica',
        'Cliente de proveedor con backoff ante 429/5xx, timeouts y contabilidad de tokens',
        'Funciona con OpenAI, Groq o un modelo Ollama totalmente local',
        'CLI con modo de validacion dry-run que no consume tokens',
        'Suite de 19 pruebas sin conexion - demuestra que el kit funciona sin ninguna clave de API',
      ],
      delivery: 'Descarga instantanea despues del pago con Stripe. Su enlace de descarga se emite en cuanto Stripe confirma el pago y puede reemitirse en cualquier momento desde su pagina de recibo.',
      cta: 'Comprar y descargar - $97',
    },
  },
  {
    sku: 'rate_limiter',
    slug: 'api-rate-limiter-middleware',
    en: {
      title: 'API Rate Limiter Middleware for Node.js | AgentAngel.io',
      metaDesc: 'Zero-dependency Node.js rate limiting middleware. Token-bucket, sliding-window and fixed-window strategies, Express & http adapters. $29.',
      h1: 'API Rate Limiter Middleware',
      tagline: 'Zero-dependency rate limiting for Node.js - three real algorithms, standard headers, Express and plain node:http adapters. Works on Node 14+.',
      whoFor: 'For Node.js developers who need production-grade rate limiting without adding an npm dependency - unzip into your project and require it.',
      inside: [
        'Token-bucket, sliding-window and fixed-window strategies with per-key isolation',
        'IETF draft RateLimit-* and legacy X-RateLimit-* headers, plus Retry-After on 429',
        'Express middleware and a plain node:http wrapper - share one limiter across both',
        'Pluggable store contract (worked Redis notes included); bundled MemoryStore with TTL expiry, maxKeys eviction and an opt-in sweeper',
        'Per-route cost weighting, fail-open or fail-closed on store errors, injectable clock',
        '103-assertion deterministic test suite (node test.js) plus a runnable demo (node example.js --demo)',
      ],
      delivery: 'Instant download after Stripe checkout. Your download link is issued the moment Stripe confirms payment and can be re-issued any time from your receipt page.',
      cta: 'Buy and download - $29',
    },
    es: {
      title: 'Middleware Limitador de Tasa de API | AgentAngel.io',
      metaDesc: 'Middleware de limitacion de tasa para Node.js sin dependencias. Estrategias token-bucket y ventana deslizante, adaptadores Express. Pago unico $29.',
      h1: 'Middleware Limitador de Tasa de API',
      tagline: 'Limitacion de tasa para Node.js sin dependencias - tres algoritmos reales, cabeceras estandar, adaptadores para Express y node:http puro. Funciona en Node 14+.',
      whoFor: 'Para desarrolladores de Node.js que necesitan limitacion de tasa de nivel de produccion sin agregar una dependencia de npm - descomprima en su proyecto y usela con require.',
      inside: [
        'Estrategias token-bucket, ventana deslizante y ventana fija con aislamiento por clave',
        'Cabeceras RateLimit-* (borrador IETF) y X-RateLimit-* (legado), mas Retry-After en 429',
        'Middleware para Express y envoltorio para node:http puro - comparta un limitador entre ambos',
        'Contrato de almacenamiento conectable (incluye notas practicas de Redis); MemoryStore incluido con expiracion TTL, desalojo por maxKeys y barrido opcional',
        'Costo por ruta, comportamiento fail-open o fail-closed ante errores del almacen, reloj inyectable',
        'Suite de pruebas determinista de 103 aserciones (node test.js) mas una demo ejecutable (node example.js --demo)',
      ],
      delivery: 'Descarga instantanea tras el pago con Stripe. Su enlace de descarga se emite en cuanto Stripe confirma el pago y puede reemitirse en cualquier momento desde su pagina de recibo.',
      cta: 'Comprar y descargar - $29',
    },
  },
  {
    sku: 'listing_truth_action',
    slug: 'listing-truth-github-action',
    en: {
      title: 'Listing Truth Action - GitHub CI Audit | AgentAngel.io',
      metaDesc: 'GitHub Action that audits marketplace listing copy against release zip artifacts and fails CI on contradicted claims. Zero network. One-time $49.',
      h1: 'Listing Truth Action',
      tagline: 'Fails your release workflow when your listing copy claims something the shipped payload contradicts - stack, capability and quantity claims checked against the actual zip.',
      whoFor: 'For developers and small teams who sell kits, templates or tooling and need CI to catch listing drift ("Next.js starter" with no Next.js, "50 templates" with 5) before a buyer does.',
      inside: [
        'Composite GitHub Action (action.yml + index.js) on the node20 runtime - vendor it into .github/actions/ and reference it with a local uses: path',
        'Bundled Listing Truth Audit engine in bin/ - zero dependencies, no install step, no network calls; nothing leaves the runner',
        'Inputs: listing (JSON or plain-text/markdown), payload (zip or directory), fail-on (contradicted | any | none), floor (bytes-per-dollar value floor)',
        'Outputs: verdict, verified, contradicted, unverified, failures - usable in later workflow steps',
        'Checks stack claims, capability claims and quantity claims; flags placeholder text, in-payload price conflicts and unreadable zip entries - unverified claims are reported, never silently passed',
        'Runs locally without a runner via INPUT_* env vars; 9-test wrapper suite (node test.js) with green/red/bad fixtures included',
      ],
      delivery: 'Instant download after Stripe checkout. Your download link is issued the moment Stripe confirms payment and can be re-issued any time from your receipt page.',
      cta: 'Buy and download - $49',
    },
    es: {
      title: 'Listing Truth Action - Auditoria de CI | AgentAngel.io',
      metaDesc: 'GitHub Action que audita el texto de su anuncio de marketplace contra el artefacto zip descargado y hace fallar CI ante contradicciones. $49.',
      h1: 'Listing Truth Action',
      tagline: 'Hace fallar su flujo de lanzamiento cuando el texto del anuncio afirma algo que el paquete entregado contradice - afirmaciones de stack, capacidad y cantidad verificadas contra el zip real.',
      whoFor: 'Para desarrolladores y equipos pequenos que venden kits, plantillas o herramientas y necesitan que CI detecte la deriva del anuncio ("starter Next.js" sin Next.js, "50 plantillas" con 5) antes que un comprador.',
      inside: [
        'GitHub Action compuesta (action.yml + index.js) sobre el runtime node20 - copiela en .github/actions/ y refierala con una ruta local en uses:',
        'Motor Listing Truth Audit incluido en bin/ - cero dependencias, sin paso de instalacion, sin llamadas de red; nada sale del runner',
        'Entradas: listing (JSON o texto plano/markdown), payload (zip o directorio), fail-on (contradicted | any | none), floor (piso de valor en bytes por dolar)',
        'Salidas: verdict, verified, contradicted, unverified, failures - utilizables en pasos posteriores del flujo',
        'Verifica afirmaciones de stack, capacidad y cantidad; marca texto de relleno, conflictos de precio dentro del paquete y entradas zip ilegibles - lo no verificable se reporta, nunca se aprueba en silencio',
        'Se ejecuta localmente sin runner mediante variables INPUT_*; suite de 9 pruebas (node test.js) con fixtures green/red/bad incluidos',
      ],
      delivery: 'Descarga instantanea tras el pago con Stripe. Su enlace de descarga se emite en cuanto Stripe confirma el pago y puede reemitirse en cualquier momento desde su pagina de recibo.',
      cta: 'Comprar y descargar - $49',
    },
  },
];

const UI = {
  en: { store: 'Digital Asset Vault', back: 'All products', toggle: 'Ver esta pagina en espanol', who: 'Who it is for', inside: 'What is inside', delivery: 'Delivery', secure: 'Secure checkout by Stripe.', once: 'one-time', related: 'Related Developer Tools' },
  es: { store: 'Digital Asset Vault', back: 'Todos los productos', toggle: 'View this page in English', who: 'Para quien es', inside: 'Que incluye', delivery: 'Entrega', secure: 'Pago seguro con Stripe.', once: 'pago unico', related: 'Otras Herramientas de Desarrollo' },
};

const CSS = `
    @font-face { font-family: 'Barlow'; src: url('/assets/fonts/Barlow-Bold.woff2') format('woff2'); font-weight: 700; font-display: swap; }
    @font-face { font-family: 'Barlow'; src: url('/assets/fonts/Barlow-SemiBold.woff2') format('woff2'); font-weight: 600; font-display: swap; }
    @font-face { font-family: 'Public Sans'; src: url('/assets/fonts/PublicSans-Regular.woff2') format('woff2'); font-weight: 400; font-display: swap; }
    @font-face { font-family: 'Public Sans'; src: url('/assets/fonts/PublicSans-SemiBold.woff2') format('woff2'); font-weight: 600; font-display: swap; }
    :root { --bg:#EEF0F4; --panel:#FFFFFF; --ink:#172554; --muted:#55607a; --accent:#3b82f6; --line:#d8dde8; --display:'Barlow'; --sans:'Public Sans'; }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { background: var(--bg); color: var(--ink); font-family: var(--sans); line-height: 1.6; padding: 3rem 1rem; }
    .container { max-width: 720px; margin: 0 auto; }
    .crumbs { font-size: 0.9rem; margin-bottom: 2rem; display: flex; justify-content: space-between; gap: 1rem; flex-wrap: wrap; }
    .crumbs a { color: var(--accent); text-decoration: none; }
    h1 { font-family: var(--display); font-weight: 700; font-size: 2.1rem; line-height: 1.15; margin-bottom: 0.75rem; }
    p.tagline { font-size: 1.1rem; color: var(--muted); margin-bottom: 1.5rem; }
    .panel { background: var(--panel); border: 1px solid var(--line); border-radius: 16px; padding: 2rem; margin-bottom: 1.5rem; }
    h2 { font-family: var(--display); font-weight: 600; font-size: 1.2rem; margin-bottom: 0.75rem; }
    .panel p, .panel li { color: var(--muted); font-size: 0.95rem; }
    .panel ul { margin: 0 0 0 1.1rem; }
    .panel li { margin-bottom: 0.45rem; }
    .price { font-family: var(--display); font-weight: 700; font-size: 2rem; margin: 0.5rem 0 1rem; }
    .price .once { font-family: var(--sans); font-weight: 400; font-size: 0.9rem; color: var(--muted); }
    .btn { display: inline-block; background: var(--accent); color: #fff; text-decoration: none; padding: 0.9rem 1.5rem; border-radius: 10px; font-family: var(--display); font-weight: 600; font-size: 1.05rem; }
    .btn:hover { opacity: 0.92; }
    .note { color: var(--muted); font-size: 0.9rem; margin-top: 1rem; }
    footer { text-align: center; margin-top: 3rem; padding-top: 1.5rem; border-top: 1px solid var(--line); color: var(--muted); font-size: 0.85rem; }
`;

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function pagePaths(slug) {
  return { en: `/products/${slug}.html`, es: `/es/products/${slug}.html` };
}

function renderProduct(p, lang, allEmitted = []) {
  const t = p[lang];
  const ui = UI[lang];
  const price = links[p.sku].price_usd;
  const buy = links[p.sku].url;
  const paths = pagePaths(p.slug);
  const self = ORIGIN + paths[lang];
  const ogImg = `${ORIGIN}/assets/og_storefront.png`;

  const jsonld = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Product',
        name: t.h1,
        description: t.metaDesc,
        inLanguage: lang,
        sku: p.sku,
        image: ogImg,
        brand: { '@type': 'Brand', name: 'AgentAngel.io' },
        offers: {
          '@type': 'Offer',
          price: String(price),
          priceCurrency: 'USD',
          url: buy,
          availability: 'https://schema.org/InStock',
          seller: { '@type': 'Organization', name: 'AgentAngel.io' }
        }
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: lang === 'en' ? 'Home' : 'Inicio', item: `${ORIGIN}${lang === 'en' ? '/' : '/es/'}` },
          { '@type': 'ListItem', position: 2, name: t.h1, item: self }
        ]
      }
    ]
  };

  const siblings = (allEmitted || []).filter((s) => s.sku !== p.sku);
  const relatedHtml = siblings.length ? `
    <div class="panel">
      <h2>${esc(ui.related)}</h2>
      <ul>
${siblings.map((s) => {
    const spath = pagePaths(s.slug)[lang];
    return `        <li><a href="${spath}" style="color:var(--accent);text-decoration:none;">${esc(s[lang].h1)}</a> — $${links[s.sku].price_usd}</li>`;
  }).join('\n')}
      </ul>
    </div>` : '';

  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
  <meta charset="UTF-8">
  <meta name="google-site-verification" content="F6OZUAyRmNCasBlDX1y98AfhjMbJFocFvFuzQkXwWZQ" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${esc(t.title)}</title>
  <meta name="description" content="${esc(t.metaDesc)}">
  <link rel="canonical" href="${self}">
  <link rel="alternate" hreflang="en" href="${ORIGIN + paths.en}">
  <link rel="alternate" hreflang="es" href="${ORIGIN + paths.es}">
  <link rel="alternate" hreflang="x-default" href="${ORIGIN + paths.en}">
  <meta property="og:type" content="product">
  <meta property="og:title" content="${esc(t.title)}">
  <meta property="og:description" content="${esc(t.metaDesc)}">
  <meta property="og:url" content="${self}">
  <meta property="og:image" content="${ogImg}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:site_name" content="AgentAngel.io Digital Asset Vault">
  <meta property="og:locale" content="${lang === 'en' ? 'en_US' : 'es_US'}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${esc(t.title)}">
  <meta name="twitter:description" content="${esc(t.metaDesc)}">
  <meta name="twitter:image" content="${ogImg}">
  <script type="application/ld+json">${JSON.stringify(jsonld)}</script>
  <style>${CSS}</style>
</head>
<body>
  <div class="container">
    <nav class="crumbs">
      <a href="${lang === 'en' ? '/' : '/es/'}">${esc(ui.back)}</a>
      <a href="${paths[lang === 'en' ? 'es' : 'en']}" hreflang="${lang === 'en' ? 'es' : 'en'}" lang="${lang === 'en' ? 'es' : 'en'}">${esc(ui.toggle)}</a>
    </nav>
    <h1>${esc(t.h1)}</h1>
    <p class="tagline">${esc(t.tagline)}</p>
    <div class="panel">
      <h2>${esc(ui.who)}</h2>
      <p>${esc(t.whoFor)}</p>
    </div>
    <div class="panel">
      <h2>${esc(ui.inside)}</h2>
      <ul>
${t.inside.map((li) => `        <li>${esc(li)}</li>`).join('\n')}
      </ul>
    </div>
    <div class="panel">
      <h2>${esc(ui.delivery)}</h2>
      <p>${esc(t.delivery)}</p>
      <div class="price">$${price} <span class="once">${esc(ui.once)}</span></div>
      <a href="${buy}" class="btn">${esc(t.cta)}</a>
      <p class="note">${esc(ui.secure)}</p>
    </div>
${relatedHtml}
    <footer><p>Digital Asset Vault</p></footer>
  </div>
</body>
</html>
`;
}

function renderEsIndex(emitted) {
  const cards = emitted.map((p) => {
    const t = p.es;
    const price = links[p.sku].price_usd;
    return `      <div class="panel">
        <h2><a href="/es/products/${p.slug}.html" style="color:var(--ink);text-decoration:none;">${esc(t.h1)}</a></h2>
        <p>${esc(t.tagline)}</p>
        <div class="price">$${price} <span class="once">pago unico</span></div>
        <a href="/es/products/${p.slug}.html" class="btn">Ver detalles</a>
      </div>`;
  }).join('\n');

  const jsonld = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        name: 'Digital Asset Vault',
        url: `${ORIGIN}/es/`,
        publisher: { '@type': 'Organization', name: 'AgentAngel.io' }
      },
      {
        '@type': 'ItemList',
        name: 'Micro-Herramientas para Desarrolladores',
        itemListElement: emitted.map((p, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: p.es.h1,
          url: `${ORIGIN}/es/products/${p.slug}.html`
        }))
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Inicio', item: `${ORIGIN}/es/` }
        ]
      }
    ]
  };

  const ogImg = `${ORIGIN}/assets/og_storefront.png`;
  const title = 'Digital Asset Vault — Micro-Herramientas | AgentAngel.io';
  const metaDesc = 'Herramientas pequenas y honestas para desarrolladores por AgentAngel.io. Pague con Stripe y descargue al instante con entrega inmediata.';

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="google-site-verification" content="F6OZUAyRmNCasBlDX1y98AfhjMbJFocFvFuzQkXwWZQ" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(metaDesc)}">
  <link rel="canonical" href="${ORIGIN}/es/">
  <link rel="alternate" hreflang="en" href="${ORIGIN}/">
  <link rel="alternate" hreflang="es" href="${ORIGIN}/es/">
  <link rel="alternate" hreflang="x-default" href="${ORIGIN}/">
  <meta property="og:type" content="website">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(metaDesc)}">
  <meta property="og:url" content="${ORIGIN}/es/">
  <meta property="og:image" content="${ogImg}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:site_name" content="AgentAngel.io Digital Asset Vault">
  <meta property="og:locale" content="es_US">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${esc(title)}">
  <meta name="twitter:description" content="${esc(metaDesc)}">
  <meta name="twitter:image" content="${ogImg}">
  <script type="application/ld+json">${JSON.stringify(jsonld)}</script>
  <style>${CSS}</style>
</head>
<body>
  <div class="container">
    <nav class="crumbs">
      <span></span>
      <a href="/" hreflang="en" lang="en">View this page in English</a>
    </nav>
    <h1>Digital Asset Vault</h1>
    <p class="tagline">Herramientas pequenas y honestas para desarrolladores. Cada ficha describe exactamente lo que contiene la descarga - nada mas. Pague con Stripe, descargue al instante.</p>
${cards}
    <footer><p>Digital Asset Vault</p></footer>
  </div>
</body>
</html>
`;
}

// ------------------------------------------------------------------ build ---
const emitted = [];
const excluded = [];
for (const p of PRODUCTS) {
  const rel = release[p.sku];
  const ls = linkStatus[p.sku];
  if (!rel || !rel.released) { excluded.push({ sku: p.sku, reason: `release_state.json: released=false (${rel ? rel.held_reason.slice(0, 80) : 'no entry'}...)` }); continue; }
  if (!ls || !ls.link_active) { excluded.push({ sku: p.sku, reason: 'stripe_link_status.json: link_active=false' }); continue; }
  if (!p.en || !p.es) { excluded.push({ sku: p.sku, reason: 'no page content defined' }); continue; }
  emitted.push(p);
}

fs.rmSync(path.join(PUB, 'products'), { recursive: true, force: true });
fs.rmSync(path.join(PUB, 'es', 'products'), { recursive: true, force: true });
fs.mkdirSync(path.join(PUB, 'products'), { recursive: true });
fs.mkdirSync(path.join(PUB, 'es', 'products'), { recursive: true });

for (const p of emitted) {
  fs.writeFileSync(path.join(PUB, 'products', `${p.slug}.html`), renderProduct(p, 'en', emitted));
  fs.writeFileSync(path.join(PUB, 'es', 'products', `${p.slug}.html`), renderProduct(p, 'es', emitted));
}
fs.writeFileSync(path.join(PUB, 'es', 'index.html'), renderEsIndex(emitted));

// ---------------------------------------------------------- EN index ---
// 2026-08-28 (SD-PF010-STORE-01 follow-up): public/index.html is GENERATED from index_template.html.
// Every card in the template carries data-sku; a card whose SKU is not (released AND link_active)
// is stripped here, so a deactivated Stripe link can never leave a dead Buy button on the live
// index. Born after axirate_demo + b2b_ai_workflow links were deactivated 2026-08-24 and the
// hand-authored index kept serving both buttons for four days. Edit the TEMPLATE, never public/index.html.
const TEMPLATE = path.join(ROOT, 'index_template.html');
if (fs.existsSync(TEMPLATE)) {
  const live = new Set(emitted.map((p) => p.sku));
  const cardRe = /      <div class="card" id="[a-z0-9-]+" data-sku="([a-z0-9_]+)">[\s\S]*?\n      <\/div>\n/g;
  const indexHidden = [];
  let indexHtml = fs.readFileSync(TEMPLATE, 'utf8').replace(cardRe, (m, sku) => {
    if (live.has(sku)) return m;
    indexHidden.push(sku);
    return '';
  });
  const untagged = (indexHtml.match(/<div class="card"(?![^>]*data-sku=)/g) || []).length;
  if (untagged) { console.error('FATAL: ' + untagged + ' card(s) in index_template.html lack data-sku — every card must be gated'); process.exit(2); }
  for (const sku of live) {
    if (!indexHtml.includes('data-sku="' + sku + '"')) console.log('  WARN index_template.html has no card for live SKU ' + sku);
  }
  indexHtml = indexHtml.replace('<head>', '<head>\n<!-- GENERATED by build_product_pages.js from index_template.html — edit the template, not this file -->');
  fs.writeFileSync(path.join(PUB, 'index.html'), indexHtml);
  for (const sku of indexHidden) excluded.push({ sku: sku + ' (index card)', reason: 'hidden from public/index.html: not released or link_active=false' });
}

// sitemap.xml
const today = new Date().toISOString().slice(0, 10);
const urlEntry = (loc, en, es) => `  <url>
    <loc>${loc}</loc>
    <lastmod>${today}</lastmod>
    <xhtml:link rel="alternate" hreflang="en" href="${en}"/>
    <xhtml:link rel="alternate" hreflang="es" href="${es}"/>
  </url>`;
const urls = [urlEntry(`${ORIGIN}/`, `${ORIGIN}/`, `${ORIGIN}/es/`), urlEntry(`${ORIGIN}/es/`, `${ORIGIN}/`, `${ORIGIN}/es/`)];
for (const p of emitted) {
  const paths = pagePaths(p.slug);
  urls.push(urlEntry(ORIGIN + paths.en, ORIGIN + paths.en, ORIGIN + paths.es));
  urls.push(urlEntry(ORIGIN + paths.es, ORIGIN + paths.en, ORIGIN + paths.es));
}
fs.writeFileSync(path.join(PUB, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join('\n')}\n</urlset>\n`);

// Assert sitemap page count matches emitted disk count
const expectedLocCount = 2 + (emitted.length * 2);
if (urls.length !== expectedLocCount) {
  console.error(`FATAL sitemap loc count desync: expected ${expectedLocCount}, got ${urls.length}`);
  process.exit(1);
}

// robots.txt
fs.writeFileSync(path.join(PUB, 'robots.txt'),
  `User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${ORIGIN}/sitemap.xml\n`);

// Glyph safety check: no literal arrows/checks in emitted files
const banned = /[→←↑↓✓✗●▲▼▶⚠⚡]/;
let glyphFail = false;
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => {
  const f = path.join(d, e.name);
  if (e.isDirectory()) return walk(f);
  if (/\.(html|xml|txt)$/.test(e.name) && banned.test(fs.readFileSync(f, 'utf8'))) { console.error(`GLYPH FAIL: ${f}`); glyphFail = true; }
});
walk(path.join(PUB, 'products')); walk(path.join(PUB, 'es'));

console.log(`Emitted ${emitted.length} SKUs x 2 languages + /es/ index + sitemap.xml + robots.txt`);
for (const p of emitted) console.log(`  OK ${p.sku}: ${pagePaths(p.slug).en} + ${pagePaths(p.slug).es}`);
for (const x of excluded) console.log(`  EXCLUDED ${x.sku}: ${x.reason}`);
if (glyphFail) process.exit(1);
