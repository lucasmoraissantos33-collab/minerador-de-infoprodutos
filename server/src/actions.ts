// Actions do Minerador de Infoprodutos.
//
// Os dados iniciais vêm das minerações reais entregues à usuária em
// 06/12/2026 (relatórios em ~/workspace/your_files/mineracao-low-ticket/).
// Preço não confirmado nas fontes fica null — nunca inventado.
// O seed só roda quando a tabela está vazia e nunca sobrescreve edições.

import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { privileged } from "@space/privileged";
import { asc, desc, eq } from "drizzle-orm";
import * as schema from "./schema";

const formatEnum = z.enum([
  "landing",
  "vsl",
  "landing_vsl",
  "quiz",
  "quiz_vsl",
  "whatsapp",
  "loja",
  "cursos",
]);
const cloakerEnum = z.enum(["sem_sinal", "suspeito", "forte", "inconclusivo"]);
const coverEnum = z.enum(["print_pagina", "print_anunciante", "perfil_anunciante", "sem_print"]);
const statusEnum = z.enum(["validada", "candidata", "fora_do_criterio"]);
const accessEnum = z.enum(["sim", "nao_confirmado"]);
const creativeKindEnum = z.enum(["imagem", "video", "carrossel", "texto"]);
const creativeSourceEnum = z.enum([
  "biblioteca_meta",
  "tiktok_creative_center",
  "biblioteca_tiktok",
]);

const offerSchema = z.object({
  id: z.number(),
  name: z.string(),
  advertiser: z.string(),
  advertiser_url: z.string().nullable(),
  ad_url: z.string().nullable(),
  landing_url: z.string().nullable(),
  vsl_url: z.string().nullable(),
  white_page_url: z.string().nullable(),
  black_page_url: z.string().nullable(),
  cover_image_url: z.string().nullable(),
  cover_type: coverEnum,
  cover_source_url: z.string().nullable(),
  cover_note: z.string(),
  country: z.string(),
  niche: z.string(),
  format: formatEnum,
  ads_active: z.number(),
  days_running: z.number(),
  days_label: z.string(),
  headline: z.string(),
  price_brl: z.number().nullable(),
  price_label: z.string().nullable(),
  checkout: z.string().nullable(),
  has_vsl: z.boolean(),
  has_guarantee: z.boolean(),
  guarantee_label: z.string().nullable(),
  immediate_access: accessEnum,
  pain: z.string(),
  conception: z.string(),
  strengths: z.string(),
  weaknesses: z.string(),
  angles: z.string(),
  cloaker_signal: cloakerEnum,
  cloaker_evidence: z.string(),
  score: z.number(),
  status: statusEnum,
  saved: z.boolean(),
  notes: z.string().nullable(),
  observed_at: z.string(),
});

type OfferRow = typeof schema.offers.$inferSelect;

function toOffer(row: OfferRow): z.infer<typeof offerSchema> {
  return {
    id: row.id,
    name: row.name,
    advertiser: row.advertiser,
    advertiser_url: row.advertiserUrl,
    ad_url: row.adUrl,
    landing_url: row.landingUrl,
    vsl_url: row.vslUrl,
    white_page_url: row.whitePageUrl,
    black_page_url: row.blackPageUrl,
    cover_image_url: row.coverImageUrl,
    cover_type: row.coverType,
    cover_source_url: row.coverSourceUrl,
    cover_note: row.coverNote,
    country: row.country,
    niche: row.niche,
    format: row.format,
    ads_active: row.adsActive,
    days_running: row.daysRunning,
    days_label: row.daysLabel,
    headline: row.headline,
    price_brl: row.priceBrl,
    price_label: row.priceLabel,
    checkout: row.checkout,
    has_vsl: row.hasVsl === 1,
    has_guarantee: row.hasGuarantee === 1,
    guarantee_label: row.guaranteeLabel,
    immediate_access: row.immediateAccess,
    pain: row.pain,
    conception: row.conception,
    strengths: row.strengths,
    weaknesses: row.weaknesses,
    angles: row.angles,
    cloaker_signal: row.cloakerSignal,
    cloaker_evidence: row.cloakerEvidence,
    score: row.score,
    status: row.status,
    saved: row.saved === 1,
    notes: row.notes,
    observed_at: row.observedAt,
  };
}

const creativeSchema = z.object({
  id: z.number(),
  offer_id: z.number(),
  kind: creativeKindEnum,
  title: z.string(),
  body_text: z.string(),
  media_url: z.string().nullable(),
  thumb_url: z.string().nullable(),
  source_url: z.string().nullable(),
  source: creativeSourceEnum,
  started_label: z.string(),
  download_allowed: z.boolean(),
  observed_at: z.string(),
});

type CreativeRow = typeof schema.offerCreatives.$inferSelect;

function toCreative(row: CreativeRow): z.infer<typeof creativeSchema> {
  return {
    id: row.id,
    offer_id: row.offerId,
    kind: row.kind,
    title: row.title,
    body_text: row.bodyText,
    media_url: row.mediaUrl,
    thumb_url: row.thumbUrl,
    source_url: row.sourceUrl,
    source: row.source,
    started_label: row.startedLabel,
    download_allowed: row.downloadAllowed === 1,
    observed_at: row.observedAt,
  };
}

const creativeFetchSchema = z.object({
  id: z.number(),
  status: z.enum(["solicitado", "concluido", "sem_novidades", "falhou"]),
  summary: z.string().nullable(),
  requested_at: z.string(),
  finished_at: z.string().nullable(),
});

// Score de escala transparente (a fórmula é exibida na interface):
// volume de ads (até 40, escala log) + preço visível (20) + VSL (15)
// + garantia citada (10) + acesso imediato citado (10) + checkout identificado (5).
function computeScore(o: {
  adsActive: number;
  priceVisible: boolean;
  hasVsl: boolean;
  hasGuarantee: boolean;
  immediateAccess: string;
  checkout: string | null;
}): number {
  const volume = Math.round(
    40 * Math.min(1, Math.log10(o.adsActive + 1) / Math.log10(501)),
  );
  return (
    volume +
    (o.priceVisible ? 20 : 0) +
    (o.hasVsl ? 15 : 0) +
    (o.hasGuarantee ? 10 : 0) +
    (o.immediateAccess === "sim" ? 10 : 0) +
    (o.checkout ? 5 : 0)
  );
}

type SeedOffer = Omit<
  typeof schema.offers.$inferInsert,
  "id" | "score" | "createdAt" | "saved" | "notes" | "coverImageUrl" | "coverType" | "coverSourceUrl" | "coverNote"
>;

// Prints reais capturados e conferidos em 06/12/2026 (topo da página pública
// de cada oferta) — os mesmos domínios do mapa de capas do cliente e do
// backfill da migração 0006. Fora desta lista, a oferta nasce "sem_print"
// (pendente de moderação visual), com o motivo registrado.
const PRINT_HOSTS = [
  "sl.iasemlimites.com",
  "neuropsicologia-esquematizada.vercel.app",
  "abcdaeducacaomais.com.br",
  "eduelle.com",
  "despertarmagnata.ai.studio",
  "kit-cidade-papelao.vercel.app",
  "cristaorico.com.br",
  "quiz-mulher-bifurcacao.vercel.app",
  "betterme-pilates-exercises.com",
  "dietadas3fasesmeufluxo.com",
  "quiz-calistenia-militar-homem.vercel.app",
  "plan.yoga-go.io",
];

function seedCover(landingUrl: string | null | undefined): {
  coverType: "print_pagina" | "sem_print";
  coverSourceUrl: string | null;
  coverNote: string;
} {
  const url = landingUrl ?? "";
  if (PRINT_HOSTS.some((h) => url.includes(h))) {
    return {
      coverType: "print_pagina",
      coverSourceUrl: url,
      coverNote: "Print real do topo da página pública da oferta, capturado e conferido em 06/12/2026.",
    };
  }
  if (url.includes("efeitodanielowski07.com.br")) {
    return {
      coverType: "sem_print",
      coverSourceUrl: null,
      coverNote:
        "Sem print verificado: a captura da VSL saiu praticamente preta, inutilizável como prova visual. Pendente de moderação até uma captura pública legível ou print do anunciante ser conferido.",
    };
  }
  if (!url) {
    return {
      coverType: "sem_print",
      coverSourceUrl: null,
      coverNote:
        "Sem print verificado: sem página pública localizada para capturar (destino WhatsApp ou landing não localizada). Pendente de moderação até um print público da página ou do anunciante ser conferido.",
    };
  }
  return {
    coverType: "sem_print",
    coverSourceUrl: null,
    coverNote: "Sem print verificado registrado. Pendente de moderação visual.",
  };
}

const OBSERVED = "2026-12-06";

const SEED: SeedOffer[] = [
  {
    name: "Guia Completo do Claude",
    advertiser: "Bruno Gabarra",
    advertiserUrl: "https://www.facebook.com/profile.php?id=109778934766594",
    adUrl: "https://www.facebook.com/ads/library/?id=1163375562903299",
    landingUrl: "https://sl.iasemlimites.com/gcc-pv1",
    country: "BR",
    niche: "IA e Produtividade",
    format: "landing",
    adsActive: 139,
    daysRunning: 0.2,
    daysLabel: "anúncio de referência iniciado em 06/12/2026, poucas horas",
    headline: "O Guia Completo do Claude por R$37",
    priceBrl: 37,
    priceLabel: "R$ 37 ou 7x de R$ 5,88",
    checkout: "Lastlink",
    hasVsl: 0,
    hasGuarantee: 1,
    guaranteeLabel: "7 dias",
    immediateAccess: "sim",
    pain: "Não detalhada no anúncio — a promessa de IA é ampla (ver pontos fracos).",
    conception:
      "Guia prático de IA por casos de uso, pagamento único, acesso imediato/vitalício e atualizações citadas; garantia de 7 dias.",
    strengths: "Preço no criativo, mecanismo por tarefas/documentos, garantia curta, stack claro.",
    weaknesses:
      "Promessa ampla de IA, prova/autoridade pouco visível no anúncio, domínio exibido difere do destino real.",
    angles: "Por profissão; antes/depois de documento; “não é prompt solto”; rotina de 15 minutos.",
    cloakerSignal: "suspeito",
    cloakerEvidence:
      "Pista apenas: o domínio exibido no anúncio difere do destino. Isso NÃO prova cloaking — falta comparar a página white (visita direta) com a black (oferta real via anúncio); nenhum dos dois lados foi registrado separadamente.",
    status: "validada",
    observedAt: OBSERVED,
  },
  {
    name: "Neuropsicologia Esquematizada",
    advertiser: "Abordagens Da Psicologia",
    advertiserUrl: "https://www.facebook.com/profile.php?id=1265375666658089",
    adUrl: "https://www.facebook.com/ads/library/?id=1137950522543836",
    landingUrl: "https://neuropsicologia-esquematizada.vercel.app/",
    country: "BR",
    niche: "Educação",
    format: "landing",
    adsActive: 146,
    daysRunning: 0.4,
    daysLabel: "anúncio de referência iniciado em 06/12/2026, cerca de 10 horas",
    headline: "Neuropsicologia Esquematizada",
    priceBrl: 9.9,
    priceLabel: "Básico R$ 9,90 · Completo R$ 27,90",
    checkout: "Wiapy",
    hasVsl: 0,
    hasGuarantee: 0,
    guaranteeLabel: null,
    immediateAccess: "nao_confirmado",
    pain: "Estudo de neuropsicologia para prova/concurso — síndromes e quadros que se confundem.",
    conception:
      "Material/app com quadros comparativos, mapas e questões para estudo de prova/concurso.",
    strengths: "Dor específica, comparação visual, escada de preço baixo/completo.",
    weaknesses: "Nicho estreito, prova social limitada no criativo.",
    angles: "Véspera de prova; síndromes confundidas; flashcards; simulado cronometrado.",
    cloakerSignal: "sem_sinal",
    cloakerEvidence:
      "Anúncio, página e checkout conferem entre si na leitura de 06/12/2026; nenhum redirecionamento divergente observado.",
    status: "validada",
    observedAt: OBSERVED,
  },
  {
    name: "Materiais pedagógicos editáveis",
    advertiser: "abcdaeducacaomais",
    advertiserUrl: "https://www.facebook.com/profile.php?id=102769722503369",
    adUrl: "https://www.facebook.com/ads/library/?id=1452578296524379",
    landingUrl: "https://abcdaeducacaomais.com.br/",
    country: "BR",
    niche: "Educação",
    format: "loja",
    adsActive: 93,
    daysRunning: 2,
    daysLabel: "anúncio de referência iniciado em 04/12/2026, cerca de 2 dias",
    headline: "Capas para Barra de Chocolate – Lembrancinha de Natal",
    priceBrl: 8.9,
    priceLabel: "R$ 8,90 (produto listado na loja)",
    checkout: null,
    hasVsl: 0,
    hasGuarantee: 0,
    guaranteeLabel: null,
    immediateAccess: "sim",
    pain: "Microdor escolar: material pronto e editável para professoras, por série/tema.",
    conception:
      "Microprodutos escolares editáveis no Canva, download por e-mail, acesso imediato e catálogo amplo por série/tema.",
    strengths: "Microdor escolar, preço muito baixo, sazonalidade, catálogo enorme para bundles.",
    weaknesses:
      "Headline não combina com o texto do anúncio, página é loja genérica e não landing do produto, risco de confundir oferta única com portfólio.",
    angles: "Volta às aulas 2027; kit sala completa; editável em 2 minutos; bundle por série.",
    cloakerSignal: "inconclusivo",
    cloakerEvidence:
      "Headline do anúncio diverge do texto e o destino é uma loja genérica, não a landing do produto anunciado. Pode ser só desorganização do anunciante — conferir de novo antes de concluir.",
    status: "validada",
    observedAt: OBSERVED,
  },
  {
    name: "Cursos criativos e bem-estar",
    advertiser: "Eduelle",
    advertiserUrl: "https://www.facebook.com/profile.php?id=706242545907941",
    adUrl: "https://www.facebook.com/ads/library/?id=1037728959358407",
    landingUrl: "https://eduelle.com/",
    country: "BR",
    niche: "Bem-estar e Arte",
    format: "cursos",
    adsActive: 58,
    daysRunning: 0.2,
    daysLabel: "anúncio de referência iniciado em 06/12/2026, cerca de 5 horas",
    headline:
      "Trocar estresse por prática criativa/retrato, com acesso vitalício, 14 dias e 90% off citados",
    priceBrl: null,
    priceLabel: "US$ 19 (de US$ 190) no catálogo",
    checkout: null,
    hasVsl: 0,
    hasGuarantee: 1,
    guaranteeLabel: "14 dias citados no anúncio",
    immediateAccess: "nao_confirmado",
    pain: "Estresse — trocar por uma prática criativa (retrato/desenho).",
    conception: "Bem-estar + arte, desconto ancorado, catálogo e prova de membros.",
    strengths: "Ancoragem forte, promessa emocional, catálogo para cross-sell.",
    weaknesses:
      "Promessa ampla, moeda estrangeira para público brasileiro, checkout pouco visível.",
    angles: "15 minutos antiestresse; iniciantes; presente; desafio de 7 dias.",
    cloakerSignal: "sem_sinal",
    cloakerEvidence:
      "Destino confere com o anunciante; a divergência observada é só de moeda (catálogo em US$ para público brasileiro).",
    status: "validada",
    observedAt: OBSERVED,
  },
  {
    name: "Modo Magnata — pack de áudios",
    advertiser: "Magnata clube",
    advertiserUrl: null,
    adUrl: "https://www.facebook.com/ads/library/?id=1417462323538594",
    landingUrl: "https://despertarmagnata.ai.studio/",
    country: "BR",
    niche: "Hábitos e Produtividade",
    format: "landing",
    adsActive: 285,
    daysRunning: 1,
    daysLabel: "anúncio de referência iniciado em 05/12/2026 (~1 dia)",
    headline: "Pack com +150 áudios de despertador/motivação",
    priceBrl: 14.9,
    priceLabel: "R$ 14,90 · opção de R$ 27,90",
    checkout: "Cakto",
    hasVsl: 0,
    hasGuarantee: 1,
    guaranteeLabel: "Citada na página, sem prazo claro no trecho visível",
    immediateAccess: "sim",
    pain: "Dificuldade de acordar / disciplina matinal (dor consciente).",
    conception: "Áudios digitais de despertador de elite; não é curso.",
    strengths:
      "Preço de impulso, volume numérico (+150), dor diária e repetível, escada de preço simples.",
    weaknesses:
      "Sem vídeo de demonstração/VSL curta; garantia citada sem prazo claro; prova social pouco visível.",
    angles:
      "Acordar sem soneca; disciplina antes do celular; rotina de quem treina cedo; áudios por perfil (militar, empresário, atleta).",
    cloakerSignal: "sem_sinal",
    cloakerEvidence:
      "Landing confere com o anúncio e o preço está visível na página; nenhum redirecionamento divergente observado.",
    status: "validada",
    observedAt: OBSERVED,
  },
  {
    name: "Cidade de Papelão — Kit Natal",
    advertiser: "Cidade de Papelão",
    advertiserUrl: null,
    adUrl: "https://www.facebook.com/ads/library/?id=30038404639183377",
    landingUrl: "https://kit-cidade-papelao.vercel.app/",
    country: "BR",
    niche: "Família e Artesanato",
    format: "landing",
    adsActive: 95,
    daysRunning: 0,
    daysLabel: "anúncio de referência iniciado em 06/12/2026 (mesmo dia)",
    headline: "39 moldes para imprimir e montar com a criança; avaliação 4,9/5 no anúncio",
    priceBrl: 37,
    priceLabel: "R$ 37",
    checkout: "Wiven",
    hasVsl: 0,
    hasGuarantee: 1,
    guaranteeLabel: "7 dias citada no anúncio",
    immediateAccess: "nao_confirmado",
    pain: "Atividade manual com criança / Natal em família sem tela (dor consciente sazonal).",
    conception: "Moldes imprimíveis para montar uma cidade de papelão; não é curso.",
    strengths: "Sazonalidade forte, visual do produto pronto, número concreto (39), prova em estrelas.",
    weaknesses: "Falta vídeo curto montando; acesso imediato deveria estar no hero; urgência de Natal pouco explorada.",
    angles: "Férias sem tela; montar a cidade em família; atividade para avós com netos; decoração feita pela criança.",
    cloakerSignal: "sem_sinal",
    cloakerEvidence: "Anúncio e landing conferem; preço e garantia visíveis na conferência.",
    status: "validada",
    observedAt: OBSERVED,
  },
  {
    name: "Imersão O Plano Bíblico de Liberdade Financeira",
    advertiser: "Cristão Rico",
    advertiserUrl: null,
    adUrl: "https://www.facebook.com/ads/library/?id=1094454110280279",
    landingUrl: "https://cristaorico.com.br/osegredodamultiplicacao/",
    country: "BR",
    niche: "Finanças e Fé",
    format: "landing_vsl",
    adsActive: 55,
    daysRunning: 1,
    daysLabel: "anúncio de referência iniciado em 05/12/2026 (~1 dia)",
    headline: "O segredo antes de multiplicar os 5 pães (resumo)",
    priceBrl: 97,
    priceLabel: "R$ 97 à vista ou 12x de R$ 10,27",
    checkout: "Hotmart",
    hasVsl: 1,
    hasGuarantee: 1,
    guaranteeLabel: "7 dias",
    immediateAccess: "sim",
    pain: "Dificuldade financeira/dívidas em público cristão.",
    conception:
      "Imersão/treinamento com base bíblica — formato de curso, fora do critério “sem curso” da mineração.",
    strengths:
      "Identidade forte do público, mecanismo bíblico nomeado, CTA logo abaixo do vídeo, order bump de acesso vitalício.",
    weaknesses: "Preço no limite do low ticket, formato imersão/curso, bônus pouco claros na landing.",
    angles: "Sair das dívidas com princípios bíblicos; multiplicação; liberdade financeira para famílias cristãs.",
    cloakerSignal: "sem_sinal",
    cloakerEvidence: "Landing com VSL, preço e checkout conferem com o anúncio.",
    status: "fora_do_criterio",
    observedAt: OBSERVED,
  },
  {
    name: "Calistenia feminina em casa",
    advertiser: "Ana Kern",
    advertiserUrl: "https://www.facebook.com/profile.php?id=634382966425687",
    adUrl: "https://www.facebook.com/ads/library/?id=1897135171309495",
    landingUrl: "https://quiz-mulher-bifurcacao.vercel.app/",
    country: "BR",
    niche: "Fitness",
    format: "quiz",
    adsActive: 452,
    daysRunning: 0.17,
    daysLabel: "anúncio de referência iniciado em 06/12/2026, cerca de 4 horas",
    headline: "Transforme seu corpo em 21 dias, em casa",
    priceBrl: null,
    priceLabel: null,
    checkout: null,
    hasVsl: 0,
    hasGuarantee: 0,
    guaranteeLabel: null,
    immediateAccess: "nao_confirmado",
    pain: "Corpo/forma física treinando em casa, para mulheres.",
    conception: "Quiz de calistenia para mulheres, segmentação por idade, prova social e urgência.",
    strengths: "Quiz personalizado, dor estética + casa, alto volume de anúncios.",
    weaknesses: "Claims grandes, preço escondido atrás de quiz longo.",
    angles: "Pós-40; sem impacto; 15 minutos/dia; postura com cautela regulatória.",
    cloakerSignal: "inconclusivo",
    cloakerEvidence:
      "Preço e oferta final ficam atrás de um quiz longo — isso NÃO é cloaking por si só; a oferta final não foi conferida e não há comparação white x black registrada.",
    status: "candidata",
    observedAt: OBSERVED,
  },
  {
    name: "Pilates / desafio de 4 semanas",
    advertiser: "21 Day Challenge / BetterMe Pilates",
    advertiserUrl: "https://www.facebook.com/profile.php?id=420362471161663",
    adUrl: "https://www.facebook.com/ads/library/?id=1547152007243829",
    landingUrl: "https://betterme-pilates-exercises.com",
    country: "BR",
    niche: "Fitness",
    format: "quiz",
    adsActive: 428,
    daysRunning: 0.13,
    daysLabel: "anúncio de referência iniciado em 06/12/2026, cerca de 3 horas",
    headline: "Construir hábitos em 4 semanas",
    priceBrl: null,
    priceLabel: null,
    checkout: null,
    hasVsl: 0,
    hasGuarantee: 0,
    guaranteeLabel: null,
    immediateAccess: "nao_confirmado",
    pain: "Hábitos e forma física com pilates de parede em casa.",
    conception:
      "Desafio de 28 dias/pilates de parede com quiz e promessa de resultado em 4 semanas.",
    strengths: "Desafio com prazo, quiz, alto volume e variações multilíngues.",
    weaknesses: "Claim de peso sensível, nome “21 dias” diverge do texto de 28 dias.",
    angles: "Parede em casa; postura; rotina para iniciantes; desafio por nível.",
    cloakerSignal: "inconclusivo",
    cloakerEvidence:
      "Nome da oferta (“21 dias”) diverge do texto do funil (28 dias) e o preço fica oculto no quiz — oferta final não conferida.",
    status: "candidata",
    observedAt: OBSERVED,
  },
  {
    name: "Dieta das 3 Fases",
    advertiser: "Eduardo Claas / MeuFluxo",
    advertiserUrl: null,
    adUrl: "https://www.facebook.com/ads/library/?id=1616522910510011",
    landingUrl: "https://www.dietadas3fasesmeufluxo.com/pre5/vsl",
    country: "BR",
    niche: "Saúde e Emagrecimento",
    format: "quiz_vsl",
    adsActive: 435,
    daysRunning: 1,
    daysLabel: "anúncios de referência iniciados em 05/12/2026 (~1 dia)",
    headline: "Proteína/café da manhã travando a perda de peso; intestino que trava o corpo",
    priceBrl: null,
    priceLabel: null,
    checkout: null,
    hasVsl: 1,
    hasGuarantee: 0,
    guaranteeLabel: null,
    immediateAccess: "nao_confirmado",
    pain: "Intestino preso, barriga estufada, emagrecimento travado.",
    conception:
      "Quiz de pré-página → VSL/aula exclusiva; protocolo em fases. Duas páginas (Eduardo Claas ~435 ads e MeuFluxo ~204) rodam o mesmo funil — contado uma vez.",
    strengths:
      "Microdor (intestino) ligada a desejo maior (peso/energia/sono), quiz segmenta, autoridade/instrutor na página.",
    weaknesses:
      "Funil longo, preço oculto, promessa ampla demais, risco de parecer curso/plataforma. Listagem pública do app MeuFluxo cita a Dieta das 3 Fases 2.0 por R$ 344,90 — sugere que não é low ticket.",
    angles: "Café da manhã errado; intestino preso e barriga; energia e sono; 7 dias para destravar.",
    cloakerSignal: "inconclusivo",
    cloakerEvidence:
      "Quiz → VSL sem revelar preço nem checkout na página aberta; a oferta final (pós-quiz) não foi conferida.",
    status: "candidata",
    observedAt: OBSERVED,
  },
  {
    name: "Efeito Mastro Forte",
    advertiser: "Henrique Danielowski",
    advertiserUrl: null,
    adUrl: "https://www.facebook.com/ads/library/?id=1906242220369278",
    landingUrl: "https://efeitodanielowski07.com.br/iojmghbp/",
    country: "BR",
    niche: "Saúde",
    format: "vsl",
    adsActive: 378,
    daysRunning: 1,
    daysLabel: "anúncio de referência iniciado em 05/12/2026 (~1 dia)",
    headline: "Ereção firme sem remédios (resumo)",
    priceBrl: null,
    priceLabel: null,
    checkout: null,
    hasVsl: 1,
    hasGuarantee: 1,
    guaranteeLabel: "30 dias citada no anúncio",
    immediateAccess: "nao_confirmado",
    pain: "Dificuldade de ereção (dor consciente, íntima).",
    conception: "Protocolo autoaplicável de 14 dias segundo o anúncio; VSL sem WhatsApp como destino.",
    strengths: "Dor íntima com mecanismo nomeado, prazo curto (14 dias), garantia longa, prova de volume citada no anúncio.",
    weaknesses:
      "Preço escondido gera desconfiança; claims de saúde exigem cuidado; comentários/depoimentos abaixo do vídeo sem CTA visível no início.",
    angles: "Sem remédio; confiança no relacionamento; protocolo discreto em casa; causa emocional vs. física.",
    cloakerSignal: "inconclusivo",
    cloakerEvidence:
      "Preço não revelado mesmo rolando a página e tentando avançar o player da VSL; checkout não identificado.",
    status: "candidata",
    observedAt: OBSERVED,
  },
  {
    name: "Calistenia militar 40+",
    advertiser: "Sargento Rocha",
    advertiserUrl: "https://www.facebook.com/profile.php?id=1405022776031431",
    adUrl: "https://www.facebook.com/ads/library/?id=1347216000816794",
    landingUrl: "https://quiz-calistenia-militar-homem.vercel.app/",
    country: "BR",
    niche: "Fitness",
    format: "quiz",
    adsActive: 277,
    daysRunning: 0.08,
    daysLabel: "anúncio de referência iniciado em 06/12/2026, cerca de 2 horas",
    headline: "Transforme seu corpo em 28 Dias",
    priceBrl: null,
    priceLabel: null,
    checkout: null,
    hasVsl: 0,
    hasGuarantee: 0,
    guaranteeLabel: null,
    immediateAccess: "nao_confirmado",
    pain: "Forma física e força para homens 40+, sem academia.",
    conception: "Calistenia militar para homens 40+, quiz por idade, sem academia.",
    strengths: "Identidade militar + idade, quiz, promessa sem equipamento.",
    weaknesses: "Autoridade/prova e preço não visíveis no início.",
    angles: "Força aos 40+; disciplina em 20 minutos; sem equipamento; progressão por patente/nível.",
    cloakerSignal: "inconclusivo",
    cloakerEvidence: "Preço e oferta final atrás das telas iniciais do quiz — não conferidos.",
    status: "candidata",
    observedAt: OBSERVED,
  },
  {
    name: "Kit de termocolantes — 1.000 modelos",
    advertiser: "Pinturas da Sueli",
    advertiserUrl: "https://www.facebook.com/profile.php?id=689775884228472",
    adUrl: "https://www.facebook.com/ads/library/?id=4917218711846758",
    landingUrl: null,
    country: "BR",
    niche: "Artesanato",
    format: "whatsapp",
    adsActive: 111,
    daysRunning: 0.13,
    daysLabel: "anúncio de referência iniciado em 06/12/2026, cerca de 3 horas",
    headline: "Kit com 1.000 modelos prontos para aplicar",
    priceBrl: null,
    priceLabel: null,
    checkout: null,
    hasVsl: 0,
    hasGuarantee: 0,
    guaranteeLabel: null,
    immediateAccess: "nao_confirmado",
    pain: "Personalizar peças em segundos, sem desenhar — com apelo de renda complementar.",
    conception: "Kit de modelos/termocolantes prontos para aplicar em peças.",
    strengths: "Volume “1.000”, facilidade e renda extra.",
    weaknesses:
      "Sem preço, prova, formato de entrega ou garantia no criativo; fricção do WhatsApp; não assumir que é só digital.",
    angles: "Nichos bebê/cozinha/Natal; demonstração em 10 segundos; kit por ocasião; depoimento de artesã.",
    cloakerSignal: "inconclusivo",
    cloakerEvidence:
      "Destino é WhatsApp, sem página de vendas visível — não há landing para comparar com o anúncio.",
    status: "candidata",
    observedAt: OBSERVED,
  },
  {
    name: "Ioga na cadeira",
    advertiser: "Yoga-Go",
    advertiserUrl: "https://www.facebook.com/profile.php?id=101160458541484",
    adUrl: "https://www.facebook.com/ads/library/?id=1979855726310072",
    landingUrl: "https://plan.yoga-go.io/onboarding",
    country: "BR",
    niche: "Saúde e Bem-estar",
    format: "quiz",
    adsActive: 61,
    daysRunning: 0.17,
    daysLabel: "anúncio de referência iniciado em 06/12/2026, cerca de 4 horas",
    headline: "Começar a treinar",
    priceBrl: null,
    priceLabel: null,
    checkout: null,
    hasVsl: 0,
    hasGuarantee: 0,
    guaranteeLabel: null,
    immediateAccess: "nao_confirmado",
    pain: "Mobilidade e baixo impacto para idosos — começar a treinar com segurança.",
    conception: "Ioga na cadeira para idosos/mobilidade, baixo impacto e personalização via onboarding.",
    strengths: "Nicho etário claro, baixo impacto, quiz/onboarding.",
    weaknesses: "Marca do anúncio e página podem divergir, preço oculto.",
    angles: "Dor nas costas; equilíbrio; rotina de 10 minutos; cuidadores/família.",
    cloakerSignal: "suspeito",
    cloakerEvidence:
      "Pista apenas: marca do anúncio e da página de onboarding podem divergir e o preço fica atrás do onboarding. Isso NÃO prova cloaking — falta a comparação pública white x black.",
    status: "candidata",
    observedAt: OBSERVED,
  },
  {
    name: "Spanish Mapped — 520 mapas visuais",
    advertiser: "Fluency Mapped",
    advertiserUrl: "https://www.facebook.com/profile.php?id=1382560178271800",
    adUrl: "https://www.facebook.com/ads/library/?id=1488287576587759",
    landingUrl: null,
    country: "BR",
    niche: "Idiomas",
    format: "landing",
    adsActive: 57,
    daysRunning: 6,
    daysLabel: "amostra com anúncio desde 30/11/2026; referência lida de 05/12/2026",
    headline: "520 Visual Spanish Maps · PDF",
    priceBrl: null,
    priceLabel: null,
    checkout: "Hotmart (indicado na página institucional)",
    hasVsl: 0,
    hasGuarantee: 1,
    guaranteeLabel: "30 dias citados",
    immediateAccess: "sim",
    pain: "Aprender espanhol com apoio visual — mapas por tema.",
    conception:
      "520 mapas visuais de espanhol, PDF, 5 bônus, acesso imediato e garantia de 30 dias citados.",
    strengths: "Mecanismo visual memorável, volume + bônus + garantia; muito relevante para modelagem de mapas de idioma sem copiar a oferta.",
    weaknesses: "Destino genérico, possível confusão de idioma/público, preço não visível no caminho lido.",
    angles: "Viagem; conversação em 30 dias; mapas por tema; teste de memória.",
    cloakerSignal: "suspeito",
    cloakerEvidence:
      "Pista apenas: destino exibido é o domínio genérico OAKGUIDES.COM e o preço não aparece no caminho lido — a página real da oferta não foi localizada publicamente a partir do anúncio. Sem os dois lados (white x black), não dá para chamar de cloaking.",
    status: "candidata",
    observedAt: OBSERVED,
  },
];

/* ---------- Radar Profissional — ALCANCE GLOBAL MÁXIMO (manual + automática a cada 30 min) ----------
 * Configuração atual (pedido expresso da usuária, última palavra sobre
 * alcance e cadência): a rodada automática roda a cada 30 minutos
 * trazendo mais ofertas e atualizando ranks e scores, e NÃO existe
 * teto, cota por rodada nem fatia rotativa que limite a rodada a uma
 * parte do mundo. CADA atualização — manual ou automática — é uma
 * VARREDURA GLOBAL MÁXIMA: todos os países disponíveis nas fontes,
 * todas as 3 ondas juntas (longevas + volume/páginas-mãe +
 * explosão/cross-country), paginação pública até esgotar ou bloquear
 * em cada consulta, e salvamento imediato de TUDO que cumprir a
 * régua. A rodada só para por limite real da fonte (login, bloqueio,
 * amostra parcial, fim da paginação pública) ou do tempo da tarefa —
 * nunca por cota ou teto.
 * PISO POR PAÍS (não é teto): a base deve ter NO MÍNIMO 200 ofertas
 * por país — a usuária nomeou BR, US, PT, IT, ES, FR e MX, que vinham
 * com poucas ofertas, e o piso vale como meta de acúmulo para todos
 * os países do radar. País abaixo de 200 é prioridade de busca da
 * rodada; país que já passou de 200 CONTINUA recebendo ofertas novas
 * (200 é o chão, nunca o limite). Em 24h são ~48 varreduras globais.
 * RANKS E SCORES: a cada rodada, ofertas revisitadas têm ads/dias
 * atualizados via updateOffer, que recalcula o score — Ranking e
 * Escalando refletem a base atualizada, sem score congelado.
 * O checkpoint no fim de cada resumo registra onde cada fonte/país
 * parou para a PRÓXIMA varredura global retomar dali DENTRO da
 * varredura completa — ele amplia o alcance acumulado, não restringe
 * a rodada a um pedaço do mundo. */

// Todos os países que o radar deve tentar em TODA rodada, nas fontes
// que os disponibilizarem (Biblioteca da Meta, TikTok Creative Center,
// Google Trends). Lista de trabalho — se a fonte oferecer país fora
// dela, ele entra também: a lista nunca é uma cerca.
const RADAR_ALL_COUNTRIES =
  "BR, US, CA, GB, IE, AU, NZ, MX, CO, AR, CL, PE, EC, UY, PY, BO, VE, GT, CR, PA, DO, ES, PT, FR, IT, BE, NL, DE, AT, CH, SE, NO, DK, FI, PL, CZ, HU, RO, GR, TR, IL, AE, SA, EG, ZA, NG, KE, MA, ID, PH, IN, PK, TH, VN, MY, SG, JP, KR, TW, HK e qualquer outro país disponível no seletor da fonte consultada";

const RADAR_ALL_WAVES_INSTRUCTION =
  "AS 3 ONDAS JUNTAS, EM TODA RODADA (nenhuma fica para a próxima): (1) LONGEVAS — anúncios antigos e ainda ativos (30, 60, 90+ dias rodando, mesmo com 10, 15 ou 20 ads: quem anuncia há meses sem parar está vendendo); (2) VOLUME — páginas-mãe de anunciante com maior contagem de ads: abra a página-mãe e colha TODAS as ofertas dela que cumprirem a régua antes de trocar de consulta, só saia quando ela esgotar; (3) EXPLOSÃO & CROSS-COUNTRY — criativos novos dos últimos 7 dias de anunciantes em expansão e a mesma oferta rodando em 2+ países ao mesmo tempo (explosão recente com tendência subindo entra mesmo com poucos dias).";

const doneResponse = z.object({ ok: z.literal(true) });

const refreshStartResponse = z.object({
  run_id: z.number(),
  spawned: z.boolean(),
  requested_at: z.string(),
});

const trendStorySchema = z.object({
  id: z.number(),
  title: z.string(),
  country: z.string(),
  country_name: z.string(),
  lat: z.number(),
  lng: z.number(),
  category: z.string(),
  summary: z.string(),
  why_trending: z.string(),
  buzz_label: z.string(),
  source_name: z.string(),
  source_url: z.string().nullable(),
  evidence_url: z.string().nullable(),
  image_url: z.string().nullable(),
  observed_at: z.string(),
});

type TrendRow = typeof schema.trendStories.$inferSelect;

function toTrendStory(row: TrendRow): z.infer<typeof trendStorySchema> {
  return {
    id: row.id,
    title: row.title,
    country: row.country,
    country_name: row.countryName,
    lat: row.lat,
    lng: row.lng,
    category: row.category,
    summary: row.summary,
    why_trending: row.whyTrending,
    buzz_label: row.buzzLabel,
    source_name: row.sourceName,
    source_url: row.sourceUrl,
    evidence_url: row.evidenceUrl,
    image_url: row.imageUrl,
    observed_at: row.observedAt,
  };
}

// Histórias de tendência iniciais — documentário do que as pessoas estão
// comentando/buscando, cada uma com a fonte pública aberta na conferência
// de 06/12/2026. Nada aqui é print falso: a foto/print real fica na fonte,
// aberta pelo link de cada história.
const SEED_TRENDS: Omit<typeof schema.trendStories.$inferInsert, "id" | "createdAt">[] = [
  {
    title: "Apps de emagrecimento com IA viram febre nos Estados Unidos",
    country: "US",
    countryName: "Estados Unidos",
    lat: 39.8283,
    lng: -98.5795,
    category: "Emagrecimento · Apps",
    summary:
      "Levantamento que leu comunidades como r/loseit, r/fitness e r/CICO mostra que os apps de contagem de calorias com foto e coaching por IA viraram o assunto de 2026: o Welling AI é descrito pelos usuários do Reddit como “o que finalmente fez o registro virar hábito”, à frente de MacroFactor, MyFitnessPal e Lose It!.",
    whyTrending:
      "A conversa saiu do “qual dieta” para “qual app eu consigo manter”: registro por foto em segundos, metas que se adaptam ao peso real e modo pensado para quem usa GLP-1. É o mesmo formato quiz + app que domina o volume de anúncios minerado no Brasil (BetterMe, desafios de 28 dias).",
    buzzLabel: "Muito comentado no Reddit e nas buscas",
    sourceName: "WeightLoss Calculators — 8 Best Weight Loss Apps of 2026 (síntese do Reddit)",
    sourceUrl: "https://www.weightloss-calculators.com/knowledge/best-weight-loss-apps-2026/",
    evidenceUrl: "https://trends.google.com/trends/explore?q=weight%20loss%20app&geo=US",
    imageUrl: null,
    observedAt: OBSERVED,
  },
  {
    title: "Pilates na parede explode nas buscas do Brasil",
    country: "BR",
    countryName: "Brasil",
    lat: -14.235,
    lng: -51.9253,
    category: "Fitness em casa",
    summary:
      "No Google Trends (Brasil, últimos 90 dias), o termo “pilates na parede” praticamente não registrava buscas até 1º de outubro de 2026 e passou a aparecer todos os dias desde 2 de outubro, com pico em 12 de outubro. As consultas em ascensão são “exercícios pilates na parede”, “pilates na parede funciona” e “desafio pilates na parede”.",
    whyTrending:
      "Treino de baixo impacto, sem aparelho e feito em casa — e vídeos curtos com desafios de 7 dias alimentam a curiosidade. Na base minerada, o mesmo movimento aparece em volume: BetterMe Pilates com ~428 ads e desafios de 4 semanas rodando em quiz.",
    buzzLabel: "Pico no Google Trends Brasil em outubro/2026",
    sourceName: "Vivo Sem Pré Feliz — Pilates na parede: o que a ciência diz (dados do Google Trends)",
    sourceUrl: "https://vivosenprefeliz.blogspot.com/2026/10/pilates-na-parede-para-perder-barriga.html",
    evidenceUrl: "https://trends.google.com/trends/explore?q=pilates%20na%20parede&geo=BR",
    imageUrl: null,
    observedAt: OBSERVED,
  },
  {
    title: "Produto contra queda de cabelo vira fenômeno no TikTok",
    country: "FR",
    countryName: "França",
    lat: 46.6034,
    lng: 1.8883,
    category: "Beleza · Cabelo",
    summary:
      "A linha Anti-Hair Loss da francesa Yves Rocher (shampoo fortificante com agave e tremoço branco) é apontada como sensação viral no social commerce: o relatório de mercado registra mais de 12 milhões de unidades em um único mês em plataformas como TikTok/Tokopedia, com nota 4,9.",
    whyTrending:
      "Queda de cabelo é dor consciente e diária — e o formato “antes/depois + rotina no banho” funciona muito bem em vídeo curto. O ângulo botânico (“sem remédio”) conversa direto com quem desconfia de tratamento químico.",
    buzzLabel: "Viral no TikTok — milhões de unidades/mês na fonte",
    sourceName: "Accio — Yves Rocher Best Selling Products 2025 (análise de mercado)",
    sourceUrl: "https://www.accio.com/business/yves-rocher-best-selling-products",
    evidenceUrl: "https://trends.google.com/trends/explore?q=anti%20hair%20loss%20shampoo&geo=FR",
    imageUrl: null,
    observedAt: OBSERVED,
  },
  {
    title: "Ioga na cadeira vira categoria de app para idosos nos EUA",
    country: "US",
    countryName: "Estados Unidos",
    lat: 39.8283,
    lng: -98.5795,
    category: "Bem-estar · 60+",
    summary:
      "Ranking testado de 2026 lista oito apps de ioga na cadeira e tai chi para idosos — MadMuscles, SitFit, Down Dog (modo Chair Yoga) e SilverSneakers GO entre eles — com sessões de 7 a 20 minutos, sem sair da cadeira e planos personalizados por quiz de poucos minutos.",
    whyTrending:
      "O público 60+ quer se mover sem medo de cair e sem ir ao chão; o app resolve com personalização e sessões curtas. Na mineração, o Yoga-Go já aparecia com esse mesmo funil de onboarding — a tendência americana confirma o formato.",
    buzzLabel: "Categoria em consolidação nos rankings de 2026",
    sourceName: "The AI Journal — Best Chair Yoga and Tai Chi Apps for Seniors in 2026",
    sourceUrl: "https://aijourn.com/best-chair-yoga-and-tai-chi-apps-for-seniors-in-2026-tested-ranked/",
    evidenceUrl: "https://trends.google.com/trends/explore?q=chair%20yoga&geo=US",
    imageUrl: null,
    observedAt: OBSERVED,
  },
  {
    title: "Calistenia 40+ sem academia conquista o Brasil",
    country: "BR",
    countryName: "Brasil",
    lat: -14.235,
    lng: -51.9253,
    category: "Fitness · 40+",
    summary:
      "Reportagem mostra a calistenia — treino só com o peso do corpo — virando tendência global no levantamento Worldwide Survey of Fitness Trends 2025–2026 (ACSM) e se democratizando no Brasil: jovens, adultos com agenda cheia e idosos treinando em casa, na praça ou na praia, sem equipamento.",
    whyTrending:
      "“Seu corpo é a sua melhor academia”: custo zero, progressão por nível e foco em força e autonomia depois dos 40. Na base do Minerador, é o funil de maior volume recente: Sargento Rocha (calistenia militar 40+, ~277 ads) e Ana Kern (calistenia feminina, ~452 ads).",
    buzzLabel: "Tendência global ACSM 2025–2026 repercutida no Brasil",
    sourceName: "Sport Life — Sem idade, sem aparelhos: calistenia conquista o Brasil",
    sourceUrl: "https://sportlife.com.br/sem-idade-sem-aparelhos-calistenia-conquista-o-brasil/amp/",
    evidenceUrl: "https://trends.google.com/trends/explore?q=calistenia&geo=BR",
    imageUrl: null,
    observedAt: OBSERVED,
  },
  {
    title: "Essências capilares virais dominam o TikTok no Sudeste Asiático",
    country: "ID",
    countryName: "Indonésia",
    lat: -0.7893,
    lng: 113.9213,
    category: "Beleza · Cabelo",
    summary:
      "Relatório de mercado de suplementos e essências para espessar o cabelo registra essências tópicas com gengibre, alecrim e peptídeos ganhando tração viral rápida no TikTok na Ásia-Pacífico, com itens de altíssimo volume no Vietnã e na Indonésia (Tokopedia/TikTok Shop).",
    whyTrending:
      "É a mesma dor da queda de cabelo da história francesa, mas em formato de social commerce puro: preço baixo, demonstração em vídeo e recompra. Mostra que a tendência capilar não é local — está rodando em pelo menos três continentes ao mesmo tempo.",
    buzzLabel: "Tração viral no TikTok na Ásia-Pacífico",
    sourceName: "Accio — Best Selling Hair Thickening Supplement 2025 (análise de mercado)",
    sourceUrl: "https://www.accio.com/business/best-selling-hair-thickening-supplement",
    evidenceUrl: "https://trends.google.com/trends/explore?q=hair%20growth%20oil&geo=ID",
    imageUrl: null,
    observedAt: OBSERVED,
  },
];

const refreshRunSchema = z.object({
  id: z.number(),
  trigger: z.enum(["manual", "automatico"]),
  focus: z.string(),
  status: z.enum(["solicitado", "concluido", "sem_novidades", "falhou"]),
  summary: z.string().nullable(),
  sources: z.string().nullable(),
  requested_at: z.string(),
  finished_at: z.string().nullable(),
  // Ofertas NOVAS salvas na base durante a janela desta rodada
  // (created_at da oferta entre o pedido e a conclusão — ou, numa
  // rodada ainda rodando, entre o pedido e agora). É contagem real
  // das linhas criadas, não estimativa: é o número que a barrinha de
  // atualização mostra como "ofertas encontradas".
  offers_found: z.number(),
});

// Higiene do histórico: uma rodada que ficou "solicitado" para sempre
// (a tarefa morreu sem chamar completeRefresh) apareceria no app como
// "Buscando agora…" eternamente — estado falso. Só é encerrada como
// "falhou" a rodada aberta há mais de 3 horas (STALE_RUN_MS): rodada
// mais nova que isso ainda pode estar trabalhando e NÃO é tocada —
// encerrar rodada viva no meio era uma causa real de "a atualização
// não chega": a automática de 30 em 30 min matava a rodada anterior
// ainda em andamento e o app mostrava "falhou" para uma busca que
// estava funcionando. Nenhum dado se perde: as ofertas que a rodada
// travada salvou já estão na base e contam na janela dela.
const STALE_RUN_MS = 3 * 60 * 60 * 1000;
// Janela em que uma rodada aberta BLOQUEIA uma nova: se já existe busca
// rodando há menos de 45 min, pedir outra (manual ou automática) não
// cria duplicada nem mata a atual — a chamada devolve a rodada aberta.
const OPEN_RUN_BLOCK_MS = 45 * 60 * 1000;

async function closeStaleRuns(ctx: Ctx, nowIso: string): Promise<void> {
  const db = ctx.db<typeof schema>();
  const cutoff = new Date(new Date(nowIso).getTime() - STALE_RUN_MS).toISOString();
  const open = await db
    .select()
    .from(schema.refreshRuns)
    .where(eq(schema.refreshRuns.status, "solicitado"));
  for (const run of open) {
    if (run.requestedAt < cutoff) {
      await db
        .update(schema.refreshRuns)
        .set({
          status: "falhou",
          summary:
            "Rodada encerrada sem conclusão registrada: aberta há mais de 3 horas, a tarefa dela não chamou completeRefresh. As ofertas que ela salvou antes de parar já estão na base e contam no total desta rodada.",
          finishedAt: nowIso,
        })
        .where(eq(schema.refreshRuns.id, run.id));
    }
  }
}

// Rodada ainda aberta e recente (a busca está rodando de verdade).
// Devolve a linha quando existe uma dentro da janela de bloqueio.
async function findFreshOpenRun(
  ctx: Ctx,
  nowIso: string,
): Promise<{ id: number; requestedAt: string } | null> {
  const db = ctx.db<typeof schema>();
  const open = await db
    .select()
    .from(schema.refreshRuns)
    .where(eq(schema.refreshRuns.status, "solicitado"))
    .orderBy(desc(schema.refreshRuns.id))
    .limit(1);
  const run = open[0];
  if (!run) return null;
  const age = new Date(nowIso).getTime() - new Date(run.requestedAt).getTime();
  return age >= 0 && age < OPEN_RUN_BLOCK_MS
    ? { id: run.id, requestedAt: run.requestedAt }
    : null;
}

/* ---------- Integridade da base (a régua vale no servidor) ----------
 * Auditoria de 06/12/2026 (pedido da usuária: "quero que chegue todas as
 * informações das ofertas corretamente, não quero falha nenhuma"):
 * a base tinha 338 ofertas, 257 marcadas "validada" — mas 244 dessas
 * sem pelo menos um campo essencial (203 sem link do anúncio + link do
 * anunciante + contagem de ads ao mesmo tempo) e só 23 completas para a
 * vitrine. A causa: addOffer/updateOffer aceitavam qualquer status e
 * qualquer valor, então a régua existia só no texto das instruções da
 * rodada. Agora o servidor faz valer, sem apagar dado nenhum:
 * - URL que não começa com http:// ou https:// não é URL: vira vazio
 *   (link quebrado na ficha é falha de configuração, não dado).
 * - "validada" exige preço low visível + página da oferta + prova
 *   visual com fonte conferida (cover_type ≠ sem_print E
 *   cover_source_url). Sem o conjunto, a oferta entra/mantém como
 *   "candidata" — é a mesma regra que a rodada já recebia por escrito
 *   ("NUNCA marque 'validada' uma oferta sem prova visual").
 * - cloaker_signal "forte" (certeza de cloaking) exige white + black
 *   públicas + evidência da divergência + prova visual; sem o conjunto,
 *   o sinal é gravado como "suspeito" — a mesma régua de certeza da UI.
 * - addOffer não duplica: mesmo nome+anunciante (sem caixa) ou mesma
 *   landing_url devolvem a oferta existente para ser completada via
 *   updateOffer, em vez de criar uma segunda linha dividindo os dados. */
function httpUrlOrNull(v: string | null | undefined): string | null {
  const t = (v ?? "").trim();
  return /^https?:\/\//i.test(t) ? t : null;
}

function enforceValidatedStatus(o: {
  status: "validada" | "candidata" | "fora_do_criterio";
  priceVisible: boolean;
  landingUrl: string | null;
  coverType: string;
  coverSourceUrl: string | null;
}): "validada" | "candidata" | "fora_do_criterio" {
  if (o.status !== "validada") return o.status;
  const ok =
    o.priceVisible &&
    Boolean(o.landingUrl) &&
    o.coverType !== "sem_print" &&
    Boolean(o.coverSourceUrl);
  return ok ? "validada" : "candidata";
}

function enforceCloakerSignal(o: {
  signal: "sem_sinal" | "suspeito" | "forte" | "inconclusivo";
  whitePageUrl: string | null;
  blackPageUrl: string | null;
  evidence: string;
  coverVerified: boolean;
}): "sem_sinal" | "suspeito" | "forte" | "inconclusivo" {
  if (o.signal !== "forte") return o.signal;
  const ok =
    Boolean(o.whitePageUrl) &&
    Boolean(o.blackPageUrl) &&
    o.evidence.trim().length > 0 &&
    o.coverVerified;
  return ok ? "forte" : "suspeito";
}

// Registra o pedido e dispara a agente da própria usuária para fazer a busca
// em fontes públicas. Nada é inventado aqui: a linha nasce "solicitado" e só
// muda quando a tarefa chama completeRefresh com o resultado real.
async function startRefresh(
  ctx: Ctx,
  trigger: "manual" | "automatico",
  focus: string,
): Promise<z.infer<typeof refreshStartResponse>> {
  const db = ctx.db<typeof schema>();
  const requestedAt = new Date().toISOString();
  await closeStaleRuns(ctx, requestedAt);
  // Já há uma busca rodando há pouco tempo: não duplica a tarefa nem
  // mata a rodada atual — devolve a rodada aberta para a UI mostrar
  // "minerando agora" com o pedido que já está valendo.
  const freshOpen = await findFreshOpenRun(ctx, requestedAt);
  if (freshOpen) {
    return { run_id: freshOpen.id, spawned: false, requested_at: freshOpen.requestedAt };
  }
  const inserted = await db
    .insert(schema.refreshRuns)
    .values({ trigger, focus, status: "solicitado", requestedAt })
    .returning({ id: schema.refreshRuns.id });
  const run = inserted[0];
  if (!run) throw new Error("startRefresh: insert retornou vazio");

  const today = requestedAt.slice(0, 10);
  const message = [
    `Atualização do Minerador de Infoprodutos (artefato "minerador-de-infoprodutos"), pedido nº ${run.id}, disparado em ${requestedAt} (${trigger === "manual" ? "pedido manual da usuária" : "rotina automática a cada 30 minutos"}).`,
    `RADAR PROFISSIONAL — ALCANCE GLOBAL MÁXIMO (configuração atual, vale para TODA rodada, manual ou automática): cadência automática de 30 em 30 minutos (~48 rodadas/dia), SEM teto de ofertas, SEM cota por rodada e SEM fatia rotativa — CADA atualização é uma VARREDURA GLOBAL MÁXIMA em TODOS os países ao mesmo tempo. PISO MÍNIMO POR PAÍS: a base deve acumular NO MÍNIMO 200 ofertas POR PAÍS — BR, US, PT, IT, ES, FR e MX são os países que a usuária nomeou como fracos hoje e têm prioridade máxima até passarem de 200, e o mesmo piso de 200 vale como meta de acúmulo para todos os demais países do radar. ATENÇÃO: 200 por país é PISO, não teto — país que já passou de 200 continua recebendo ofertas novas normalmente, e NENHUM limite (de base, de rodada, de país, de consulta) pode impedir a rodada de encontrar muitas ofertas de muitos países diferentes. ATUALIZAÇÃO DE RANKS E SCORES: nesta rodada, ao revisitar ofertas já cadastradas (completar pendências, reconfirmar contagem de ads/dias na página do anunciante), salve via updateOffer — ele recalcula o score na hora, e é isso que mantém Ranking e Escalando atualizados a cada 30 minutos; oferta revisitada com dado novo confirmado NÃO fica com score velho. PAÍSES DESTA RODADA = TODOS: ${RADAR_ALL_COUNTRIES}. ${RADAR_ALL_WAVES_INSTRUCTION} NÃO existe "país da rodada", "fatia da rodada" nem país que "fica para a próxima": se uma fonte tem o país no seletor, ele entra NESTA rodada com a mesma profundidade dos demais; país que a fonte bloquear/limitar entra no resumo como limitação DESTA rodada e volta a ser tentado na seguinte — tentar de novo não é fatiar, é não desistir. META OPERACIONAL: NÃO há número-alvo — a rodada busca O MÁXIMO QUE DER: salva/completa TUDO que cumprir a régua até as fontes esgotarem a paginação pública acessível, bloquearem ou o tempo da tarefa acabar. Parar cedo porque "já deu uma quantidade boa" é rodada malfeita; rodada que render pouco TEM de dizer, fonte a fonte e país a país, o que limitou (login, bloqueio, amostra parcial, paginação interrompida) — rodada pequena sem explicação é rodada malfeita. VELOCIDADE PROFISSIONAL: (i) método página-mãe — uma página de anunciante aberta rende TODAS as ofertas dela de uma vez; (ii) salve via addOffer/updateOffer ASSIM que confirmar cada oferta, nunca acumule para o fim; (iii) NÃO reabra oferta que a base já tem completa — tempo é para oferta nova e pendência real; (iv) percorra a paginação/rolagem pública de cada consulta até esgotar ou bloquear, registrando quantas páginas foram POR PAÍS; (v) ORDEM DE TRABALHO DENTRO DA VARREDURA GLOBAL (organização, não limite): comece pelos países/fontes com mais sinal visível (mais páginas-mãe e tendências em alta) e siga cobrindo os demais na mesma rodada — a ordem só decide por onde começar, nunca quem fica de fora; (vi) CHECKPOINT OBRIGATÓRIO: o summary de completeRefresh TERMINA com a linha 'CHECKPOINT: parei em [fonte/país/consulta/página-mãe], retomar primeiro: [o ponto exato]' — a próxima rodada CONTINUA sendo global e máxima, mas retoma esse ponto logo no início, sem perder o que esta alcançou: é assim que o alcance cresce rodada após rodada, país a país rumo ao piso de 200 e além dele, sem teto. FAIXAS DE ADS QUE VALEM (pedido expresso da usuária): oferta boa com 10, 15 ou 20 ads entra SIM — principalmente se tiver longevidade (30+ dias), criativos novos recentes ou tendência subindo; não exija 50+ ads de ninguém e não descarte faixa 10–50 quando o conjunto de sinais for bom.`,
    focus
      ? `Foco pedido pela usuária: "${focus}". Priorize esse foco sem abandonar o panorama geral — o foco NÃO vira lista fechada de nichos.`
      : "Foco: MINERAÇÃO GUIADA POR TENDÊNCIAS, no mundo todo, em TODOS os países nesta mesma rodada — primeiro descobrir o que está subindo (Google Trends, TikTok Creative Center e Biblioteca de Anúncios), depois transformar cada tendência em ofertas validadas escalando. QUALQUER nicho e QUALQUER país, com a MESMA régua do Brasil para todos, sem 'Brasil primeiro': oferta de outro país que esteja escalando nos mesmos critérios entra na Dashboard do mesmo jeito que uma brasileira. Sem teto: a meta de CADA atualização é o máximo de ofertas boas verificáveis que as fontes públicas entregarem, com PISO de acúmulo de 200 ofertas POR PAÍS (BR, US, PT, IT, ES, FR, MX primeiro, por estarem fracos; depois todos os demais) — a base cresce país a país até passar de 200 em cada um e continua crescendo depois disso, enquanto houver oferta verificável para encontrar.",
    "",
    "CRITÉRIOS DO APP (a régua é esta — o NICHO é aberto e NÃO há mínimo nem máximo de ads ou de dias): NÃO se limite às palavras-chave ou aos nichos que a usuária já mandou um dia. Qualquer oferta de QUALQUER nicho entra se estiver dentro dos critérios: (a) infoproduto/produto digital com página ou funil público identificável; (b) sinal de escala REAL, avaliado pela COMBINAÇÃO de sinais — sem exigir um número mínimo de ads, sem teto máximo de ads, sem mínimo nem máximo de dias rodando: vale oferta nova com explosão de criativos em poucos dias, vale oferta antiga com poucos ads mas rodando há meses (longevidade = oferta que se paga), vale tudo entre esses extremos. Sinais que contam (um forte ou vários juntos): muitos ads ativos na página do anunciante; vários criativos da mesma oferta; anúncio rodando há dias/semanas/meses; criativos NOVOS da mesma oferta publicados nos últimos dias (anunciante ainda investindo = ainda escalando); a MESMA oferta veiculando em 2 ou mais países ao mesmo tempo (sinal cross-country — registre a oferta no país de maior volume e cite os demais em conception); a mesma oferta em mais de um formato de criativo (vídeo + imagem + carrossel); presença da oferta ou do anunciante no Top Ads do TikTok Creative Center; termo do produto em ascensão no Google Trends do país de veiculação com oferta identificável por trás. NÃO descarte oferta boa só porque ela tem 'ads demais', 'ads de menos', 'dias demais' ou 'dias de menos' — quem decide é a força do conjunto de sinais + tendência por trás, nunca um corte numérico único; (c) low ticket confirmado (preço visível até ~R$ 97) para status 'validada', ou preço ainda oculto atrás de quiz/onboarding/VSL para status 'candidata' — nunca estime preço; (d) fonte pública aberta e conferida por você (anúncio, página e anunciante identificáveis). PRIORIDADE DA RODADA: ofertas VALIDADAS e ESCALANDO/ESCALADAS primeiro (preço visível + funil completo + sinal de escala + tendência confirmando demanda) — são elas que a usuária quer em volume; candidatas entram quando o sinal de escala for forte mesmo com preço oculto. Nichos são só exemplos de onde procurar, nunca uma lista fechada: saúde, emagrecimento, beleza/cabelo, fitness, idiomas, IA/produtividade, finanças, relacionamentos, espiritualidade/fé, artesanato/DIY, educação/concursos, pets, culinária, música, casa/família, desenvolvimento pessoal e qualquer outro que aparecer com sinal de escala. Se uma oferta fora de todos os nichos conhecidos cumprir (a)+(b)+(d), ela ENTRA — registre o nicho real dela no campo niche. PARIDADE ENTRE PAÍSES (pedido expresso da usuária): a régua (a)–(d) é IDÊNTICA para o Brasil e para qualquer outro país — mesmo sinal de escala exigido (muitos ads ativos, vários criativos ou dias rodando), mesmo teto de low ticket (preço visível até ~R$ 97 ou o equivalente na moeda do país, registrado em price_label na moeda original), mesma exigência de funil público identificável e de fonte aberta e conferida. NÃO existe régua mais fraca nem mais forte para oferta estrangeira: não salve internacional 'mais ou menos' (sem abrir a página do anunciante, sem contagem de ads, sem prova visual) e não descarte internacional que cumpra a régua só por não ser do Brasil. O objetivo é a Dashboard mostrar ofertas escalando de vários países com o mesmo nível de completude das brasileiras.",
    "",
    "COMO O RADAR INTELIGENTE TRABALHA (tendência primeiro, oferta depois — nesta ordem, sempre): a rodada NÃO começa digitando palavra genérica na Biblioteca. Ela começa lendo TENDÊNCIAS em três frentes ao mesmo tempo — (1) Google Trends: termos em ascensão e consultas relacionadas em alta ('rising') por país; (2) TikTok Creative Center: Top Ads e criativos em alta por país/indústria/objetivo; (3) Biblioteca de Anúncios da Meta: anunciantes e criativos novos/recorrentes por país. De cada tendência, extraia o PRODUTO/MECANISMO concreto por trás dela (o que exatamente as pessoas querem) e só então vá à Biblioteca/Google buscar a OFERTA que vende aquilo. Tendência sem oferta identificável vira história na aba Tendências (passo 5b); tendência COM oferta verificável vira oferta salva (passo 6). É esse cruzamento tendência → produto → oferta que faz a mineração ser certeira em vez de chute por categoria.",
    "PALAVRAS-CHAVE ESPECÍFICAS — NUNCA GENÉRICAS (regra expressa da usuária): é PROIBIDO buscar por termo genérico de categoria sozinho — nada de 'emagrecimento', 'renda extra', 'fitness', 'beleza', 'curso online' ou equivalente em qualquer idioma: isso devolve ruído, não oferta boa. Toda busca usa palavra ESPECÍFICA e longa, montada a partir da tendência e do mecanismo, combinando 2–4 destes blocos NO IDIOMA DO PAÍS: [mecanismo/produto concreto] + [público específico] + [formato: quiz, VSL, mapas, kit, pack, desafio, protocolo, app] + [prazo/resultado concreto citado] + [dor micro específica]. Exemplos do padrão certo (só exemplos de FORMA, não lista fechada): 'pilates na parede 28 dias', 'calistenia militar homens 40+', 'mapas visuais espanhol 520', 'áudios despertador disciplina', 'chair yoga seniors app', 'pilates en la pared reto', 'recettes portugaises imprimables', 'anti hair loss routine tik tok'. A cada rodada, GERE dezenas de combinações novas e aleatórias dentro desse padrão (varie mecanismo × público × formato × país × idioma) — nunca repita só as buscas da rodada anterior: é a rotação de palavras específicas que destrava centenas de ofertas diferentes. Registre no resumo final QUAIS palavras específicas renderam oferta, para a próxima rodada aprender com elas.",
    "",
    "O que fazer, nesta ordem:",
    "0. VARREDURA DE TENDÊNCIAS GLOBAL (antes de qualquer busca de oferta): abra o Google Trends no MÁXIMO de países que conseguir nesta rodada — comece por BR, US, ES, MX, PT, FR, IT, AR, CO, CL, PE, GB, DE, CA e siga para os demais países da lista global enquanto a fonte responder — e anote os termos em ascensão ligados a produto digital em CADA um; abra o TikTok Creative Center (Top Ads) no máximo de países/regiões disponíveis e anote anunciantes/produtos em alta; varra a Biblioteca da Meta por criativos NOVOS dos últimos dias em todos esses países. 'Pelo menos 4 países' NÃO é a meta — é o piso de emergência se as fontes bloquearem: a meta é a lista global inteira, e cada país não alcançado entra no resumo como limitação com o motivo. Monte a lista de tendências da rodada (termo/produto + país + fonte) — ela comanda todos os passos seguintes e entra no resumo final.",
    "1. Chame a ação listOffers do artefato para saber o que já está cadastrado (não duplique oferta com mesmo nome + anunciante). Se uma oferta JÁ cadastrada estiver INCOMPLETA (ads_active = 0 sem confirmação, cover_type = 'sem_print', sem advertiser_url, sem landing_url ou com VSL no funil mas sem vsl_url), complete-a com a ação updateOffer (id dela + só os campos confirmados nesta visita: link do anunciante, link da página, link direto da VSL, catálogo/funil em conception, contagem de ads visível na página do anunciante, prova visual) em vez de criar uma duplicada — a rodada dedicada de completar pendentes faz isso em profundidade, mas o que você confirmar aqui entra na hora.",
    "2. Biblioteca de Anúncios da Meta (consulta pública, TODOS os países disponíveis no seletor da própria Biblioteca): expanda ao máximo o acesso PÚBLICO — procure ofertas dentro dos critérios acima, em QUALQUER nicho, sem limitar a busca às palavras-chave antigas: varie palavras-chave por problema/dor/produto/benefício em cada idioma do país, gire pelos países SEM ordem de privilégio (BR, US, ES, MX, AR, CO, CL, PE, PT, FR, IT e os demais do seletor entram na mesma rodada, com a mesma profundidade de consulta) e percorra a paginação/rolagem pública de cada consulta até esgotar os resultados acessíveis. Para CADA país, faça o mesmo trabalho completo que se faz pelo Brasil: abrir a página do anunciante na Biblioteca, contar os ads ativos visíveis dela, registrar advertiser_url, ad_url, landing_url e vsl_url, e conferir a página da oferta — oferta estrangeira NÃO entra com menos campos que uma brasileira. Sinais de escala (os mesmos em todos os países): muitos anúncios ativos, anúncios recentes, vários criativos do mesmo anunciante, longevidade de 30+ dias, mesma oferta em vários países, criativos novos nos últimos dias. SEM TETO ARTIFICIAL E COM VELOCIDADE: não existe limite de ofertas por rodada — salve TODAS as que cumprirem a régua (a meta da usuária é acumular centenas de ofertas boas organizadas, não uma amostra pequena). Trabalhe rápido e na ordem certa: (i) comece pelas páginas de anunciante com MAIOR volume de ads — uma página aberta rende várias ofertas de uma vez, colha todas as que cumprirem a régua antes de sair dela; (ii) salve cada oferta via addOffer/updateOffer ASSIM que ela for confirmada, sem acumular tudo para o fim da rodada — se uma fonte bloquear no meio, o que já foi salvo fica na base; (iii) não reabra nem reconfirme o que a base já tem completo — tempo de rodada vai para oferta nova e pendência real; (iv) se o tempo da rodada acabar, feche com completeRefresh relatando exatamente onde parou (país/consulta) para a próxima rodada continuar dali. Limites que valem sempre: nada de scraping em massa, automação abusiva ou qualquer tentativa de burlar limites, bloqueios ou termos das plataformas — se uma consulta for limitada/bloqueada, registre quantas páginas/consultas deu para fazer e a limitação encontrada. Não prometa 'infinito': a base cresce rodada a rodada, com paginação, até onde o acesso público verificável alcança. Registre o país de cada oferta no campo country, anunciante, link do anúncio, link da landing/VSL, estimativa de ads ativos, dias rodando e preço SOMENTE se visível na página/anúncio conferido. PAÍS DE VEICULAÇÃO CONFIRMADO: o campo country é o país onde o anúncio está VEICULANDO de verdade — o país da consulta da Biblioteca em que o anúncio aparece e roda, confirmado ao abrir o anúncio e a página do anunciante; NÃO é a sede do anunciante, NÃO é o idioma da página e NÃO é chute a partir do domínio: se o anúncio roda nos Estados Unidos, country = US, mesmo com página em espanhol; se roda na Itália, country = IT. Quando a Biblioteca mostrar a mesma campanha rodando em mais de um país, registre a oferta no país onde o sinal de escala foi confirmado e cite os demais países de veiculação em conception. IDIOMA ORIGINAL, SEM TRADUZIR: oferta internacional entra NATIVA, no idioma em que foi encontrada (inglês, espanhol, italiano, francês ou outro) — name e headline ficam EXATAMENTE como estão no anúncio e na página, sem traduzir, sem adaptar e sem 'versão em português'; price_label fica na moeda e no formato originais. Os campos de análise (pain, conception, strengths, weaknesses, angles) você escreve em português, citando os trechos originais quando necessário. Se o idioma do anúncio/página for DIFERENTE do idioma usual do país de veiculação (ex.: anúncio em espanhol veiculando nos Estados Unidos), registre isso em conception ('idioma do anúncio: espanhol, veiculando nos EUA') — a ficha mostra o idioma presumido pelo país, e essa nota é a correção registrada quando os dois diferem. O objetivo dessas ofertas é servir de matéria-prima para a usuária MODELAR e rodar no Brasil depois — por isso o original se preserva: é ela quem adapta na hora de modelar, não a mineração.",
    "3. TikTok Creative Center — Top Ads (https://ads.tiktok.com/business/creativecenter, público): NÃO é passo opcional nem só 'anotar' — é fonte de DESCOBERTA da rodada (já varrida no passo 0): volte aos criativos em vídeo de melhor desempenho por país/região, indústria e objetivo, abra os que mostrarem produto digital concreto e persiga a oferta por trás deles (anunciante → página → Biblioteca da Meta do mesmo anunciante). Se um criativo apontar para uma oferta low ticket verificável (página/anunciante identificável), ela entra como oferta com a URL do Creative Center como uma das fontes. Limites conhecidos: sem login o Top Ads mostra só uma amostra; a Biblioteca de Conteúdo Comercial do TikTok (library.tiktok.com) só cobre anúncios exibidos na Europa (EEE, Reino Unido, Suíça, Turquia). Se bloquear ou exigir login, NÃO contorne: registre a limitação.",
    "4. Google Trends (https://trends.google.com/trends/, público): também é DESCOBERTA, não só conferência — use as consultas relacionadas EM ASCENSÃO ('rising') de cada termo da varredura (passo 0) para gerar NOVAS palavras específicas do padrão do bloco de palavras-chave e volte com elas ao passo 2 (Biblioteca) ainda nesta rodada: é esse ciclo Trends → palavra específica → Biblioteca que multiplica o volume sem cair no genérico. Anote termo, país/região e período observados. Lembre: o Trends mostra interesse relativo (0–100), não volume absoluto — use como sinal de demanda, nunca como prova de venda.",
    "5. Google (busca pública) e Instagram (conteúdo público): colete sinais públicos — posts, comentários e menções visíveis sem login — sobre ofertas/nichos em alta. Se uma fonte exigir login, bloquear ou não permitir acesso público, NÃO contorne: registre a limitação no resumo final.",
    "5b. HISTÓRIAS DE TENDÊNCIA (aba Tendências, estilo documentário): além das ofertas, procure o que as PESSOAS estão comentando e buscando agora — um produto virando febre num país, um app novo explodindo, um tema de saúde/beleza/fitness sendo muito comentado em redes, no Google e no Google Trends. Para cada história NOVA e verificável (fonte pública aberta por você), chame a ação addTrendStory com: title em formato de manchete de documentário (o que está acontecendo + onde), country + country_name + lat/lng aproximados do CENTRO do país (use valores de referência: BR -14.235,-51.925; US 39.828,-98.580; FR 46.603,1.888; ID -0.789,113.921; para outro país, use o centro geográfico conhecido dele), category curta, summary com o que a fonte realmente diz, why_trending ligando a história às ofertas/funis quando houver relação real, buzz_label honesto (ex.: 'Muito comentado no Reddit', 'Pico no Google Trends'), source_name + source_url = a página exata que você abriu, evidence_url = link do Google Trends do termo naquele país quando fizer sentido, image_url SOMENTE se for URL de imagem pública que você abriu e conferiu (senão deixe vazio — nunca invente print nem screenshot), observed_at = hoje. Não duplique história com mesmo título. Limites que continuam valendo: Google Trends mostra interesse relativo (0–100), sem API pública geral e sem acesso 'total/infinito' — registre a limitação quando ela aparecer.",
    "Classifique cada oferta pelo MODELO de funil ao salvar: format 'vsl' (só vídeo de vendas), 'landing_vsl' (página de vendas completa com VSL), 'landing' (landing page sem VSL), 'quiz'/'quiz_vsl' (funil de quiz), 'whatsapp'/'loja'/'cursos' (destino direto/catálogo); has_vsl = 1 quando houver vídeo de vendas, qualquer que seja o formato. É essa classificação que alimenta as seções por modelo (VSL, Página de vendas, Landing page, Quiz, Low ticket) e os filtros por país/modelo da Biblioteca.",
    "A RÉGUA VALE NO SERVIDOR (não é só instrução): addOffer com status 'validada' sem preço visível, sem landing_url ou sem prova visual com fonte (cover_type diferente de 'sem_print' + cover_source_url) é GRAVADO como 'candidata'; cloaker_signal 'forte' sem white_page_url + black_page_url + evidência + prova visual é gravado como 'suspeito'; campo de link sem http:// ou https:// é descartado; e oferta repetida (mesmo nome + anunciante, ou mesma landing_url) NÃO duplica — a ação devolve a oferta existente e você a completa via updateOffer. Trabalhe com a régua, não contra ela: só peça 'validada' com o conjunto completo conferido.",
    "VITRINE DO DASHBOARD (regra final da usuária): o Dashboard só exibe ofertas COMPLETAS — ad_url, advertiser_url, landing_url, ads_active confirmado (> 0), dias rodando registrados, prova visual verificada (cover_type diferente de 'sem_print', com fonte pública aberta) e vsl_url quando has_vsl = 1. Oferta sem qualquer um desses campos fica fora da vitrine, na moderação interna. A checklist é A MESMA para todos os países: uma oferta de outro país completa aparece na Dashboard (destaques, faixa 'Ofertas de outros países', ranking e KPIs) exatamente como uma brasileira completa — e uma brasileira incompleta fica fora igual. Por isso, ao salvar ou completar uma oferta, priorize preencher advertiser_url (perfil/página pública do anunciante) e a contagem real de ads da página do anunciante na Biblioteca: são os campos que mais faltam hoje, principalmente nas internacionais — trate as pendências internacionais com a mesma prioridade das brasileiras, porque é isso que está segurando a faixa internacional da Dashboard vazia. Sem imagem pública verificável, a oferta NÃO entra na vitrine — nunca fabrique print nem use imagem de outra oferta.",
    "ABA MODELAR (seleção internacional): a aba tem uma seleção curada de ofertas para modelar e rodar fora (Latam, França, Espanha, Itália e outros), reverificada ponto a ponto. Quando encontrar uma oferta NOVA com mecanismo nomeado/traduzível, ticket low visível na página e prova de tração (volume de ads ou anúncio rodando há meses) — principalmente com origem FR, IT, ES ou Latam, que a base ainda não tem ou tem pouco — registre em completeRefresh, no resumo, uma linha começando com 'CANDIDATA A MODELAR:' com nome, país, mecanismo e por que ela modela bem, para a curadoria da seleção avaliar. Não prometa que ela entrou na seleção: a entrada é curadoria verificada, não automática.",
    "6. Para CADA oferta nova que estiver dentro dos critérios e for verificável (URL de fonte real aberta por você), chame a ação addOffer do artefato preenchendo TODAS as informações públicas possíveis: name e headline NO IDIOMA ORIGINAL do anúncio/página (nunca traduzidos), advertiser (+ advertiser_url quando houver), country = país de veiculação CONFIRMADO na Biblioteca (onde o anúncio roda — não a sede do anunciante nem o idioma da página), ad_url (link do anúncio), landing_url (landing/VSL de destino), vsl_url (link direto da página da VSL quando o funil tiver uma página de vídeo própria, ex.: quiz → VSL), white_page_url e black_page_url (links da investigação de cloaking, quando públicos), ads_active, days_running + days_label, headline/hook do anúncio ou da página, niche (o nicho real da oferta, qualquer um), format + has_vsl (modelo), price_brl/price_label SOMENTE se visível, checkout identificado, has_guarantee + guarantee_label, immediate_access ('sim' só se a página disser), pain, conception (inclua aqui os BÔNUS citados na página, quando houver — não existe campo próprio de bônus), strengths, weaknesses, angles, observed_at = " +
      today +
      ", status 'candidata' (ou 'validada' só se o preço low ticket estiver confirmado na página). CLOAKING — DEFINIÇÃO CORRETA: cloaking é servir CONTEÚDOS DIFERENTES para públicos diferentes a partir do mesmo anúncio/URL. A WHITE PAGE é a página limpa/de fachada que revisão, robôs ou uma visita direta veem; a BLACK PAGE (money page) é a oferta real que quem clica no anúncio vê. NÃO é cloaking por si só: ter dois ou mais anúncios da mesma oferta, ter a mesma oferta em VSL e em landing page, preço atrás de quiz/WhatsApp, ou domínio/marca divergente — isso é, no máximo, pista para investigar. Para investigar use SOMENTE fontes públicas (Biblioteca de Anúncios da Meta, TikTok Creative Center/Biblioteca, Instagram e YouTube públicos, busca do Google) e navegação normal. Preencha os campos SEPARADOS: ad_url = link do anúncio; white_page_url = link da página white/original (fachada) SOMENTE se ela for pública e você a tiver aberto em visita normal; black_page_url = link da oferta real/black SOMENTE se ela for pública e verificável por navegação normal ou fonte pública (pode ser a MESMA URL da white quando a divergência for no conteúdo entregue a cada público — nesse caso explique isso na evidência); landing_url continua sendo o destino público cadastrado do anúncio, sem presumir que ele é white ou black. cloaker_evidence deve descrever a DIVERGÊNCIA observada entre os dois lados (o que a white mostra x o que a black mostra) e o que falta para concluir. CERTEZA: só use cloaker_signal 'forte' quando houver white_page_url E black_page_url públicos registrados E evidência da divergência entre eles; com só um lado ou só pista (domínio diferente, preço oculto, dois anúncios), use 'suspeito' ou 'inconclusivo'. NUNCA contorne cloaker: nada de spoofing de IP, user-agent, localização ou dispositivo, nada de fingir ser revisor/robô de plataforma e nenhuma promessa de revelar página protegida — se a black não for pública, registre 'black não identificada publicamente' e pare aí. Preço ou volume que você não confirmou ficam vazios/inconclusivos — nunca estime nem invente.",
    "6b. PROVA VISUAL OBRIGATÓRIA — MODERAÇÃO (vale para TODA oferta: brasileira, de outro país e black com cloaker): a usuária exige foto/print real em todas as ofertas. Para cada oferta nova, abra a página pública da oferta (landing/VSL/quiz) E a página/perfil público do anunciante, e registre a prova em addOffer: cover_type = 'print_pagina' quando a prova é a página da própria oferta; 'print_anunciante' quando é a página/loja pública do anunciante; 'perfil_anunciante' quando é o perfil público do anunciante (Facebook/Instagram/TikTok/YouTube). cover_source_url = a URL exata que você abriu e conferiu como fonte da prova; cover_image_url = SOMENTE uma URL de imagem pública estável que você abriu e conferiu (senão deixe vazio — a fonte registrada já vale como prova); cover_note = o que a prova mostra e quando foi conferida. Para ofertas BLACK/com sinal de cloaker, a prova visual faz parte da evidência: descreva em cloaker_evidence o que o print de cada lado público mostra (white × black) — print não substitui os links white_page_url/black_page_url nem a divergência escrita. Se NÃO houver página/perfil público capturável (destino WhatsApp, captura ilegível/preta, página não localizada, fonte bloqueada), salve mesmo assim como 'candidata' com cover_type = 'sem_print' e cover_note explicando o motivo exato — a oferta aparecerá marcada como PENDENTE DE MODERAÇÃO, nunca como completa, e NUNCA marque 'validada' uma oferta sem prova visual. Nunca fabrique print, screenshot, foto de perfil ou imagem de página: prova é só o que foi público, aberto e conferido.",
    "7. Ao terminar, chame a ação completeRefresh do artefato com run_id = " +
      run.id +
      ", status 'concluido' (salvou ofertas e/ou histórias de tendência novas), 'sem_novidades' (buscou e nada novo verificável) ou 'falhou' (fontes inacessíveis). A barrinha de atualização do app conta AUTOMATICAMENTE quantas ofertas novas esta rodada encontrou, a partir do salvamento de cada addOffer — por isso salve cada oferta via addOffer assim que confirmá-la, nunca acumule para o fim: é esse registro que alimenta o contador de 'ofertas encontradas' que a usuária vê, no total e por país. O summary vai em português resumindo o que encontrou, AS TENDÊNCIAS que comandaram a rodada (termo/produto + país + fonte: Google Trends, TikTok Creative Center ou Biblioteca) e QUAIS palavras-chave específicas renderam oferta (para a próxima rodada reutilizar o padrão), quantas ofertas salvou (com país, nicho e modelo de cada uma — incluindo nichos novos fora das listas antigas; histórias de tendência com país) E o balanço POR PAÍS da rodada: quantas ofertas de cada país (Brasil e cada país estrangeiro, separados) foram salvas ou completadas nesta rodada e quantas de cada país ficaram COMPLETAS para a vitrine da Dashboard — é esse balanço que prova que a mesma régua foi aplicada a todos os países, quantas dessas ofertas entraram COM prova visual (e de que tipo: página, anunciante ou perfil) e quantas ficaram PENDENTES de print (com o motivo de cada uma), quantas consultas/páginas públicas percorreu em cada fonte e as limitações de cada fonte (login, bloqueio, amostra parcial, paginação interrompida), o balanço DE ALCANCE GLOBAL desta rodada (quais países da lista global foram efetivamente varridos em cada fonte, quantas ofertas vieram de cada uma das 3 ondas — longevas, volume/páginas-mãe e explosão/cross-country — e quais países NÃO foram alcançados, com o motivo de cada um: é esse balanço que prova que a rodada tentou o mundo todo, não uma fatia), e o CHECKPOINT final obrigatório ('CHECKPOINT: parei em …, retomar primeiro: …' — a próxima rodada segue global e retoma esse ponto no início), e sources listando cada fonte consultada com URL, país consultado e a data de hoje.",
    "Não prometa nem registre dado em tempo real: tudo é observação pública datada de hoje.",
  ].join("\n");

  let spawned = true;
  let spawnError: string | null = null;
  try {
    const res = await ctx.agent.spawnTask(message, {
      expectsAction: "completeRefresh",
      dedupeKey: `minerador-refresh-${run.id}`,
    });
    if (!res.ok) {
      spawned = false;
      spawnError = res.error;
    }
  } catch (e) {
    spawned = false;
    spawnError = e instanceof Error ? e.message : String(e);
  }
  if (!spawned) {
    await db
      .update(schema.refreshRuns)
      .set({
        status: "falhou",
        summary: `A tarefa de atualização não pôde ser iniciada (${spawnError ?? "erro desconhecido"}). Nenhum dado foi alterado.`,
        finishedAt: new Date().toISOString(),
      })
      .where(eq(schema.refreshRuns.id, run.id));
  }
  ctx.invalidateQueries();
  return { run_id: run.id, spawned, requested_at: requestedAt };
}

/* ---------- Completar ofertas pendentes (acesso total às já cadastradas) ----------
 * Pedido da usuária (06/12/2026): ofertas de QUALQUER país marcadas com
 * ads 0/não confirmados, "sem print — pendente" ou sem os links não podem
 * ficar pela metade. Esta rodada NÃO busca ofertas novas: ela revisita as
 * já cadastradas, abre o anúncio e a página de cada uma e completa, via
 * updateOffer, o mesmo que as ofertas brasileiras do seed receberam —
 * link do anunciante, link da página, link da VSL (quando o funil tem
 * página de VSL própria), catálogo da página e funil descritos, contagem
 * de ads quando publicamente visível e prova visual de moderação.
 * Nada é inventado: campo que a fonte pública não confirmar fica como
 * está e a limitação entra no resumo da rodada. */
async function startCompletion(
  ctx: Ctx,
): Promise<z.infer<typeof refreshStartResponse>> {
  const db = ctx.db<typeof schema>();
  const requestedAt = new Date().toISOString();
  await closeStaleRuns(ctx, requestedAt);
  const freshOpen = await findFreshOpenRun(ctx, requestedAt);
  if (freshOpen) {
    return { run_id: freshOpen.id, spawned: false, requested_at: freshOpen.requestedAt };
  }
  const focus =
    "Completar ofertas pendentes: abrir anúncio e página de cada oferta incompleta (qualquer país) e preencher links do anunciante/página/VSL, catálogo, funil, ads e print — sem inventar nada.";
  const inserted = await db
    .insert(schema.refreshRuns)
    .values({ trigger: "manual", focus, status: "solicitado", requestedAt })
    .returning({ id: schema.refreshRuns.id });
  const run = inserted[0];
  if (!run) throw new Error("startCompletion: insert retornou vazio");

  const today = requestedAt.slice(0, 10);
  const message = [
    `Rodada de COMPLETAR OFERTAS PENDENTES do Minerador de Infoprodutos (artefato "minerador-de-infoprodutos"), pedido nº ${run.id}, disparado em ${requestedAt} a pedido da usuária.`,
    "Objetivo ÚNICO desta rodada: dar às ofertas já cadastradas — de QUALQUER país, não só do Brasil — o mesmo tratamento completo que as ofertas brasileiras originais receberam. NÃO cadastre ofertas novas nesta rodada (nada de addOffer); o trabalho é completar as existentes com a ação updateOffer.",
    "",
    "O que fazer, nesta ordem:",
    "1. Chame a ação listOffers do artefato e monte a lista de PENDENTES: toda oferta com ads_active = 0 (contagem não confirmada), cover_type = 'sem_print' (moderação visual pendente), advertiser_url vazio, landing_url vazio, ou com VSL no funil mas sem vsl_url registrado. PARIDADE ENTRE PAÍSES: ordene a lista pelo que falta (quantidade de campos pendentes), NUNCA por país — oferta de outro país tem a mesma prioridade que uma brasileira com as mesmas pendências, porque a usuária quer as internacionais escalando na Dashboard com a mesma régua das brasileiras. Trabalhe a lista inteira, sem pular as de fora do Brasil e sem encerrar a rodada tendo mexido só nas brasileiras enquanto houver internacional pendente alcançável.",
    "2. Para CADA oferta pendente, abra as fontes públicas dela em navegação normal: o anúncio (ad_url) na Biblioteca de Anúncios da Meta, a página de destino (landing_url) e a página/perfil público do anunciante. A partir do anúncio, identifique a página do anunciante na Biblioteca (a página que roda os anúncios daquela oferta) — é dela que sai a contagem de ads ativos e o link do anunciante.",
    "3. Complete a oferta chamando updateOffer com o id dela e SOMENTE os campos que você confirmou nesta visita (campo não confirmado NÃO entra na chamada — ele fica como está):",
    "   • advertiser_url = link público da página/perfil do anunciante (Facebook/Instagram/site oficial dele);",
    "   • ad_url = link do anúncio na Biblioteca, se ainda não estiver registrado;",
    "   • country = país de veiculação CONFIRMADO: confira na Biblioteca em qual país o anúncio está rodando de verdade e corrija o campo se o país gravado for outro (sede do anunciante ou idioma da página NÃO definem o país). Mantenha name e headline no idioma original da oferta (inglês, espanhol, italiano etc.) — nunca traduza uma oferta internacional ao completar: ela é matéria-prima para modelar e rodar no Brasil, e o original precisa ficar intacto;",
    "   • landing_url = link da página de destino do anúncio (a página da oferta);",
    "   • vsl_url = link DIRETO da página da VSL quando o funil tiver uma página de vídeo de vendas própria (ex.: quiz → página da VSL, pré-página → VSL) + has_vsl = true; se a VSL for a própria landing, vsl_url pode repetir a landing_url;",
    "   • format + has_vsl = o modelo real do funil observado (landing, vsl, landing_vsl, quiz, quiz_vsl, whatsapp, loja, cursos);",
    "   • conception = o CATÁLOGO da página e o FUNIL, descritos com o que a página realmente mostra: o que está à venda (itens do catálogo/módulos/produtos quando a página lista), as etapas do funil (anúncio → quiz/landing → VSL → checkout), bônus citados e como o acesso é entregue. Preserve a análise já registrada quando ela estiver correta — complete o que falta, não apague o que já foi conferido;",
    "   • ads_active + days_running + days_label = SOMENTE se a página do anunciante na Biblioteca mostrar publicamente a contagem de anúncios ativos e as datas — conte o que estiver visível; se a Biblioteca bloquear (login/403/amostra parcial), NÃO estime: deixe ads_active como está e anote a limitação para o resumo;",
    "   • price_brl/price_label, checkout, has_guarantee + guarantee_label, immediate_access = somente quando visíveis na página aberta;",
    "   • headline, pain, strengths, weaknesses, angles = preencha/atualize a partir da página e do anúncio abertos, quando estiverem vazios ou claramente incompletos;",
    "   • prova visual (moderação): cover_type ('print_pagina', 'print_anunciante' ou 'perfil_anunciante'), cover_source_url = a URL exata aberta e conferida, cover_image_url = só URL de imagem pública estável que você abriu e conferiu, cover_note = o que a prova mostra. Sem página/perfil público capturável, mantenha 'sem_print' e registre o motivo exato em cover_note;",
    "   • cloaking: se a visita revelar os lados white × black públicos, preencha white_page_url/black_page_url e a evidência da divergência seguindo a definição já usada no app (conteúdos diferentes para públicos diferentes) — sem contornar cloaker, sem spoofing e sem prometer revelar página protegida;",
    "   • observed_at = " + today + " nas ofertas que você efetivamente revisitou nesta rodada.",
    "4. Ao terminar, chame a ação completeRefresh do artefato com run_id = " +
      run.id +
      ", status 'concluido' (completou pelo menos uma oferta), 'sem_novidades' (revisitou e nada novo pôde ser confirmado) ou 'falhou' (fontes inacessíveis), summary em português dizendo: quantas ofertas foram completadas (nome + país de cada uma e o que entrou: link do anunciante, link da página, link da VSL, catálogo/funil, contagem de ads, print) E o balanço por país (quantas brasileiras e quantas de cada outro país foram completadas e entraram na vitrine da Dashboard), quantas continuam pendentes e o motivo de cada pendência restante, e as limitações de cada fonte (login, bloqueio, amostra parcial). sources = cada fonte consultada com URL, país e a data de hoje.",
    "Não prometa nem registre dado em tempo real: tudo é observação pública datada de hoje. Número que você não viu na fonte pública NÃO existe para esta rodada.",
  ].join("\n");

  let spawned = true;
  let spawnError: string | null = null;
  try {
    const res = await ctx.agent.spawnTask(message, {
      expectsAction: "completeRefresh",
      dedupeKey: `minerador-completion-${run.id}`,
    });
    if (!res.ok) {
      spawned = false;
      spawnError = res.error;
    }
  } catch (e) {
    spawned = false;
    spawnError = e instanceof Error ? e.message : String(e);
  }
  if (!spawned) {
    await db
      .update(schema.refreshRuns)
      .set({
        status: "falhou",
        summary: `A rodada de completar ofertas não pôde ser iniciada (${spawnError ?? "erro desconhecido"}). Nenhum dado foi alterado.`,
        finishedAt: new Date().toISOString(),
      })
      .where(eq(schema.refreshRuns.id, run.id));
  }
  ctx.invalidateQueries();
  return { run_id: run.id, spawned, requested_at: requestedAt };
}

/* ---------- Coleta de criativos de uma oferta (pedido da usuária) ----------
 * Ao abrir a ficha de uma oferta boa, a usuária quer TODOS os anúncios/
 * criativos que ela está usando, dentro da própria ficha, com download
 * de todos — sem marca d'água — quando o criativo for público e o
 * download permitido. Esta coleta NÃO busca ofertas novas nem altera a
 * oferta: a agente abre a biblioteca pública do anunciante, abre cada
 * anúncio da oferta e registra cada criativo via addCreative com os
 * links públicos reais. media_url/download_allowed seguem a regra dura
 * do schema: só arquivo público direto, visto de fato, original e sem
 * marca d'água de terceiros — fora disso, o criativo fica só com o link
 * da biblioteca, sem download. */
async function startCreativesFetch(
  ctx: Ctx,
  offerId: number,
): Promise<z.infer<typeof refreshStartResponse>> {
  const db = ctx.db<typeof schema>();
  const offerRows = await db
    .select()
    .from(schema.offers)
    .where(eq(schema.offers.id, offerId));
  const offer = offerRows[0];
  if (!offer) throw new Error("Oferta não encontrada.");
  const requestedAt = new Date().toISOString();
  const inserted = await db
    .insert(schema.creativeFetches)
    .values({ offerId, status: "solicitado", requestedAt })
    .returning({ id: schema.creativeFetches.id });
  const fetchRow = inserted[0];
  if (!fetchRow) throw new Error("startCreativesFetch: insert retornou vazio");

  const today = requestedAt.slice(0, 10);
  const message = [
    `Coleta de CRIATIVOS da oferta "${offer.name}" (id ${offer.id}) do Minerador de Infoprodutos (artefato "minerador-de-infoprodutos"), pedido nº ${fetchRow.id}, disparado em ${requestedAt} a pedido da usuária.`,
    "Objetivo ÚNICO: registrar TODOS os anúncios/criativos que ESTA oferta está usando, para a usuária ver e baixar os públicos dentro da ficha da oferta e remodelar com material próprio. NÃO cadastre ofertas novas e NÃO altere a oferta — o trabalho é só coletar os criativos dela.",
    `Dados da oferta: anunciante "${offer.advertiser}"; anúncio registrado: ${offer.adUrl ?? "—"}; página do anunciante: ${offer.advertiserUrl ?? "—"}; página da oferta: ${offer.landingUrl ?? "—"}; país de veiculação: ${offer.country}.`,
    "",
    "O que fazer, nesta ordem:",
    "1. Abra a página do anunciante na Biblioteca de Anúncios da Meta (a partir do anúncio/página acima) e liste TODOS os anúncios ativos desta oferta (mesmo produto, mesmo destino). Se a oferta também rodar no TikTok, repita a coleta no TikTok Creative Center/Biblioteca pública do TikTok.",
    `2. Para CADA criativo distinto, abra o anúncio e salve NA HORA com a ação addCreative (offer_id = ${offer.id}): kind ('imagem', 'video', 'carrossel' ou 'texto'), title = headline/texto principal visível do anúncio, body_text = a copy completa visível, source_url = link público DESTE anúncio na biblioteca, source ('biblioteca_meta', 'tiktok_creative_center' ou 'biblioteca_tiktok'), started_label = o "Veiculando desde ..." exibido pela biblioteca, observed_at = ${today}.`,
    "3. Arquivo do criativo: media_url = SOMENTE a URL pública direta do arquivo (imagem ou vídeo) quando a biblioteca a expuser publicamente e você a tiver visto de fato; thumb_url = a miniatura pública, quando houver. download_allowed = true SOMENTE quando esse arquivo for público, abrir sem login e for o arquivo original exibido pelo anúncio (sem marca d'água de terceiros). Se a plataforma mostrar só prévia com marca d'água, exigir login ou não expuser o arquivo direto, download_allowed = false e media_url fica de fora. NUNCA invente URL de arquivo, nunca contorne login/proteção e não prometa download do que não é público.",
    "4. Você NÃO baixa nem reenvia arquivo nenhum: só registra os links públicos conferidos. O download acontece depois, pela ficha, direto da fonte pública.",
    "5. Ao terminar, chame a ação completeCreativesFetch do artefato com fetch_id = " +
      fetchRow.id +
      ", status 'concluido' (registrou pelo menos um criativo), 'sem_novidades' (abriu as fontes e nenhum criativo público novo) ou 'falhou' (biblioteca inacessível/bloqueada), summary em português com: quantos criativos registrou, quantos ficaram com download liberado, os formatos encontrados (imagem/vídeo/carrossel/texto) e as limitações da fonte (login, bloqueio, amostra parcial, prévia com marca d'água).",
  ].join("\n");

  let spawned = true;
  let spawnError: string | null = null;
  try {
    const res = await ctx.agent.spawnTask(message, {
      expectsAction: "completeCreativesFetch",
      dedupeKey: `minerador-creatives-${offerId}-${fetchRow.id}`,
    });
    if (!res.ok) {
      spawned = false;
      spawnError = res.error;
    }
  } catch (e) {
    spawned = false;
    spawnError = e instanceof Error ? e.message : String(e);
  }
  if (!spawned) {
    await db
      .update(schema.creativeFetches)
      .set({
        status: "falhou",
        summary: `A coleta de criativos não pôde ser iniciada (${spawnError ?? "erro desconhecido"}). Nenhum dado foi alterado.`,
        finishedAt: new Date().toISOString(),
      })
      .where(eq(schema.creativeFetches.id, fetchRow.id));
  }
  ctx.invalidateQueries();
  return { run_id: fetchRow.id, spawned, requested_at: requestedAt };
}

export const Actions = {
  listOffers: defineAction({
    description: "Lista todas as ofertas mineradas salvas no app, em ordem alfabética.",
    request: z.object({}),
    response: z.object({ offers: z.array(offerSchema) }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.offers)
        .orderBy(asc(schema.offers.name));
      return { offers: rows.map(toOffer) };
    },
  }),

  seedOffers: defineAction({
    description:
      "Popula o app com as 15 ofertas reais das minerações de 06/12/2026, somente se a tabela estiver vazia.",
    request: z.object({}),
    response: z.object({ inserted: z.number(), total: z.number() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const existing = await db.select({ id: schema.offers.id }).from(schema.offers);
      if (existing.length > 0) {
        return { inserted: 0, total: existing.length };
      }
      let inserted = 0;
      for (const seed of SEED) {
        const score = computeScore({
          adsActive: seed.adsActive ?? 0,
          priceVisible: Boolean(seed.priceLabel),
          hasVsl: seed.hasVsl === 1,
          hasGuarantee: seed.hasGuarantee === 1,
          immediateAccess: seed.immediateAccess ?? "nao_confirmado",
          checkout: seed.checkout ?? null,
        });
        await db.insert(schema.offers).values({ ...seed, ...seedCover(seed.landingUrl), score });
        inserted += 1;
      }
      ctx.invalidateQueries();
      return { inserted, total: inserted };
    },
  }),

  addOffer: defineAction({
    description:
      "Cadastra uma nova oferta minerada (qualquer nicho, dentro dos critérios do app) e calcula o score dela. Toda oferta deve trazer a prova visual: cover_type diferente de 'sem_print' somente com print/foto pública realmente aberta e conferida (página da oferta ou anunciante); sem prova, cover_type fica 'sem_print' e a oferta aparece como pendente de moderação.",
    request: z.object({
      name: z.string().trim().min(1).max(160),
      advertiser: z.string().trim().min(1).max(160),
      advertiser_url: z.string().trim().max(600).optional(),
      ad_url: z.string().trim().max(600).optional(),
      landing_url: z.string().trim().max(600).optional(),
      vsl_url: z.string().trim().max(600).optional(),
      white_page_url: z.string().trim().max(600).optional(),
      black_page_url: z.string().trim().max(600).optional(),
      cover_image_url: z.string().trim().max(800).optional(),
      cover_type: coverEnum.default("sem_print"),
      cover_source_url: z.string().trim().max(800).optional(),
      cover_note: z.string().trim().max(1000).default(""),
      country: z.string().trim().min(2).max(10).default("BR"),
      niche: z.string().trim().max(80).default(""),
      format: formatEnum.default("landing"),
      ads_active: z.number().int().min(0).max(1000000).default(0),
      days_running: z.number().min(0).max(3650).default(0),
      days_label: z.string().trim().max(200).default(""),
      headline: z.string().trim().max(400).default(""),
      price_brl: z.number().min(0).max(1000000).nullable().optional(),
      price_label: z.string().trim().max(200).optional(),
      checkout: z.string().trim().max(120).optional(),
      has_vsl: z.boolean().default(false),
      has_guarantee: z.boolean().default(false),
      guarantee_label: z.string().trim().max(200).optional(),
      immediate_access: accessEnum.default("nao_confirmado"),
      pain: z.string().trim().max(2000).default(""),
      conception: z.string().trim().max(2000).default(""),
      strengths: z.string().trim().max(2000).default(""),
      weaknesses: z.string().trim().max(2000).default(""),
      angles: z.string().trim().max(2000).default(""),
      cloaker_signal: cloakerEnum.default("inconclusivo"),
      cloaker_evidence: z.string().trim().max(2000).default(""),
      status: statusEnum.default("candidata"),
      observed_at: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .default("2026-12-06"),
    }),
    response: z.object({ id: z.number(), score: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const priceLabel = args.price_label?.trim() ? args.price_label : null;
      const priceVisible = Boolean(priceLabel) || args.price_brl != null;
      const checkout = args.checkout?.trim() ? args.checkout : null;
      // Links: só entra o que é URL http(s) de verdade — texto solto,
      // domínio sem protocolo ou lixo de digitação viram vazio em vez
      // de link quebrado na ficha.
      const advertiserUrl = httpUrlOrNull(args.advertiser_url);
      const adUrl = httpUrlOrNull(args.ad_url);
      const landingUrl = httpUrlOrNull(args.landing_url);
      const vslUrl = httpUrlOrNull(args.vsl_url);
      const whitePageUrl = httpUrlOrNull(args.white_page_url);
      const blackPageUrl = httpUrlOrNull(args.black_page_url);
      const coverImageUrl = httpUrlOrNull(args.cover_image_url);
      const coverSourceUrl = httpUrlOrNull(args.cover_source_url);
      // A régua vale no servidor (ver enforce* acima): sem o conjunto
      // completo, "validada" vira "candidata" e "forte" vira "suspeito".
      const status = enforceValidatedStatus({
        status: args.status,
        priceVisible,
        landingUrl,
        coverType: args.cover_type,
        coverSourceUrl,
      });
      const cloakerSignal = enforceCloakerSignal({
        signal: args.cloaker_signal,
        whitePageUrl,
        blackPageUrl,
        evidence: args.cloaker_evidence,
        coverVerified: args.cover_type !== "sem_print" && Boolean(coverSourceUrl),
      });
      const score = computeScore({
        adsActive: args.ads_active,
        priceVisible,
        hasVsl: args.has_vsl,
        hasGuarantee: args.has_guarantee,
        immediateAccess: args.immediate_access,
        checkout,
      });
      // Sem duplicar: mesmo nome + anunciante (ignorando caixa) ou a
      // mesma landing já cadastrada devolvem a oferta existente — a
      // rodada completa os dados dela via updateOffer em vez de abrir
      // uma segunda linha com metade das informações em cada uma.
      const existing = await db
        .select({ id: schema.offers.id, name: schema.offers.name, advertiser: schema.offers.advertiser, landingUrl: schema.offers.landingUrl, score: schema.offers.score })
        .from(schema.offers);
      const nameKey = args.name.trim().toLowerCase();
      const advKey = args.advertiser.trim().toLowerCase();
      const dupe =
        existing.find(
          (r) => r.name.trim().toLowerCase() === nameKey && r.advertiser.trim().toLowerCase() === advKey,
        ) ??
        (landingUrl ? existing.find((r) => r.landingUrl === landingUrl) : undefined);
      if (dupe) return { id: dupe.id, score: dupe.score };
      const result = await db
        .insert(schema.offers)
        .values({
          name: args.name,
          advertiser: args.advertiser,
          advertiserUrl,
          adUrl,
          landingUrl,
          vslUrl,
          whitePageUrl,
          blackPageUrl,
          coverImageUrl,
          coverType: args.cover_type,
          coverSourceUrl,
          coverNote: args.cover_note,
          country: args.country.toUpperCase(),
          niche: args.niche,
          format: args.format,
          adsActive: args.ads_active,
          daysRunning: args.days_running,
          daysLabel: args.days_label,
          headline: args.headline,
          priceBrl: args.price_brl ?? null,
          priceLabel,
          checkout,
          hasVsl: args.has_vsl ? 1 : 0,
          hasGuarantee: args.has_guarantee ? 1 : 0,
          guaranteeLabel: args.guarantee_label?.trim() ? args.guarantee_label : null,
          immediateAccess: args.immediate_access,
          pain: args.pain,
          conception: args.conception,
          strengths: args.strengths,
          weaknesses: args.weaknesses,
          angles: args.angles,
          cloakerSignal,
          cloakerEvidence: args.cloaker_evidence,
          score,
          status,
          observedAt: args.observed_at,
        })
        .returning({ id: schema.offers.id });
      const inserted = result[0];
      if (!inserted) throw new Error("addOffer: insert retornou vazio");
      ctx.invalidateQueries();
      return { id: inserted.id, score };
    },
  }),

  updateOffer: defineAction({
    description:
      "Completa ou corrige os dados de uma oferta JÁ cadastrada (usado pelas rodadas para preencher link do anunciante, link da página, link da VSL, catálogo/funil, contagem de ads e prova visual das ofertas pendentes, de qualquer país). Só entram campos confirmados em fonte pública aberta; campo omitido fica como está e o score é recalculado.",
    request: z.object({
      id: z.number().int().positive(),
      name: z.string().trim().min(1).max(160).optional(),
      advertiser: z.string().trim().min(1).max(160).optional(),
      advertiser_url: z.string().trim().max(600).optional(),
      ad_url: z.string().trim().max(600).optional(),
      landing_url: z.string().trim().max(600).optional(),
      vsl_url: z.string().trim().max(600).optional(),
      white_page_url: z.string().trim().max(600).optional(),
      black_page_url: z.string().trim().max(600).optional(),
      cover_image_url: z.string().trim().max(800).optional(),
      cover_type: coverEnum.optional(),
      cover_source_url: z.string().trim().max(800).optional(),
      cover_note: z.string().trim().max(1000).optional(),
      country: z.string().trim().min(2).max(10).optional(),
      niche: z.string().trim().max(80).optional(),
      format: formatEnum.optional(),
      ads_active: z.number().int().min(0).max(1000000).optional(),
      days_running: z.number().min(0).max(3650).optional(),
      days_label: z.string().trim().max(200).optional(),
      headline: z.string().trim().max(400).optional(),
      price_brl: z.number().min(0).max(1000000).nullable().optional(),
      price_label: z.string().trim().max(200).nullable().optional(),
      checkout: z.string().trim().max(120).nullable().optional(),
      has_vsl: z.boolean().optional(),
      has_guarantee: z.boolean().optional(),
      guarantee_label: z.string().trim().max(200).nullable().optional(),
      immediate_access: accessEnum.optional(),
      pain: z.string().trim().max(2000).optional(),
      conception: z.string().trim().max(2000).optional(),
      strengths: z.string().trim().max(2000).optional(),
      weaknesses: z.string().trim().max(2000).optional(),
      angles: z.string().trim().max(2000).optional(),
      cloaker_signal: cloakerEnum.optional(),
      cloaker_evidence: z.string().trim().max(2000).optional(),
      status: statusEnum.optional(),
      observed_at: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .optional(),
    }),
    response: z.object({ ok: z.literal(true), score: z.number() }),
    handler: async (ctx, args): Promise<{ ok: true; score: number }> => {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.offers)
        .where(eq(schema.offers.id, args.id));
      const current = rows[0];
      if (!current) throw new Error(`updateOffer: oferta ${args.id} não encontrada`);
      // Campo omitido mantém; campo vazio mantém; e valor que não é
      // URL http(s) também mantém o atual — completar uma oferta nunca
      // pode PIORAR um link que já estava certo na base.
      const keepUrl = (v: string | undefined, cur: string | null) =>
        v === undefined ? cur : httpUrlOrNull(v) ?? cur;
      const merged = {
        name: args.name ?? current.name,
        advertiser: args.advertiser ?? current.advertiser,
        advertiserUrl: keepUrl(args.advertiser_url, current.advertiserUrl),
        adUrl: keepUrl(args.ad_url, current.adUrl),
        landingUrl: keepUrl(args.landing_url, current.landingUrl),
        vslUrl: keepUrl(args.vsl_url, current.vslUrl),
        whitePageUrl: keepUrl(args.white_page_url, current.whitePageUrl),
        blackPageUrl: keepUrl(args.black_page_url, current.blackPageUrl),
        coverImageUrl: keepUrl(args.cover_image_url, current.coverImageUrl),
        coverType: args.cover_type ?? current.coverType,
        coverSourceUrl: keepUrl(args.cover_source_url, current.coverSourceUrl),
        coverNote: args.cover_note ?? current.coverNote,
        country: args.country ? args.country.toUpperCase() : current.country,
        niche: args.niche ?? current.niche,
        format: args.format ?? current.format,
        adsActive: args.ads_active ?? current.adsActive,
        daysRunning: args.days_running ?? current.daysRunning,
        daysLabel: args.days_label ?? current.daysLabel,
        headline: args.headline ?? current.headline,
        priceBrl: args.price_brl !== undefined ? args.price_brl : current.priceBrl,
        priceLabel:
          args.price_label !== undefined ? args.price_label : current.priceLabel,
        checkout: args.checkout !== undefined ? args.checkout : current.checkout,
        hasVsl: args.has_vsl !== undefined ? (args.has_vsl ? 1 : 0) : current.hasVsl,
        hasGuarantee:
          args.has_guarantee !== undefined
            ? args.has_guarantee
              ? 1
              : 0
            : current.hasGuarantee,
        guaranteeLabel:
          args.guarantee_label !== undefined
            ? args.guarantee_label
            : current.guaranteeLabel,
        immediateAccess: args.immediate_access ?? current.immediateAccess,
        pain: args.pain ?? current.pain,
        conception: args.conception ?? current.conception,
        strengths: args.strengths ?? current.strengths,
        weaknesses: args.weaknesses ?? current.weaknesses,
        angles: args.angles ?? current.angles,
        cloakerSignal: args.cloaker_signal ?? current.cloakerSignal,
        cloakerEvidence: args.cloaker_evidence ?? current.cloakerEvidence,
        status: args.status ?? current.status,
        observedAt: args.observed_at ?? current.observedAt,
      };
      // A mesma régua do addOffer, sobre o resultado final da oferta:
      // completar campos pode PROMOVER a oferta a validada quando o
      // conjunto fecha; pedir validada/forte sem o conjunto não grava.
      merged.status = enforceValidatedStatus({
        status: merged.status,
        priceVisible: Boolean(merged.priceLabel) || merged.priceBrl != null,
        landingUrl: merged.landingUrl,
        coverType: merged.coverType,
        coverSourceUrl: merged.coverSourceUrl,
      });
      merged.cloakerSignal = enforceCloakerSignal({
        signal: merged.cloakerSignal,
        whitePageUrl: merged.whitePageUrl,
        blackPageUrl: merged.blackPageUrl,
        evidence: merged.cloakerEvidence,
        coverVerified: merged.coverType !== "sem_print" && Boolean(merged.coverSourceUrl),
      });
      // Promoção automática: se esta atualização FECHOU o conjunto da
      // validada (preço low em R$ registrado, página e prova visual com
      // fonte), uma "candidata" vira "validada" mesmo sem a chamada
      // pedir o status — completar a oferta era o objetivo da rodada,
      // e ela não pode ficar presa no rótulo antigo. Preço só em moeda
      // estrangeira (price_brl vazio) não promove sozinho: quem chamou
      // pede o status explicitamente nesse caso.
      if (
        merged.status === "candidata" &&
        merged.priceBrl != null &&
        merged.priceBrl <= 97 &&
        Boolean(merged.landingUrl) &&
        merged.coverType !== "sem_print" &&
        Boolean(merged.coverSourceUrl)
      ) {
        merged.status = "validada";
      }
      const score = computeScore({
        adsActive: merged.adsActive,
        priceVisible: Boolean(merged.priceLabel) || merged.priceBrl != null,
        hasVsl: merged.hasVsl === 1,
        hasGuarantee: merged.hasGuarantee === 1,
        immediateAccess: merged.immediateAccess,
        checkout: merged.checkout,
      });
      await db
        .update(schema.offers)
        .set({ ...merged, score })
        .where(eq(schema.offers.id, args.id));
      ctx.invalidateQueries();
      return { ok: true, score };
    },
  }),

  setSaved: defineAction({
    description: "Salva ou remove uma oferta do swipe file da usuária.",
    request: z.object({ id: z.number().int().positive(), saved: z.boolean() }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.offers)
        .set({ saved: args.saved ? 1 : 0 })
        .where(eq(schema.offers.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  updateNotes: defineAction({
    description: "Salva as anotações de modelagem da usuária em uma oferta.",
    request: z.object({
      id: z.number().int().positive(),
      notes: z.string().max(4000),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.offers)
        .set({ notes: args.notes.trim() ? args.notes : null })
        .where(eq(schema.offers.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteOffer: defineAction({
    description: "Remove uma oferta cadastrada do app.",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      await db.delete(schema.offers).where(eq(schema.offers.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  requestRefresh: defineAction({
    description:
      "Pede uma VARREDURA GLOBAL MÁXIMA do Radar Profissional agora: TODOS os países disponíveis nas fontes nesta mesma rodada, as 3 ondas juntas (longevas, volume/páginas-mãe e explosão/cross-country), tendências no Google Trends, TikTok Creative Center e Biblioteca de Anúncios, palavras-chave específicas (nunca genéricas) e salvamento imediato do máximo de ofertas validadas escalando — sem teto por rodada, com piso de acúmulo de 200 ofertas por país (BR, US, PT, IT, ES, FR, MX prioritários) e sem mínimo/máximo de ads ou dias (faixa de 10–20 ads vale com longevidade ou tendência).",
    request: z.object({ focus: z.string().trim().max(300).default("") }),
    response: refreshStartResponse,
    async handler(ctx, args): Promise<z.infer<typeof refreshStartResponse>> {
      return startRefresh(ctx, "manual", args.focus);
    },
  }),

  autoRefresh: defineAction({
    description:
      "Atualização automática do Radar Profissional (agendada a cada 30 minutos): VARREDURA GLOBAL MÁXIMA em toda rodada — todos os países das fontes, as 3 ondas juntas, palavras específicas novas a cada rodada, salvamento imediato do máximo de ofertas validadas e atualização de ranks e scores das ofertas revisitadas. Sem teto por rodada; piso de acúmulo de 200 ofertas por país (BR, US, PT, IT, ES, FR, MX prioritários até passarem de 200).",
    request: z.object({}),
    response: refreshStartResponse,
    async handler(ctx): Promise<z.infer<typeof refreshStartResponse>> {
      return startRefresh(ctx, "automatico", "");
    },
  }),

  requestCompletion: defineAction({
    description:
      "Pede a rodada de completar ofertas pendentes: registra o pedido e dispara a agente da usuária para abrir o anúncio e a página de cada oferta incompleta (qualquer país) e preencher link do anunciante, link da página, link da VSL, catálogo/funil, contagem de ads e print — só com fonte pública confirmada.",
    request: z.object({}),
    response: refreshStartResponse,
    async handler(ctx): Promise<z.infer<typeof refreshStartResponse>> {
      return startCompletion(ctx);
    },
  }),

  completeRefresh: defineAction({
    description:
      "Conclui um pedido de atualização com o resumo real do que a busca encontrou, as fontes usadas e as limitações encontradas.",
    request: z.object({
      run_id: z.number().int().positive(),
      status: z.enum(["concluido", "sem_novidades", "falhou"]),
      summary: z.string().trim().min(1).max(4000),
      sources: z.string().trim().max(4000).default(""),
    }),
    response: doneResponse,
    async handler(ctx, args): Promise<z.infer<typeof doneResponse>> {
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.refreshRuns)
        .set({
          status: args.status,
          summary: args.summary,
          sources: args.sources.trim() ? args.sources : null,
          finishedAt: new Date().toISOString(),
        })
        .where(eq(schema.refreshRuns.id, args.run_id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  listCreatives: defineAction({
    description:
      "Lista todos os criativos/anúncios públicos registrados de uma oferta (os que aparecem na ficha dela, abaixo da classificação), junto do status da última coleta pedida.",
    request: z.object({ offer_id: z.number().int().positive() }),
    response: z.object({
      creatives: z.array(creativeSchema),
      latest_fetch: creativeFetchSchema.nullable(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.offerCreatives)
        .where(eq(schema.offerCreatives.offerId, args.offer_id))
        .orderBy(desc(schema.offerCreatives.id));
      const fetches = await db
        .select()
        .from(schema.creativeFetches)
        .where(eq(schema.creativeFetches.offerId, args.offer_id))
        .orderBy(desc(schema.creativeFetches.id))
        .limit(1);
      const f = fetches[0];
      return {
        creatives: rows.map(toCreative),
        latest_fetch: f
          ? {
              id: f.id,
              status: f.status,
              summary: f.summary,
              requested_at: f.requestedAt,
              finished_at: f.finishedAt,
            }
          : null,
      };
    },
  }),

  addCreative: defineAction({
    description:
      "Registra um criativo/anúncio público de uma oferta, conferido numa biblioteca pública (Meta/TikTok). media_url só entra com a URL pública direta do arquivo realmente vista; download_allowed só é aceito junto de media_url e somente quando o arquivo é público, sem login e original sem marca d'água. Com source_url repetido, atualiza o registro existente em vez de duplicar.",
    request: z.object({
      offer_id: z.number().int().positive(),
      kind: creativeKindEnum.default("imagem"),
      title: z.string().trim().max(400).default(""),
      body_text: z.string().trim().max(3000).default(""),
      media_url: z.string().trim().max(1200).optional(),
      thumb_url: z.string().trim().max(1200).optional(),
      source_url: z.string().trim().max(1200).optional(),
      source: creativeSourceEnum.default("biblioteca_meta"),
      started_label: z.string().trim().max(200).default(""),
      download_allowed: z.boolean().default(false),
      observed_at: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .default("2026-12-06"),
    }),
    response: z.object({ id: z.number(), created: z.boolean() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const mediaUrl = args.media_url?.trim() ? args.media_url : null;
      const thumbUrl = args.thumb_url?.trim() ? args.thumb_url : null;
      const sourceUrl = args.source_url?.trim() ? args.source_url : null;
      // Regra dura: sem arquivo público direto registrado, download nunca
      // é liberado — o servidor corta mesmo se a chamada pedir o contrário.
      const downloadAllowed = args.download_allowed && mediaUrl ? 1 : 0;
      const values = {
        offerId: args.offer_id,
        kind: args.kind,
        title: args.title,
        bodyText: args.body_text,
        mediaUrl,
        thumbUrl,
        sourceUrl,
        source: args.source,
        startedLabel: args.started_label,
        downloadAllowed,
        observedAt: args.observed_at,
      };
      if (sourceUrl) {
        const existing = await db
          .select()
          .from(schema.offerCreatives)
          .where(eq(schema.offerCreatives.offerId, args.offer_id));
        const dup = existing.find((c) => c.sourceUrl === sourceUrl);
        if (dup) {
          await db
            .update(schema.offerCreatives)
            .set(values)
            .where(eq(schema.offerCreatives.id, dup.id));
          ctx.invalidateQueries();
          return { id: dup.id, created: false };
        }
      }
      const inserted = await db
        .insert(schema.offerCreatives)
        .values(values)
        .returning({ id: schema.offerCreatives.id });
      const row = inserted[0];
      if (!row) throw new Error("addCreative: insert retornou vazio");
      ctx.invalidateQueries();
      return { id: row.id, created: true };
    },
  }),

  deleteCreative: defineAction({
    description:
      "Remove um criativo registrado de uma oferta (correção de registro errado na ficha).",
    request: z.object({ id: z.number().int().positive() }),
    response: doneResponse,
    async handler(ctx, args): Promise<z.infer<typeof doneResponse>> {
      const db = ctx.db<typeof schema>();
      await db
        .delete(schema.offerCreatives)
        .where(eq(schema.offerCreatives.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  requestCreatives: defineAction({
    description:
      "Pede a coleta de TODOS os criativos/anúncios públicos de uma oferta: registra o pedido e dispara a agente da usuária para abrir a biblioteca pública do anunciante e registrar cada criativo da oferta com link público e, quando público e permitido, arquivo original para download.",
    request: z.object({ offer_id: z.number().int().positive() }),
    response: refreshStartResponse,
    async handler(ctx, args): Promise<z.infer<typeof refreshStartResponse>> {
      return startCreativesFetch(ctx, args.offer_id);
    },
  }),

  completeCreativesFetch: defineAction({
    description:
      "Conclui um pedido de coleta de criativos com o resumo real do que foi encontrado nas bibliotecas públicas (quantos criativos, quantos com download liberado e as limitações).",
    request: z.object({
      fetch_id: z.number().int().positive(),
      status: z.enum(["concluido", "sem_novidades", "falhou"]),
      summary: z.string().trim().min(1).max(4000),
    }),
    response: doneResponse,
    async handler(ctx, args): Promise<z.infer<typeof doneResponse>> {
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.creativeFetches)
        .set({
          status: args.status,
          summary: args.summary,
          finishedAt: new Date().toISOString(),
        })
        .where(eq(schema.creativeFetches.id, args.fetch_id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  fetchCreativeFile: defineAction({
    description:
      "Baixa o arquivo original de um criativo público com download liberado e devolve os bytes (base64) para a ficha salvar no aparelho da usuária. É o arquivo público original da fonte — sem marca d'água adicionada. Recusa criativo sem download liberado e arquivo acima de 25 MB.",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({
      filename: z.string(),
      mime_type: z.string(),
      data_base64: z.string(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.offerCreatives)
        .where(eq(schema.offerCreatives.id, args.id));
      const creative = rows[0];
      if (!creative) throw new Error("Criativo não encontrado.");
      if (creative.downloadAllowed !== 1 || !creative.mediaUrl) {
        throw new Error(
          "Este criativo não tem download liberado: o arquivo não é público para baixar. Ele pode ser visto na biblioteca pública pelo link do anúncio.",
        );
      }
      const url = creative.mediaUrl;
      if (!/^https?:\/\//i.test(url)) {
        throw new Error("Endereço do arquivo do criativo é inválido.");
      }
      const res = await fetch(url, { redirect: "follow" });
      if (!res.ok) {
        throw new Error(
          `A fonte pública respondeu ${res.status} — não deu para baixar agora. Tente de novo ou abra o anúncio na biblioteca.`,
        );
      }
      const buf = await res.arrayBuffer();
      const MAX_BYTES = 25 * 1024 * 1024;
      if (buf.byteLength > MAX_BYTES) {
        throw new Error(
          "O arquivo passa de 25 MB — baixe direto pela biblioteca pública, pelo link do anúncio.",
        );
      }
      const rawType = res.headers.get("content-type") ?? "";
      const mime = rawType.split(";")[0]?.trim() || "application/octet-stream";
      const EXT_BY_MIME: Record<string, string> = {
        "image/jpeg": "jpg",
        "image/png": "png",
        "image/webp": "webp",
        "image/gif": "gif",
        "video/mp4": "mp4",
        "video/webm": "webm",
        "video/quicktime": "mov",
      };
      let ext = EXT_BY_MIME[mime];
      if (!ext) {
        const m = /\.([a-z0-9]{2,5})(?:\?|#|$)/i.exec(url);
        ext = m?.[1]?.toLowerCase() ?? "bin";
      }
      return {
        filename: `criativo-oferta-${creative.offerId}-${creative.id}.${ext}`,
        mime_type: mime,
        data_base64: Buffer.from(buf).toString("base64"),
      };
    },
  }),

  listTrendStories: defineAction({
    description:
      "Lista as histórias de tendência (o que as pessoas estão comentando/buscando, por país) da aba Tendências, da mais recente para a mais antiga.",
    request: z.object({}),
    response: z.object({ stories: z.array(trendStorySchema) }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.trendStories)
        .orderBy(desc(schema.trendStories.id));
      return { stories: rows.map(toTrendStory) };
    },
  }),

  seedTrendStories: defineAction({
    description:
      "Popula a aba Tendências com as histórias reais conferidas em 06/12/2026, somente se a tabela estiver vazia.",
    request: z.object({}),
    response: z.object({ inserted: z.number(), total: z.number() }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const existing = await db
        .select({ id: schema.trendStories.id })
        .from(schema.trendStories);
      if (existing.length > 0) {
        return { inserted: 0, total: existing.length };
      }
      let inserted = 0;
      for (const seed of SEED_TRENDS) {
        await db.insert(schema.trendStories).values(seed);
        inserted += 1;
      }
      ctx.invalidateQueries();
      return { inserted, total: inserted };
    },
  }),

  addTrendStory: defineAction({
    description:
      "Cadastra uma nova história de tendência verificada (manchete, país com coordenadas, resumo, por que está em alta e fonte real aberta).",
    request: z.object({
      title: z.string().trim().min(1).max(220),
      country: z.string().trim().min(2).max(10).default("BR"),
      country_name: z.string().trim().min(1).max(80).default("Brasil"),
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
      category: z.string().trim().max(80).default(""),
      summary: z.string().trim().max(3000).default(""),
      why_trending: z.string().trim().max(3000).default(""),
      buzz_label: z.string().trim().max(200).default(""),
      source_name: z.string().trim().max(200).default(""),
      source_url: z.string().trim().max(800).optional(),
      evidence_url: z.string().trim().max(800).optional(),
      image_url: z.string().trim().max(800).optional(),
      observed_at: z
        .string()
        .regex(/^\d{4}-\d{2}-\d{2}$/)
        .default("2026-12-06"),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const existing = await db
        .select({ id: schema.trendStories.id, title: schema.trendStories.title })
        .from(schema.trendStories);
      const dupe = existing.find(
        (r) => r.title.trim().toLowerCase() === args.title.trim().toLowerCase(),
      );
      if (dupe) return { id: dupe.id };
      const result = await db
        .insert(schema.trendStories)
        .values({
          title: args.title,
          country: args.country.toUpperCase(),
          countryName: args.country_name,
          lat: args.lat,
          lng: args.lng,
          category: args.category,
          summary: args.summary,
          whyTrending: args.why_trending,
          buzzLabel: args.buzz_label,
          sourceName: args.source_name,
          sourceUrl: args.source_url?.trim() ? args.source_url : null,
          evidenceUrl: args.evidence_url?.trim() ? args.evidence_url : null,
          imageUrl: args.image_url?.trim() ? args.image_url : null,
          observedAt: args.observed_at,
        })
        .returning({ id: schema.trendStories.id });
      const inserted = result[0];
      if (!inserted) throw new Error("addTrendStory: insert retornou vazio");
      ctx.invalidateQueries();
      return { id: inserted.id };
    },
  }),

  listRefreshRuns: defineAction({
    description: "Lista os pedidos de atualização mais recentes do radar, com status, datas, resumo e fontes.",
    request: z.object({}),
    response: z.object({ runs: z.array(refreshRunSchema) }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.refreshRuns)
        .orderBy(desc(schema.refreshRuns.id))
        .limit(24);
      // Janela de cada rodada: do pedido até a conclusão registrada;
      // rodada ainda aberta vai até o pedido da rodada seguinte (ou
      // até agora, se for a mais recente). offers_found conta as
      // ofertas cujo created_at cai nessa janela.
      const offerTimes = await db
        .select({ createdAt: schema.offers.createdAt })
        .from(schema.offers);
      const now = Date.now();
      return {
        runs: rows.map((r, i) => {
          const start = new Date(r.requestedAt).getTime();
          const newer = i > 0 ? rows[i - 1] : undefined;
          const end = r.finishedAt
            ? new Date(r.finishedAt).getTime()
            : newer
              ? new Date(newer.requestedAt).getTime()
              : now;
          const offers_found = offerTimes.filter((o) => {
            const t = o.createdAt.getTime();
            return t >= start && t <= end;
          }).length;
          return {
            id: r.id,
            trigger: r.trigger,
            focus: r.focus,
            status: r.status,
            summary: r.summary,
            sources: r.sources,
            requested_at: r.requestedAt,
            finished_at: r.finishedAt,
            offers_found,
          };
        }),
      };
    },
  }),

  exportStaticSnapshot: defineAction({
    description:
      "Regenera o snapshot estático embutido no cliente (client/src/staticSnapshot.ts) a partir da base atual — ofertas, histórias de tendência, rodadas de atualização, criativos e coletas — para o site publicado sem backend (ex.: Vercel) abrir com os dados reais. Só escreve esse arquivo-fonte; não muda nenhuma linha da base.",
    request: z.object({}),
    response: z.object({
      ok: z.literal(true),
      offers: z.number(),
      stories: z.number(),
      runs: z.number(),
      creatives: z.number(),
      bytes: z.number(),
      generated_at: z.string(),
    }),
    privileged: [privileged.writeStaticSnapshot],
    async handler(
      ctx,
    ): Promise<{
      ok: true;
      offers: number;
      stories: number;
      runs: number;
      creatives: number;
      bytes: number;
      generated_at: string;
    }> {
      const db = ctx.db<typeof schema>();
      const generatedAt = new Date().toISOString();

      // Mesmas consultas e mesmos mapeamentos das actions de leitura —
      // o snapshot é a cópia fiel do que elas respondem.
      const offerRows = await db
        .select()
        .from(schema.offers)
        .orderBy(asc(schema.offers.name));
      const offers = { offers: offerRows.map(toOffer) };

      const storyRows = await db
        .select()
        .from(schema.trendStories)
        .orderBy(desc(schema.trendStories.id));
      const trendStories = { stories: storyRows.map(toTrendStory) };

      const runRows = await db
        .select()
        .from(schema.refreshRuns)
        .orderBy(desc(schema.refreshRuns.id))
        .limit(24);
      const offerTimes = await db
        .select({ createdAt: schema.offers.createdAt })
        .from(schema.offers);
      const now = Date.now();
      const refreshRuns = {
        runs: runRows.map((r, i) => {
          const start = new Date(r.requestedAt).getTime();
          const newer = i > 0 ? runRows[i - 1] : undefined;
          const end = r.finishedAt
            ? new Date(r.finishedAt).getTime()
            : newer
              ? new Date(newer.requestedAt).getTime()
              : now;
          const offers_found = offerTimes.filter((o) => {
            const t = o.createdAt.getTime();
            return t >= start && t <= end;
          }).length;
          return {
            id: r.id,
            trigger: r.trigger,
            focus: r.focus,
            status: r.status,
            summary: r.summary,
            sources: r.sources,
            requested_at: r.requestedAt,
            finished_at: r.finishedAt,
            offers_found,
          };
        }),
      };

      const creativeRows = await db
        .select()
        .from(schema.offerCreatives)
        .orderBy(desc(schema.offerCreatives.id));
      const creatives = creativeRows.map(toCreative);

      // Última coleta de criativos por oferta (a mais recente vence).
      const fetchRows = await db
        .select()
        .from(schema.creativeFetches)
        .orderBy(desc(schema.creativeFetches.id));
      const latestFetches: Record<string, z.infer<typeof creativeFetchSchema>> = {};
      for (const f of fetchRows) {
        const key = String(f.offerId);
        if (!(key in latestFetches)) {
          latestFetches[key] = {
            id: f.id,
            status: f.status,
            summary: f.summary,
            requested_at: f.requestedAt,
            finished_at: f.finishedAt,
          };
        }
      }

      const snapshot = {
        generated_at: generatedAt,
        offers,
        trend_stories: trendStories,
        refresh_runs: refreshRuns,
        creatives,
        latest_fetches: latestFetches,
      };
      const content =
        "// Snapshot estático dos dados do Minerador, gerado pela action\n" +
        "// exportStaticSnapshot a partir da base real do app. NÃO editar à mão:\n" +
        "// rodar a action de novo regenera este arquivo com a base atual.\n" +
        "//\n" +
        "// O cliente (client/src/api.ts) usa estes dados como reserva quando as\n" +
        "// server actions não estão disponíveis — por exemplo no site publicado\n" +
        "// na Vercel, que serve só o cliente estático, sem backend e sem o banco.\n" +
        "// Dentro do Muse, as actions respondem normalmente e o snapshot nem é\n" +
        "// consultado. Nenhum dado aqui é inventado: é a cópia fiel das respostas\n" +
        "// de listOffers, listTrendStories, listRefreshRuns e listCreatives no\n" +
        "// momento da geração (generated_at).\n\n" +
        `export const STATIC_SNAPSHOT: unknown = ${JSON.stringify(snapshot)};\n`;

      const written = await ctx.executePrivileged(privileged.writeStaticSnapshot, {
        space_dir: ctx.spaceDir,
        content,
      });
      return {
        ok: true,
        offers: offers.offers.length,
        stories: trendStories.stories.length,
        runs: refreshRuns.runs.length,
        creatives: creatives.length,
        bytes: written.bytes,
        generated_at: generatedAt,
      };
    },
  }),
} satisfies ActionsModule;
