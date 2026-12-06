import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const offers = sqliteTable("offers", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  advertiser: text("advertiser").notNull(),
  advertiserUrl: text("advertiser_url"),
  adUrl: text("ad_url"),
  landingUrl: text("landing_url"),
  // Link direto da VSL quando o funil tem uma página de vídeo de vendas
  // própria (ex.: quiz → página da VSL), separado do link da página de
  // entrada (landing_url). Só entra URL pública aberta e conferida.
  vslUrl: text("vsl_url"),
  // Cloaking (white x black): a white page é a página limpa/fachada vista
  // em visita direta/revisão; a black (money page) é a oferta real vista
  // por quem chega pelo anúncio. Só entram links públicos e verificáveis
  // observados em navegação normal — nunca obtidos contornando o cloaker.
  whitePageUrl: text("white_page_url"),
  blackPageUrl: text("black_page_url"),
  // Prova visual / moderação (pedido da usuária): TODA oferta — brasileira,
  // de outro país ou black com cloaker — precisa de foto/print verificado
  // da página da oferta ou do anunciante. cover_type registra O QUE foi
  // conferido; "sem_print" = pendente de moderação (a oferta aparece
  // marcada, nunca como completa). Nenhum print é fabricado: sem fonte
  // pública aberta e conferida, o campo fica "sem_print" com o motivo em
  // cover_note.
  coverImageUrl: text("cover_image_url"),
  coverType: text("cover_type", {
    enum: ["print_pagina", "print_anunciante", "perfil_anunciante", "sem_print"],
  })
    .notNull()
    .default("sem_print"),
  coverSourceUrl: text("cover_source_url"),
  coverNote: text("cover_note").notNull().default(""),
  country: text("country").notNull().default("BR"),
  niche: text("niche").notNull().default(""),
  format: text("format", {
    enum: ["landing", "vsl", "landing_vsl", "quiz", "quiz_vsl", "whatsapp", "loja", "cursos"],
  })
    .notNull()
    .default("landing"),
  adsActive: integer("ads_active").notNull().default(0),
  daysRunning: real("days_running").notNull().default(0),
  daysLabel: text("days_label").notNull().default(""),
  headline: text("headline").notNull().default(""),
  priceBrl: real("price_brl"),
  priceLabel: text("price_label"),
  checkout: text("checkout"),
  hasVsl: integer("has_vsl").notNull().default(0),
  hasGuarantee: integer("has_guarantee").notNull().default(0),
  guaranteeLabel: text("guarantee_label"),
  immediateAccess: text("immediate_access", {
    enum: ["sim", "nao_confirmado"],
  })
    .notNull()
    .default("nao_confirmado"),
  pain: text("pain").notNull().default(""),
  conception: text("conception").notNull().default(""),
  strengths: text("strengths").notNull().default(""),
  weaknesses: text("weaknesses").notNull().default(""),
  angles: text("angles").notNull().default(""),
  cloakerSignal: text("cloaker_signal", {
    enum: ["sem_sinal", "suspeito", "forte", "inconclusivo"],
  })
    .notNull()
    .default("inconclusivo"),
  cloakerEvidence: text("cloaker_evidence").notNull().default(""),
  score: integer("score").notNull().default(0),
  status: text("status", {
    enum: ["validada", "candidata", "fora_do_criterio"],
  })
    .notNull()
    .default("candidata"),
  saved: integer("saved").notNull().default(0),
  notes: text("notes"),
  observedAt: text("observed_at").notNull().default("2026-12-06"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const trendStories = sqliteTable("trend_stories", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  country: text("country").notNull().default("BR"),
  countryName: text("country_name").notNull().default("Brasil"),
  lat: real("lat").notNull().default(-14.235),
  lng: real("lng").notNull().default(-51.925),
  category: text("category").notNull().default(""),
  summary: text("summary").notNull().default(""),
  whyTrending: text("why_trending").notNull().default(""),
  buzzLabel: text("buzz_label").notNull().default(""),
  sourceName: text("source_name").notNull().default(""),
  sourceUrl: text("source_url"),
  evidenceUrl: text("evidence_url"),
  imageUrl: text("image_url"),
  observedAt: text("observed_at").notNull().default("2026-12-06"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

// Registro de cada atualização pedida (manual ou automática a cada 30 min).
// A busca em si roda como tarefa da agente da usuária (ctx.agent.spawnTask);
// esta tabela guarda pedido, foco, status, resumo, fontes e datas — sem
// nenhum dado inventado: linha só vira "concluida" quando a tarefa chama
// completeRefresh com o que realmente encontrou.
export const refreshRuns = sqliteTable("refresh_runs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  trigger: text("trigger", { enum: ["manual", "automatico"] })
    .notNull()
    .default("manual"),
  focus: text("focus").notNull().default(""),
  status: text("status", {
    enum: ["solicitado", "concluido", "sem_novidades", "falhou"],
  })
    .notNull()
    .default("solicitado"),
  summary: text("summary"),
  sources: text("sources"),
  requestedAt: text("requested_at").notNull(),
  finishedAt: text("finished_at"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});
