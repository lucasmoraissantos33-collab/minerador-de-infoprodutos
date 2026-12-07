import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Globe2,
  Image as ImageIcon,
  ImagePlus,
  KeyRound,
  Layers,
  LayoutDashboard,
  LayoutTemplate,
  ListChecks,
  MapPin,
  MessageCircle,
  Moon,
  Palette,
  Pause,
  Play,
  Plus,
  Radar,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestion,
  Sun,
  Tags,
  Target,
  Trash2,
  TrendingUp,
  Trophy,
  X,
} from "lucide-react";
import { SafeAreaTopScrim, setFailureNoticeText } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import { api, type ApiResponse } from "./api";
import type { Actions } from "../../server/src/actions";
// Capas das ofertas: os prints viajam embutidos como data URIs em
// ./offerCovers (módulo de texto). Os .jpg binários originais não estão
// no repositório do GitHub, então imports estáticos deles quebravam o
// build a partir de um clone limpo (Vercel).
import {
  coverAbc,
  coverAnaKern,
  coverBetterMe,
  coverBruno,
  coverCidade,
  coverCristao,
  coverEduelle,
  coverMagnata,
  coverMeuFluxo,
  coverNeuro,
  coverSargento,
  coverYogaGo,
} from "./offerCovers";

setFailureNoticeText((_error, message) => `Algo deu errado: ${message}. Tente de novo.`);

const FIELDS = actionFields<typeof Actions>();

/* ---------- Acesso ----------
 * Decisão da usuária (06/12/2026): o Minerador abre direto, sem tela de
 * login nem e-mail/senha. O código de sessão do Supabase foi removido e
 * nada aqui bloqueia o acesso; os dados das ofertas ficam na base do app. */

/* ---------- Tema (sol/lua) + planos de fundo animados ----------
 * Pedido da usuária (06/12/2026): botão Sol = identidade branca e botão
 * Lua = identidade toda preta, para o app INTEIRO (não só o Dashboard),
 * mais fundos animados personalizados para escolher (ex.: pontinhos
 * verdes se mexendo). As escolhas ficam salvas neste aparelho
 * (localStorage) e valem para todas as abas. Animações em CSS puro,
 * atrás do conteúdo, e param com "reduzir movimento" do sistema. */

type ThemeMode = "light" | "dark";
type BgId = "nenhum" | "pontos" | "grade" | "ondas" | "aurora" | "particulas" | "fluxo" | "personalizado";

const BG_OPTIONS: { id: BgId; name: string; desc: string }[] = [
  { id: "nenhum", name: "Sem fundo animado", desc: "Só a cor do tema (sol ou lua)" },
  { id: "pontos", name: "Pontinhos verdes", desc: "Pontos verdes se mexendo sem parar" },
  { id: "grade", name: "Grade de radar", desc: "Linhas de radar deslizando devagar" },
  { id: "ondas", name: "Ondas suaves", desc: "Manchas de cor respirando ao fundo" },
  { id: "aurora", name: "Aurora", desc: "Luzes desfocadas passeando pela tela" },
  { id: "particulas", name: "Partículas subindo", desc: "Pontinhos cintilando e subindo" },
  { id: "fluxo", name: "Fluxo de sinais", desc: "Linhas diagonais em movimento" },
];

function loadThemeMode(): ThemeMode {
  try {
    const v = localStorage.getItem("minerador-theme");
    if (v === "dark" || v === "light") return v;
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  } catch {
    return "light";
  }
}

function loadBgId(): BgId {
  try {
    const v = localStorage.getItem("minerador-background");
    if (v === "personalizado") return "personalizado";
    return BG_OPTIONS.some((o) => o.id === v) ? (v as BgId) : "nenhum";
  } catch {
    return "nenhum";
  }
}

/* ---------- Fundo personalizado (imagem do aparelho da usuária) ----------
 * Pedido da usuária (06/12/2026): um botão na área de plano de fundo que
 * abre o explorador de arquivos dela para escolher uma imagem qualquer
 * do aparelho e usá-la como fundo da página inteira. A imagem é reduzida
 * no próprio navegador (máx. 1600px no maior lado, JPEG) para caber no
 * armazenamento local e fica salva NESTE aparelho (localStorage) — não
 * sobe para servidor nenhum e não entra na base de ofertas. */
const CUSTOM_BG_KEY = "minerador-bg-custom";

function loadCustomBg(): string | null {
  try {
    const v = localStorage.getItem(CUSTOM_BG_KEY);
    return v && v.startsWith("data:image/") ? v : null;
  } catch {
    return null;
  }
}

/** Lê o arquivo escolhido, reduz e devolve um data URL JPEG pronto para salvar. */
function fileToCustomBg(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const maxSide = 1600;
      const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
      const w = Math.max(1, Math.round(img.naturalWidth * scale));
      const h = Math.max(1, Math.round(img.naturalHeight * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const cx = canvas.getContext("2d");
      if (!cx) {
        reject(new Error("canvas"));
        return;
      }
      cx.drawImage(img, 0, 0, w, h);
      // Qualidade desce até caber com folga no armazenamento do aparelho.
      let quality = 0.85;
      let data = canvas.toDataURL("image/jpeg", quality);
      while (data.length > 3_800_000 && quality > 0.4) {
        quality -= 0.15;
        data = canvas.toDataURL("image/jpeg", quality);
      }
      resolve(data);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("imagem"));
    };
    img.src = url;
  });
}

/** Camada do fundo: fixa, atrás de tudo, sem bloquear toques. Com o fundo
 * personalizado, mostra a imagem escolhida cobrindo a tela inteira. */
function AnimatedBackground({ bg, customBg }: { bg: BgId; customBg: string | null }) {
  if (bg === "personalizado") {
    if (!customBg) return null;
    return (
      <div
        aria-hidden
        className="bg-custom pointer-events-none fixed inset-0 z-0"
        style={{ backgroundImage: `url(${customBg})` }}
      />
    );
  }
  if (bg === "nenhum") return null;
  return <div aria-hidden className={`bg-fx bg-fx--${bg} pointer-events-none fixed inset-0 z-0`} />;
}

/** Botões Sol/Lua + seletor de plano de fundo. Aparece na sidebar
 * (desktop) e no topo (celular), então dá para trocar de qualquer aba. */
function ThemeControls({
  theme,
  onTheme,
  bg,
  onBg,
  customBg,
  onCustomBg,
  compact = false,
}: {
  theme: ThemeMode;
  onTheme: (t: ThemeMode) => void;
  bg: BgId;
  onBg: (b: BgId) => void;
  customBg: string | null;
  onCustomBg: (dataUrl: string | null) => void;
  compact?: boolean;
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const [customError, setCustomError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function handleCustomFile(file: File | undefined) {
    if (!file) return;
    setCustomError(null);
    if (!file.type.startsWith("image/")) {
      setCustomError("Esse arquivo não é uma imagem. Escolha uma foto ou imagem (JPG, PNG, WebP…).");
      return;
    }
    try {
      const dataUrl = await fileToCustomBg(file);
      try {
        localStorage.setItem(CUSTOM_BG_KEY, dataUrl);
      } catch {
        setCustomError("A imagem é grande demais para ficar salva neste aparelho. Tente uma imagem menor.");
        return;
      }
      onCustomBg(dataUrl);
      onBg("personalizado");
    } catch {
      setCustomError("Não deu para ler essa imagem. Tente outra foto do aparelho.");
    }
  }

  function removeCustomBg() {
    try {
      localStorage.removeItem(CUSTOM_BG_KEY);
    } catch {
      /* sem storage: só limpa o estado */
    }
    onCustomBg(null);
    if (bg === "personalizado") onBg("nenhum");
    setCustomError(null);
  }
  const btnBase = compact
    ? "flex h-9 w-9 items-center justify-center rounded-lg transition-colors"
    : "flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg text-sm font-bold transition-colors";
  const idle = "text-[var(--sidebar-dim)] hover:bg-[var(--nav-badge-bg)] hover:text-[var(--sidebar-text)]";
  const activeLight = "bg-[#fef3c7] text-[#92400e] ring-1 ring-[#f59e0b]/50";
  const activeDark = "bg-[#172554] text-[#bfdbfe] ring-1 ring-[#60a5fa]/50";
  return (
    <div>
      <div className={`flex items-center gap-1.5 ${compact ? "" : "rounded-xl bg-[var(--surface2)] p-1.5 ring-1 ring-[var(--border)]"}`}>
        <button
          type="button"
          onClick={() => onTheme("light")}
          aria-pressed={theme === "light"}
          aria-label="Tema claro (sol): fundo branco em todo o app"
          title="Tema claro (sol)"
          className={`${btnBase} ${theme === "light" ? activeLight : idle}`}
        >
          <Sun size={17} aria-hidden />
          {!compact && <span>Claro</span>}
        </button>
        <button
          type="button"
          onClick={() => onTheme("dark")}
          aria-pressed={theme === "dark"}
          aria-label="Tema escuro (lua): fundo preto em todo o app"
          title="Tema escuro (lua)"
          className={`${btnBase} ${theme === "dark" ? activeDark : idle}`}
        >
          <Moon size={17} aria-hidden />
          {!compact && <span>Escuro</span>}
        </button>
        <button
          type="button"
          onClick={() => setPickerOpen(true)}
          aria-expanded={pickerOpen}
          aria-label="Planos de fundo: escolher um fundo animado ou uma imagem do aparelho para toda a página"
          title="Planos de fundo"
          className={`${btnBase} ${bg !== "nenhum" ? "bg-[var(--accent-soft)] text-[var(--accent-strong)] ring-1 ring-[var(--accent)]/40" : idle}`}
        >
          <Palette size={17} aria-hidden />
          {!compact && <span>Fundo</span>}
        </button>
      </div>

      {pickerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Escolher plano de fundo da página"
          className="fixed inset-x-3 bottom-3 z-[70] max-h-[82vh] overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-2xl sm:inset-x-auto sm:right-4 sm:w-[400px] lg:left-[272px] lg:right-auto"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-extrabold text-[var(--text)]">Plano de fundo da página</h2>
              <p className="mt-0.5 text-[13px] text-[var(--dim)]">
                Vale para todas as abas e fica salvo neste aparelho. Combina com o tema claro (sol) ou escuro (lua).
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPickerOpen(false)}
              aria-label="Fechar seletor de plano de fundo"
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--surface2)] text-[var(--dim)]"
            >
              <X size={16} aria-hidden />
            </button>
          </div>
          <ul className="mt-3 space-y-2" role="radiogroup" aria-label="Opções de plano de fundo">
            {BG_OPTIONS.map((opt) => {
              const selected = bg === opt.id;
              return (
                <li key={opt.id}>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => onBg(opt.id)}
                    className={`flex w-full items-center gap-3 rounded-xl border p-2.5 text-left transition-colors ${
                      selected
                        ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                        : "border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface2)]"
                    }`}
                  >
                    <span className="relative block h-11 w-16 shrink-0 overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--bg)]" aria-hidden>
                      {opt.id !== "nenhum" && <span className={`bg-fx bg-fx--${opt.id} absolute inset-0 block`} />}
                      {opt.id === "nenhum" && (
                        <span className="absolute inset-0 flex items-center justify-center text-[10px] font-bold text-[var(--dim)]">SEM FUNDO</span>
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-bold text-[var(--text)]">{opt.name}</span>
                      <span className="block text-xs text-[var(--dim)]">{opt.desc}</span>
                    </span>
                    {selected && (
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-white" aria-hidden>
                        <Check size={14} />
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>

          {/* Fundo personalizado: imagem escolhida no explorador de arquivos */}
          <div className="mt-4 border-t border-[var(--border)] pt-3">
            <p className="text-sm font-bold text-[var(--text)]">Sua própria imagem de fundo</p>
            <p className="mt-0.5 text-xs leading-relaxed text-[var(--dim)]">
              Escolha qualquer imagem do seu aparelho: ela vira o fundo da página inteira e fica
              salva neste aparelho.
            </p>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              aria-label="Escolher imagem de fundo do aparelho"
              onChange={(e) => {
                void handleCustomFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Escolher imagem de fundo personalizada no explorador de arquivos"
              className={`mt-2.5 flex w-full items-center gap-3 rounded-xl border p-2.5 text-left transition-colors ${
                bg === "personalizado"
                  ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                  : "border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface2)]"
              }`}
            >
              {customBg ? (
                <img
                  src={customBg}
                  alt=""
                  className="h-11 w-16 shrink-0 rounded-lg border border-[var(--border)] object-cover"
                />
              ) : (
                <span className="flex h-11 w-16 shrink-0 items-center justify-center rounded-lg border border-dashed border-[var(--border)] bg-[var(--bg)] text-[var(--dim)]" aria-hidden>
                  <ImagePlus size={18} />
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold text-[var(--text)]">
                  {customBg ? "Trocar imagem de fundo" : "Escolher imagem do aparelho"}
                </span>
                <span className="block text-xs text-[var(--dim)]">
                  Abre o explorador de arquivos para você escolher
                </span>
              </span>
              {bg === "personalizado" && customBg ? (
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--accent)] text-white" aria-hidden>
                  <Check size={14} />
                </span>
              ) : (
                <ImagePlus size={17} aria-hidden className="shrink-0 text-[var(--dim)]" />
              )}
            </button>
            {customBg && bg !== "personalizado" && (
              <button
                type="button"
                onClick={() => onBg("personalizado")}
                className="mt-2 w-full rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-bold text-white"
              >
                Usar minha imagem como fundo
              </button>
            )}
            {customBg && (
              <button
                type="button"
                onClick={removeCustomBg}
                aria-label="Remover imagem de fundo personalizada"
                className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold text-[var(--danger)] hover:bg-[var(--danger-soft)]"
              >
                <Trash2 size={15} aria-hidden /> Remover imagem personalizada
              </button>
            )}
            {customError && (
              <p role="alert" className="mt-2 rounded-lg bg-[var(--danger-soft)] px-3 py-2 text-xs font-medium text-[var(--danger)]">
                {customError}
              </p>
            )}
          </div>

          <p className="mt-3 text-xs leading-relaxed text-[var(--dim)]">
            As animações são leves (só CSS) e param automaticamente se o seu aparelho estiver com
            “reduzir movimento” ligado.
          </p>
          <button
            type="button"
            onClick={() => setPickerOpen(false)}
            className="mt-3 w-full rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-bold text-white"
          >
            Pronto
          </button>
        </div>
      )}
    </div>
  );
}

type Offer = ApiResponse<typeof api, "listOffers">["offers"][number];
type Creative = ApiResponse<typeof api, "listCreatives">["creatives"][number];
type RefreshRun = ApiResponse<typeof api, "listRefreshRuns">["runs"][number];
type TrendStory = ApiResponse<typeof api, "listTrendStories">["stories"][number];

const COUNTRY_NAMES: Record<string, string> = {
  BR: "Brasil",
  US: "Estados Unidos",
  ES: "Espanha",
  MX: "México",
  AR: "Argentina",
  CO: "Colômbia",
  CL: "Chile",
  PE: "Peru",
  PT: "Portugal",
  FR: "França",
  DE: "Alemanha",
  IT: "Itália",
  GB: "Reino Unido",
  ID: "Indonésia",
  IN: "Índia",
  JP: "Japão",
  CA: "Canadá",
  AU: "Austrália",
};

function countryNameOf(code: string): string {
  return COUNTRY_NAMES[code.toUpperCase()] ?? code.toUpperCase();
}
type Tab =
  | "dashboard"
  | "ranking"
  | "escalando"
  | "modelar"
  | "buscar"
  | "criativos"
  | "tendencias"
  | "salvos"
  | "acessos";

export type TagFilter = { kind: "niche" | "format" | "country"; value: string };

const FORMAT_LABEL: Record<Offer["format"], string> = {
  landing: "Landing page",
  vsl: "VSL",
  landing_vsl: "Landing + VSL",
  quiz: "Quiz",
  quiz_vsl: "Quiz → VSL",
  whatsapp: "WhatsApp",
  loja: "Loja/catálogo",
  cursos: "Cursos/catálogo",
};

const FORMAT_SHORT: Record<Offer["format"], string> = {
  landing: "Landing",
  vsl: "VSL",
  landing_vsl: "Landing + VSL",
  quiz: "Quiz",
  quiz_vsl: "Quiz + VSL",
  whatsapp: "WhatsApp",
  loja: "Loja",
  cursos: "Catálogo",
};

const STATUS_LABEL: Record<Offer["status"], string> = {
  validada: "Validada",
  candidata: "Candidata",
  fora_do_criterio: "Fora do critério",
};

const SIGNAL_META: Record<
  Offer["cloaker_signal"],
  { label: string; short: string; className: string; dot: string; Icon: typeof ShieldCheck }
> = {
  sem_sinal: {
    label: "Sem sinal de cloaking",
    short: "Sem cloaker",
    className: "bg-[var(--accent-soft)] text-[var(--accent-strong)]",
    dot: "bg-[var(--accent)]",
    Icon: ShieldCheck,
  },
  suspeito: {
    label: "Sinal suspeito de cloaking",
    short: "Suspeito",
    className: "bg-[var(--warn-soft)] text-[var(--warn)]",
    dot: "bg-[var(--warn)]",
    Icon: ShieldAlert,
  },
  forte: {
    label: "Sinal forte de cloaking",
    short: "Sinal forte",
    className: "bg-[var(--danger-soft)] text-[var(--danger)]",
    dot: "bg-[var(--danger)]",
    Icon: ShieldAlert,
  },
  inconclusivo: {
    label: "Cloaking inconclusivo",
    short: "Inconclusivo",
    className: "bg-[var(--surface2)] text-[var(--dim)]",
    dot: "bg-[var(--dim)]",
    Icon: ShieldQuestion,
  },
};

/* ---------- Cloaking: white page x black page ----------
 * Definição usada no app inteiro (corrigida a pedido da usuária):
 * cloaking é servir conteúdos diferentes para públicos diferentes a
 * partir do mesmo anúncio/URL. A WHITE PAGE é a página limpa/de fachada
 * que revisão, robôs ou uma visita direta veem; a BLACK PAGE (money
 * page) é a oferta real que quem clica no anúncio vê. Ter dois anúncios
 * da mesma oferta, ou a mesma oferta em VSL e em landing page, NÃO é
 * cloaking por si só — é, no máximo, pista para investigar.
 * "Confirmado" exige os dois lados públicos registrados (white + black)
 * + a evidência da divergência entre eles. O app nunca contorna o
 * cloaker: sem link público e verificável, o lado fica "não identificado
 * publicamente" e a investigação para aí. */

type CloakerAssessment = {
  confirmed: boolean;
  title: string;
  certainty: string;
  missing: string[];
};

function cloakerAssessment(o: Offer): CloakerAssessment {
  const hasEvidence = o.cloaker_evidence.trim().length > 0;
  const hasWhite = Boolean(o.white_page_url);
  const hasBlack = Boolean(o.black_page_url);
  const hasPrint = coverInfo(o).verified;
  const confirmed = o.cloaker_signal === "forte" && hasEvidence && hasWhite && hasBlack && hasPrint;
  const missing: string[] = [];
  if (!hasWhite) missing.push("link público da white page (página original/fachada)");
  if (!hasBlack) missing.push("link público e verificável da black page (oferta real)");
  if (!hasEvidence) missing.push("evidência escrita da divergência entre os dois lados");
  if (!hasPrint) missing.push("print verificado da página (white ou black) ou do anunciante — moderação visual pendente");
  if (confirmed) {
    return { confirmed, title: "Cloaking confirmado — white × black públicas", certainty: "Certeza alta: os dois lados públicos estão registrados, com a divergência descrita e print verificado da página ou do anunciante.", missing };
  }
  switch (o.cloaker_signal) {
    case "forte":
      return { confirmed, title: "Sinal forte de cloaking — ainda não confirmado", certainty: "Suspeita alta, confirmação incompleta: falta o par público white × black.", missing };
    case "suspeito":
      return { confirmed, title: "Possível cloaking — não confirmado", certainty: "Certeza média/baixa: há pista pública, mas não os dois lados para comparar.", missing };
    case "sem_sinal":
      return { confirmed, title: "Sem cloaking observado nas fontes públicas", certainty: "Nenhuma divergência pública observada na conferência registrada.", missing: [] };
    default:
      return { confirmed, title: "Cloaking inconclusivo — sem os dois lados", certainty: "Certeza baixa: falta comparar a white page com a black page.", missing };
  }
}

/** Os três links da investigação, sempre separados e rotulados:
 * anúncio, white page (original/fachada) e black page (oferta real).
 * Lado sem link público aparece como "não identificado publicamente" —
 * nunca como link inventado nem como promessa de acesso. */
function CloakerLinks({ offer, variant = "plain" }: { offer: Offer; variant?: "plain" | "dash" }) {
  const sameUrl = Boolean(offer.white_page_url) && offer.white_page_url === offer.black_page_url;
  const items: { label: string; hint: string; url: string | null; missingText: string }[] = [
    {
      label: "Anúncio",
      hint: "o criativo e o destino cadastrado na biblioteca de anúncios",
      url: offer.ad_url,
      missingText: "sem link público registrado",
    },
    {
      label: "White page · página original/fachada",
      hint: "a página limpa que visita direta/revisão vê",
      url: offer.white_page_url,
      missingText: "não identificada publicamente",
    },
    {
      label: "Black page · oferta real",
      hint: "a oferta de verdade, quando pública e verificável",
      url: offer.black_page_url,
      missingText: "não identificada publicamente",
    },
  ];
  const linkCls =
    variant === "dash"
      ? "inline-flex items-center gap-1 rounded-full bg-[var(--dash-card)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--dash-link)] ring-1 ring-[var(--dash-border)]"
      : "inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-sm font-semibold text-[var(--text)]";
  const missCls =
    variant === "dash"
      ? "inline-flex items-center rounded-full bg-[var(--dash-card)] px-2.5 py-1.5 text-[11px] font-bold text-[var(--dash-muted)] ring-1 ring-[var(--dash-border)]"
      : "inline-flex min-h-9 items-center rounded-lg border border-dashed border-[var(--border)] px-3 py-1.5 text-sm font-semibold text-[var(--dim)]";
  return (
    <div>
      <div className="flex flex-wrap gap-1.5">
        {items.map((it) =>
          it.url ? (
            <a
              key={it.label}
              href={it.url}
              target="_blank"
              rel="noreferrer"
              className={linkCls}
              aria-label={`Abrir ${it.label} de ${offer.name}`}
            >
              {it.label} <ExternalLink size={11} aria-hidden />
            </a>
          ) : (
            <span key={it.label} className={missCls}>
              {it.label}: {it.missingText}
            </span>
          ),
        )}
      </div>
      {sameUrl && (
        <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--dim)]">
          White e black usam a mesma URL — no cloaking, a divergência é no conteúdo entregue a cada público, não no endereço.
        </p>
      )}
    </div>
  );
}

function scoreParts(o: Offer) {
  const volume = Math.round(
    40 * Math.min(1, Math.log10(o.ads_active + 1) / Math.log10(501)),
  );
  return [
    { label: "Volume de ads", value: volume, max: 40 },
    { label: "Preço visível", value: o.price_label ? 20 : 0, max: 20 },
    { label: "Tem VSL", value: o.has_vsl ? 15 : 0, max: 15 },
    { label: "Garantia citada", value: o.has_guarantee ? 10 : 0, max: 10 },
    { label: "Acesso imediato", value: o.immediate_access === "sim" ? 10 : 0, max: 10 },
    { label: "Checkout identificado", value: o.checkout ? 5 : 0, max: 5 },
  ];
}

/* ---------- Ads: 0 na base = NÃO confirmado, nunca "zero de verdade" ----------
 * Muita oferta entrou pela página pública (Google/loja) sem a contagem da
 * Biblioteca de Anúncios ter sido confirmada — nesses casos ads_active
 * ficou 0 por falta de confirmação, não porque o anunciante rode zero
 * anúncios. Os cards mostram "ADS NÃO CONFIRMADOS" em vez de "~0 ADS"
 * para não marcar a oferta com um zero que não foi verificado. */
function adsBadge(o: Offer): string {
  return o.ads_active > 0 ? `~${fmtInt(o.ads_active)} ADS` : "ADS NÃO CONFIRMADOS";
}

/* ---------- Potencial de modelagem (aba Modelar) ----------
 * Nota DIFERENTE do score de escala do Ranking: o Ranking premia quem já
 * está escalando (muito ads, muita verba). A modelagem premia o contrário
 * — estrutura de oferta boa rodando com POUCOS criativos e pouca verba:
 * menos gente copiando, ticket e funil legíveis para adaptar com ângulo
 * próprio. Critérios transparentes, exibidos na aba com a conta aberta.
 * Ads = 0 (não confirmados) não pontuam em volume: desconhecido não é
 * "pouco" — a oferta entra sinalizada para confirmar antes de modelar. */
function modelParts(o: Offer) {
  const ads = o.ads_active;
  const volume = ads <= 0 ? 0 : ads <= 50 ? 25 : ads <= 150 ? 15 : 5;
  return [
    {
      label: "Poucos criativos rodando (menos verba, menos cópia no mercado)",
      value: volume,
      max: 25,
      note: ads <= 0 ? "ads não confirmados — confirmar o volume antes de modelar" : `~${fmtInt(ads)} ads ativos`,
    },
    { label: "Preço visível (ticket dá para modelar)", value: o.price_label || o.price_brl != null ? 15 : 0, max: 15, note: o.price_label ?? "preço não visível" },
    { label: "Página pública acessível (funil dá para estudar)", value: o.landing_url ? 15 : 0, max: 15, note: o.landing_url ? "link da página registrado" : "sem link de página — pendente de completar" },
    { label: "Print verificado (página ou anunciante)", value: coverInfo(o).verified ? 10 : 0, max: 10, note: coverInfo(o).verified ? coverInfo(o).typeLabel : "sem print — pendente de moderação" },
    { label: "Funil com VSL ou quiz estruturado", value: o.has_vsl ? 10 : o.format === "quiz" || o.format === "quiz_vsl" ? 6 : 0, max: 10, note: FORMAT_LABEL[o.format] },
    { label: "Garantia citada (estrutura de oferta completa)", value: o.has_guarantee ? 8 : 0, max: 8, note: o.guarantee_label ?? "não citada" },
    { label: "Acesso imediato citado", value: o.immediate_access === "sim" ? 7 : 0, max: 7, note: o.immediate_access === "sim" ? "citado na página/anúncio" : "não confirmado" },
    { label: "Checkout identificado", value: o.checkout ? 5 : 0, max: 5, note: o.checkout ?? "não identificado" },
    { label: "Dor registrada na mineração", value: o.pain.trim() ? 5 : 0, max: 5, note: o.pain.trim() ? "dor descrita na ficha" : "não registrada" },
  ];
}

function modelScore(o: Offer): number {
  return modelParts(o).reduce((s, p) => s + p.value, 0);
}

function modelTier(score: number): { label: string; cls: string } {
  if (score >= 65) return { label: "Modelar primeiro", cls: "bg-[var(--accent-soft)] text-[var(--accent-strong)]" };
  if (score >= 45) return { label: "Boa para modelar", cls: "bg-[var(--blue-soft)] text-[var(--blue-strong)]" };
  return { label: "Estudar depois", cls: "bg-[var(--surface2)] text-[var(--dim)]" };
}

function fmtInt(n: number): string {
  return n.toLocaleString("pt-BR");
}

function fmtBRL(n: number): string {
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function fmtDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString("pt-BR");
}

function isEscalando(o: Offer): boolean {
  return o.ads_active >= 150;
}

type ScaleTier = "forte" | "escalando" | "observacao" | "baixo";
function scaleTier(ads: number): ScaleTier {
  if (ads >= 300) return "forte";
  if (ads >= 150) return "escalando";
  if (ads >= 50) return "observacao";
  return "baixo";
}
const TIER_META: Record<ScaleTier, { label: string; bar: string; segments: number }> = {
  forte: { label: "Escala forte · 300+", bar: "bg-[#dc2626]", segments: 5 },
  escalando: { label: "Escalando · 150–299", bar: "bg-[#ea580c]", segments: 4 },
  observacao: { label: "Em observação · 50–149", bar: "bg-[var(--blue)]", segments: 2 },
  baixo: { label: "Volume baixo · até 49", bar: "bg-[var(--dim)]", segments: 1 },
};

function scoreTone(score: number): string {
  if (score >= 70) return "text-[var(--accent)]";
  if (score >= 45) return "text-[var(--warn)]";
  return "text-[var(--dim)]";
}

function languageOf(country: string): string {
  switch (country.toUpperCase()) {
    case "BR":
    case "PT":
      return "Português";
    case "US":
    case "GB":
    case "CA":
    case "AU":
    case "IN":
      return "Inglês";
    case "ES":
    case "MX":
    case "AR":
    case "CO":
    case "CL":
    case "PE":
    case "LATAM":
      return "Espanhol";
    case "FR":
      return "Francês";
    case "IT":
      return "Italiano";
    case "DE":
      return "Alemão";
    case "ID":
      return "Indonésio";
    case "JP":
      return "Japonês";
    default:
      return country.toUpperCase();
  }
}

function buildDossier(o: Offer): string {
  const lines = [
    `# ${o.name}`,
    ``,
    `- **Anunciante:** ${o.advertiser}`,
    `- **País de veiculação:** ${countryNameOf(o.country)} (${o.country.toUpperCase()}) · **Idioma original (presumido pelo país de veiculação):** ${languageOf(o.country)} · **Nicho:** ${o.niche || "—"} · **Formato:** ${FORMAT_LABEL[o.format]}`,
    `- **Ads ativos (estimativa da página):** ~${o.ads_active}`,
    `- **Dias rodando:** ${o.days_label || o.days_running}`,
    `- **Headline:** ${o.headline || "—"}`,
    `- **Preço:** ${o.price_label ?? "não identificado na conferência"}`,
    `- **Checkout:** ${o.checkout ?? "não identificado"}`,
    `- **VSL:** ${o.has_vsl ? "sim" : "não"} · **Garantia:** ${o.guarantee_label ?? "não citada"} · **Acesso imediato:** ${o.immediate_access === "sim" ? "citado" : "não confirmado"}`,
    `- **Score de escala:** ${o.score}/100 · **Status:** ${STATUS_LABEL[o.status]}`,
    `- **Sinal de cloaker:** ${SIGNAL_META[o.cloaker_signal].label}`,
    `- **Avaliação de cloaking:** ${cloakerAssessment(o).title} — ${cloakerAssessment(o).certainty}`,
    `- **Evidência da divergência (white × black):** ${o.cloaker_evidence || "—"}`,
    `- **Prova visual (moderação):** ${coverInfo(o).verified ? `${coverInfo(o).typeLabel} — fonte: ${coverInfo(o).sourceUrl ?? "registrada na mineração"}` : "SEM PRINT VERIFICADO — pendente de moderação"}${o.cover_note ? ` · ${o.cover_note}` : ""}`,
    ``,
    `## Links`,
    `- Anúncio na Biblioteca de Anúncios: ${o.ad_url ?? "—"}`,
    `- Página do anunciante: ${o.advertiser_url ?? "—"}`,
    `- Landing page / página da oferta (destino público cadastrado): ${o.landing_url ?? "—"}`,
    `- Link direto da VSL (quando o funil tem página de VSL própria): ${o.vsl_url ?? "—"}`,
    `- White page (página original/fachada, se pública): ${o.white_page_url ?? "não identificada publicamente"}`,
    `- Black page (oferta real, se pública e verificável): ${o.black_page_url ?? "não identificada publicamente"}`,
    ``,
    `## Dor`,
    o.pain || "—",
    ``,
    `## Concepção`,
    o.conception || "—",
    ``,
    `## Pontos fortes`,
    o.strengths || "—",
    ``,
    `## Pontos fracos / melhoria de modelagem`,
    o.weaknesses || "—",
    ``,
    `## Ângulos de modelagem`,
    o.angles || "—",
    ``,
    `## Minhas anotações`,
    o.notes ?? "—",
    ``,
    `_Observado em ${o.observed_at} na mineração. Ads ativos são estimativa da página na Biblioteca de Anúncios — não provam vendas nem ROAS._`,
  ];
  return lines.join("\n");
}

function downloadDossier(o: Offer) {
  const blob = new Blob([buildDossier(o)], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `oferta-${o.id}-${o.name.toLowerCase().replace(/[^a-z0-9]+/gi, "-")}.md`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/* ---------- Peças pequenas do design system ---------- */

function SignalBadge({ signal }: { signal: Offer["cloaker_signal"] }) {
  const meta = SIGNAL_META[signal];
  const Icon = meta.Icon;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${meta.className}`}>
      <Icon size={12} aria-hidden />
      {meta.short}
    </span>
  );
}

function Tag({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center rounded-full bg-[var(--surface2)] px-2 py-0.5 text-[11px] font-semibold text-[var(--dim)]">
      {children}
    </span>
  );
}

function RankBadge({ rank }: { rank: number }) {
  const styles =
    rank === 1
      ? "bg-[#f59e0b] text-white"
      : rank === 2
        ? "bg-[#64748b] text-white"
        : rank === 3
          ? "bg-[#b45309] text-white"
          : "bg-[var(--surface2)] text-[var(--dim)]";
  return (
    <span
      className={`font-display inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[13px] font-extrabold ${styles}`}
      aria-label={`${rank}º lugar`}
    >
      {rank}º
    </span>
  );
}

function SaveButton({ offer, onToggleSave }: { offer: Offer; onToggleSave: (o: Offer) => void }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onToggleSave(offer);
      }}
      aria-label={offer.saved ? `Remover ${offer.name} dos salvos` : `Salvar ${offer.name}`}
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--surface)] text-[var(--dim)] shadow-sm ring-1 ring-[var(--border)] transition-colors hover:text-[var(--accent)]"
    >
      {offer.saved ? (
        <BookmarkCheck size={16} className="text-[var(--accent)]" aria-hidden />
      ) : (
        <Bookmark size={16} aria-hidden />
      )}
    </button>
  );
}

const COVER_PALETTES = [
  "from-emerald-600 to-teal-800",
  "from-blue-600 to-indigo-800",
  "from-orange-500 to-red-700",
  "from-rose-500 to-pink-700",
  "from-cyan-600 to-sky-800",
  "from-amber-500 to-orange-700",
  "from-violet-600 to-purple-800",
  "from-lime-600 to-green-800",
];

function initialsOf(name: string): string {
  const words = name.replace(/[^A-Za-zÀ-ÿ0-9 ]/g, " ").split(/\s+/).filter(Boolean);
  const first = words[0]?.charAt(0) ?? "?";
  const second = words[1]?.charAt(0) ?? "";
  return (first + second).toUpperCase();
}

/* ---------- Capas reais das ofertas (prints das páginas públicas) ----------
 * Em 06/12/2026 capturamos o topo da página pública de cada oferta com
 * landing registrada (a própria página inicial da oferta ou a página/loja
 * pública do anunciante) e guardamos o print para uso como referência
 * visual. Os bytes viajam embutidos como data URIs em ./offerCovers
 * (os .jpg binários não estão no GitHub; imports estáticos deles
 * quebravam o build da Vercel a partir de um clone limpo). O mapa é
 * pelo domínio da landing cadastrada.
 * Sem print verificado, a capa é editorial (iniciais + nicho) e o card diz
 * isso — nenhum print é fabricado. Limitações registradas: Efeito Mastro
 * Forte (a captura da VSL saiu preta), Pinturas da Sueli (destino é
 * WhatsApp, sem página) e Fluency Mapped (sem landing pública localizada)
 * seguem com capa editorial. */

const OFFER_COVERS: { host: string; src: string }[] = [
  { host: "sl.iasemlimites.com", src: coverBruno },
  { host: "neuropsicologia-esquematizada.vercel.app", src: coverNeuro },
  { host: "abcdaeducacaomais.com.br", src: coverAbc },
  { host: "eduelle.com", src: coverEduelle },
  { host: "despertarmagnata.ai.studio", src: coverMagnata },
  { host: "kit-cidade-papelao.vercel.app", src: coverCidade },
  { host: "cristaorico.com.br", src: coverCristao },
  { host: "quiz-mulher-bifurcacao.vercel.app", src: coverAnaKern },
  { host: "betterme-pilates-exercises.com", src: coverBetterMe },
  { host: "dietadas3fasesmeufluxo.com", src: coverMeuFluxo },
  { host: "quiz-calistenia-militar-homem.vercel.app", src: coverSargento },
  { host: "plan.yoga-go.io", src: coverYogaGo },
];

function offerCover(offer: Offer): string | undefined {
  const url = offer.landing_url ?? "";
  return OFFER_COVERS.find((c) => url.includes(c.host))?.src;
}

/* ---------- Prova visual / moderação ----------
 * Regra da usuária: TODA oferta — brasileira, de outro país ou black com
 * cloaker — precisa de foto/print verificado da página da oferta ou do
 * anunciante. A prova pode vir de duas fontes que se completam:
 * (1) o print guardado como asset do app (mapa por domínio, acima);
 * (2) os campos cover_* gravados na mineração (tipo + fonte conferida +
 * imagem pública estável, quando houver). Sem nenhuma das duas, a oferta
 * é PENDENTE DE MODERAÇÃO: aparece marcada em todos os cards e na ficha,
 * nunca como completa — e nenhum print é fabricado para “completar”. */

const COVER_TYPE_LABEL: Record<Offer["cover_type"], string> = {
  print_pagina: "Print da página da oferta",
  print_anunciante: "Print da página do anunciante",
  perfil_anunciante: "Foto/print do perfil do anunciante",
  sem_print: "Sem print verificado",
};

type CoverInfo = {
  verified: boolean;
  /** Imagem exibível no card (asset do app ou URL pública conferida). */
  src: string | undefined;
  /** Há uma imagem de verdade para MOSTRAR (asset do app ou URL pública
   * registrada). Diferente de `verified`: a prova pode estar registrada
   * na fonte (cover_type + cover_source_url conferidos na mineração) sem
   * existir imagem exibível — nesse caso a capa é editorial e o selo do
   * card NÃO pode dizer "print verificado" sobre as iniciais. */
  hasImage: boolean;
  typeLabel: string;
  sourceUrl: string | null;
  note: string;
};

function coverInfo(offer: Offer): CoverInfo {
  const asset = offerCover(offer);
  const src = asset ?? (offer.cover_image_url ?? undefined);
  const verified = Boolean(src) || offer.cover_type !== "sem_print";
  return {
    verified,
    src,
    hasImage: Boolean(src),
    typeLabel: asset
      ? "Print da página da oferta"
      : COVER_TYPE_LABEL[offer.cover_type],
    sourceUrl: offer.cover_source_url ?? offer.landing_url ?? offer.advertiser_url,
    note: offer.cover_note,
  };
}

/** Selo de moderação visual: verde quando há print verificado; âmbar
 * quando a oferta está pendente — visível em todos os cards. Quando a
 * prova existe só como registro na fonte (página aberta e conferida na
 * mineração, sem imagem exibível), o selo diz exatamente isso — nunca
 * chama de "print verificado" uma capa que está mostrando iniciais. */
function CoverBadge({ offer, variant = "light" }: { offer: Offer; variant?: "light" | "dash" }) {
  const info = coverInfo(offer);
  if (info.verified && !info.hasImage) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#eef4fb] px-2.5 py-1 text-[11px] font-extrabold text-[#2e4a6b] ring-1 ring-[#356bd0]/30">
        <ShieldCheck size={12} aria-hidden /> PRINT CONFERIDO NA FONTE · {info.typeLabel}
      </span>
    );
  }
  if (info.verified) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-[#e8f7f0] px-2.5 py-1 text-[11px] font-extrabold text-[#1d6b4a] ring-1 ring-[#1d9d6c]/30">
        <ImageIcon size={12} aria-hidden /> PRINT VERIFICADO · {info.typeLabel}
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-extrabold ring-1 ${
        variant === "dash"
          ? "bg-[#fff4e4] text-[#92400e] ring-[#b57624]/40"
          : "bg-[var(--warn-soft)] text-[var(--warn)] ring-[var(--warn)]/40"
      }`}
    >
      <ShieldAlert size={12} aria-hidden /> SEM PRINT — PENDENTE DE MODERAÇÃO
    </span>
  );
}

/* ---------- Completude da oferta (regra da vitrine) ----------
 * Regra final da usuária: o Dashboard é vitrine profissional — só entra
 * oferta COMPLETA e confirmada por fonte pública. Completa = anúncio,
 * link do anunciante, página da oferta, contagem de ads confirmada,
 * dias rodando registrados, print verificado e, quando o funil tem VSL,
 * o link direto da VSL. O que faltar fica listado aqui, com o nome do
 * campo — a oferta vai para a área interna de moderação (Biblioteca e
 * rodada de completar), nunca para a vitrine com dado pela metade. */

type OfferCompleteness = { complete: boolean; missing: string[] };

function offerCompleteness(o: Offer): OfferCompleteness {
  const missing: string[] = [];
  if (!o.ad_url) missing.push("link do anúncio");
  if (!o.advertiser_url) missing.push("link do anunciante");
  if (!o.landing_url) missing.push("link da página");
  if (o.ads_active <= 0) missing.push("contagem de ads confirmada");
  if (!o.days_label && o.days_running <= 0) missing.push("dias rodando");
  if (o.has_vsl && !o.vsl_url) missing.push("link da VSL");
  if (!coverInfo(o).verified) missing.push("print verificado");
  return { complete: missing.length === 0, missing };
}

function isCompleteOffer(o: Offer): boolean {
  return offerCompleteness(o).complete;
}

/** Capa da oferta: print real da página pública quando existe; senão,
 * capa tipográfica (iniciais + nicho), identificada como editorial.
 * Dentro de um contêiner com a classe `group`, o print ganha um zoom
 * suave ao passar o mouse/dedo — a imagem é a protagonista do card. */
function CoverArt({
  offer,
  height = "h-20",
  lift = false,
  badge,
}: {
  offer: Offer;
  height?: string;
  lift?: boolean;
  /** Selo sobre a capa. Recebe `showingPrint` = a imagem do print está
   * REALMENTE sendo exibida agora (existe e carregou). Quem chama usa
   * isso para nunca escrever "print verificado" sobre a capa editorial
   * de iniciais — nem quando a imagem remota falha ao carregar. */
  badge?: (showingPrint: boolean) => ReactNode;
}) {
  const cover = coverInfo(offer).src;
  // Se o print remoto falhar (link morto, rede, bloqueio), a capa cai
  // para a editorial de iniciais — sem isso, o navegador desenha o
  // texto alternativo da imagem quebrada vazando sobre o card.
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [cover]);
  if (cover && !failed) {
    return (
      <div className={`relative ${height} overflow-hidden bg-[var(--surface2)]`} style={lift ? { paddingBottom: 42 } : undefined}>
        <img
          src={cover}
          alt={`Print real da página pública da oferta ${offer.name}`}
          onError={() => setFailed(true)}
          className="absolute inset-0 block h-full w-full overflow-hidden object-cover object-top transition-transform duration-500 ease-out group-hover:scale-[1.05]"
          loading="lazy"
          decoding="async"
        />
        {badge?.(true)}
      </div>
    );
  }
  const seed = (offer.niche || offer.name).split("").reduce((s, c) => s + c.charCodeAt(0), 0);
  const palette = COVER_PALETTES[seed % COVER_PALETTES.length] ?? COVER_PALETTES[0];
  return (
    <div
      className={`relative flex ${height} items-end justify-between overflow-hidden bg-gradient-to-br ${palette} p-3`}
      style={lift ? { paddingBottom: 42 } : undefined}
    >
      <span className="font-display text-4xl font-extrabold tracking-tight text-white/90" aria-hidden>
        {initialsOf(offer.name)}
      </span>
      <span className="max-w-[55%] text-right text-[11px] font-bold uppercase leading-tight tracking-wide text-white/80" aria-hidden>
        {offer.niche || FORMAT_SHORT[offer.format]}
      </span>
      <span className="absolute -right-5 -top-7 h-24 w-24 rounded-full bg-white/10" aria-hidden />
      <span className="absolute -bottom-10 left-1/3 h-24 w-24 rounded-full bg-black/10" aria-hidden />
      {badge?.(false)}
    </div>
  );
}

/** Miniatura da capa para as linhas de lista (Dashboard, Ranking,
 * Escalando): a oferta se reconhece pela imagem, não só pelo nome.
 * Print real quando existe; senão, bloco editorial com as iniciais. */
function CoverThumb({ offer }: { offer: Offer }) {
  const src = coverInfo(offer).src;
  // Print remoto que falha ao carregar cai para o bloco de iniciais —
  // sem isso a linha mostra o ícone de imagem quebrada do navegador.
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [src]);
  if (src && !failed) {
    return (
      <img
        src={src}
        alt=""
        aria-hidden
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        className="h-11 w-16 shrink-0 rounded-lg object-cover object-top ring-1 ring-[var(--border)]"
      />
    );
  }
  const seed = (offer.niche || offer.name).split("").reduce((s, c) => s + c.charCodeAt(0), 0);
  const palette = COVER_PALETTES[seed % COVER_PALETTES.length] ?? COVER_PALETTES[0];
  return (
    <span
      aria-hidden
      className={`font-display flex h-11 w-16 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br text-[15px] font-extrabold text-white/90 ${palette}`}
    >
      {initialsOf(offer.name)}
    </span>
  );
}

/* ---------- Card de biblioteca (padrão das referências, simplificado) ----------
 * Visível: capa, selo de ADS, selo ESCALANDO, título, data e até 3 tags.
 * Só 3 números importam aqui: ads (no selo), preço e score. O resto é ficha. */

function LibraryCard({
  offer,
  onOpen,
  onToggleSave,
}: {
  offer: Offer;
  onOpen: (o: Offer) => void;
  onToggleSave: (o: Offer) => void;
}) {
  return (
    <article className="cv-card group flex flex-col overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-sm transition-colors hover:border-[var(--dim)]">
      <div className="relative">
        <button
          type="button"
          onClick={() => onOpen(offer)}
          className="block w-full text-left"
          aria-label={`Abrir ficha de ${offer.name}`}
        >
          <CoverArt offer={offer} height="h-36" />
        </button>
        <span className="absolute right-2.5 top-2.5">
          <SaveButton offer={offer} onToggleSave={onToggleSave} />
        </span>
        <span className="absolute bottom-2.5 left-2.5 rounded-md bg-black/75 px-2 py-1 text-[11px] font-extrabold tracking-wide text-white">
          {adsBadge(offer)}
        </span>
        {isEscalando(offer) && (
          <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-md bg-[var(--accent)] px-2 py-1 text-[11px] font-extrabold tracking-wide text-white">
            <span className="h-1.5 w-1.5 rounded-full bg-white" aria-hidden /> ESCALANDO
          </span>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-3">
        <button type="button" onClick={() => onOpen(offer)} className="text-left" aria-label={`Abrir ficha de ${offer.name}`}>
          <h3 className="font-display line-clamp-2 text-sm font-bold leading-snug text-[var(--text)]">
            {offer.name}
          </h3>
        </button>
        <p className="text-xs text-[var(--dim)]">
          {offer.advertiser} · {fmtDate(offer.observed_at)}
        </p>
        <p className="flex items-baseline gap-2">
          <span className="text-sm font-extrabold text-[var(--teal)]">
            {offer.price_label ?? "Preço não visível"}
          </span>
          <span className={`kpi-number text-sm ${scoreTone(offer.score)}`}>
            {offer.score}
            <span className="text-[11px] font-semibold text-[var(--dim)]">/100</span>
          </span>
        </p>
        <div className="mt-auto flex flex-wrap gap-1.5 pt-1">
          <Tag>{FORMAT_SHORT[offer.format]}</Tag>
          {offer.status === "validada" ? <Tag>Validada</Tag> : <Tag>{STATUS_LABEL[offer.status]}</Tag>}
          <SignalBadge signal={offer.cloaker_signal} />
          <CoverBadge offer={offer} />
        </div>
      </div>
    </article>
  );
}

/* ---------- Linha compacta (dashboard, ranking, escalando) ----------
 * Uma linha = posição, nome e UM número só:
 * mode "score" → só o score (ranking/dashboard);
 * mode "ads" → só os ads, com barra opcional (escalando);
 * mode "full" → ads + score (listas secundárias recolhidas). */

function CompactRow({
  offer,
  rank,
  onOpen,
  showBar,
  maxAds,
  mode = "full",
}: {
  offer: Offer;
  rank?: number;
  onOpen: (o: Offer) => void;
  showBar?: boolean;
  maxAds?: number;
  mode?: "score" | "ads" | "full";
}) {
  const tier = TIER_META[scaleTier(offer.ads_active)];
  return (
    <li className="cv-row">
      <button
        type="button"
        onClick={() => onOpen(offer)}
        className="group flex w-full items-center gap-2.5 px-3 py-2 text-left transition-colors hover:bg-[var(--surface2)]/70"
        aria-label={`Abrir ficha de ${offer.name}`}
      >
        {rank != null && <RankBadge rank={rank} />}
        <CoverThumb offer={offer} />
        <span className="min-w-0 flex-1">
          <span className="font-display block truncate text-sm font-bold text-[var(--text)]">{offer.name}</span>
          {showBar ? (
            <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-[var(--surface2)]">
              <span
                className={`block h-full rounded-full ${tier.bar}`}
                style={{ width: `${maxAds && maxAds > 0 ? Math.max(3, (offer.ads_active / maxAds) * 100) : 0}%` }}
              />
            </span>
          ) : (
            <span className="block truncate text-xs text-[var(--dim)]">{offer.advertiser}</span>
          )}
        </span>
        {mode !== "score" && (
          <span className="kpi-number shrink-0 text-[15px] text-[var(--orange-strong)]">
            ~{fmtInt(offer.ads_active)}
            <span className="ml-1 text-[11px] font-semibold text-[var(--dim)]">ads</span>
          </span>
        )}
        {mode !== "ads" && (
          <span className={`kpi-number w-11 shrink-0 text-right text-[15px] ${scoreTone(offer.score)}`}>
            {offer.score}
            <span className="block text-[10px] font-semibold text-[var(--dim)]">score</span>
          </span>
        )}
      </button>
    </li>
  );
}

function Panel({
  title,
  action,
  children,
  pad = true,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
  pad?: boolean;
}) {
  return (
    <section className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
      <header className="flex items-center justify-between gap-3 px-3.5 pb-0.5 pt-3">
        <h2 className="font-display text-sm font-extrabold text-[var(--text)]">{title}</h2>
        {action}
      </header>
      <div className={pad ? "px-3.5 pb-3.5 pt-1" : "pb-1.5"}>{children}</div>
    </section>
  );
}

function ViewHeader({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="mb-4">
      <h1 className="font-display text-[22px] font-extrabold leading-tight text-[var(--text)]">{title}</h1>
      <p className="mt-0.5 max-w-2xl text-sm text-[var(--dim)]">{sub}</p>
    </div>
  );
}

type ViewProps = {
  offers: Offer[];
  onOpen: (o: Offer) => void;
  onToggleSave: (o: Offer) => void;
};

/* ---------- Criativos da oferta (dentro da ficha, abaixo da Classificação) ----------
 * Pedido da usuária: sem abrir outra janela ou seção — dentro da ficha,
 * abaixo de Classificação/Plataforma/Página da oferta/VSL, todos os
 * anúncios/criativos da oferta, com download de todos, sem marca
 * d'água, quando o criativo for público e permitido. A coleta roda pela
 * agente (requestCreatives) nas bibliotecas públicas; aqui só se lista
 * o que foi registrado de verdade. Download chama fetchCreativeFile,
 * que busca o arquivo público original na fonte — nada de prévia com
 * marca d'água nem de arquivo que a plataforma não liberou. */

const CREATIVE_KIND_LABEL: Record<Creative["kind"], string> = {
  imagem: "Imagem",
  video: "Vídeo",
  carrossel: "Carrossel",
  texto: "Texto",
};
const CREATIVE_SOURCE_LABEL: Record<Creative["source"], string> = {
  biblioteca_meta: "Biblioteca de Anúncios da Meta",
  tiktok_creative_center: "TikTok Creative Center",
  biblioteca_tiktok: "Biblioteca do TikTok",
};

function saveBase64File(filename: string, mime: string, base64: string) {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function CreativeCard({
  creative,
  downloading,
  onDownload,
  onRemove,
}: {
  creative: Creative;
  downloading: boolean;
  onDownload: (c: Creative) => void;
  onRemove: (c: Creative) => void;
}) {
  const [imgOk, setImgOk] = useState(true);
  const thumb =
    creative.thumb_url ?? (creative.kind === "imagem" ? creative.media_url : null);
  const KindIcon =
    creative.kind === "video"
      ? Clapperboard
      : creative.kind === "carrossel"
        ? Layers
        : creative.kind === "texto"
          ? FileText
          : ImageIcon;
  const canDownload = creative.download_allowed && Boolean(creative.media_url);
  const miniBtn =
    "inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-xs font-bold text-[var(--text)]";
  return (
    <li className="overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--surface2)]/40">
      {thumb && imgOk ? (
        <img
          src={thumb}
          alt={`Criativo ${CREATIVE_KIND_LABEL[creative.kind]} da oferta`}
          className="h-32 w-full bg-[var(--surface2)] object-cover"
          loading="lazy"
          onError={() => setImgOk(false)}
        />
      ) : (
        <div className="flex h-20 w-full items-center justify-center gap-2 bg-[var(--surface2)] text-[var(--dim)]">
          <KindIcon size={22} aria-hidden />
          <span className="text-xs font-bold">{CREATIVE_KIND_LABEL[creative.kind]}</span>
        </div>
      )}
      <div className="p-2.5">
        <p className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold text-[var(--dim)]">
          <span className="rounded-md bg-[var(--surface2)] px-1.5 py-0.5 font-bold text-[var(--text)]">
            {CREATIVE_KIND_LABEL[creative.kind]}
          </span>
          <span>{CREATIVE_SOURCE_LABEL[creative.source]}</span>
          {creative.started_label && <span>· {creative.started_label}</span>}
        </p>
        {creative.title && (
          <p className="mt-1.5 text-[13px] font-bold leading-snug text-[var(--text)]">{creative.title}</p>
        )}
        {creative.body_text && (
          <p className="mt-0.5 line-clamp-3 text-xs leading-relaxed text-[var(--dim)]">{creative.body_text}</p>
        )}
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {creative.source_url && (
            <a className={miniBtn} href={creative.source_url} target="_blank" rel="noreferrer">
              Ver na biblioteca <ExternalLink size={12} aria-hidden />
            </a>
          )}
          {canDownload ? (
            <button
              type="button"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-2.5 py-1.5 text-xs font-bold text-white disabled:opacity-60"
              onClick={() => onDownload(creative)}
              disabled={downloading}
              aria-label={`Baixar arquivo original do criativo ${creative.id}`}
            >
              <Download size={13} aria-hidden /> {downloading ? "Baixando…" : "Baixar"}
            </button>
          ) : (
            <span className="text-[11px] leading-snug text-[var(--dim)]">
              {creative.media_url
                ? "Arquivo sem download liberado — só na biblioteca."
                : "Sem arquivo público registrado — só na biblioteca."}
            </span>
          )}
          <span className="flex-1" />
          <button
            type="button"
            onClick={() => onRemove(creative)}
            className="inline-flex min-h-9 items-center px-1.5 text-[var(--danger)]"
            aria-label={`Remover criativo ${creative.id} do registro`}
          >
            <Trash2 size={14} aria-hidden />
          </button>
        </div>
      </div>
    </li>
  );
}

function CreativesSection({ offer }: { offer: Offer }) {
  const queryClient = useQueryClient();
  const [collectMsg, setCollectMsg] = useState<string | null>(null);
  const [bulkMsg, setBulkMsg] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);
  const [bulkRunning, setBulkRunning] = useState(false);

  const creativesQuery = useQuery({
    queryKey: ["creatives", offer.id],
    queryFn: () => api.listCreatives({ offer_id: offer.id }),
    staleTime: 15_000,
    refetchOnWindowFocus: false,
    refetchInterval: (query) =>
      query.state.data?.latest_fetch?.status === "solicitado" ? 15_000 : 60_000,
  });
  const creatives = creativesQuery.data?.creatives ?? [];
  const latestFetch = creativesQuery.data?.latest_fetch ?? null;
  const collecting = latestFetch?.status === "solicitado";
  const downloadable = creatives.filter((c) => c.download_allowed && c.media_url);

  const collect = useMutation({
    mutationFn: () => api.requestCreatives({ offer_id: offer.id }),
    onSuccess: (res) => {
      setCollectMsg(
        res.spawned
          ? "Coleta pedida: a agente vai abrir a biblioteca pública do anunciante e registrar todos os criativos desta oferta aqui, um por um."
          : "A coleta não pôde ser iniciada agora — tente de novo em instantes.",
      );
      queryClient.invalidateQueries({ queryKey: ["creatives", offer.id] });
    },
    onError: (e) =>
      setCollectMsg(`Não pediu a coleta: ${e instanceof Error ? e.message : String(e)}`),
  });

  const removeCreative = useMutation({
    mutationFn: async (id: number) => await api.deleteCreative({ id }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["creatives", offer.id] }),
    onError: (e) =>
      setCollectMsg(`Não removeu: ${e instanceof Error ? e.message : String(e)}`),
  });

  async function downloadOne(c: Creative) {
    setDownloadingId(c.id);
    setBulkMsg(null);
    try {
      const file = await api.fetchCreativeFile({ id: c.id });
      saveBase64File(file.filename, file.mime_type, file.data_base64);
    } catch (e) {
      setBulkMsg(`Não baixou: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setDownloadingId(null);
    }
  }

  async function downloadAll() {
    setBulkRunning(true);
    setBulkMsg(null);
    let ok = 0;
    for (const c of downloadable) {
      try {
        const file = await api.fetchCreativeFile({ id: c.id });
        saveBase64File(file.filename, file.mime_type, file.data_base64);
        ok += 1;
      } catch {
        /* segue para o próximo — o resumo final conta quantos vieram */
      }
      await new Promise((r) => setTimeout(r, 350));
    }
    setBulkMsg(
      ok === downloadable.length
        ? `${ok} ${ok === 1 ? "criativo baixado" : "criativos baixados"} — arquivos públicos originais, sem marca d'água.`
        : `Baixou ${ok} de ${downloadable.length}. Os demais falharam na fonte pública — tente de novo ou abra cada um na biblioteca.`,
    );
    setBulkRunning(false);
  }

  return (
    <section
      className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 shadow-sm"
      aria-label="Anúncios e criativos desta oferta"
    >
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="font-display text-[15px] font-extrabold text-[var(--text)]">
          Anúncios e criativos
        </h3>
        <span className="kpi-number text-base text-[var(--text)]">{creatives.length}</span>
      </div>
      <p className="mt-0.5 text-xs leading-relaxed text-[var(--dim)]">
        Todos os criativos que esta oferta está usando, conferidos nas bibliotecas públicas.
        Download só do arquivo público original, sem marca d'água — quando a plataforma não
        libera o arquivo, fica só o link do anúncio na biblioteca.
      </p>

      {collecting && (
        <p className="mt-2 rounded-lg bg-[var(--warn-soft)] px-2.5 py-2 text-xs font-semibold text-[var(--warn)]" role="status">
          Coletando agora — cada criativo aparece aqui assim que a agente registra.
        </p>
      )}
      {!collecting && latestFetch?.summary && (
        <p className="mt-2 text-[11px] leading-relaxed text-[var(--dim)]">
          Última coleta ({fmtDate(latestFetch.requested_at.slice(0, 10))}): {latestFetch.summary}
        </p>
      )}

      <div className="mt-2.5 flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => collect.mutate()}
          disabled={collect.isPending || collecting}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-bold text-[var(--text)] disabled:opacity-60"
          aria-label={`Coletar todos os criativos públicos de ${offer.name}`}
        >
          <RefreshCw size={14} aria-hidden />
          {collecting ? "Coletando…" : creatives.length > 0 ? "Recoletar criativos" : "Coletar criativos desta oferta"}
        </button>
        {downloadable.length > 0 && (
          <button
            type="button"
            onClick={downloadAll}
            disabled={bulkRunning}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-bold text-white disabled:opacity-60"
            aria-label={`Baixar todos os ${downloadable.length} criativos com download liberado de ${offer.name}`}
          >
            <Download size={14} aria-hidden />
            {bulkRunning ? "Baixando…" : `Baixar todos (${downloadable.length})`}
          </button>
        )}
      </div>
      {collectMsg && (
        <p className="mt-1.5 text-xs leading-relaxed text-[var(--dim)]" role="status">{collectMsg}</p>
      )}
      {bulkMsg && (
        <p className="mt-1.5 text-xs leading-relaxed text-[var(--dim)]" role="status">{bulkMsg}</p>
      )}

      {creativesQuery.isLoading ? (
        <p className="mt-3 text-sm text-[var(--dim)]">Carregando criativos…</p>
      ) : creatives.length === 0 ? (
        <p className="mt-3 rounded-lg bg-[var(--surface2)] px-3 py-2.5 text-xs leading-relaxed text-[var(--dim)]">
          Nenhum criativo coletado ainda para esta oferta. Toque em{" "}
          <strong>“Coletar criativos desta oferta”</strong> — a agente abre a biblioteca pública
          do anunciante e registra cada anúncio aqui, com o arquivo para download quando ele for
          público e permitido.
          {offer.ad_url && (
            <>
              {" "}Enquanto isso, o anúncio registrado abre direto na biblioteca:{" "}
              <a href={offer.ad_url} target="_blank" rel="noreferrer" className="font-bold text-[var(--accent)] underline">
                ver anúncio <ExternalLink size={11} aria-hidden className="inline" />
              </a>
              .
            </>
          )}
        </p>
      ) : (
        <ul className="mt-3 space-y-2.5">
          {creatives.map((c) => (
            <CreativeCard
              key={c.id}
              creative={c}
              downloading={downloadingId === c.id}
              onDownload={downloadOne}
              onRemove={(cr) => removeCreative.mutate(cr.id)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

/* ---------- Ficha da oferta (padrão da referência 2) ----------
 * Topo: voltar · salvar · atualizar. Esquerda: oferta. Direita: Classificação
 * + Evolução. Análise longa fica recolhida em "Análise completa". */

function DetailSheet({
  offer,
  onClose,
  onToggleSave,
  onTagFilter,
}: {
  offer: Offer;
  onClose: () => void;
  onToggleSave: (o: Offer) => void;
  onTagFilter: (f: TagFilter) => void;
}) {
  const queryClient = useQueryClient();
  const [notes, setNotes] = useState(offer.notes ?? "");
  const [notesMsg, setNotesMsg] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const saveNotes = useMutation({
    mutationFn: () => api.updateNotes({ id: offer.id, notes }),
    onSuccess: () => {
      setNotesMsg("Anotações salvas.");
      queryClient.invalidateQueries({ queryKey: ["offers"] });
    },
    onError: (e) => setNotesMsg(`Não salvou: ${e instanceof Error ? e.message : String(e)}`),
  });
  const remove = useMutation({
    mutationFn: () => api.deleteOffer({ id: offer.id }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["offers"] });
      onClose();
    },
    onError: (e) => setNotesMsg(`Não excluiu: ${e instanceof Error ? e.message : String(e)}`),
  });
  const meta = SIGNAL_META[offer.cloaker_signal];
  const parts = scoreParts(offer);

  const linkBtn =
    "inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-sm font-semibold text-[var(--text)]";
  const classRow = "flex items-center justify-between gap-3 border-b border-[var(--border)] py-2 last:border-0";
  const classLabel = "text-sm text-[var(--dim)]";
  const classValue = "rounded-md bg-[var(--surface2)] px-2 py-1 text-[13px] font-bold text-[var(--text)]";

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-[var(--bg)]" role="dialog" aria-modal="true" aria-label={`Ficha de ${offer.name}`}>
      <div className="mx-auto w-full max-w-5xl px-4 py-3 sm:px-6">
        {/* Barra superior da ficha */}
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <button type="button" onClick={onClose} className={`${linkBtn} font-bold`} aria-label="Voltar para a lista">
            <ArrowLeft size={16} aria-hidden /> Voltar
          </button>
          <span className="font-display min-w-0 flex-1 truncate text-base font-extrabold text-[var(--text)]">
            {offer.name}
          </span>
          <button
            type="button"
            onClick={() => onToggleSave(offer)}
            className={linkBtn}
            aria-label={offer.saved ? "Remover da coleção" : "Salvar em coleção"}
          >
            {offer.saved ? <BookmarkCheck size={15} aria-hidden /> : <Bookmark size={15} aria-hidden />}
            {offer.saved ? "Salva" : "Salvar em coleção"}
          </button>
          {offer.ad_url && (
            <a className={linkBtn} href={offer.ad_url} target="_blank" rel="noreferrer">
              <RefreshCw size={15} aria-hidden /> Atualizar na Biblioteca
            </a>
          )}
        </div>

        <div className="grid items-start gap-3 lg:grid-cols-[1fr_320px]">
          {/* Coluna principal */}
          <div className="space-y-3">
            <section className="group overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
              <div className="p-4 pb-3">
                <h2 className="font-display text-lg font-extrabold leading-tight text-[var(--text)]">{offer.name}</h2>
                <p className="mt-0.5 text-sm text-[var(--dim)]">
                  {offer.advertiser} · {offer.niche || "—"} · {FORMAT_LABEL[offer.format]}
                </p>
              </div>
              <CoverArt offer={offer} height="h-52 sm:h-64" />
              <div className="px-3.5 pt-2">
                <CoverBadge offer={offer} />
                <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--dim)]">
                  {coverInfo(offer).verified
                    ? `${coverInfo(offer).typeLabel}, conferido na fonte pública registrada${coverInfo(offer).note ? ` — ${coverInfo(offer).note}` : "."}`
                    : `Sem print verificado — pendente de moderação. ${coverInfo(offer).note || "Nenhuma página pública localizada ou a captura não rendeu imagem utilizável; a capa acima é editorial (iniciais + nicho), não é foto da oferta."}`}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 p-3.5">
                <span className="rounded-md bg-black/75 px-2 py-1 text-[11px] font-extrabold text-white">
                  {adsBadge(offer)}
                </span>
                {isEscalando(offer) && (
                  <span className="rounded-md bg-[var(--accent)] px-2 py-1 text-[11px] font-extrabold text-white">ESCALANDO</span>
                )}
                <span className="text-sm font-extrabold text-[var(--teal)]">{offer.price_label ?? "Preço não visível"}</span>
                <span className={`kpi-number text-lg ${scoreTone(offer.score)}`}>
                  {offer.score}
                  <span className="text-xs font-semibold text-[var(--dim)]">/100 score</span>
                </span>
                <SignalBadge signal={offer.cloaker_signal} />
              </div>
              {offer.headline && (
                <p className="mx-3.5 mb-3.5 rounded-lg bg-[var(--surface2)] px-3 py-2 text-sm italic leading-snug text-[var(--text)]">
                  “{offer.headline}”
                </p>
              )}
              <div className="flex flex-wrap gap-2 px-3.5 pb-3.5">
                {offer.ad_url && (
                  <a className={linkBtn} href={offer.ad_url} target="_blank" rel="noreferrer">
                    <Eye size={15} aria-hidden /> Ver anúncio e criativo <ExternalLink size={13} aria-hidden />
                  </a>
                )}
                {offer.landing_url && (
                  <a className={linkBtn} href={offer.landing_url} target="_blank" rel="noreferrer">
                    Abrir página da oferta <ExternalLink size={13} aria-hidden />
                  </a>
                )}
                {offer.vsl_url && (
                  <a className={linkBtn} href={offer.vsl_url} target="_blank" rel="noreferrer">
                    Abrir a VSL <ExternalLink size={13} aria-hidden />
                  </a>
                )}
                {offer.advertiser_url && (
                  <a className={linkBtn} href={offer.advertiser_url} target="_blank" rel="noreferrer">
                    Página do anunciante <ExternalLink size={13} aria-hidden />
                  </a>
                )}
                <button type="button" className={linkBtn} onClick={() => downloadDossier(offer)}>
                  <Download size={15} aria-hidden /> Baixar dossiê (.md)
                </button>
              </div>
            </section>

            {/* Cloaking — white page × black page, com os links separados */}
            <section className={`rounded-xl border border-[var(--border)] p-3.5 ${meta.className}`}>
              <p className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide">
                <meta.Icon size={14} aria-hidden /> Cloaking — {cloakerAssessment(offer).title}
              </p>
              <p className="mt-1.5 text-sm leading-relaxed">
                Cloaking é mostrar <strong>conteúdos diferentes para públicos diferentes</strong> no mesmo
                anúncio/URL: a <strong>white page</strong> é a página limpa/fachada que revisão, robôs ou uma
                visita direta veem; a <strong>black page</strong> (money page) é a oferta real que quem clica
                no anúncio vê. Ter dois anúncios da mesma oferta, ou a mesma oferta em VSL e em landing page,{" "}
                <strong>não é cloaking por si só</strong> — é só pista para investigar.
              </p>
              <p className="mt-1.5 text-sm font-semibold">{cloakerAssessment(offer).certainty}</p>
              <p className="mt-1 text-sm leading-relaxed">
                <span className="font-bold">Evidência da divergência:</span>{" "}
                {offer.cloaker_evidence || "sem evidência registrada."}
              </p>
              {cloakerAssessment(offer).missing.length > 0 && offer.cloaker_signal !== "sem_sinal" && (
                <p className="mt-1 text-sm leading-relaxed">
                  <span className="font-bold">Para confirmar, falta:</span>{" "}
                  {cloakerAssessment(offer).missing.join(" · ")}.
                </p>
              )}
              <div className="mt-2.5 rounded-lg bg-[var(--surface)] p-3">
                <CloakerLinks offer={offer} />
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {offer.advertiser_url && (
                    <a className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-sm font-semibold text-[var(--text)]" href={offer.advertiser_url} target="_blank" rel="noreferrer">
                      Página do anunciante <ExternalLink size={13} aria-hidden />
                    </a>
                  )}
                  {offer.landing_url && (
                    <a className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-sm font-semibold text-[var(--text)]" href={offer.landing_url} target="_blank" rel="noreferrer">
                      Destino público cadastrado do anúncio <ExternalLink size={13} aria-hidden />
                    </a>
                  )}
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[var(--dim)]">
                  O destino cadastrado não é presumido white nem black: cada lado só entra no campo próprio
                  quando é público e foi conferido em navegação normal. O app não contorna cloaker, não usa
                  spoofing de IP, localização ou dispositivo e não promete revelar página protegida.
                </p>
                <p className="mt-2 flex flex-wrap items-center gap-2 text-xs leading-relaxed text-[var(--dim)]">
                  <CoverBadge offer={offer} />
                  <span>
                    {coverInfo(offer).verified
                      ? "A prova visual desta oferta está registrada acima (print da página ou do anunciante) e faz parte da evidência — para ofertas black, o print de cada lado público entra na descrição da divergência."
                      : "Esta oferta também está pendente na moderação visual: sem print verificado da página (white ou black) ou do anunciante, ela não é tratada como completa — inclusive nas faixas de cloaker."}
                  </span>
                </p>
              </div>
            </section>

            {/* Análise completa — recolhida por padrão */}
            <details className="rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
              <summary className="cursor-pointer px-3.5 py-3 font-display text-sm font-extrabold text-[var(--text)]">
                Análise completa da oferta
              </summary>
              <div className="space-y-3.5 px-3.5 pb-3.5 text-sm leading-relaxed text-[var(--text)]">
                {(
                  [
                    ["Dor", offer.pain],
                    ["Concepção", offer.conception],
                    ["Pontos fortes", offer.strengths],
                    ["Pontos fracos / melhoria", offer.weaknesses],
                    ["Ângulos de modelagem", offer.angles],
                  ] as [string, string][]
                ).map(([label, text]) => (
                  <p key={label}>
                    <span className="font-display block text-xs font-extrabold uppercase tracking-wide text-[var(--dim)]">{label}</span>
                    <span className="mt-0.5 block">{text || "—"}</span>
                  </p>
                ))}
                <div>
                  <span className="font-display block text-xs font-extrabold uppercase tracking-wide text-[var(--dim)]">
                    Como o score foi calculado
                  </span>
                  <ul className="mt-1.5 space-y-1.5">
                    {parts.map((p) => (
                      <li key={p.label}>
                        <span className="flex items-center justify-between text-xs text-[var(--dim)]">
                          <span>{p.label}</span>
                          <span className="font-mono2 font-bold text-[var(--text)]">{p.value}/{p.max}</span>
                        </span>
                        <span className="mt-0.5 block h-1 overflow-hidden rounded-full bg-[var(--surface2)]">
                          <span className="block h-full rounded-full bg-[var(--accent)]" style={{ width: `${p.max > 0 ? (p.value / p.max) * 100 : 0}%` }} />
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </details>

            {/* Anotações */}
            <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 shadow-sm">
              <label htmlFor="offer-notes" className="font-display block text-sm font-extrabold text-[var(--text)]">
                Minhas anotações
              </label>
              <textarea
                id="offer-notes"
                {...FIELDS.updateNotes.notes}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={3}
                placeholder="O que modelar, o que evitar, ideias de ângulo…"
                className="mt-2 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3 text-sm text-[var(--text)]"
              />
              <div className="mt-2 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => saveNotes.mutate()}
                  disabled={saveNotes.isPending}
                  className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-bold text-white disabled:opacity-60"
                >
                  {saveNotes.isPending ? "Salvando…" : "Salvar anotações"}
                </button>
                {notesMsg && <span className="text-sm text-[var(--dim)]">{notesMsg}</span>}
                <span className="flex-1" />
                {confirmDelete ? (
                  <>
                    <button
                      type="button"
                      onClick={() => remove.mutate()}
                      disabled={remove.isPending}
                      className="rounded-lg bg-[var(--danger)] px-3 py-2 text-sm font-bold text-white disabled:opacity-60"
                    >
                      Confirmar exclusão
                    </button>
                    <button type="button" onClick={() => setConfirmDelete(false)} className="px-2 py-2 text-sm text-[var(--dim)]">
                      Cancelar
                    </button>
                  </>
                ) : (
                  <button type="button" onClick={() => setConfirmDelete(true)} className="inline-flex items-center gap-1 px-2 py-2 text-sm text-[var(--danger)]">
                    <Trash2 size={15} aria-hidden /> Excluir
                  </button>
                )}
              </div>
            </section>
          </div>

          {/* Coluna lateral: Classificação + Evolução */}
          <div className="space-y-3">
            <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 shadow-sm" aria-label="Classificação da oferta">
              <h3 className="font-display text-[15px] font-extrabold text-[var(--text)]">Classificação</h3>
              <div className="mt-1">
                <div className={classRow}>
                  <span className={classLabel}>Tipo</span>
                  <span className={classValue}>{offer.status === "validada" ? "Infoproduto low ticket" : "Infoproduto"}</span>
                </div>
                <div className={classRow}>
                  <span className={classLabel}>Nicho</span>
                  <span className={classValue}>{offer.niche || "—"}</span>
                </div>
                <div className={classRow}>
                  <span className={classLabel}>País de veiculação</span>
                  <span className={classValue}>
                    {countryNameOf(offer.country)} ({offer.country.toUpperCase()})
                    {offer.country.toUpperCase() !== "BR" && (
                      <span className="block text-xs font-semibold text-[var(--dim)]">
                        onde o anúncio roda — fonte para modelar e rodar no Brasil
                      </span>
                    )}
                  </span>
                </div>
                <div className={classRow}>
                  <span className={classLabel}>Idioma original</span>
                  <span className={classValue}>
                    {languageOf(offer.country)}
                    {offer.country.toUpperCase() !== "BR" && (
                      <span className="block text-xs font-semibold text-[var(--dim)]">
                        idioma presumido pelo país de veiculação — oferta nativa, sem tradução:
                        nome e headline como foram encontrados (se o anúncio rodar em outro
                        idioma, a mineração registra isso na concepção)
                      </span>
                    )}
                  </span>
                </div>
                <div className={classRow}>
                  <span className={classLabel}>Plataforma</span>
                  <span className={classValue}>{offer.ad_url ? "Facebook" : "—"}</span>
                </div>
                <div className={classRow}>
                  <span className={classLabel}>Página da oferta</span>
                  <span className={classValue}>
                    {offer.landing_url ? (
                      <a href={offer.landing_url} target="_blank" rel="noreferrer" className="font-bold text-[var(--accent)] underline">
                        abrir a página <ExternalLink size={11} aria-hidden className="inline" />
                      </a>
                    ) : (
                      "não registrada — pendente"
                    )}
                  </span>
                </div>
                <div className={classRow}>
                  <span className={classLabel}>VSL</span>
                  <span className={classValue}>
                    {offer.vsl_url ? (
                      <a href={offer.vsl_url} target="_blank" rel="noreferrer" className="font-bold text-[var(--accent)] underline">
                        abrir a VSL <ExternalLink size={11} aria-hidden className="inline" />
                      </a>
                    ) : offer.has_vsl ? (
                      "tem VSL — link direto não registrado"
                    ) : (
                      "sem VSL"
                    )}
                  </span>
                </div>
                <div className={classRow}>
                  <span className={classLabel}>Anunciante</span>
                  <span className={classValue}>
                    {offer.advertiser_url ? (
                      <a href={offer.advertiser_url} target="_blank" rel="noreferrer" className="font-bold text-[var(--accent)] underline">
                        abrir página do anunciante <ExternalLink size={11} aria-hidden className="inline" />
                      </a>
                    ) : (
                      "link não registrado — pendente"
                    )}
                  </span>
                </div>
                <div className={classRow}>
                  <span className={classLabel}>Ads ativos</span>
                  <span className={`${classValue} font-mono2`}>
                    {offer.ads_active > 0 ? `~${fmtInt(offer.ads_active)}` : "não confirmados"}
                  </span>
                </div>
                <div className={classRow}>
                  <span className={classLabel}>Status</span>
                  <span className={classValue}>{isEscalando(offer) ? "Escalando" : STATUS_LABEL[offer.status]}</span>
                </div>
                <div className={classRow}>
                  <span className={classLabel}>Preço</span>
                  <span className={classValue}>{offer.price_label ?? "não visível"}</span>
                </div>
                <div className={classRow}>
                  <span className={classLabel}>Checkout</span>
                  <span className={classValue}>{offer.checkout ?? "—"}</span>
                </div>
                <div className={classRow}>
                  <span className={classLabel}>Dias rodando</span>
                  <span className={classValue}>{offer.days_label || "—"}</span>
                </div>
                <div className={classRow}>
                  <span className={classLabel}>Observada em</span>
                  <span className={classValue}>{fmtDate(offer.observed_at)}</span>
                </div>
                <div className={classRow}>
                  <span className={classLabel}>Print / foto</span>
                  <span className={classValue}>{coverInfo(offer).verified ? coverInfo(offer).typeLabel : "Pendente"}</span>
                </div>
                <div className={classRow}>
                  <span className={classLabel}>Moderação visual</span>
                  <span className={classValue}>{coverInfo(offer).verified ? "Completa" : "Pendente — sem print"}</span>
                </div>
              </div>
              {coverInfo(offer).sourceUrl && (
                <p className="mt-2 text-xs leading-relaxed text-[var(--dim)]">
                  Fonte da prova visual:{" "}
                  <a href={coverInfo(offer).sourceUrl ?? undefined} target="_blank" rel="noreferrer" className="font-bold text-[var(--accent)] underline">
                    abrir a página conferida <ExternalLink size={11} aria-hidden className="inline" />
                  </a>
                  {offer.advertiser_url && (
                    <>
                      {" · "}
                      <a href={offer.advertiser_url} target="_blank" rel="noreferrer" className="font-bold text-[var(--accent)] underline">
                        página do anunciante <ExternalLink size={11} aria-hidden className="inline" />
                      </a>
                    </>
                  )}
                </p>
              )}
              <p className="mb-1.5 mt-4 text-xs font-bold uppercase tracking-wide text-[var(--dim)]">Tags — toque para filtrar</p>
              <div className="flex flex-wrap gap-1.5">
                <button type="button" onClick={() => onTagFilter({ kind: "format", value: offer.format })} className="rounded-full bg-[var(--surface2)] px-2.5 py-1 text-xs font-semibold text-[var(--text)]">
                  {FORMAT_SHORT[offer.format]}
                </button>
                {offer.niche && (
                  <button type="button" onClick={() => onTagFilter({ kind: "niche", value: offer.niche })} className="rounded-full bg-[var(--surface2)] px-2.5 py-1 text-xs font-semibold text-[var(--text)]">
                    {offer.niche}
                  </button>
                )}
                <button type="button" onClick={() => onTagFilter({ kind: "country", value: offer.country })} className="rounded-full bg-[var(--surface2)] px-2.5 py-1 text-xs font-semibold text-[var(--text)]">
                  {offer.country}
                </button>
                {offer.has_vsl && <Tag>Com VSL</Tag>}
                {offer.has_guarantee && <Tag>Garantia: {offer.guarantee_label ?? "citada"}</Tag>}
              </div>
            </section>

            {/* Anúncios e criativos da oferta — logo abaixo da Classificação
                (plataforma, página da oferta, VSL), dentro da própria ficha */}
            <CreativesSection offer={offer} />

            <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 shadow-sm" aria-label="Evolução de anúncios">
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="font-display text-[15px] font-extrabold text-[var(--text)]">Evolução de anúncios</h3>
                <span className="kpi-number text-base text-[var(--orange-strong)]">
                  {offer.ads_active > 0 ? `~${fmtInt(offer.ads_active)}` : "n/c"}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[var(--dim)]">
                {offer.ads_active > 0
                  ? "Ads ativos na data da observação."
                  : "Contagem de ads não confirmada nesta observação — 0 aqui significa “não verificado”, não zero anúncios."}
              </p>
              <svg viewBox="0 0 260 90" className="mt-3 w-full" role="img" aria-label={`Curva de evolução: um ponto observado, ${offer.ads_active} ads em ${fmtDate(offer.observed_at)}`}>
                <defs>
                  <linearGradient id="evoFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#ea580c" stopOpacity="0.35" />
                    <stop offset="100%" stopColor="#ea580c" stopOpacity="0.02" />
                  </linearGradient>
                </defs>
                <path d="M8,78 L196,78 L224,26 L252,26 L252,84 L8,84 Z" fill="url(#evoFill)" />
                <path d="M8,78 L196,78 L224,26 L252,26" fill="none" stroke="#ea580c" strokeWidth="2.5" strokeLinejoin="round" />
                <circle cx="224" cy="26" r="4.5" fill="#ea580c" stroke="var(--surface)" strokeWidth="2" />
                <text x="224" y="14" textAnchor="middle" fontSize="11" fontWeight="700" fill="var(--text)">
                  {offer.ads_active > 0 ? `~${fmtInt(offer.ads_active)} ads` : "ads não confirmados"}
                </text>
              </svg>
              <div className="flex justify-between text-[11px] font-semibold text-[var(--dim)]">
                <span>antes: sem registro</span>
                <span>{fmtDate(offer.observed_at)}</span>
              </div>
              <p className="mt-2.5 border-t border-[var(--border)] pt-2.5 text-xs leading-relaxed text-[var(--dim)]">
                Só há um ponto até agora: o snapshot de {fmtDate(offer.observed_at)}. A curva cresce de verdade
                a cada atualização concluída do radar — nenhum ponto foi inventado.
              </p>
            </section>

            <p className="px-1 text-xs leading-relaxed text-[var(--dim)]">
              Ads ativos são a estimativa da página na Biblioteca de Anúncios na data da observação — não
              provam vendas nem ROAS. O detector lê sinais públicos; não contorna proteção do anunciante.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------- Atualização do radar (compacta) ---------- */

/* Piso de acúmulo do radar (pedido da usuária): no mínimo 200 ofertas
 * POR PAÍS — os países nomeados por ela (BR, US, PT, IT, ES, FR, MX)
 * são a prioridade até passarem de 200. É piso, nunca teto. */
const COUNTRY_FLOOR = 200;
const FOCUS_COUNTRIES: { code: string; name: string }[] = [
  { code: "BR", name: "Brasil" },
  { code: "US", name: "EUA" },
  { code: "PT", name: "Portugal" },
  { code: "IT", name: "Itália" },
  { code: "ES", name: "Espanha" },
  { code: "FR", name: "França" },
  { code: "MX", name: "México" },
];

const RUN_STATUS_META: Record<RefreshRun["status"], { label: string; cls: string }> = {
  solicitado: { label: "Buscando agora…", cls: "bg-[var(--warn-soft)] text-[var(--warn)]" },
  concluido: { label: "Concluída", cls: "bg-[var(--accent-soft)] text-[var(--accent-strong)]" },
  sem_novidades: { label: "Sem novidades", cls: "bg-[var(--surface2)] text-[var(--dim)]" },
  falhou: { label: "Falhou", cls: "bg-[var(--danger-soft)] text-[var(--danger)]" },
};

function fmtDateTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

/* Barrinha de atualização (pedido da usuária): quantas ofertas a rodada
 * encontrou + progresso da base rumo ao piso de 200 por país.
 * offers_found vem do servidor (ofertas salvas na janela da rodada);
 * rodando, a barrinha desliza e o contador sobe ao vivo a cada nova
 * consulta. Componente próprio para aparecer TANTO no Dashboard (topo,
 * sempre visível) quanto no painel completo de Acessos e fontes — antes
 * ela só existia em Acessos e a usuária não a encontrava no Dashboard. */
function UpdateBar() {
  const runsQuery = useQuery({
    queryKey: ["refreshRuns"],
    queryFn: () => api.listRefreshRuns({}),
    staleTime: 20_000,
    refetchOnWindowFocus: false,
    refetchInterval: (query) => (query.state.data?.runs[0]?.status === "solicitado" ? 15_000 : 60_000),
  });
  const latest = runsQuery.data?.runs[0];
  const pending = latest?.status === "solicitado";
  const offersQuery = useQuery({
    queryKey: ["offers"],
    queryFn: () => api.listOffers({}),
    // Mesma chave da consulta principal do App (cache compartilhado):
    // a contagem da barrinha acompanha a base de verdade, sem esperar
    // 5 min de cache velho depois que a rodada salva ofertas novas.
    staleTime: 60_000,
    refetchOnWindowFocus: true,
    refetchInterval: 60_000,
  });
  const allOffers = offersQuery.data?.offers ?? [];
  const totalOffers = allOffers.length;
  const countFor = (code: string) => allOffers.filter((o) => o.country === code).length;
  const floorTotal = FOCUS_COUNTRIES.length * COUNTRY_FLOOR;
  const floorDone = FOCUS_COUNTRIES.reduce((acc, c) => acc + Math.min(countFor(c.code), COUNTRY_FLOOR), 0);
  const floorPct = floorTotal > 0 ? Math.round((floorDone / floorTotal) * 100) : 0;

  return (
    <div className="w-full rounded-lg bg-[var(--surface2)]/60 px-3 py-2.5">
      <p className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 text-[13px]" role="status">
        <strong className="font-display text-sm font-extrabold text-[var(--text)]">
          {pending
            ? `Minerando agora — ${latest?.offers_found ?? 0} ${(latest?.offers_found ?? 0) === 1 ? "oferta nova já salva" : "ofertas novas já salvas"} nesta rodada`
            : latest
              ? `Última rodada encontrou ${latest.offers_found} ${latest.offers_found === 1 ? "oferta" : "ofertas"}`
              : "Nenhuma rodada registrada ainda"}
        </strong>
        <span className="text-[var(--dim)]">
          Base com <strong className="kpi-number text-[var(--text)]">{totalOffers}</strong> ofertas · piso de {COUNTRY_FLOOR} por país
        </span>
      </p>
      <div
        className="relative mt-2 h-2.5 overflow-hidden rounded-full bg-[var(--surface3)]"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={floorPct}
        aria-label={`Progresso da base rumo ao mínimo de ${COUNTRY_FLOOR} ofertas por país: ${floorPct}%`}
      >
        {pending ? (
          <div className="update-bar-indeterminate absolute inset-y-0 w-1/3 rounded-full bg-[var(--accent)]" />
        ) : (
          <div
            className="update-bar-fill h-full rounded-full bg-[var(--accent)]"
            style={{ width: `${Math.max(floorPct, totalOffers > 0 ? 2 : 0)}%` }}
          />
        )}
      </div>
      <p className="mt-2 flex flex-wrap gap-1.5" aria-label="Ofertas por país foco, rumo ao piso de 200">
        {FOCUS_COUNTRIES.map((c) => {
          const n = countFor(c.code);
          const reached = n >= COUNTRY_FLOOR;
          return (
            <span
              key={c.code}
              className={`rounded-full px-2 py-0.5 text-[11px] font-extrabold ring-1 ${
                reached
                  ? "bg-[var(--accent-soft)] text-[var(--accent-strong)] ring-[var(--accent)]"
                  : "bg-[var(--surface)] text-[var(--dim)] ring-[var(--border)]"
              }`}
              title={`${c.name}: ${n} ofertas na base (piso de ${COUNTRY_FLOOR})`}
            >
              {c.code} <span className="kpi-number">{n}</span>/{COUNTRY_FLOOR}
            </span>
          );
        })}
      </p>
    </div>
  );
}

/* Faixa de atualização no TOPO do Dashboard (pedido da usuária: ela
 * procura a barrinha "minerando agora" na Dashboard, não em Acessos).
 * Sempre visível: status da rodada, barrinha com o contador de ofertas
 * encontradas e o botão Minerar agora. O painel completo (foco,
 * histórico, completar pendentes) segue em Acessos e fontes. */
function DashboardUpdateStrip() {
  const queryClient = useQueryClient();
  const [msg, setMsg] = useState<string | null>(null);
  const runsQuery = useQuery({
    queryKey: ["refreshRuns"],
    queryFn: () => api.listRefreshRuns({}),
    staleTime: 20_000,
    refetchOnWindowFocus: false,
    refetchInterval: (query) => (query.state.data?.runs[0]?.status === "solicitado" ? 15_000 : 60_000),
  });
  const latest = runsQuery.data?.runs[0];
  const pending = latest?.status === "solicitado";
  const request = useMutation({
    mutationFn: (f: string) => api.requestRefresh({ focus: f.trim() }),
    onSuccess: (r) => {
      setMsg(
        r.spawned
          ? `Pedido nº ${r.run_id} registrado — a busca começou.`
          : `Já há uma busca rodando (pedido nº ${r.run_id}) — ela continua e as ofertas novas aparecem aqui sozinhas.`,
      );
      queryClient.invalidateQueries({ queryKey: ["refreshRuns"] });
      queryClient.invalidateQueries({ queryKey: ["offers"] });
    },
    onError: (e) => setMsg(`Não foi possível pedir: ${e instanceof Error ? e.message : String(e)}`),
  });

  return (
    <section
      aria-label="Atualização do radar"
      className="mb-3 rounded-xl bg-[var(--dash-card)] p-3 shadow-sm ring-1 ring-[var(--dash-ring)]"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-0.5">
        <h2 className="font-display flex items-center gap-2 text-sm font-extrabold text-[var(--dash-title)]">
          <RefreshCw size={16} aria-hidden className={pending ? "animate-spin text-[var(--accent)]" : "text-[var(--accent)]"} />
          Atualização do radar
        </h2>
        {latest ? (
          <span className={`rounded-full px-2 py-0.5 text-xs font-extrabold ${RUN_STATUS_META[latest.status].cls}`}>
            {RUN_STATUS_META[latest.status].label} · {fmtDateTime(latest.requested_at)}
          </span>
        ) : (
          <span className="rounded-full bg-[var(--surface2)] px-2 py-0.5 text-xs font-extrabold text-[var(--dim)]">
            Base: snapshot de 06/12/2026
          </span>
        )}
        <span className="hidden text-xs text-[var(--dash-muted)] sm:inline">automático a cada 30 minutos</span>
        <span className="flex-1" />
        <button
          type="button"
          onClick={() => request.mutate("")}
          disabled={pending || request.isPending}
          className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-extrabold text-white disabled:opacity-60"
        >
          <RefreshCw size={16} aria-hidden className={pending || request.isPending ? "animate-spin" : undefined} />
          {pending ? "Minerando…" : "Minerar agora"}
        </button>
      </div>
      {msg && <p className="mt-2 px-0.5 text-sm font-semibold text-[var(--accent)]" role="status">{msg}</p>}
      <div className="mt-2.5">
        <UpdateBar />
      </div>
    </section>
  );
}

function UpdatePanel() {
  const queryClient = useQueryClient();
  const [focus, setFocus] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const runsQuery = useQuery({
    queryKey: ["refreshRuns"],
    queryFn: () => api.listRefreshRuns({}),
    staleTime: 20_000,
    refetchOnWindowFocus: false,
    // Acompanha de perto só enquanto uma rodada está rodando (15s);
    // com o radar quieto, confere a cada 60s — menos rede, mesma tela.
    refetchInterval: (query) => (query.state.data?.runs[0]?.status === "solicitado" ? 15_000 : 60_000),
  });
  const runs = runsQuery.data?.runs ?? [];
  const latest = runs[0];
  const pending = latest?.status === "solicitado";
  const request = useMutation({
    mutationFn: (f: string) => api.requestRefresh({ focus: f.trim() }),
    onSuccess: (r) => {
      setMsg(
        r.spawned
          ? `Pedido nº ${r.run_id} registrado — a busca começou.`
          : `Já há uma busca rodando (pedido nº ${r.run_id}) — ela continua e as ofertas novas aparecem aqui sozinhas.`,
      );
      setFocus("");
      queryClient.invalidateQueries({ queryKey: ["refreshRuns"] });
      queryClient.invalidateQueries({ queryKey: ["offers"] });
    },
    onError: (e) => setMsg(`Não foi possível pedir: ${e instanceof Error ? e.message : String(e)}`),
  });
  // Completar pendentes morava na moderação do Dashboard; com o Dashboard
  // enxuto, o botão vive aqui, ao lado do Minerar agora.
  const complete = useMutation({
    mutationFn: async () => await api.requestCompletion({}),
    onSuccess: (r) => {
      setMsg(
        r.spawned
          ? `Rodada nº ${r.run_id} registrada — completando as ofertas pendentes agora.`
          : `Já há uma rodada rodando (pedido nº ${r.run_id}) — ela continua trabalhando nas pendências.`,
      );
      queryClient.invalidateQueries({ queryKey: ["refreshRuns"] });
      queryClient.invalidateQueries({ queryKey: ["offers"] });
    },
    onError: (e) => setMsg(`Não foi possível pedir: ${e instanceof Error ? e.message : String(e)}`),
  });

  return (
    <section className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-3 shadow-sm" aria-label="Atualização do radar">
      <h2 className="font-display flex items-center gap-2 text-sm font-extrabold text-[var(--text)]">
        <RefreshCw size={16} aria-hidden className={pending ? "animate-spin text-[var(--accent)]" : "text-[var(--accent)]"} />
        Atualizar o radar
      </h2>
      {latest ? (
        <span className={`rounded-full px-2 py-0.5 text-xs font-extrabold ${RUN_STATUS_META[latest.status].cls}`}>
          {RUN_STATUS_META[latest.status].label} · {fmtDateTime(latest.requested_at)}
        </span>
      ) : (
        <span className="rounded-full bg-[var(--surface2)] px-2 py-0.5 text-xs font-extrabold text-[var(--dim)]">
          Base: snapshot de 06/12/2026
        </span>
      )}
      <span className="hidden text-xs text-[var(--dim)] sm:inline">Radar Profissional · automático a cada 30 minutos · piso de 200 ofertas por país · sem teto · ranks e scores atualizados a cada rodada</span>
      <span className="flex-1" />
      <button
        type="button"
        onClick={() => request.mutate("")}
        disabled={pending || request.isPending}
        className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-extrabold text-white disabled:opacity-60"
      >
        <RefreshCw size={16} aria-hidden className={pending || request.isPending ? "animate-spin" : undefined} />
        {pending ? "Minerando…" : "Minerar agora"}
      </button>
      <button
        type="button"
        onClick={() => complete.mutate()}
        disabled={pending || complete.isPending}
        className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-lg border-2 border-[var(--accent)] px-3.5 py-2 text-sm font-extrabold text-[var(--accent)] disabled:opacity-60"
      >
        Completar ofertas pendentes
      </button>
      {msg && <p className="w-full text-sm font-semibold text-[var(--accent)]" role="status">{msg}</p>}
      {/* A mesma barrinha do topo do Dashboard (componente UpdateBar). */}
      <UpdateBar />
      <details className="w-full">
        <summary className="cursor-pointer text-[13px] font-bold text-[var(--dim)]">
          Buscar com foco ou ver histórico{runs.length > 0 ? ` (${runs.length})` : ""}
        </summary>
        <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
          <label htmlFor="refresh-focus" className="sr-only">Foco opcional da busca</label>
          <input
            id="refresh-focus"
            {...FIELDS.requestRefresh.focus}
            value={focus}
            onChange={(e) => setFocus(e.target.value)}
            placeholder="Foco específico — ex.: pilates na parede no BR, chair yoga no US (nada de termo genérico solto)"
            className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]"
          />
          <button
            type="button"
            onClick={() => request.mutate(focus)}
            disabled={pending || request.isPending || !focus.trim()}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border-2 border-[var(--accent)] px-3.5 py-1.5 text-sm font-extrabold text-[var(--accent)] disabled:opacity-50"
          >
            <Send size={15} aria-hidden /> Pedir com foco
          </button>
        </div>
        {runs.length > 0 && (
          <ul className="mt-2.5 space-y-2">
            {runs.slice(0, 8).map((r) => (
              <li key={r.id} className="rounded-lg bg-[var(--surface2)]/60 px-3 py-2.5">
                <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <span className="kpi-number text-sm text-[var(--text)]">{fmtDateTime(r.requested_at)}</span>
                  <span className="rounded bg-[var(--surface)] px-1.5 py-0.5 text-[11px] font-extrabold text-[var(--dim)] ring-1 ring-[var(--border)]">
                    {r.trigger === "manual" ? "Manual" : "Automática (30 min)"}
                  </span>
                  <span className={`rounded px-1.5 py-0.5 text-[11px] font-extrabold ${RUN_STATUS_META[r.status].cls}`}>
                    {RUN_STATUS_META[r.status].label}
                  </span>
                  <span className="rounded bg-[var(--accent-soft)] px-1.5 py-0.5 text-[11px] font-extrabold text-[var(--accent-strong)]">
                    {r.offers_found} {r.offers_found === 1 ? "oferta encontrada" : "ofertas encontradas"}
                  </span>
                  {r.finished_at && <span className="text-[11px] text-[var(--dim)]">concluída em {fmtDateTime(r.finished_at)}</span>}
                </span>
                {r.focus && <span className="mt-1 block text-[13px] font-semibold text-[var(--text)]">Foco: “{r.focus}”</span>}
                {r.summary && <span className="mt-1 block text-[13px] leading-relaxed text-[var(--dim)]">{r.summary}</span>}
                {r.sources && (
                  <span className="mt-1 block whitespace-pre-line text-xs leading-relaxed text-[var(--dim)]">
                    <strong className="text-[var(--text)]">Fontes:</strong> {r.sources}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </details>
    </section>
  );
}

/* ---------- Dashboard ---------- */

/* Layout do Dashboard na escala do print de referência da usuária
 * (06/12/2026): banner de destaque grande no topo da seção principal —
 * capa em tela cheia, título branco sobre o degradê, linha de status
 * (ESCALANDO/ESTÁVEL · anúncios ativos · nicho · país), botões laranja
 * "Abrir a oferta" e contornado "Salvar em coleção", setas laterais e
 * bolinhas para trocar de destaque — e, nas três seções, cards-pôster
 * verticais (proporção ~4:5) com a imagem ocupando o card inteiro,
 * selo de status no canto superior esquerdo, título sobre o degradê
 * na base da imagem e, embaixo do card, a linha "{ads} ads · {nicho}"
 * no estilo do print. Preço, score, país, formato e cloaking seguem
 * no card em linha compacta; a ficha completa abre ao tocar no pôster. */

function DashHero({
  offers,
  onOpen,
  onToggleSave,
}: {
  offers: Offer[];
  onOpen: (o: Offer) => void;
  onToggleSave: (o: Offer) => void;
}) {
  const top = useMemo(() => offers.slice(0, 5), [offers]);
  const [idx, setIdx] = useState(0);
  useEffect(() => {
    setIdx(0);
  }, [top]);
  const offer = top[Math.min(idx, Math.max(0, top.length - 1))];
  if (!offer) return null;
  const scaling = isEscalando(offer);
  const go = (dir: 1 | -1) => setIdx((i) => (i + dir + top.length) % top.length);
  return (
    <section
      aria-label="Destaque do radar"
      className="relative mt-3 overflow-hidden rounded-[20px] bg-[#0b1220] shadow-[0_16px_36px_rgba(15,35,70,0.25)] ring-1 ring-black/20"
    >
      <div key={offer.id} className="relative h-[320px] sm:h-[380px] lg:h-[420px]">
        <CoverArt offer={offer} height="h-full" />
        {/* Degradês para o texto respirar sobre a imagem, como no print:
            a faixa inferior é bem escura porque a capa é o print da
            página (que já traz a própria manchete) — o título do banner
            precisa de fundo limpo para não brigar com o texto do print. */}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-black/5" aria-hidden />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-2/3 bg-gradient-to-t from-black/95 via-black/70 to-transparent" aria-hidden />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-black/45 via-transparent to-transparent" aria-hidden />
        <div className="absolute inset-x-0 bottom-0 p-5 sm:p-7">
          <p className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.22em] text-[#ff8a3d]">
            <span className="inline-block h-[2px] w-7 bg-[#ff8a3d]" aria-hidden />
            Destaque do radar
          </p>
          <h3 className="font-display mt-2 max-w-2xl text-[26px] font-extrabold leading-tight text-white drop-shadow sm:text-4xl">
            {offer.name}
          </h3>
          <p className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 pr-16 text-[13px] font-semibold text-white/85 sm:pr-24">
            <span className="inline-flex items-center gap-1.5 font-extrabold tracking-wide text-white">
              <span className={`h-2 w-2 rounded-full ${scaling ? "bg-[#ff8a3d]" : "bg-white/60"}`} aria-hidden />
              {scaling ? "ESCALANDO" : "ESTÁVEL"}
            </span>
            <span className="font-extrabold text-white">
              {offer.ads_active > 0 ? `${fmtInt(offer.ads_active)} anúncios ativos` : "Ads não confirmados"}
            </span>
            <span>
              {offer.niche || FORMAT_SHORT[offer.format]} · {offer.country.toUpperCase()}
            </span>
            {(offer.price_label || offer.price_brl != null) && (
              <span className="font-extrabold text-white">{offer.price_label ?? fmtBRL(offer.price_brl ?? 0)}</span>
            )}
          </p>
          <div className="mt-4 flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => onOpen(offer)}
              className="rounded-[10px] bg-[#ff6a1a] px-5 py-2.5 text-sm font-extrabold text-white shadow-lg transition hover:bg-[#f95d0a]"
              aria-label={`Abrir a oferta ${offer.name}`}
            >
              Abrir a oferta
            </button>
            <button
              type="button"
              onClick={() => onToggleSave(offer)}
              aria-pressed={offer.saved}
              className="inline-flex items-center gap-2 rounded-[10px] border border-white/50 bg-white/10 px-4 py-2.5 text-sm font-bold text-white backdrop-blur transition hover:bg-white/20"
              aria-label={offer.saved ? `Remover ${offer.name} da coleção` : `Salvar ${offer.name} em coleção`}
            >
              {offer.saved ? <BookmarkCheck size={16} aria-hidden /> : <Bookmark size={16} aria-hidden />}
              {offer.saved ? "Salva na coleção" : "Salvar em coleção"}
            </button>
          </div>
        </div>
        {top.length > 1 && (
          <>
            <button
              type="button"
              onClick={() => go(-1)}
              aria-label="Destaque anterior"
              className="absolute left-3 top-1/2 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur transition hover:bg-black/55 sm:flex"
            >
              <ChevronLeft size={22} aria-hidden />
            </button>
            <button
              type="button"
              onClick={() => go(1)}
              aria-label="Próximo destaque"
              className="absolute right-3 top-1/2 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-black/35 text-white backdrop-blur transition hover:bg-black/55 sm:flex"
            >
              <ChevronRight size={22} aria-hidden />
            </button>
            <div className="absolute bottom-4 right-5 flex gap-1.5" aria-label="Escolher destaque">
              {top.map((o, i) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => setIdx(i)}
                  aria-label={`Ver destaque ${i + 1}: ${o.name}`}
                  aria-current={i === idx}
                  className={`h-1.5 min-h-0 rounded-full transition-all ${i === idx ? "w-7 bg-white" : "w-3.5 bg-white/40 hover:bg-white/70"}`}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}

function DashOfferCard({
  offer, onOpen, showCloakerEvidence = false,
}: {
  offer: Offer; onOpen: (o: Offer) => void; showCloakerEvidence?: boolean;
}) {
  const scoreGood = offer.score >= 70;
  const signal = SIGNAL_META[offer.cloaker_signal];
  const SignalIcon = signal.Icon;
  // "Confirmado" é uma palavra forte: só vale com sinal forte + evidência
  // da divergência + os DOIS lados públicos registrados (white page e
  // black page). Sem esse conjunto, o card fala em sinal, suspeita ou
  // inconclusivo — e diz o que falta. Ver cloakerAssessment().
  const assessment = cloakerAssessment(offer);
  const cloakerConfirmed = assessment.confirmed;
  const cloakerTitle = assessment.title;
  const scaling = isEscalando(offer);
  return (
    <article className="group flex h-full flex-col">
      {/* Pôster: a imagem ocupa o card inteiro, na escala do print de
          referência — selo de status no canto superior esquerdo, selo
          do print no canto superior direito e título sobre o degradê
          na base. Tocar no pôster abre a ficha completa. */}
      <div className="relative overflow-hidden rounded-[16px] shadow-[0_10px_24px_rgba(15,35,70,0.16)] ring-1 ring-black/10">
        <div className="aspect-[4/5]">
          <CoverArt
            offer={offer}
            height="h-full"
            badge={(showingPrint) => {
              // O selo descreve o que a capa MOSTRA agora: print de
              // verdade na tela = PRINT VERIFICADO; capa editorial com
              // prova só registrada na fonte = PRINT NA FONTE; sem
              // prova nenhuma = pendente de moderação.
              const info = coverInfo(offer);
              if (showingPrint) {
                return (
                  <span className="absolute right-2 top-2 rounded-md bg-white/95 px-1.5 py-1 text-[8.5px] font-extrabold tracking-wide text-[#1d6b4a] shadow-sm">
                    PRINT VERIFICADO
                  </span>
                );
              }
              if (info.verified) {
                return (
                  <span className="absolute right-2 top-2 rounded-md bg-white/95 px-1.5 py-1 text-[8.5px] font-extrabold tracking-wide text-[#2e4a6b] shadow-sm">
                    PRINT NA FONTE
                  </span>
                );
              }
              return (
                <span className="absolute right-2 top-2 rounded-md bg-[#fff4e4]/95 px-1.5 py-1 text-[8.5px] font-extrabold tracking-wide text-[#92400e] shadow-sm">
                  SEM PRINT — PENDENTE
                </span>
              );
            }}
          />
        </div>
        <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1 text-[10px] font-extrabold tracking-wider text-white backdrop-blur">
          <span className={`h-1.5 w-1.5 rounded-full ${scaling ? "bg-[#ff8a3d]" : "bg-white/60"}`} aria-hidden />
          {scaling ? "ESCALANDO" : "ESTÁVEL"}
        </span>
        <button
          type="button"
          onClick={() => onOpen(offer)}
          aria-label={`Abrir ficha completa de ${offer.name}`}
          className="absolute inset-0 flex cursor-pointer items-end bg-gradient-to-t from-black/80 via-black/15 to-transparent p-3 text-left"
        >
          <span className="font-display line-clamp-3 text-[15px] font-extrabold leading-snug text-white drop-shadow">
            {offer.name}
          </span>
        </button>
      </div>

      {/* Linha do print de referência: "{ads} ads · {nicho}" */}
      <p className="mt-2 text-[13px] leading-snug text-[var(--dash-muted)]">
        <strong className="font-extrabold text-[var(--dash-title)]">
          {offer.ads_active > 0 ? `${fmtInt(offer.ads_active)} ads` : "Ads não confirmados"}
        </strong>{" "}
        · {offer.niche || FORMAT_SHORT[offer.format]}
      </p>
      <p className="mt-0.5 truncate text-[12px] font-medium text-[var(--dash-muted)]">{offer.advertiser}</p>

      <div className="mt-1.5 flex flex-wrap items-center gap-1" aria-label="Resumo da oferta">
        <span className="text-[13px] font-extrabold text-[var(--dash-title)]">
          {offer.price_label ?? (offer.price_brl != null ? fmtBRL(offer.price_brl) : "Preço não visível")}
        </span>
        <span
          className={`rounded-[8px] px-2 py-0.5 text-[11px] font-extrabold ${
            scoreGood ? "bg-[#e9f7f0] text-[#258459]" : "bg-[#fff4e4] text-[#b57624]"
          }`}
        >
          Score {offer.score}
        </span>
        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--surface2)] px-2 py-0.5 text-[11px] font-bold text-[var(--dash-body)] ring-1 ring-[var(--dash-border)]">
          <MapPin size={11} aria-hidden /> {countryNameOf(offer.country)} · {offer.country.toUpperCase()}
        </span>
        <span className="inline-flex items-center rounded-full bg-[var(--surface2)] px-2 py-0.5 text-[11px] font-bold text-[var(--dash-body)] ring-1 ring-[var(--dash-border)]">
          {FORMAT_LABEL[offer.format]}
        </span>
        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${signal.className}`}>
          <SignalIcon size={11} aria-hidden /> Cloaking: {signal.short}
        </span>
      </div>

      {showCloakerEvidence && (
        <div className="mt-2.5 rounded-[12px] bg-[var(--surface2)] p-2.5 ring-1 ring-[var(--dash-border)]">
          <p className={`flex items-center gap-1.5 text-[13px] font-extrabold ${cloakerConfirmed ? "text-[var(--danger)]" : "text-[var(--dash-title)]"}`}>
            <SignalIcon size={15} aria-hidden /> {cloakerTitle}
          </p>
          <p className="mt-1 text-[11px] font-bold text-[var(--dash-muted)]">{assessment.certainty}</p>
          <p className="mt-1.5 line-clamp-3 text-xs leading-relaxed text-[var(--dash-body)]">
            {offer.cloaker_evidence.trim()
              ? offer.cloaker_evidence
              : "Nenhuma evidência pública registrada para esta oferta — por isso nada aqui é tratado como certeza."}
          </p>
          <div className="mt-2.5">
            <CloakerLinks offer={offer} variant="dash" />
          </div>
          {assessment.missing.length > 0 && (
            <p className="mt-2 text-[11px] leading-relaxed text-[var(--dash-muted)]">
              Para confirmar, falta: {assessment.missing.join(" · ")}.
            </p>
          )}
          <p className="mt-2 text-[11px] leading-relaxed text-[var(--dash-muted)]">
            White = página limpa/fachada da visita direta; black = oferta real de quem clica no anúncio. Só links públicos
            registrados na mineração — o app não contorna o cloaker nem promete revelar página protegida.
          </p>
        </div>
      )}
    </article>
  );
}

/** Carrossel horizontal do Dashboard (pedido da usuária): os cards
 * ficam lado a lado numa faixa só — 4 visíveis por vez em telas
 * grandes (2 no tablet, ~1 e pouco no celular) — e TODAS as ofertas
 * da seção (20, 30, 40…) estão na faixa: arrastar, rolar ou usar as
 * setas Anterior/Próxima passa para o lado e revela as seguintes.
 * Nada de grade empilhada, nada de paginação que esconde o resto:
 * a lista inteira entra na faixa, com snap por card. */
function ManualOfferCarousel({
  offers,
  onOpen,
  ariaLabel,
  emptyText,
  showCloakerEvidence = false,
}: {
  offers: Offer[];
  onOpen: (o: Offer) => void;
  ariaLabel: string;
  emptyText: string;
  showCloakerEvidence?: boolean;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);
  // Posição na faixa ("vendo 5–8 de 27"): dá para saber onde está e
  // quantas ofertas ainda faltam passar, sem rolar até o fim.
  const [range, setRange] = useState<{ start: number; end: number }>({
    start: 1,
    end: Math.min(4, offers.length),
  });

  const syncArrows = () => {
    const el = trackRef.current;
    if (!el) return;
    setAtStart(el.scrollLeft <= 4);
    setAtEnd(el.scrollLeft + el.clientWidth >= el.scrollWidth - 4);
    const first = el.firstElementChild as HTMLElement | null;
    if (first && offers.length > 0) {
      const step = first.offsetWidth + 12; // largura do card + gap da faixa
      if (step > 0) {
        const visible = Math.max(1, Math.round(el.clientWidth / step));
        const start = Math.min(offers.length, Math.floor(el.scrollLeft / step) + 1);
        setRange({ start, end: Math.min(offers.length, start + visible - 1) });
      }
    }
  };

  // Quando a lista muda (filtro, país, ordenação), a faixa volta ao início.
  useEffect(() => {
    const el = trackRef.current;
    if (el) el.scrollTo({ left: 0 });
    syncArrows();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offers]);

  useEffect(() => {
    syncArrows();
    window.addEventListener("resize", syncArrows);
    return () => window.removeEventListener("resize", syncArrows);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const scrollByPage = (dir: 1 | -1) => {
    const el = trackRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * el.clientWidth * 0.92, behavior: "smooth" });
  };

  if (offers.length === 0) {
    return (
      <p className="mt-2.5 rounded-[14px] bg-[var(--dash-card)] p-4 text-sm text-[var(--dash-body)] ring-1 ring-[var(--dash-ring)]">
        {emptyText}
      </p>
    );
  }

  const hasOverflow = offers.length > 4;

  return (
    <div className="relative mt-2.5">
      {hasOverflow && (
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[12px] font-semibold text-[var(--dash-muted)]" role="status">
            {offers.length} ofertas na faixa · vendo {range.start}–{range.end} · arraste ou use as setas para passar para o lado
          </p>
          <div className="flex shrink-0 gap-1.5">
            <button
              type="button"
              onClick={() => scrollByPage(-1)}
              disabled={atStart}
              aria-label={`${ariaLabel}: voltar para as ofertas anteriores`}
              className="inline-flex h-9 items-center gap-1 rounded-full bg-[var(--dash-card)] px-3 text-[13px] font-extrabold text-[var(--dash-title)] shadow-sm ring-1 ring-[var(--dash-ring)] transition hover:ring-[var(--dash-btn)] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:ring-[var(--dash-ring)]"
            >
              <ChevronLeft size={17} aria-hidden /> Anterior
            </button>
            <button
              type="button"
              onClick={() => scrollByPage(1)}
              disabled={atEnd}
              aria-label={`${ariaLabel}: avançar para as próximas ofertas`}
              className="inline-flex h-9 items-center gap-1 rounded-full bg-[var(--dash-btn)] px-3 text-[13px] font-extrabold text-white shadow-sm transition disabled:cursor-not-allowed disabled:opacity-40"
            >
              Próxima <ChevronRight size={17} aria-hidden />
            </button>
          </div>
        </div>
      )}
      <div
        ref={trackRef}
        onScroll={syncArrows}
        role="region"
        aria-label={ariaLabel}
        className="dash-carousel-track -mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-smooth px-1 pb-2 pt-1"
      >
        {offers.map((offer) => (
          <div
            key={offer.id}
            className="cv-card w-[82%] shrink-0 snap-start sm:w-[calc((100%-0.75rem)/2)] xl:w-[calc((100%-2.25rem)/4)]"
          >
            <DashOfferCardMemo offer={offer} onOpen={onOpen} showCloakerEvidence={showCloakerEvidence} />
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- Dashboard enxuto (pedido da usuária) ----------
 * Só três seções, nesta ordem: Ofertas em destaque, Ofertas
 * brasileiras e Ofertas de outros países — cada uma um carrossel
 * horizontal com 4 cards visíveis por vez e a lista inteira na
 * faixa (passar para o lado revela 20, 30, 40…). A seção de
 * destaques abre com o banner grande do print de referência
 * (DashHero). KPIs, painel do radar, cloaker, listas compactas,
 * moderação e rodapés seguem fora daqui: o radar roda a cada 30 min
 * (alcance global máximo, piso de 200 ofertas por país, sem teto) e
 * as pendências seguem na Biblioteca. */

function DashboardView({
  offers,
  onOpen,
  onToggleSave,
  goTo,
}: ViewProps & {
  goTo: (t: Tab) => void;
  onNewOffer: () => void;
}) {
  const [category, setCategory] = useState("todas");
  const [dashCountry, setDashCountry] = useState("todos");
  const [sortMode, setSortMode] = useState("promissoras");
  const [onlyScaling, setOnlyScaling] = useState(false);

  // VITRINE (regra final da usuária): o Dashboard só mostra ofertas
  // COMPLETAS e confirmadas por fonte pública — anúncio, link do
  // anunciante, página, contagem de ads, dias rodando, print verificado
  // e link da VSL quando o funil tem VSL (ver offerCompleteness).
  // Oferta pendente não aparece em nenhuma das três seções daqui.
  const completeOffers = useMemo(() => offers.filter(isCompleteOffer), [offers]);
  const niches = useMemo(() => [...new Set(completeOffers.map((o) => o.niche).filter(Boolean))].sort(), [completeOffers]);
  // Países presentes na VITRINE (só ofertas completas), com contagem —
  // alimenta o seletor de país da seção de destaques.
  const dashCountries = useMemo(() => {
    const map = new Map<string, number>();
    for (const o of completeOffers) map.set(o.country, (map.get(o.country) ?? 0) + 1);
    return [...map.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [completeOffers]);
  const dashCountryCount =
    dashCountry === "todos" ? completeOffers.length : completeOffers.filter((o) => o.country === dashCountry).length;

  // Acesso rápido ao que está escalando agora (volume + longevidade,
  // mesma régua da aba Escalando), sem sair do Dashboard.
  const scalingCount = useMemo(() => completeOffers.filter(isEscalando).length, [completeOffers]);
  const featured = useMemo(() => {
    const list = completeOffers.filter((o) => {
      if (dashCountry !== "todos" && o.country !== dashCountry) return false;
      if (category !== "todas" && o.niche !== category) return false;
      if (onlyScaling && !isEscalando(o)) return false;
      return true;
    });
    if (sortMode === "ads") return list.sort((a, b) => b.ads_active - a.ads_active);
    if (sortMode === "preco") return list.sort((a, b) => (a.price_brl ?? Number.POSITIVE_INFINITY) - (b.price_brl ?? Number.POSITIVE_INFINITY));
    return list.sort((a, b) => b.score - a.score);
  }, [completeOffers, category, sortMode, dashCountry, onlyScaling]);

  // Seções por origem (só a vitrine de completas, sem o filtro dos destaques).
  const brazilianOffers = useMemo(
    () => completeOffers.filter((o) => o.country.toUpperCase() === "BR").sort((a, b) => b.score - a.score),
    [completeOffers],
  );
  const internationalOffers = useMemo(
    () => completeOffers.filter((o) => o.country.toUpperCase() !== "BR").sort((a, b) => b.score - a.score),
    [completeOffers],
  );

  return (
    <div className="dashboard-shell -m-4 p-3 sm:-mx-6 sm:-my-6 sm:px-5 sm:py-4 lg:-mx-8 lg:px-6" data-dashboard-ref="true">
      {/* Faixa de atualização no topo (pedido da usuária): a barrinha
          "Minerando agora — X ofertas" mora aqui, sempre visível ao
          abrir o Dashboard, acima das três seções de ofertas. */}
      <DashboardUpdateStrip />
      {/* Seção 1 de 3 — Ofertas em destaque, com os filtros da própria seção */}
      <section aria-label="Ofertas em destaque">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <span className="flex items-baseline gap-2.5">
            <h2 className="font-display text-[19px] font-extrabold text-[var(--dash-title)]">Ofertas em destaque</h2>
            <button
              type="button"
              onClick={() => goTo("ranking")}
              className="text-[13px] font-semibold text-[var(--dash-muted)] transition hover:text-[var(--dash-link)]"
              aria-label="Ver todas as ofertas em destaque no Ranking"
            >
              ver todas →
            </button>
          </span>
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="flex items-center gap-1.5 rounded-[10px] bg-[var(--dash-card)] py-0.5 pl-2.5 pr-1 ring-2 ring-[var(--dash-btn)]">
              <Globe2 size={15} aria-hidden className="shrink-0 text-[var(--dash-btn)]" />
              <label htmlFor="dash-country" className="text-[13px] font-extrabold text-[var(--dash-title)]">País</label>
              <select
                id="dash-country"
                value={dashCountry}
                onChange={(e) => setDashCountry(e.target.value)}
                aria-label="Filtrar ofertas em destaque por país"
                className="rounded-[8px] bg-[var(--nav-active-bg)] px-2 py-1 text-[13px] font-bold text-[var(--nav-active-text)]"
              >
                <option value="todos">Todos os países ({completeOffers.length})</option>
                {dashCountries.map(([code, count]) => (
                  <option key={code} value={code}>
                    {countryNameOf(code)} ({count})
                  </option>
                ))}
              </select>
            </span>
            <label className="sr-only" htmlFor="dash-category">Categoria</label>
            <select id="dash-category" value={category} onChange={(e) => setCategory(e.target.value)} className="rounded-[10px] bg-[var(--dash-card)] px-2.5 py-1.5 text-[13px] text-[var(--dash-title)] ring-1 ring-[var(--dash-ring)]">
              <option value="todas">Todas as categorias</option>
              {niches.map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
            <label className="sr-only" htmlFor="dash-sort">Ordenação</label>
            <select id="dash-sort" value={sortMode} onChange={(e) => setSortMode(e.target.value)} className="rounded-[10px] bg-[var(--dash-card)] px-2.5 py-1.5 text-[13px] text-[var(--dash-title)] ring-1 ring-[var(--dash-ring)]">
              <option value="promissoras">Mais promissoras</option>
              <option value="ads">Mais anúncios</option>
              <option value="preco">Menor preço</option>
            </select>
            <button
              type="button"
              onClick={() => setOnlyScaling((v) => !v)}
              aria-pressed={onlyScaling}
              aria-label="Mostrar só as ofertas completas da vitrine que estão escalando agora"
              className={`inline-flex items-center gap-1.5 rounded-[10px] px-2.5 py-1.5 text-[13px] font-extrabold transition ${
                onlyScaling
                  ? "bg-[#1d9d6c] text-white shadow-sm"
                  : "bg-[var(--dash-card)] text-[var(--dash-title)] ring-1 ring-[var(--dash-ring)]"
              }`}
            >
              <TrendingUp size={14} aria-hidden /> Escalando agora · na vitrine ({scalingCount})
            </button>
          </span>
        </div>
        <DashHero offers={featured} onOpen={onOpen} onToggleSave={onToggleSave} />
        <ManualOfferCarousel
          offers={featured}
          onOpen={onOpen}
          ariaLabel="Ofertas em destaque"
          emptyText={`Nenhuma oferta completa bate com esse filtro${dashCountry !== "todos" ? ` em ${countryNameOf(dashCountry)}` : ""}${onlyScaling ? " entre as que estão escalando agora" : ""}. Troque o país para \u201cTodos os países\u201d ou a categoria para \u201cTodas as categorias\u201d${onlyScaling ? ", ou desligue o filtro \u201cEscalando agora\u201d" : ""}.`}
        />
        <p className="mt-2 text-[12px] text-[var(--dash-muted)]">
          {featured.length} oferta(s) em destaque ·{" "}
          <strong className="text-[var(--dash-title)]">
            {dashCountry === "todos"
              ? `Todos os países · ${dashCountryCount} completa(s)`
              : `${countryNameOf(dashCountry)} · ${dashCountryCount} completa(s) deste país`}
          </strong>
        </p>
      </section>

      {/* Seção 2 de 3 — Ofertas brasileiras */}
      <section className="mt-5" aria-label="Ofertas brasileiras">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <h2 className="font-display text-[19px] font-extrabold text-[var(--dash-title)]">Ofertas brasileiras</h2>
          <span className="text-[12px] text-[var(--dash-muted)]">{brazilianOffers.length} completa(s)</span>
          <button
            type="button"
            onClick={() => goTo("buscar")}
            className="text-[13px] font-semibold text-[var(--dash-muted)] transition hover:text-[var(--dash-link)]"
            aria-label="Ver todas as ofertas brasileiras na Biblioteca"
          >
            ver todas →
          </button>
        </div>
        <ManualOfferCarousel
          offers={brazilianOffers}
          onOpen={onOpen}
          ariaLabel="Ofertas brasileiras"
          emptyText="Nenhuma oferta brasileira completa ainda."
        />
      </section>

      {/* Seção 3 de 3 — Ofertas de outros países */}
      <section className="mt-5" aria-label="Ofertas de outros países">
        <div className="flex flex-wrap items-baseline gap-x-2">
          <h2 className="font-display text-[19px] font-extrabold text-[var(--dash-title)]">Ofertas de outros países</h2>
          <span className="text-[12px] text-[var(--dash-muted)]">{internationalOffers.length} completa(s) · mesma régua das brasileiras · idioma original em cada card</span>
          <button
            type="button"
            onClick={() => goTo("buscar")}
            className="text-[13px] font-semibold text-[var(--dash-muted)] transition hover:text-[var(--dash-link)]"
            aria-label="Ver todas as ofertas de outros países na Biblioteca"
          >
            ver todas →
          </button>
        </div>
        <ManualOfferCarousel
          offers={internationalOffers}
          onOpen={onOpen}
          ariaLabel="Ofertas de outros países"
          emptyText="Nenhuma oferta de outro país completa ainda."
        />
      </section>
    </div>
  );
}

/* ---------- Ranking ---------- */

function RankingView({ offers, onOpen, onToggleSave }: ViewProps) {
  const validated = [...offers].filter((o) => o.status === "validada").sort((a, b) => b.score - a.score);
  const others = [...offers].filter((o) => o.status !== "validada").sort((a, b) => b.score - a.score);
  const podium = validated.slice(0, 3);
  const rest = validated.slice(3);
  const podiumRing = ["ring-[#f59e0b]", "ring-[#94a3b8]", "ring-[#d97706]"];
  const podiumLabel = ["1º lugar", "2º lugar", "3º lugar"];

  return (
    <div>
      <ViewHeader
        title="Ranking de validadas"
        sub="Score = estrutura pública da oferta (ads, preço visível, VSL, garantia). Não é prova de vendas."
      />

      {podium.length > 0 && (
        <div className="mb-3 grid gap-2.5 sm:grid-cols-3">
          {podium.map((o, i) => (
            <article
              key={o.id}
              className={`group overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-sm ring-2 ${podiumRing[i] ?? ""}`}
            >
              <button type="button" onClick={() => onOpen(o)} className="block w-full text-left" aria-label={`Abrir ficha de ${o.name}`}>
                <CoverArt offer={o} height="h-28" />
              </button>
              <div className="p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2">
                    <RankBadge rank={i + 1} />
                    <span className="font-display text-[13px] font-extrabold text-[var(--text)]">{podiumLabel[i]}</span>
                  </span>
                  <SaveButton offer={o} onToggleSave={onToggleSave} />
                </div>
                <button type="button" onClick={() => onOpen(o)} className="mt-1.5 block w-full text-left" aria-label={`Abrir ficha de ${o.name}`}>
                  <h3 className="font-display line-clamp-2 text-[15px] font-bold leading-snug text-[var(--text)]">{o.name}</h3>
                </button>
                <p className="mt-2 flex items-baseline gap-3">
                  <span className={`kpi-number text-xl ${scoreTone(o.score)}`}>
                    {o.score}
                    <span className="text-xs font-semibold text-[var(--dim)]"> score</span>
                  </span>
                  <span className="kpi-number text-sm text-[var(--orange-strong)]">~{fmtInt(o.ads_active)} ads</span>
                  <span className="text-sm font-extrabold text-[var(--teal)]">{o.price_brl != null ? fmtBRL(o.price_brl) : "—"}</span>
                </p>
              </div>
            </article>
          ))}
        </div>
      )}

      <Panel title={`Validadas · ${validated.length}`} pad={false}>
        {rest.length > 0 ? (
          <ul className="divide-y divide-[var(--border)]">
            {rest.map((o, i) => (
              <CompactRowMemo key={o.id} offer={o} rank={i + 4} onOpen={onOpen} mode="score" />
            ))}
          </ul>
        ) : (
          <p className="px-3.5 py-3 text-sm text-[var(--dim)]">Só o pódio por enquanto.</p>
        )}
      </Panel>

      {others.length > 0 && (
        <details className="mt-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
          <summary className="cursor-pointer px-3.5 py-3 font-display text-sm font-extrabold text-[var(--text)]">
            Candidatas e fora do critério · {others.length}
          </summary>
          <ul className="divide-y divide-[var(--border)]">
            {others.map((o) => (
              <CompactRowMemo key={o.id} offer={o} onOpen={onOpen} />
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

/* ---------- Escalando ---------- */

function EscalandoView({ offers, onOpen }: ViewProps) {
  const sorted = [...offers].sort((a, b) => b.ads_active - a.ads_active);
  const maxAds = sorted[0]?.ads_active ?? 0;
  const tiers: ScaleTier[] = ["forte", "escalando", "observacao", "baixo"];
  const groups = tiers
    .map((t) => ({ tier: t, meta: TIER_META[t], items: sorted.filter((o) => scaleTier(o.ads_active) === t) }))
    .filter((g) => g.items.length > 0);
  let runningRank = 0;

  return (
    <div>
      <ViewHeader
        title="Escalando"
        sub="Por volume de ads ativos, em faixas simples. Barra = força em relação ao líder."
      />
      <div className="space-y-4">
        {groups.map((g) => (
          <section key={g.tier} aria-label={g.meta.label}>
            <div className="mb-1.5 flex items-center gap-2.5 px-1">
              <span className={`h-2.5 w-2.5 rounded-full ${g.meta.bar}`} aria-hidden />
              <h2 className="font-display text-[15px] font-extrabold text-[var(--text)]">{g.meta.label}</h2>
              <span className="text-sm text-[var(--dim)]">{g.items.length} oferta(s)</span>
            </div>
            <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
              <ul className="divide-y divide-[var(--border)]">
                {g.items.map((o) => {
                  runningRank += 1;
                  return <CompactRowMemo key={o.id} offer={o} rank={runningRank} onOpen={onOpen} showBar maxAds={maxAds} mode="ads" />;
                })}
              </ul>
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

/* ---------- Cadastro manual de oferta ---------- */

const inputCls =
  "w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]";
const labelCls = "block text-xs font-bold uppercase tracking-wide text-[var(--dim)]";

function AddOfferForm({ onDone }: { onDone: () => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [advertiser, setAdvertiser] = useState("");
  const [advertiserUrl, setAdvertiserUrl] = useState("");
  const [coverType, setCoverType] = useState<Offer["cover_type"]>("sem_print");
  const [coverImageUrl, setCoverImageUrl] = useState("");
  const [coverSourceUrl, setCoverSourceUrl] = useState("");
  const [coverNote, setCoverNote] = useState("");
  const [adUrl, setAdUrl] = useState("");
  const [landingUrl, setLandingUrl] = useState("");
  const [vslUrl, setVslUrl] = useState("");
  const [whiteUrl, setWhiteUrl] = useState("");
  const [blackUrl, setBlackUrl] = useState("");
  const [country, setCountry] = useState("BR");
  const [niche, setNiche] = useState("");
  const [format, setFormat] = useState<Offer["format"]>("landing");
  const [adsActive, setAdsActive] = useState("0");
  const [daysLabel, setDaysLabel] = useState("");
  const [headline, setHeadline] = useState("");
  const [priceLabel, setPriceLabel] = useState("");
  const [checkout, setCheckout] = useState("");
  const [hasVsl, setHasVsl] = useState(false);
  const [hasGuarantee, setHasGuarantee] = useState(false);
  const [guaranteeLabel, setGuaranteeLabel] = useState("");
  const [immediate, setImmediate] = useState<Offer["immediate_access"]>("nao_confirmado");
  const [signal, setSignal] = useState<Offer["cloaker_signal"]>("inconclusivo");
  const [evidence, setEvidence] = useState("");
  const [status, setStatus] = useState<Offer["status"]>("candidata");
  const [pain, setPain] = useState("");
  const [conception, setConception] = useState("");
  const [strengths, setStrengths] = useState("");
  const [weaknesses, setWeaknesses] = useState("");
  const [angles, setAngles] = useState("");
  const [error, setError] = useState<string | null>(null);

  const add = useMutation({
    mutationFn: () =>
      api.addOffer({
        name: name.trim(),
        advertiser: advertiser.trim(),
        advertiser_url: advertiserUrl.trim() || undefined,
        cover_type: coverType,
        cover_image_url: coverImageUrl.trim() || undefined,
        cover_source_url: coverSourceUrl.trim() || undefined,
        cover_note: coverNote.trim(),
        ad_url: adUrl.trim() || undefined,
        landing_url: landingUrl.trim() || undefined,
        vsl_url: vslUrl.trim() || undefined,
        white_page_url: whiteUrl.trim() || undefined,
        black_page_url: blackUrl.trim() || undefined,
        country: country.trim().toUpperCase() || "BR",
        niche: niche.trim(),
        format,
        ads_active: Number.parseInt(adsActive, 10) || 0,
        days_label: daysLabel.trim(),
        headline: headline.trim(),
        price_label: priceLabel.trim() || undefined,
        checkout: checkout.trim() || undefined,
        has_vsl: hasVsl,
        has_guarantee: hasGuarantee,
        guarantee_label: guaranteeLabel.trim() || undefined,
        immediate_access: immediate,
        cloaker_signal: signal,
        cloaker_evidence: evidence.trim(),
        status,
        pain: pain.trim(),
        conception: conception.trim(),
        strengths: strengths.trim(),
        weaknesses: weaknesses.trim(),
        angles: angles.trim(),
        observed_at: new Date().toISOString().slice(0, 10),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["offers"] });
      onDone();
    },
    onError: (e) => setError(e instanceof Error ? e.message : String(e)),
  });

  function submit() {
    if (!name.trim()) {
      setError("Dê um nome para a oferta.");
      return;
    }
    if (!advertiser.trim()) {
      setError("Informe o anunciante.");
      return;
    }
    setError(null);
    add.mutate();
  }

  return (
    <form
      className="mb-5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <h3 className="font-display text-base font-extrabold text-[var(--text)]">Cadastrar oferta minerada</h3>
      <p className="mt-1 text-[13px] leading-relaxed text-[var(--dim)]">
        Qualquer nicho entra, desde que esteja dentro dos critérios (sinal de escala + fonte pública verificável).
        Toda oferta precisa de prova visual: marque o print conferido ou ela fica pendente de moderação.
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="f-name" className={labelCls}>Nome da oferta *</label>
          <input id="f-name" {...FIELDS.addOffer.name} value={name} onChange={(e) => setName(e.target.value)} className={inputCls} placeholder="Ex.: Kit de mapas de inglês" />
        </div>
        <div>
          <label htmlFor="f-advertiser" className={labelCls}>Anunciante *</label>
          <input id="f-advertiser" {...FIELDS.addOffer.advertiser} value={advertiser} onChange={(e) => setAdvertiser(e.target.value)} className={inputCls} placeholder="Página/produtor" />
        </div>
        <div>
          <label htmlFor="f-adurl" className={labelCls}>Link do anúncio (Biblioteca)</label>
          <input id="f-adurl" {...FIELDS.addOffer.ad_url} value={adUrl} onChange={(e) => setAdUrl(e.target.value)} className={inputCls} placeholder="https://www.facebook.com/ads/library/?id=…" />
        </div>
        <div>
          <label htmlFor="f-advurl" className={labelCls}>Página do anunciante</label>
          <input id="f-advurl" {...FIELDS.addOffer.advertiser_url} value={advertiserUrl} onChange={(e) => setAdvertiserUrl(e.target.value)} className={inputCls} placeholder="Perfil/página pública do anunciante" />
        </div>
        <div>
          <label htmlFor="f-covertype" className={labelCls}>Prova visual (moderação) *</label>
          <select id="f-covertype" value={coverType} onChange={(e) => setCoverType(e.target.value as Offer["cover_type"])} className={inputCls}>
            <option value="sem_print">Sem print — pendente de moderação</option>
            <option value="print_pagina">Print da página da oferta (conferido)</option>
            <option value="print_anunciante">Print da página do anunciante (conferido)</option>
            <option value="perfil_anunciante">Foto/print do perfil do anunciante (conferido)</option>
          </select>
        </div>
        <div>
          <label htmlFor="f-coversrc" className={labelCls}>Fonte do print (URL conferida)</label>
          <input id="f-coversrc" {...FIELDS.addOffer.cover_source_url} value={coverSourceUrl} onChange={(e) => setCoverSourceUrl(e.target.value)} className={inputCls} placeholder="A página/perfil exato que você abriu" />
        </div>
        <div>
          <label htmlFor="f-coverimg" className={labelCls}>URL da imagem do print (se pública e estável)</label>
          <input id="f-coverimg" {...FIELDS.addOffer.cover_image_url} value={coverImageUrl} onChange={(e) => setCoverImageUrl(e.target.value)} className={inputCls} placeholder="Só imagem pública que você abriu e conferiu" />
        </div>
        <div>
          <label htmlFor="f-covernote" className={labelCls}>Nota da prova visual</label>
          <input id="f-covernote" {...FIELDS.addOffer.cover_note} value={coverNote} onChange={(e) => setCoverNote(e.target.value)} className={inputCls} placeholder="O que o print mostra — ou por que está pendente" />
        </div>
        <div>
          <label htmlFor="f-landing" className={labelCls}>Link da página da oferta (landing)</label>
          <input id="f-landing" {...FIELDS.addOffer.landing_url} value={landingUrl} onChange={(e) => setLandingUrl(e.target.value)} className={inputCls} placeholder="https://…" />
        </div>
        <div>
          <label htmlFor="f-vsl" className={labelCls}>Link direto da VSL (se houver página de VSL própria)</label>
          <input id="f-vsl" {...FIELDS.addOffer.vsl_url} value={vslUrl} onChange={(e) => setVslUrl(e.target.value)} className={inputCls} placeholder="Ex.: funil quiz → página da VSL" />
        </div>
        <div>
          <label htmlFor="f-country" className={labelCls}>País de veiculação (onde o anúncio roda)</label>
          <input id="f-country" {...FIELDS.addOffer.country} value={country} onChange={(e) => setCountry(e.target.value)} className={inputCls} placeholder="BR, US, ES, IT… — o país confirmado na Biblioteca" />
        </div>
        <div>
          <label htmlFor="f-niche" className={labelCls}>Nicho</label>
          <input id="f-niche" {...FIELDS.addOffer.niche} value={niche} onChange={(e) => setNiche(e.target.value)} className={inputCls} placeholder="Qualquer nicho — ex.: Pets, Culinária, Idiomas…" />
        </div>
        <div>
          <label htmlFor="f-format" className={labelCls}>Formato</label>
          <select id="f-format" value={format} onChange={(e) => setFormat(e.target.value as Offer["format"])} className={inputCls}>
            {Object.entries(FORMAT_LABEL).map(([v, l]) => (
              <option key={v} value={v}>{l}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="f-status" className={labelCls}>Status</label>
          <select id="f-status" value={status} onChange={(e) => setStatus(e.target.value as Offer["status"])} className={inputCls}>
            <option value="validada">Validada (preço confirmado)</option>
            <option value="candidata">Candidata</option>
            <option value="fora_do_criterio">Fora do critério</option>
          </select>
        </div>
        <div>
          <label htmlFor="f-ads" className={labelCls}>Ads ativos (estimativa)</label>
          <input id="f-ads" {...FIELDS.addOffer.ads_active} type="number" value={adsActive} onChange={(e) => setAdsActive(e.target.value)} className={inputCls} />
        </div>
        <div>
          <label htmlFor="f-days" className={labelCls}>Dias rodando (descrição)</label>
          <input id="f-days" {...FIELDS.addOffer.days_label} value={daysLabel} onChange={(e) => setDaysLabel(e.target.value)} className={inputCls} placeholder="Ex.: iniciado em 05/12/2026 (~1 dia)" />
        </div>
        <div>
          <label htmlFor="f-price" className={labelCls}>Preço (como aparece)</label>
          <input id="f-price" {...FIELDS.addOffer.price_label} value={priceLabel} onChange={(e) => setPriceLabel(e.target.value)} className={inputCls} placeholder="Ex.: R$ 37 — vazio se não confirmado" />
        </div>
        <div>
          <label htmlFor="f-checkout" className={labelCls}>Checkout</label>
          <input id="f-checkout" {...FIELDS.addOffer.checkout} value={checkout} onChange={(e) => setCheckout(e.target.value)} className={inputCls} placeholder="Hotmart, Kiwify, Cakto…" />
        </div>
      </div>

      <details className="mt-3 rounded-lg border border-[var(--border)] p-3">
        <summary className="cursor-pointer text-sm font-bold text-[var(--text)]">Detalhes da análise (opcional)</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="f-headline" className={labelCls}>Headline</label>
            <input id="f-headline" {...FIELDS.addOffer.headline} value={headline} onChange={(e) => setHeadline(e.target.value)} className={inputCls} />
          </div>
          <div>
            <label htmlFor="f-guarantee" className={labelCls}>Garantia</label>
            <input id="f-guarantee" {...FIELDS.addOffer.guarantee_label} value={guaranteeLabel} onChange={(e) => setGuaranteeLabel(e.target.value)} className={inputCls} placeholder="Ex.: 7 dias" />
          </div>
          <div>
            <label htmlFor="f-access" className={labelCls}>Acesso imediato</label>
            <select id="f-access" value={immediate} onChange={(e) => setImmediate(e.target.value as Offer["immediate_access"])} className={inputCls}>
              <option value="nao_confirmado">Não confirmado</option>
              <option value="sim">Citado na página/anúncio</option>
            </select>
          </div>
          <div>
            <label htmlFor="f-white" className={labelCls}>White page (página original/fachada)</label>
            <input id="f-white" {...FIELDS.addOffer.white_page_url} value={whiteUrl} onChange={(e) => setWhiteUrl(e.target.value)} className={inputCls} placeholder="Só se pública e conferida em visita normal" />
          </div>
          <div>
            <label htmlFor="f-black" className={labelCls}>Black page (oferta real)</label>
            <input id="f-black" {...FIELDS.addOffer.black_page_url} value={blackUrl} onChange={(e) => setBlackUrl(e.target.value)} className={inputCls} placeholder="Só se pública e verificável — nunca contornando" />
          </div>
          <div>
            <label htmlFor="f-signal" className={labelCls}>Sinal de cloaking (white × black)</label>
            <select id="f-signal" value={signal} onChange={(e) => setSignal(e.target.value as Offer["cloaker_signal"])} className={inputCls}>
              <option value="sem_sinal">Sem sinal</option>
              <option value="suspeito">Suspeito (só pista)</option>
              <option value="forte">Forte (exige white + black públicas)</option>
              <option value="inconclusivo">Inconclusivo</option>
            </select>
          </div>
          <div className="flex items-end gap-5 pb-1">
            <label className="flex min-h-9 items-center gap-2 text-sm text-[var(--text)]">
              <input type="checkbox" checked={hasVsl} onChange={(e) => setHasVsl(e.target.checked)} className="h-5 w-5" />
              Tem VSL
            </label>
            <label className="flex min-h-9 items-center gap-2 text-sm text-[var(--text)]">
              <input type="checkbox" checked={hasGuarantee} onChange={(e) => setHasGuarantee(e.target.checked)} className="h-5 w-5" />
              Garantia citada
            </label>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="f-evidence" className={labelCls}>Evidência da divergência (white × black)</label>
            <textarea id="f-evidence" {...FIELDS.addOffer.cloaker_evidence} value={evidence} onChange={(e) => setEvidence(e.target.value)} rows={2} className={inputCls} placeholder="O que a white mostra × o que a black mostra — e o que falta. Dois anúncios ou VSL + landing da mesma oferta não são cloaking por si só." />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="f-pain" className={labelCls}>Dor</label>
            <textarea id="f-pain" {...FIELDS.addOffer.pain} value={pain} onChange={(e) => setPain(e.target.value)} rows={2} className={inputCls} />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="f-conception" className={labelCls}>Concepção da oferta</label>
            <textarea id="f-conception" {...FIELDS.addOffer.conception} value={conception} onChange={(e) => setConception(e.target.value)} rows={2} className={inputCls} />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="f-strengths" className={labelCls}>Pontos fortes</label>
            <textarea id="f-strengths" {...FIELDS.addOffer.strengths} value={strengths} onChange={(e) => setStrengths(e.target.value)} rows={2} className={inputCls} />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="f-weaknesses" className={labelCls}>Pontos fracos / melhoria</label>
            <textarea id="f-weaknesses" {...FIELDS.addOffer.weaknesses} value={weaknesses} onChange={(e) => setWeaknesses(e.target.value)} rows={2} className={inputCls} />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="f-angles" className={labelCls}>Ângulos de modelagem</label>
            <textarea id="f-angles" {...FIELDS.addOffer.angles} value={angles} onChange={(e) => setAngles(e.target.value)} rows={2} className={inputCls} />
          </div>
        </div>
      </details>

      {error && <p className="mt-2 text-sm font-medium text-[var(--danger)]">{error}</p>}
      <div className="mt-3 flex gap-2">
        <button type="submit" disabled={add.isPending} className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-bold text-white disabled:opacity-60">
          {add.isPending ? "Salvando…" : "Salvar oferta"}
        </button>
        <button type="button" onClick={onDone} className="px-3 py-2 text-sm text-[var(--dim)]">
          Cancelar
        </button>
      </div>
    </form>
  );
}

/* ---------- Modelar — seleção internacional verificada ----------
 * Identidade própria (faixa "atlas" marinho + âmbar) e CURADORIA, não
 * lista automática: em 06/12/2026 cada oferta da seleção teve o link do
 * anúncio, o link do anunciante e a página abertos e a copy lida de
 * novo, ponto a ponto — preço, garantia, mecanismo, longevidade e
 * potencial de rodar FORA do país de origem (Latam, França, Espanha,
 * Itália e outros). Só entrou quem tem mecanismo traduzível, ticket
 * legível e prova de tração (volume de ads ou longevidade). Ficaram de
 * fora, de propósito: funis de quiz com preço oculto (não dá para
 * modelar ticket que não se vê), ofertas sem ads confirmados e sem
 * longevidade, e claims sensíveis de saúde sem página conferível.
 * Modelar é estudar a estrutura e criar a versão própria — nunca
 * copiar criativo, copy ou página do anunciante. */

type ModelTarget = "latam" | "fr" | "es" | "it" | "outros";

const MODEL_TARGET_LABEL: Record<ModelTarget, string> = {
  latam: "Latam",
  fr: "França",
  es: "Espanha",
  it: "Itália",
  outros: "Outros países",
};

type CuratedModel = {
  id: number;
  targets: ModelTarget[];
  /** Por que esta oferta entrou na seleção (1 linha). */
  verdict: string;
  /** O que foi conferido ponto a ponto na reverificação de 06/12/2026. */
  checked: string;
  /** Como adaptar para rodar nos países-alvo. */
  adapt: string;
  /** Erro/fraqueza da página original para corrigir na sua versão. */
  watch: string;
};

const CURATED_MODELS: CuratedModel[] = [
  {
    id: 130,
    targets: ["es", "fr", "it", "outros"],
    verdict: "Certificação europeia que atravessa fronteiras: a própria página cita certificado válido em +30 países, incluindo Espanha e França.",
    checked: "Página aberta e lida: 37€ (de 497€), +400 aulas, 30 certificados, garantia de 14 dias, Stripe/Klarna, depoimentos com valores. Biblioteca PT: ~41 resultados, anúncio desde 23/06/2026 (~166 dias).",
    adapt: "Manter a comparação “câmera a 5 cm × sala presencial” e trocar o enquadramento legal (em PT, CPD × DGERT) pela regra de cada país-alvo.",
    watch: "37€ é o teto do low ticket europeu: na sua versão, uma entrada menor na escada reduz o risco do primeiro teste.",
  },
  {
    id: 129,
    targets: ["latam", "it", "fr"],
    verdict: "Mapas visuais são o mecanismo mais traduzível que existe: uma folha por dúvida clínica, quase sem dependência de texto longo.",
    checked: "Página aberta e lida: +297 mapas em 12 áreas, US$ 8,90/US$ 12,90, bônus listados, garantia de 7 dias. Anúncio ativo desde 12/08/2026 (~116 dias) com ~1 criativo — teste enxuto e longevo, do jeito que a usuária roda.",
    adapt: "Traduzir os mapas primeiro (não a página inteira) e validar os termos clínicos com um profissional local antes de rodar.",
    watch: "É aposta de longevidade, não de escala (~1 anúncio). Checkout não identificado na página — na sua versão, checkout visível.",
  },
  {
    id: 1,
    targets: ["latam", "es", "fr", "it"],
    verdict: "IA é demanda global e a ferramenta é a mesma em qualquer país: guia de Claude com prompts prontos é localização pura.",
    checked: "Página aberta e lida: R$ 37 ou 7x de R$ 5,88, Lastlink, garantia de 7 dias, antes/depois de prompt em XML, 1.900 prompts e 50 automações. ~139 ads ativos na Biblioteca BR.",
    adapt: "Traduzir guia e prompts mantendo exemplos por profissão de cada país (documentos, e-mails, negócio, família).",
    watch: "A promessa “em uma noite” é ampla: na sua versão, prometa por caso de uso — um documento, uma rotina — para converter com menos objeção.",
  },
  {
    id: 128,
    targets: ["es", "fr", "it"],
    verdict: "A lição desta oferta é a localização de verdade: ela vende por ser PT-PT, não tradução — o mesmo desenho vence em ES, FR e IT.",
    checked: "Página aberta e lida: 482 fichas por ano/disciplina, 7,90€/14,90€ com 5 extras nomeados, garantia de 15 dias, Hotmart. ~31 resultados na Biblioteca PT, desde 10/11/2026.",
    adapt: "Reconstruir o conteúdo no currículo de cada país (não traduzir as fichas): modela-se a organização por ano + solucionário.",
    watch: "Depoimentos não verificados na conferência: na sua versão, prova social só com cliente real identificado.",
  },
  {
    id: 97,
    targets: ["latam", "es"],
    verdict: "Imprimíveis infantis são a categoria com mais prova cruzada da base: o mesmo modelo roda em BR, ES, PT e Latam ao mesmo tempo.",
    checked: "Página aberta e lida: R$ 10,00; Premium com +15.000 atividades, inglês e material adaptado (autismo/TDAH) e 6 bônus somando R$ 262,60. Anúncio desde 13/09/2026 (~84 dias), ~11 ads.",
    adapt: "Alinhar ao currículo local (a original ancora na BNCC) e manter a escada básico × premium com bônus nomeados e precificados.",
    watch: "Checkout não identificado na landing: na sua versão, checkout e garantia visíveis já no hero.",
  },
  {
    id: 94,
    targets: ["latam", "fr", "it"],
    verdict: "Prova nativa da Espanha: imprimíveis com GERADOR de jogos — o diferenciador que separa a oferta de um pack estático em qualquer idioma.",
    checked: "Página aberta e lida: 7,99€, Hotmart, garantia de 7 dias, 420 combinações + 5 geradores (bingo, memória, percursos, questionários, caça ao tesouro), “español de España” declarado.",
    adapt: "O gerador é o produto: modele a ferramenta e localize os conteúdos por currículo e nível (Infantil/Primaria e equivalentes).",
    watch: "Sem contagem de ads confirmada: entrou pela força da página e do mecanismo, não por escala — teste pequeno no país-alvo antes de escalar.",
  },
  {
    id: 81,
    targets: ["latam", "fr", "it"],
    verdict: "Dor feminina anti-inflamatória com mecanismo nomeado (CreaTuPlato): categoria quente em toda a Latam e no sul da Europa.",
    checked: "Página aberta e lida: € 9,99 (de € 19,99), sistema nomeado, menu de 2 semanas, história pessoal da autora e urgência de despedida da oferta.",
    adapt: "Localizar alimentos, medidas e exemplos do menu; manter o posicionamento anti-dieta (“não é outra dieta, é clareza”).",
    watch: "Sem garantia nem checkout visíveis — o maior vazamento da página; na sua versão, os dois no hero.",
  },
  {
    id: 112,
    targets: ["latam", "es", "fr", "it"],
    verdict: "Produto quase sem idioma: pack visual para Stories viaja para qualquer país com criadoras e lojistas no Instagram.",
    checked: "Página aberta e lida: R$ 5,99/R$ 14,99, garantia de 7 dias, acesso imediato. ~57 ads e anúncio desde 08/10/2026 (~59 dias). A página atual anuncia +15.000 figurinhas; o anúncio minerado dizia +30 mil — divergência registrada.",
    adapt: "Recriar as categorias no idioma e nas datas comerciais de cada país; o funil básico × premium vitalício se mantém.",
    watch: "Divergência de volume entre anúncio e página (30 mil × 15 mil): na sua versão, um número só, igual no criativo e na página.",
  },
  {
    id: 121,
    targets: ["fr", "it", "es", "latam"],
    verdict: "A maior longevidade da base: anúncio rodando há ~427 dias nos EUA. Cartões imprimíveis vendem em marketplaces no mundo inteiro.",
    checked: "Página aberta e lida: US$ 14, 8 aulas curtas, templates e gráficos de uso comercial, order bump de US$ 9, checkout com cartão/PayPal.",
    adapt: "Modelar para o mercado de printables de cada país (festas e papelaria locais), com a promessa de primeiro produto pronto.",
    watch: "Formato curso e garantia não vista: na sua versão, garantia explícita e stack visível antes do checkout.",
  },
  {
    id: 131,
    targets: ["es", "fr", "it"],
    verdict: "DIY de velas artesanais com bundle decomposto item a item: artesanato para vender é demanda forte em toda a Europa.",
    checked: "Página aberta e lida: 3 aulas + 9 guias precificados um a um, acesso de 1 ano, história dos fundadores. ~8 resultados na Biblioteca PT, desde 10/05/2026 (~210 dias).",
    adapt: "Localizar a lista de fornecedores e materiais de cada país — sem isso a aluna trava na prática, e a original resolve isso.",
    watch: "Preço diverge (12€ no topo × 8€ no fechamento) e certificado está “em breve”: na sua versão, preço único e nada prometido sem existir.",
  },
  {
    id: 5,
    targets: ["latam", "es"],
    verdict: "O maior volume validado do Brasil (285 ads): pack de áudios de ativação é conceito universal de disciplina matinal.",
    checked: "Página aberta e lida: +150 áudios, tutoriais iPhone/Android, 3 bônus, acesso imediato, R$ 14,90/R$ 27,90, Cakto. ~285 ads ativos na Biblioteca BR.",
    adapt: "Regravar os áudios com vozes locais por perfil (militar, empresário, atleta): o texto se traduz, a voz não.",
    watch: "Sem demonstração em vídeo e garantia sem prazo claro: na sua versão, amostra em player e garantia com prazo no hero.",
  },
];

/** Grupo-alvo de uma oferta pelo país de origem (para o filtro). */
function targetGroupOf(o: Offer): ModelTarget | null {
  switch (o.country.toUpperCase()) {
    case "ES":
      return "es";
    case "FR":
      return "fr";
    case "IT":
      return "it";
    case "MX":
    case "AR":
    case "CO":
    case "CL":
    case "PE":
    case "LATAM":
      return "latam";
    case "BR":
      return null;
    default:
      return "outros";
  }
}

function modelChecks(o: Offer): { label: string; ok: boolean }[] {
  const checks = [
    { label: "Anúncio", ok: Boolean(o.ad_url) },
    { label: "Anunciante", ok: Boolean(o.advertiser_url) },
    { label: "Página", ok: Boolean(o.landing_url) },
    { label: "Ads confirmados", ok: o.ads_active > 0 },
    { label: "Dias rodando", ok: Boolean(o.days_label) || o.days_running > 0 },
    { label: "Print verificado", ok: coverInfo(o).verified },
  ];
  if (o.has_vsl) checks.push({ label: "Link da VSL", ok: Boolean(o.vsl_url) });
  return checks;
}

function ModelExpanded({ o, c }: { o: Offer; c?: CuratedModel }) {
  const checks = modelChecks(o);
  const parts = modelParts(o);
  const ms = modelScore(o);
  const block = (label: string, text: string) => (
    <div className="rounded-lg bg-[var(--surface2)]/60 px-3 py-2.5">
      <p className="font-display text-[11px] font-extrabold uppercase tracking-wide text-[var(--dim)]">{label}</p>
      <p className="mt-1 text-[13px] leading-relaxed text-[var(--text)]">
        {text.trim() ? text : "Não registrado — a rodada de completar ofertas busca isso na página da oferta."}
      </p>
    </div>
  );
  const linkCls =
    "inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-[13px] font-semibold text-[var(--text)]";
  return (
    <div className="border-t border-[var(--border)] bg-[var(--surface)] px-3.5 py-3">
      <p className="font-display text-[11px] font-extrabold uppercase tracking-wide text-[var(--dim)]">
        Verificação ponto a ponto · conferido em {fmtDate(o.observed_at)}
      </p>
      <div className="mt-1.5 flex flex-wrap gap-1.5" role="list" aria-label="Checklist de verificação da oferta">
        {checks.map((ch) => (
          <span
            key={ch.label}
            role="listitem"
            className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-extrabold ${
              ch.ok ? "bg-[var(--accent-soft)] text-[var(--accent-strong)]" : "bg-[var(--warn-soft)] text-[var(--warn)]"
            }`}
          >
            {ch.ok ? <Check size={11} aria-hidden /> : <X size={11} aria-hidden />} {ch.label}
          </span>
        ))}
      </div>
      {c && <p className="mt-2 text-[13px] leading-relaxed text-[var(--text)]">{c.checked}</p>}

      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {block("Concepção da oferta", o.conception)}
        {block("Ângulos diferentes para a sua versão", o.angles)}
        {block("Pontos fortes da estrutura", o.strengths)}
        {block("Dor que a oferta ataca", o.pain)}
      </div>
      {c && (
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <div className="rounded-lg bg-[#fffbeb] px-3 py-2.5 ring-1 ring-[#f59e0b]/40">
            <p className="font-display text-[11px] font-extrabold uppercase tracking-wide text-[#92400e]">Como rodar fora</p>
            <p className="mt-1 text-[13px] leading-relaxed text-[var(--text)]">{c.adapt}</p>
          </div>
          <div className="rounded-lg bg-[var(--danger-soft)]/60 px-3 py-2.5 ring-1 ring-[var(--danger)]/25">
            <p className="font-display text-[11px] font-extrabold uppercase tracking-wide text-[var(--danger)]">Corrigir na sua versão</p>
            <p className="mt-1 text-[13px] leading-relaxed text-[var(--text)]">{c.watch}</p>
          </div>
        </div>
      )}
      {!c && block("Erros e pontos fracos da página (melhorar na sua)", o.weaknesses)}

      <details className="mt-3">
        <summary className="cursor-pointer text-[13px] font-bold text-[var(--dim)]">
          Conta do potencial de modelagem — {ms}/100
        </summary>
        <ul className="mt-2 space-y-1.5">
          {parts.map((p) => (
            <li key={p.label}>
              <span className="flex items-center justify-between gap-2 text-xs text-[var(--dim)]">
                <span>{p.label}</span>
                <span className="font-mono2 shrink-0 font-bold text-[var(--text)]">{p.value}/{p.max}</span>
              </span>
              <span className="mt-0.5 block h-1 overflow-hidden rounded-full bg-[var(--surface2)]">
                <span className="block h-full rounded-full bg-[var(--accent)]" style={{ width: `${p.max > 0 ? (p.value / p.max) * 100 : 0}%` }} />
              </span>
              <span className="mt-0.5 block text-[11px] text-[var(--dim)]">{p.note}</span>
            </li>
          ))}
        </ul>
      </details>

      <div className="mt-3 flex flex-wrap gap-2">
        {o.ad_url && (
          <a className={linkCls} href={o.ad_url} target="_blank" rel="noreferrer">Anúncio <ExternalLink size={12} aria-hidden /></a>
        )}
        {o.advertiser_url && (
          <a className={linkCls} href={o.advertiser_url} target="_blank" rel="noreferrer">Anunciante <ExternalLink size={12} aria-hidden /></a>
        )}
        {o.landing_url && (
          <a className={linkCls} href={o.landing_url} target="_blank" rel="noreferrer">Página da oferta <ExternalLink size={12} aria-hidden /></a>
        )}
        {o.vsl_url && (
          <a className={linkCls} href={o.vsl_url} target="_blank" rel="noreferrer">VSL <ExternalLink size={12} aria-hidden /></a>
        )}
      </div>
    </div>
  );
}

function ModelarView({ offers, onOpen }: ViewProps) {
  const [target, setTarget] = useState<"todas" | ModelTarget>("todas");
  const [mode, setMode] = useState<"selecao" | "todas">("selecao");
  const [sort, setSort] = useState<"potencial" | "longevidade" | "poucos">("potencial");
  const [expandedId, setExpandedId] = useState<number | null>(null);

  const byId = useMemo(() => new Map(offers.map((o) => [o.id, o])), [offers]);
  const curatedById = useMemo(() => new Map(CURATED_MODELS.map((c) => [c.id, c])), []);
  const curated = useMemo(
    () =>
      CURATED_MODELS.map((c) => ({ c, o: byId.get(c.id) })).filter(
        (x): x is { c: CuratedModel; o: Offer } => Boolean(x.o),
      ),
    [byId],
  );

  const matchesTarget = (o: Offer, c?: CuratedModel) =>
    target === "todas" || targetGroupOf(o) === target || Boolean(c?.targets.includes(target));

  const sortList = <T extends { o: Offer }>(list: T[]): T[] => {
    const arr = [...list];
    if (sort === "longevidade") return arr.sort((a, b) => b.o.days_running - a.o.days_running);
    if (sort === "poucos")
      return arr.sort(
        (a, b) =>
          (a.o.ads_active > 0 ? a.o.ads_active : Number.POSITIVE_INFINITY) -
          (b.o.ads_active > 0 ? b.o.ads_active : Number.POSITIVE_INFINITY),
      );
    return arr.sort((a, b) => modelScore(b.o) - modelScore(a.o));
  };

  const curatedComplete = curated.filter(({ o }) => isCompleteOffer(o)).length;
  const shownCurated = sortList(curated.filter(({ c, o }) => matchesTarget(o, c)));
  const shownAll = sortList(
    offers.filter((o) => matchesTarget(o, curatedById.get(o.id))).map((o) => ({ o, c: curatedById.get(o.id) })),
  );
  const shown = mode === "selecao" ? shownCurated : shownAll;

  const targetChips: { id: "todas" | ModelTarget; label: string }[] = [
    { id: "todas", label: "Todos os alvos" },
    { id: "latam", label: "Latam" },
    { id: "fr", label: "França" },
    { id: "es", label: "Espanha" },
    { id: "it", label: "Itália" },
    { id: "outros", label: "Outros países" },
  ];
  const chipCls = (active: boolean) =>
    `rounded-full px-3 py-1.5 text-[13px] font-bold ring-1 transition-colors ${
      active
        ? "bg-[#f59e0b] text-[#1c1005] ring-[#f59e0b]"
        : "bg-[var(--surface)] text-[var(--dim)] ring-[var(--border)] hover:text-[var(--text)]"
    }`;
  const daysShort = (o: Offer) =>
    o.days_running >= 1 ? `${Math.floor(o.days_running)} dias rodando` : "anúncio recente";

  return (
    <div>
      {/* Faixa de identidade da aba — atlas de modelagem internacional */}
      <section className="modelar-band relative overflow-hidden rounded-[20px] p-5 text-white shadow-[0_12px_30px_rgba(12,26,51,0.35)] sm:p-6" aria-label="Seleção de ofertas para modelar em outros países">
        <span className="pointer-events-none absolute -right-8 -top-14 h-44 w-44 rounded-full bg-white/[0.06]" aria-hidden />
        <p className="relative flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#f59e0b] px-3 py-1 text-[11px] font-extrabold tracking-wide text-[#1c1005]">
            <Target size={12} aria-hidden /> SELEÇÃO VERIFICADA PONTO A PONTO
          </span>
          <span className="text-[12px] font-semibold text-[#c9d8f5]">anúncio, anunciante, página e copy conferidos em 06/12/2026</span>
        </p>
        <h1 className="font-display relative mt-3 max-w-2xl text-[26px] font-extrabold leading-tight sm:text-[30px]">
          Ofertas para modelar — e rodar fora do Brasil
        </h1>
        <p className="relative mt-1.5 max-w-2xl text-sm leading-relaxed text-[#c9d8f5]">
          Só as melhores da base, escolhidas uma a uma para modelagem internacional: mecanismo traduzível,
          ticket legível e prova de tração. Toque numa oferta para abrir a verificação e o briefing.
        </p>
        <p className="relative mt-4 flex flex-wrap gap-2 text-[12px] font-bold">
          <span className="rounded-full bg-white/12 px-3 py-1.5 ring-1 ring-white/20">{curated.length} selecionadas</span>
          <span className="rounded-full bg-white/12 px-3 py-1.5 ring-1 ring-white/20">{curatedComplete} com ficha completa · pendências nomeadas em cada card</span>
          <span className="rounded-full bg-white/12 px-3 py-1.5 ring-1 ring-white/20">Alvos: Latam · França · Espanha · Itália · outros</span>
          <span className="rounded-full bg-white/12 px-3 py-1.5 ring-1 ring-white/20">Feita para poucos criativos e pouca verba</span>
        </p>
      </section>

      {/* Controles: país-alvo, modo e ordenação */}
      <div className="mt-4 flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar por país-alvo da modelagem">
        {targetChips.map((chip) => (
          <button
            key={chip.id}
            type="button"
            onClick={() => setTarget(chip.id)}
            aria-pressed={target === chip.id}
            className={chipCls(target === chip.id)}
          >
            {chip.label}
          </button>
        ))}
        <span className="flex-1" />
        <span className="flex overflow-hidden rounded-full ring-1 ring-[var(--border)]" role="group" aria-label="Modo da lista">
          <button
            type="button"
            onClick={() => setMode("selecao")}
            aria-pressed={mode === "selecao"}
            className={`px-3 py-1.5 text-[13px] font-bold ${mode === "selecao" ? "bg-[var(--text)] text-[var(--bg)]" : "bg-[var(--surface)] text-[var(--dim)]"}`}
          >
            Seleção verificada
          </button>
          <button
            type="button"
            onClick={() => setMode("todas")}
            aria-pressed={mode === "todas"}
            className={`px-3 py-1.5 text-[13px] font-bold ${mode === "todas" ? "bg-[var(--text)] text-[var(--bg)]" : "bg-[var(--surface)] text-[var(--dim)]"}`}
          >
            Todas as candidatas
          </button>
        </span>
        <label className="sr-only" htmlFor="modelar-sort">Ordenar ofertas para modelar</label>
        <select
          id="modelar-sort"
          value={sort}
          onChange={(e) => setSort(e.target.value as typeof sort)}
          className="rounded-full bg-[var(--surface)] px-3 py-1.5 text-[13px] font-bold text-[var(--text)] ring-1 ring-[var(--border)]"
        >
          <option value="potencial">Maior potencial</option>
          <option value="longevidade">Mais tempo rodando</option>
          <option value="poucos">Menos ads ativos</option>
        </select>
      </div>

      <p className="mt-2.5 text-[13px] text-[var(--dim)]" role="status">
        {shown.length} oferta(s) {mode === "selecao" ? "na seleção" : "candidata(s)"}
        {target !== "todas" ? ` para ${MODEL_TARGET_LABEL[target]}` : ""} · toque em “Verificação e briefing” para abrir os detalhes
      </p>

      {shown.length === 0 ? (
        <p className="mt-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-6 text-center text-sm text-[var(--dim)]">
          Nenhuma oferta da {mode === "selecao" ? "seleção" : "base"} para este país-alvo por enquanto. A seleção só
          cresce com oferta verificada ponto a ponto — nada entra por chute.
        </p>
      ) : (
        <div className="mt-3 grid items-start gap-2.5 xl:grid-cols-2">
          {shown.map(({ o, c }) => {
            const ms = modelScore(o);
            const tier = modelTier(ms);
            const comp = offerCompleteness(o);
            const expanded = expandedId === o.id;
            const targets = c?.targets ?? (targetGroupOf(o) ? [targetGroupOf(o) as ModelTarget] : []);
            return (
              <article
                key={o.id}
                className={`cv-card overflow-hidden rounded-2xl border bg-[var(--surface)] shadow-sm transition-colors ${
                  expanded ? "border-[#f59e0b]" : "border-[var(--border)]"
                }`}
              >
                <div className="flex">
                  <button
                    type="button"
                    onClick={() => onOpen(o)}
                    className="group relative w-[128px] shrink-0 self-stretch sm:w-[168px]"
                    aria-label={`Abrir ficha completa de ${o.name}`}
                  >
                    <CoverArt offer={o} height="h-full min-h-[132px]" />
                  </button>
                  <div className="min-w-0 flex-1 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-display line-clamp-2 text-[15px] font-bold leading-snug text-[var(--text)]">{o.name}</h3>
                      <span className="shrink-0 text-right">
                        <span className={`kpi-number text-lg leading-none ${scoreTone(ms)}`}>{ms}</span>
                        <span className="block text-[10px] font-bold text-[var(--dim)]">potencial</span>
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-[var(--dim)]">
                      {o.advertiser} · origem {countryNameOf(o.country)} · {o.niche || FORMAT_SHORT[o.format]}
                    </p>
                    <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[13px]">
                      <span className="font-extrabold text-[var(--teal)]">{o.price_label ?? "preço não visível"}</span>
                      <span className="font-semibold text-[var(--text)]">{adsBadge(o)}</span>
                      <span className="text-[var(--dim)]">{daysShort(o)}</span>
                    </p>
                    {targets.length > 0 && (
                      <p className="mt-1.5 flex flex-wrap items-center gap-1">
                        <span className="text-[11px] font-extrabold uppercase tracking-wide text-[var(--dim)]">Rodar em</span>
                        {targets.map((t) => (
                          <span key={t} className="modelar-chip-target rounded-full px-2 py-0.5 text-[11px] font-extrabold">
                            {MODEL_TARGET_LABEL[t]}
                          </span>
                        ))}
                        <span className={`ml-1 rounded-full px-2 py-0.5 text-[11px] font-extrabold ${tier.cls}`}>{tier.label}</span>
                      </p>
                    )}
                    {c && <p className="mt-1.5 line-clamp-2 text-[13px] leading-snug text-[var(--text)]">{c.verdict}</p>}
                    <p className="mt-1.5">
                      {comp.complete ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-extrabold text-[var(--accent-strong)]">
                          <CheckCircle2 size={11} aria-hidden /> FICHA COMPLETA
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--warn-soft)] px-2 py-0.5 text-[11px] font-extrabold text-[var(--warn)]">
                          <ShieldAlert size={11} aria-hidden /> Pendente: falta {comp.missing.join(" · ")}
                        </span>
                      )}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setExpandedId(expanded ? null : o.id)}
                        aria-expanded={expanded}
                        aria-label={`${expanded ? "Fechar" : "Abrir"} verificação e briefing de ${o.name}`}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-[#0c1a33] px-3 py-1.5 text-[13px] font-extrabold text-white"
                      >
                        Verificação e briefing
                        <ChevronDown size={14} aria-hidden className={expanded ? "rotate-180 transition-transform" : "transition-transform"} />
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpen(o)}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 py-1.5 text-[13px] font-bold text-[var(--text)]"
                        aria-label={`Abrir ficha completa de ${o.name}`}
                      >
                        <Eye size={14} aria-hidden /> Ficha
                      </button>
                    </div>
                  </div>
                </div>
                {expanded && <ModelExpanded o={o} c={c} />}
              </article>
            );
          })}
        </div>
      )}

      <details className="mt-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
        <summary className="cursor-pointer px-3.5 py-3 font-display text-sm font-extrabold text-[var(--text)]">
          Como esta seleção foi feita — critérios e quem ficou de fora
        </summary>
        <div className="space-y-2 px-3.5 pb-3.5 text-[13px] leading-relaxed text-[var(--dim)]">
          <p>
            <strong className="text-[var(--text)]">Entrou quem tem:</strong> página pública aberta e copy lida na
            reverificação de 06/12/2026 · mecanismo nomeado e traduzível (mapas visuais, pack numerado, fichas por
            ano, guia de ferramenta global, bundle decomposto) · ticket low visível na página · prova de tração
            (volume de ads ativos ou anúncio rodando há meses) · caminho claro de localização para Latam, França,
            Espanha, Itália ou outro mercado.
          </p>
          <p>
            <strong className="text-[var(--text)]">Ficou de fora:</strong> funis de quiz com preço oculto (sem
            ticket visível, não dá para modelar com pouca verba), ofertas sem ads confirmados e sem longevidade
            (a maioria dos imprimíveis Latam da base — são prova de demanda local, não seleção ainda), claims
            sensíveis de saúde sem página conferível e ofertas fora do critério do app. Quando uma rodada
            verificar uma dessas ponto a ponto, ela pode entrar na seleção.
          </p>
          <p>
            <strong className="text-[var(--text)]">França e Itália:</strong> a base ainda não tem oferta com origem
            FR/IT verificada — por isso elas aparecem como países-ALVO das selecionadas (ofertas cujo mecanismo e
            mercado atravessam a fronteira), nunca como origem inventada. Modelar é estudar a estrutura e criar a
            sua versão com ângulo e concepção próprios: não copiar criativo, copy ou página, e potencial não é
            promessa de venda nem de ROAS.
          </p>
        </div>
      </details>
    </div>
  );
}

/* ---------- Biblioteca / Buscar (padrão da referência 1) ---------- */


const PAGE_SIZE = 12;

function BibliotecaView({
  offers,
  onOpen,
  onToggleSave,
  formOpen,
  setFormOpen,
  preset,
}: ViewProps & {
  formOpen: boolean;
  setFormOpen: (v: boolean) => void;
  preset: TagFilter | null;
}) {
  const [q, setQ] = useState("");
  const [model, setModel] = useState<string>("todos");
  const [formatChip, setFormatChip] = useState<string>("todos");
  const [statusChip, setStatusChip] = useState<string>("todas");
  const [coverFilter, setCoverFilter] = useState<string>("todos");
  const [country, setCountry] = useState("todos");
  const [niche, setNiche] = useState("todos");
  const [signal, setSignal] = useState("todos");
  const [minAds, setMinAds] = useState("");
  const [sort, setSort] = useState("ads");
  const [page, setPage] = useState(1);

  useEffect(() => {
    if (!preset) return;
    if (preset.kind === "niche") setNiche(preset.value);
    if (preset.kind === "country") setCountry(preset.value);
    if (preset.kind === "format") setFormatChip(preset.value);
    setPage(1);
  }, [preset]);

  const countries = useMemo(() => [...new Set(offers.map((o) => o.country))].sort(), [offers]);
  const niches = useMemo(() => [...new Set(offers.map((o) => o.niche).filter(Boolean))].sort(), [offers]);

  // Modelos de oferta: agrupam os formatos em modelos de funil nomeados,
  // para separar a base por estratégia (não só por formato técnico).
  const models: { id: string; label: string; desc: string; Icon: typeof Clapperboard; test: (o: Offer) => boolean }[] = [
    { id: "vsl", label: "VSL", desc: "com vídeo de vendas", Icon: Clapperboard, test: (o) => Boolean(o.has_vsl) },
    { id: "pagina_vendas", label: "Página de vendas", desc: "landing + VSL completa", Icon: FileText, test: (o) => o.format === "landing_vsl" },
    { id: "landing", label: "Landing page", desc: "página direta, sem VSL", Icon: LayoutTemplate, test: (o) => o.format === "landing" },
    { id: "quiz", label: "Quiz", desc: "funil de perguntas", Icon: ListChecks, test: (o) => o.format === "quiz" || o.format === "quiz_vsl" },
    { id: "low_ticket", label: "Low ticket", desc: "preço confirmado até R$ 97", Icon: Tags, test: (o) => o.status === "validada" && (o.price_brl ?? 9999) <= 97 },
    { id: "whatsapp_loja", label: "WhatsApp / Loja", desc: "destino direto ou catálogo", Icon: MessageCircle, test: (o) => o.format === "whatsapp" || o.format === "loja" || o.format === "cursos" },
  ];
  const activeModel = models.find((m) => m.id === model);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const min = minAds ? Number.parseInt(minAds, 10) : null;
    const list = offers.filter((o) => {
      if (needle && !`${o.name} ${o.advertiser} ${o.headline} ${o.niche}`.toLowerCase().includes(needle)) return false;
      if (activeModel && !activeModel.test(o)) return false;
      if (formatChip !== "todos" && o.format !== formatChip) return false;
      if (statusChip === "validadas" && o.status !== "validada") return false;
      if (statusChip === "escalando" && !isEscalando(o)) return false;
      if (statusChip === "low_ticket" && !(o.status === "validada" && (o.price_brl ?? 9999) <= 97)) return false;
      if (coverFilter === "com_print" && !coverInfo(o).verified) return false;
      if (coverFilter === "sem_print" && coverInfo(o).verified) return false;
      if (country !== "todos" && o.country !== country) return false;
      if (niche !== "todos" && o.niche !== niche) return false;
      if (signal !== "todos" && o.cloaker_signal !== signal) return false;
      if (min != null && o.ads_active < min) return false;
      return true;
    });
    switch (sort) {
      case "score":
        return list.sort((a, b) => b.score - a.score);
      case "preco":
        return list.sort((a, b) => (a.price_brl ?? Number.POSITIVE_INFINITY) - (b.price_brl ?? Number.POSITIVE_INFINITY));
      case "recente":
        return list.sort((a, b) => b.observed_at.localeCompare(a.observed_at));
      default:
        return list.sort((a, b) => b.ads_active - a.ads_active);
    }
  }, [offers, q, activeModel, formatChip, statusChip, coverFilter, country, niche, signal, minAds, sort]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const pageItems = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const activeFilters: { label: string; clear: () => void }[] = [];
  if (q.trim()) activeFilters.push({ label: `Busca: “${q.trim()}”`, clear: () => setQ("") });
  if (activeModel) activeFilters.push({ label: `Modelo: ${activeModel.label}`, clear: () => setModel("todos") });
  if (formatChip !== "todos")
    activeFilters.push({ label: `Formato: ${FORMAT_SHORT[formatChip as Offer["format"]] ?? formatChip}`, clear: () => setFormatChip("todos") });
  if (statusChip !== "todas")
    activeFilters.push({
      label: statusChip === "validadas" ? "Status: Validadas" : statusChip === "escalando" ? "Status: Escalando" : "Tipo: Low ticket",
      clear: () => setStatusChip("todas"),
    });
  if (coverFilter !== "todos")
    activeFilters.push({
      label: coverFilter === "com_print" ? "Print: com prova visual" : "Print: pendente de moderação",
      clear: () => setCoverFilter("todos"),
    });
  if (country !== "todos") activeFilters.push({ label: `País: ${country}`, clear: () => setCountry("todos") });
  if (niche !== "todos") activeFilters.push({ label: `Nicho: ${niche}`, clear: () => setNiche("todos") });
  if (signal !== "todos")
    activeFilters.push({ label: `Cloaker: ${SIGNAL_META[signal as Offer["cloaker_signal"]].short}`, clear: () => setSignal("todos") });
  if (minAds) activeFilters.push({ label: `Mín. ${minAds} ads`, clear: () => setMinAds("") });

  function clearAll() {
    setQ("");
    setModel("todos");
    setFormatChip("todos");
    setStatusChip("todas");
    setCoverFilter("todos");
    setCountry("todos");
    setNiche("todos");
    setSignal("todos");
    setMinAds("");
    setPage(1);
  }

  const chipCls = (active: boolean) =>
    `rounded-full px-3 py-1.5 text-[13px] font-bold transition-colors ${
      active
        ? "bg-[var(--text)] text-[var(--bg)]"
        : "bg-[var(--surface)] text-[var(--dim)] ring-1 ring-[var(--border)] hover:text-[var(--text)]"
    }`;
  const selCls = "rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2 text-sm text-[var(--text)]";

  const formatChips: { id: string; label: string }[] = [
    { id: "todos", label: "Todos" },
    { id: "landing", label: "Landing" },
    { id: "landing_vsl", label: "Landing + VSL" },
    { id: "vsl", label: "VSL" },
    { id: "quiz", label: "Quiz" },
    { id: "quiz_vsl", label: "Quiz + VSL" },
    { id: "whatsapp", label: "WhatsApp" },
    { id: "loja", label: "Loja" },
  ];

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[22px] font-extrabold leading-tight text-[var(--text)]">Biblioteca de ofertas</h1>
          <p className="mt-0.5 text-sm text-[var(--dim)]">Busque, filtre e toque num card para abrir a ficha.</p>
        </div>
        <button
          type="button"
          onClick={() => setFormOpen(!formOpen)}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-bold text-white"
          aria-expanded={formOpen}
        >
          <Plus size={16} aria-hidden /> Nova oferta
        </button>
      </div>

      {formOpen && <AddOfferForm onDone={() => setFormOpen(false)} />}

      {/* Busca */}
      <div className="relative">
        <Search size={17} aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
        <input
          aria-label="Buscar por nome, nicho, anunciante ou headline"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setPage(1);
          }}
          placeholder="Buscar por nome, nicho, anunciante…"
          className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] py-3 pl-10 pr-3 text-sm text-[var(--text)] shadow-sm"
        />
      </div>

      {/* Modelos de oferta — seções por estratégia de funil, com contagem real da base */}
      <h2 className="font-display mt-4 text-sm font-extrabold text-[var(--text)]">Modelos de oferta</h2>
      <p className="text-xs text-[var(--dim)]">Toque num modelo para ver só as ofertas daquele tipo de funil.</p>
      <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6" role="group" aria-label="Filtrar por modelo de oferta">
        {models.map((m) => {
          const count = offers.filter(m.test).length;
          const selected = model === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                setModel(selected ? "todos" : m.id);
                setPage(1);
              }}
              aria-pressed={selected}
              className={`rounded-xl border p-3 text-left transition-colors ${
                selected
                  ? "border-[var(--accent)] bg-[var(--accent-soft)]"
                  : "border-[var(--border)] bg-[var(--surface)] hover:border-[var(--dim)]"
              }`}
            >
              <span className="flex items-center gap-2">
                <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${selected ? "bg-[var(--accent)] text-white" : "bg-[var(--surface2)] text-[var(--accent)]"}`}>
                  <m.Icon size={16} aria-hidden />
                </span>
                <span className="font-display block text-[13px] font-extrabold leading-tight text-[var(--text)]">{m.label}</span>
              </span>
              <span className="mt-1 block text-[11px] leading-tight text-[var(--dim)]">{m.desc}</span>
              <span className="kpi-number mt-1.5 block text-lg leading-none text-[var(--accent)]">
                {count}
                <span className="ml-1 text-[11px] font-semibold text-[var(--dim)]">ofertas</span>
              </span>
            </button>
          );
        })}
      </div>

      {/* Chips rápidos */}
      <div className="mt-3 flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtro rápido por formato">
        <span className="mr-1 text-xs font-bold uppercase tracking-wide text-[var(--dim)]">Formato</span>
        {formatChips.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => {
              setFormatChip(c.id);
              setPage(1);
            }}
            className={chipCls(formatChip === c.id)}
            aria-pressed={formatChip === c.id}
          >
            {c.label}
          </button>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtro rápido por status">
        <span className="mr-1 text-xs font-bold uppercase tracking-wide text-[var(--dim)]">Status</span>
        {[
          { id: "todas", label: "Todas" },
          { id: "validadas", label: "Validadas" },
          { id: "escalando", label: "Escalando" },
          { id: "low_ticket", label: "Low ticket ≤ R$ 97" },
        ].map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => {
              setStatusChip(c.id);
              setPage(1);
            }}
            className={chipCls(statusChip === c.id)}
            aria-pressed={statusChip === c.id}
          >
            {c.label}
          </button>
        ))}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtro por prova visual (moderação)">
        <span className="mr-1 text-xs font-bold uppercase tracking-wide text-[var(--dim)]">Print</span>
        {[
          { id: "todos", label: "Todos" },
          { id: "com_print", label: "Com prova visual" },
          { id: "sem_print", label: "Sem print — pendentes" },
        ].map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => {
              setCoverFilter(c.id);
              setPage(1);
            }}
            className={chipCls(coverFilter === c.id)}
            aria-pressed={coverFilter === c.id}
          >
            {c.label}
          </button>
        ))}
        <span className="text-xs text-[var(--dim)]">
          {offers.filter((o) => coverInfo(o).verified).length} de {offers.length} com prova visual registrada — regra para Brasil, outros países e black com cloaker.
        </span>
      </div>

      {/* Filtros avançados — recolhidos para não poluir a vista */}
      <details className="mt-3">
        <summary className="cursor-pointer text-[13px] font-bold text-[var(--dim)]">
          Mais filtros: país, nicho, cloaker, volume e ordem
        </summary>
        <div className="mt-2 flex flex-wrap gap-2">
          <label className="sr-only" htmlFor="flt-country">País</label>
          <select id="flt-country" value={country} onChange={(e) => { setCountry(e.target.value); setPage(1); }} className={selCls}>
            <option value="todos">País: todos</option>
            {countries.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <label className="sr-only" htmlFor="flt-niche">Nicho</label>
          <select id="flt-niche" value={niche} onChange={(e) => { setNiche(e.target.value); setPage(1); }} className={selCls}>
            <option value="todos">Nicho: todos</option>
            {niches.map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
          <label className="sr-only" htmlFor="flt-signal">Sinal de cloaker</label>
          <select id="flt-signal" value={signal} onChange={(e) => { setSignal(e.target.value); setPage(1); }} className={selCls}>
            <option value="todos">Cloaker: todos</option>
            <option value="sem_sinal">Sem sinal</option>
            <option value="suspeito">Suspeito</option>
            <option value="forte">Sinal forte</option>
            <option value="inconclusivo">Inconclusivo</option>
          </select>
          <label className="sr-only" htmlFor="flt-minads">Mínimo de ads</label>
          <select id="flt-minads" value={minAds} onChange={(e) => { setMinAds(e.target.value); setPage(1); }} className={selCls}>
            <option value="">Ads: qualquer</option>
            <option value="50">50+ ads</option>
            <option value="100">100+ ads</option>
            <option value="150">150+ ads</option>
            <option value="300">300+ ads</option>
          </select>
          <label className="sr-only" htmlFor="flt-sort">Ordenar por</label>
          <select id="flt-sort" value={sort} onChange={(e) => setSort(e.target.value)} className={selCls}>
            <option value="ads">Ordenar: mais ads</option>
            <option value="score">Ordenar: maior score</option>
            <option value="preco">Ordenar: menor preço</option>
            <option value="recente">Ordenar: mais recentes</option>
          </select>
        </div>
      </details>

      {/* Filtros ativos */}
      {activeFilters.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-bold text-[var(--dim)]">Filtros ativos:</span>
          {activeFilters.map((f) => (
            <button
              key={f.label}
              type="button"
              onClick={() => {
                f.clear();
                setPage(1);
              }}
              className="inline-flex items-center gap-1 rounded-full bg-[var(--surface2)] px-2.5 py-1 text-xs font-semibold text-[var(--text)]"
              aria-label={`Remover filtro ${f.label}`}
            >
              {f.label} <X size={13} aria-hidden />
            </button>
          ))}
          <button type="button" onClick={clearAll} className="text-xs font-bold text-[var(--accent)] underline">
            Limpar tudo
          </button>
        </div>
      )}

      <p className="mb-2.5 mt-3 text-sm text-[var(--dim)]">
        <span className="font-mono2 font-bold text-[var(--text)]">{filtered.length}</span> ofertas · Página {safePage} de {pageCount}
      </p>

      {pageItems.length > 0 ? (
        <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
          {pageItems.map((o) => (
            <LibraryCardMemo key={o.id} offer={o} onOpen={onOpen} onToggleSave={onToggleSave} />
          ))}
        </div>
      ) : (
        <p className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 text-sm text-[var(--dim)]">
          Nada passou nesses filtros. Toque em “Limpar tudo” ou cadastre a oferta em “Nova oferta”.
        </p>
      )}

      {pageCount > 1 && (
        <nav className="mt-5 flex items-center justify-center gap-2" aria-label="Paginação da biblioteca">
          <button
            type="button"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={safePage <= 1}
            className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-bold text-[var(--text)] disabled:opacity-40"
          >
            Anterior
          </button>
          {Array.from({ length: pageCount }, (_, i) => i + 1).map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setPage(n)}
              aria-current={n === safePage ? "page" : undefined}
              className={`h-9 w-9 rounded-lg text-sm font-bold ${
                n === safePage ? "bg-[var(--text)] text-[var(--bg)]" : "border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
              }`}
            >
              {n}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setPage((p) => Math.min(pageCount, p + 1))}
            disabled={safePage >= pageCount}
            className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-bold text-[var(--text)] disabled:opacity-40"
          >
            Próxima
          </button>
        </nav>
      )}
    </div>
  );
}

/* ---------- Criativos (padrão da referência 3, grade escura) ---------- */

/** Capa do card de Criativos: mostra o print da página pública quando
 * ele existe E carrega; se a imagem remota falhar, cai para o marcador
 * de ícone — e o selo "PRINT DA PÁGINA" some junto, para nunca rotular
 * como print um espaço sem imagem. */
function CreativeCover({ offer }: { offer: Offer }) {
  const src = coverInfo(offer).src;
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [src]);
  if (src && !failed) {
    return (
      <>
        <img
          src={src}
          alt={`Print da página pública da oferta ${offer.name}`}
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
          className="absolute inset-0 h-full w-full object-cover object-top transition-transform duration-500 ease-out group-hover:scale-[1.05]"
        />
        <span className="absolute left-2.5 top-2.5 rounded-md bg-black/75 px-1.5 py-0.5 text-[10px] font-extrabold tracking-wide text-emerald-300">
          PRINT DA PÁGINA
        </span>
      </>
    );
  }
  return (
    <span className="flex h-full items-center justify-center" aria-hidden>
      {offer.has_vsl ? (
        <Clapperboard size={28} className="text-neutral-600" />
      ) : (
        <ImageIcon size={28} className="text-neutral-600" />
      )}
    </span>
  );
}

function CriativosView({ offers, onOpen }: { offers: Offer[]; onOpen: (o: Offer) => void }) {
  const [q, setQ] = useState("");
  const [minAds, setMinAds] = useState("20");
  const [niche, setNiche] = useState("todos");
  const [scale, setScale] = useState("todas");
  const [media, setMedia] = useState("tudo");
  const niches = useMemo(() => [...new Set(offers.map((o) => o.niche).filter(Boolean))].sort(), [offers]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const min = minAds ? Number.parseInt(minAds, 10) : 0;
    return [...offers]
      .filter((o) => {
        if (o.ads_active < min) return false;
        if (needle && !`${o.name} ${o.advertiser} ${o.headline} ${o.niche}`.toLowerCase().includes(needle)) return false;
        if (niche !== "todos" && o.niche !== niche) return false;
        if (scale !== "todas" && scaleTier(o.ads_active) !== scale) return false;
        if (media === "video" && !o.has_vsl) return false;
        if (media === "imagem" && o.has_vsl) return false;
        return true;
      })
      .sort((a, b) => b.ads_active - a.ads_active);
  }, [offers, q, minAds, niche, scale, media]);

  const selCls = "rounded-full border border-white/15 bg-white/5 px-3 py-2 text-[13px] font-semibold text-neutral-200";
  const pillCls = (active: boolean) =>
    `rounded-full px-3 py-1.5 text-[13px] font-bold ${active ? "bg-white text-neutral-900" : "bg-white/10 text-neutral-300"}`;

  return (
    <div>
      <ViewHeader
        title="Criativos"
        sub="Volume de ads, força da escala e a copy de cada anúncio. Os criativos reais ficam na ficha da oferta, abaixo da Classificação — com download quando públicos e permitidos."
      />
      <section className="rounded-2xl bg-[#0b0e13] p-3.5 text-neutral-100 shadow-sm sm:p-4" aria-label="Grade de criativos">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-xl text-sm leading-relaxed text-neutral-300">
            <strong className="text-white">{fmtInt(filtered.length)} criativos</strong> de páginas com{" "}
            {minAds || "0"}+ anúncios ativos no snapshot — dos maiores volumes aos menores.
          </p>
          <div className="relative w-full sm:w-64">
            <Search size={15} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
            <input
              aria-label="Buscar na copy ou no título do criativo"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar na copy ou título…"
              className="w-full rounded-full border border-white/15 bg-white/5 py-2 pl-9 pr-3 text-sm text-white placeholder:text-neutral-500"
            />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <label className="sr-only" htmlFor="cr-minads">Mínimo de anúncios</label>
          <select id="cr-minads" value={minAds} onChange={(e) => setMinAds(e.target.value)} className={selCls}>
            <option value="0">Qualquer volume</option>
            <option value="20">20+ anúncios</option>
            <option value="50">50+ anúncios</option>
            <option value="100">100+ anúncios</option>
            <option value="300">300+ anúncios</option>
          </select>
          <label className="sr-only" htmlFor="cr-niche">Nicho</label>
          <select id="cr-niche" value={niche} onChange={(e) => setNiche(e.target.value)} className={selCls}>
            <option value="todos">Todos os nichos</option>
            {niches.map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
          <label className="sr-only" htmlFor="cr-scale">Escala</label>
          <select id="cr-scale" value={scale} onChange={(e) => setScale(e.target.value)} className={selCls}>
            <option value="todas">Qualquer escala</option>
            <option value="forte">Escala forte (300+)</option>
            <option value="escalando">Escalando (150–299)</option>
            <option value="observacao">Observação (50–149)</option>
            <option value="baixo">Baixo (até 49)</option>
          </select>
          <span className="ml-auto flex gap-1.5" role="group" aria-label="Tipo de criativo">
            <button type="button" onClick={() => setMedia("tudo")} className={pillCls(media === "tudo")} aria-pressed={media === "tudo"}>Tudo</button>
            <button type="button" onClick={() => setMedia("video")} className={pillCls(media === "video")} aria-pressed={media === "video"}>Com VSL/vídeo</button>
            <button type="button" onClick={() => setMedia("imagem")} className={pillCls(media === "imagem")} aria-pressed={media === "imagem"}>Sem VSL</button>
          </span>
        </div>

        {filtered.length > 0 ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {filtered.map((o) => {
              const tier = TIER_META[scaleTier(o.ads_active)];
              const cover = coverInfo(o);
              return (
                <article key={o.id} className="cv-card group flex flex-col overflow-hidden rounded-xl border border-white/10 bg-[#12161d]">
                  <div className="relative h-36 overflow-hidden bg-[#171c26]">
                    <CreativeCover offer={o} />
                    {o.days_running < 1 && (
                      <span className="absolute right-2.5 top-2.5 rounded-full border border-rose-400/60 bg-black/60 px-2 py-0.5 text-[10px] font-extrabold tracking-widest text-rose-300">
                        NOVA
                      </span>
                    )}
                    <span className="absolute bottom-2.5 left-2.5 rounded-md bg-black/70 px-1.5 py-0.5 text-[11px] font-extrabold text-white">
                      {o.country}
                    </span>
                    <span className="absolute bottom-2.5 right-2.5 rounded-md bg-black/70 px-1.5 py-0.5 text-[11px] font-semibold text-neutral-300">
                      {o.has_vsl ? "Vídeo/VSL" : "Imagem/texto"}
                    </span>
                  </div>
                  <div className="flex flex-1 flex-col gap-1.5 p-3">
                    <p className="flex items-baseline gap-1.5">
                      <span className="kpi-number text-[22px] leading-none text-white">{fmtInt(o.ads_active)}</span>
                      <span className="text-xs text-neutral-400">anúncios ativos · {tier.label}</span>
                    </p>
                    <span className="flex gap-1" aria-hidden>
                      {Array.from({ length: 5 }, (_, i) => (
                        <span key={i} className={`h-1.5 flex-1 rounded-full ${i < tier.segments ? "bg-rose-400" : "bg-white/15"}`} />
                      ))}
                    </span>
                    <p className="mt-1 line-clamp-2 text-sm font-bold leading-snug text-white">
                      {o.headline || o.name}
                    </p>
                    <p className="truncate text-xs text-neutral-400">{o.advertiser}</p>
                    <div className="mt-1 flex flex-wrap gap-1.5">
                      <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-neutral-200">{o.niche || "—"}</span>
                      <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-neutral-200">{FORMAT_SHORT[o.format]}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${cover.verified ? "bg-emerald-500/20 text-emerald-200" : "bg-amber-500/20 text-amber-200"}`}>
                        {cover.hasImage ? "Print verificado" : cover.verified ? "Print conferido na fonte" : "Sem print — pendente"}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpen(o)}
                      className="mt-2 inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg bg-white/10 px-4 py-1.5 text-sm font-bold text-white transition-colors hover:bg-white/20"
                      aria-label={`Abrir ficha do criativo de ${o.name}`}
                    >
                      Abrir <ExternalLink size={14} aria-hidden />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <p className="mt-5 rounded-xl border border-white/10 bg-white/5 p-4 text-sm text-neutral-300">
            Nenhum criativo passa nesses filtros. Diminua o mínimo de anúncios ou limpe a busca.
          </p>
        )}
        <p className="mt-4 text-xs leading-relaxed text-neutral-500">
          Quando a oferta tem print verificado, o topo do card mostra o print da página pública dela — não é o
          criativo do anúncio. Os criativos reais (imagem/vídeo) são coletados na ficha da oferta, abaixo da
          Classificação, a partir da Biblioteca de Anúncios — com download do arquivo original quando público e permitido.
        </p>
      </section>
    </div>
  );
}

/* ---------- Tendências pelo mundo (documentário + globo) ----------
 * Não é mais ranking de nichos: são HISTÓRIAS do que as pessoas estão
 * comentando e buscando (Google, Google Trends, redes), cada uma com
 * país, fonte real aberta e data. O globo é SVG puro (projeção
 * ortográfica): arrastar gira, clicar numa marcação ou numa linha do
 * ranking gira o globo até o país da história e abre o detalhe.
 * Foto/print real fica na fonte de cada história — a capa aqui é
 * editorial (iniciais + categoria) e diz isso; nada de print falso. */

function BarRow({ label, ads, count, max, rank }: { label: string; ads: number; count: number; max: number; rank: number }) {
  const pct = max > 0 ? Math.max(4, Math.round((ads / max) * 100)) : 0;
  return (
    <div className="flex items-center gap-3 py-1.5">
      <span className="kpi-number w-6 shrink-0 text-xs text-[var(--dim)]">#{rank}</span>
      <span className="w-32 shrink-0 truncate text-sm font-bold text-[var(--text)] sm:w-44">{label}</span>
      <span className="h-2.5 min-w-8 flex-1 overflow-hidden rounded-full bg-[var(--surface2)]">
        <span className="block h-full rounded-full bg-[var(--accent)]" style={{ width: `${pct}%` }} />
      </span>
      <span className="kpi-number w-24 shrink-0 text-right text-sm text-[var(--text)]">
        ~{fmtInt(ads)} <span className="text-[11px] font-semibold text-[var(--dim)]">ads · {count}x</span>
      </span>
    </div>
  );
}

function TrendCover({ story, height = "h-36" }: { story: TrendStory; height?: string }) {
  if (story.image_url) {
    return (
      <img
        src={story.image_url}
        alt={`Imagem da fonte sobre: ${story.title}`}
        className={`${height} w-full object-cover`}
        loading="lazy"
        decoding="async"
      />
    );
  }
  const seed = (story.category || story.title).split("").reduce((s, c) => s + c.charCodeAt(0), 0);
  const palette = COVER_PALETTES[seed % COVER_PALETTES.length] ?? COVER_PALETTES[0];
  return (
    <div className={`relative flex ${height} items-end justify-between overflow-hidden bg-gradient-to-br ${palette} p-4`} aria-hidden>
      <span className="font-display text-5xl font-extrabold tracking-tight text-white/90">
        {initialsOf(story.title)}
      </span>
      <span className="max-w-[60%] text-right">
        <span className="block text-[11px] font-bold uppercase leading-tight tracking-wide text-white/85">
          {story.category || "Tendência"}
        </span>
        <span className="mt-1 block text-[11px] font-semibold leading-tight text-white/70">
          Foto e print reais: na fonte ↗
        </span>
      </span>
      <span className="absolute -right-6 -top-8 h-28 w-28 rounded-full bg-white/10" />
      <span className="absolute -bottom-12 left-1/3 h-28 w-28 rounded-full bg-black/10" />
    </div>
  );
}

type GlobePoint = { x: number; y: number; visible: boolean; cosc: number };

function projectPoint(lat: number, lng: number, cLat: number, cLng: number, R: number): GlobePoint {
  const phi = (lat * Math.PI) / 180;
  const lam = ((lng - cLng) * Math.PI) / 180;
  const phi0 = (cLat * Math.PI) / 180;
  const cosc = Math.sin(phi0) * Math.sin(phi) + Math.cos(phi0) * Math.cos(phi) * Math.cos(lam);
  const x = R * Math.cos(phi) * Math.sin(lam);
  const y = R * (Math.cos(phi0) * Math.sin(phi) - Math.sin(phi0) * Math.cos(phi) * Math.cos(lam));
  return { x: 200 + x, y: 200 - y, visible: cosc > 0.02, cosc };
}

function GlobeView({
  stories,
  selected,
  onSelect,
}: {
  stories: TrendStory[];
  selected: TrendStory | null;
  onSelect: (s: TrendStory) => void;
}) {
  const [rot, setRot] = useState({ lng: -40, lat: 12 });
  const [spin, setSpin] = useState(
    () => !(typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches),
  );
  const dragRef = useRef<{ x: number; y: number } | null>(null);
  const animRef = useRef<number | null>(null);
  const focusedIdRef = useRef<number | null>(null);

  const stopAnim = () => {
    if (animRef.current != null) {
      cancelAnimationFrame(animRef.current);
      animRef.current = null;
    }
  };

  // Giro animado até o país da história selecionada (caminho mais curto).
  useEffect(() => {
    if (!selected) return;
    if (focusedIdRef.current === selected.id) return;
    focusedIdRef.current = selected.id;
    setSpin(false);
    stopAnim();
    const targetLat = Math.max(-55, Math.min(55, selected.lat));
    const start = { ...rot };
    let deltaLng = selected.lng - start.lng;
    deltaLng = ((deltaLng + 540) % 360) - 180;
    const t0 = performance.now();
    const dur = 950;
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / dur);
      const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
      setRot({ lng: start.lng + deltaLng * e, lat: start.lat + (targetLat - start.lat) * e });
      if (p < 1) animRef.current = requestAnimationFrame(tick);
      else animRef.current = null;
    };
    animRef.current = requestAnimationFrame(tick);
    return stopAnim;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id]);

  // Giro lento sozinho até a primeira interação.
  useEffect(() => {
    if (!spin) return;
    const iv = window.setInterval(() => {
      setRot((r) => ({ ...r, lng: r.lng + 0.35 }));
    }, 50);
    return () => window.clearInterval(iv);
  }, [spin]);

  const { dots, grat } = useMemo(() => {
    const R = 168;
    const dotList: { x: number; y: number; r: number; o: number }[] = [];
    for (let la = -70; la <= 70; la += 8) {
      for (let ln = -180; ln < 180; ln += 8) {
        const p = projectPoint(la, ln, rot.lat, rot.lng, R);
        if (p.visible) dotList.push({ x: p.x, y: p.y, r: 1 + p.cosc * 1.5, o: 0.14 + p.cosc * 0.38 });
      }
    }
    const paths: string[] = [];
    const buildLine = (pts: GlobePoint[]) => {
      let d = "";
      let pen = false;
      for (const p of pts) {
        if (p.visible) {
          d += pen ? ` L ${p.x.toFixed(1)} ${p.y.toFixed(1)}` : ` M ${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
          pen = true;
        } else pen = false;
      }
      if (d) paths.push(d);
    };
    for (const la of [-60, -30, 0, 30, 60]) {
      const pts: GlobePoint[] = [];
      for (let ln = -180; ln <= 180; ln += 5) pts.push(projectPoint(la, ln, rot.lat, rot.lng, R));
      buildLine(pts);
    }
    for (let ln = -180; ln < 180; ln += 30) {
      const pts: GlobePoint[] = [];
      for (let la = -85; la <= 85; la += 5) pts.push(projectPoint(la, ln, rot.lat, rot.lng, R));
      buildLine(pts);
    }
    return { dots: dotList, grat: paths };
  }, [rot]);

  // Deslocamento pequeno para histórias do mesmo país não se cobrirem.
  const offsets = useMemo(() => {
    const seen = new Map<string, number>();
    const map = new Map<number, { dx: number; dy: number }>();
    for (const s of stories) {
      const key = `${s.lat.toFixed(2)},${s.lng.toFixed(2)}`;
      const idx = seen.get(key) ?? 0;
      seen.set(key, idx + 1);
      if (idx === 0) map.set(s.id, { dx: 0, dy: 0 });
      else {
        const ang = idx * 2.4;
        map.set(s.id, { dx: Math.cos(ang) * 17, dy: Math.sin(ang) * 17 });
      }
    }
    return map;
  }, [stories]);

  const countries = useMemo(() => {
    const map = new Map<string, { story: TrendStory; count: number }>();
    for (const s of stories) {
      const cur = map.get(s.country);
      if (cur) cur.count += 1;
      else map.set(s.country, { story: s, count: 1 });
    }
    return [...map.values()];
  }, [stories]);

  return (
    <div>
      <div
        className="relative mx-auto aspect-square w-full max-w-[430px] touch-none select-none"
        role="application"
        aria-label="Globo interativo das tendências: arraste para girar e toque numa marcação para ver a história daquele país"
        onPointerDown={(e) => {
          stopAnim();
          setSpin(false);
          dragRef.current = { x: e.clientX, y: e.clientY };
          (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = dragRef.current;
          if (!d) return;
          const dx = e.clientX - d.x;
          const dy = e.clientY - d.y;
          dragRef.current = { x: e.clientX, y: e.clientY };
          setRot((r) => ({
            lng: r.lng - dx * 0.45,
            lat: Math.max(-65, Math.min(65, r.lat + dy * 0.45)),
          }));
        }}
        onPointerUp={() => {
          dragRef.current = null;
        }}
        onPointerCancel={() => {
          dragRef.current = null;
        }}
      >
        <svg viewBox="0 0 400 400" className="h-full w-full" aria-hidden>
          <defs>
            <radialGradient id="globeFill" cx="36%" cy="30%" r="82%">
              <stop offset="0%" stopColor="#4a90d9" />
              <stop offset="38%" stopColor="#2f63c7" />
              <stop offset="72%" stopColor="#1a3a75" />
              <stop offset="100%" stopColor="#0d2148" />
            </radialGradient>
            <radialGradient id="globeShade" cx="50%" cy="50%" r="50%">
              <stop offset="78%" stopColor="#000000" stopOpacity="0" />
              <stop offset="100%" stopColor="#020617" stopOpacity="0.45" />
            </radialGradient>
            <filter id="globeGlow" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="10" />
            </filter>
          </defs>
          <circle cx="200" cy="200" r="176" fill="#3b82f6" opacity="0.28" filter="url(#globeGlow)" />
          <circle cx="200" cy="200" r="172" fill="none" stroke="#60a5fa" strokeOpacity="0.4" strokeWidth="6" />
          <circle cx="200" cy="200" r="168" fill="url(#globeFill)" />
          {grat.map((d, i) => (
            <path key={i} d={d} fill="none" stroke="#bfdbfe" strokeOpacity="0.16" strokeWidth="1" />
          ))}
          {dots.map((p, i) => (
            <circle key={i} cx={p.x} cy={p.y} r={p.r} fill="#bfe0ff" opacity={p.o} />
          ))}
          <circle cx="200" cy="200" r="168" fill="url(#globeShade)" />
          <ellipse cx="148" cy="118" rx="95" ry="58" fill="#ffffff" opacity="0.10" transform="rotate(-24 148 118)" />
          <circle cx="200" cy="200" r="168" fill="none" stroke="#93c5fd" strokeOpacity="0.65" strokeWidth="1.5" />
        </svg>
        {stories.map((s) => {
          const p = projectPoint(s.lat, s.lng, rot.lat, rot.lng, 168);
          if (!p.visible) return null;
          const off = offsets.get(s.id) ?? { dx: 0, dy: 0 };
          const left = ((p.x + off.dx) / 400) * 100;
          const top = ((p.y + off.dy) / 400) * 100;
          const isSel = selected?.id === s.id;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                focusedIdRef.current = null;
                onSelect(s);
              }}
              aria-label={`Ver tendência de ${s.country_name}: ${s.title}`}
              aria-pressed={isSel}
              title={`${s.country_name} — ${s.title}`}
              className={`absolute z-10 flex -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full text-white shadow-lg ring-2 transition-all ${
                isSel
                  ? "globe-pin-selected h-10 w-10 bg-[#f59e0b] ring-white"
                  : "h-8 w-8 bg-[#e11d48] ring-white/80 hover:bg-[#be123c]"
              }`}
              style={{ left: `${left}%`, top: `${top}%` }}
            >
              <MapPin size={isSel ? 19 : 15} aria-hidden />
            </button>
          );
        })}
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={() => setSpin((v) => !v)}
          aria-pressed={spin}
          className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-bold text-white ring-1 ring-white/25 transition-colors hover:bg-white/20"
        >
          {spin ? <Pause size={13} aria-hidden /> : <Play size={13} aria-hidden />}
          {spin ? "Pausar giro" : "Girar sozinho"}
        </button>
        <span className="text-xs text-[#a9c2e8]">Arraste o globo com o dedo ou o mouse · toque num alfinete</span>
      </div>
      {countries.length > 0 && (
        <div className="mt-3 flex flex-wrap justify-center gap-1.5" role="group" aria-label="Países com tendências: toque para girar o globo até o país">
          {countries.map(({ story, count }) => (
            <button
              key={story.country}
              type="button"
              onClick={() => {
                focusedIdRef.current = null;
                onSelect(story);
              }}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold ring-1 transition-colors ${
                selected?.country === story.country
                  ? "bg-[#f59e0b] text-[#1c1005] ring-[#f59e0b]"
                  : "bg-white/10 text-white ring-white/25 hover:bg-white/20"
              }`}
              aria-label={`Girar o globo até ${story.country_name} (${count} história(s))`}
            >
              <MapPin size={12} aria-hidden /> {story.country_name} · {count}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function TendenciasView({ offers, onOpen }: { offers: Offer[]; onOpen: (o: Offer) => void }) {
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [trendQuery, setTrendQuery] = useState("");
  const detailRef = useRef<HTMLElement | null>(null);
  const seededRef = useRef(false);

  const storiesQuery = useQuery({
    queryKey: ["trendStories"],
    queryFn: () => api.listTrendStories({}),
  });
  const stories = storiesQuery.data?.stories ?? [];
  const seedTrends = useMutation({
    mutationFn: () => api.seedTrendStories({}),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["trendStories"] }),
  });
  useEffect(() => {
    if (storiesQuery.isSuccess && stories.length === 0 && !seededRef.current) {
      seededRef.current = true;
      seedTrends.mutate();
    }
  }, [storiesQuery.isSuccess, stories.length, seedTrends]);

  const selected = stories.find((s) => s.id === selectedId) ?? stories[0] ?? null;

  // Leitura de mercado: cruza a história com a base minerada do MESMO
  // país — quantas ofertas, quanto volume de ads e quais nichos já estão
  // rodando lá. É dado real da base, não opinião sobre a tendência.
  const countryOffers = useMemo(() => {
    if (!selected) return { list: [] as Offer[], totalAds: 0, niches: [] as string[] };
    const list = offers
      .filter((o) => o.country.toUpperCase() === selected.country.toUpperCase())
      .sort((a, b) => b.ads_active - a.ads_active);
    return {
      list,
      totalAds: list.reduce((s, o) => s + o.ads_active, 0),
      niches: [...new Set(list.map((o) => o.niche).filter(Boolean))].slice(0, 4),
    };
  }, [offers, selected]);

  const selectStory = (s: TrendStory, scroll = true) => {
    setSelectedId(s.id);
    if (scroll) {
      window.setTimeout(() => {
        detailRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }, 80);
    }
  };

  const byCountry = useMemo(() => {
    const map = new Map<string, { ads: number; count: number }>();
    for (const o of offers) {
      const cur = map.get(o.country) ?? { ads: 0, count: 0 };
      cur.ads += o.ads_active;
      cur.count += 1;
      map.set(o.country, cur);
    }
    return [...map.entries()].sort((a, b) => b[1].ads - a[1].ads);
  }, [offers]);
  const maxCountry = byCountry[0]?.[1].ads ?? 0;

  const q = trendQuery.trim();
  const googleHref = `https://www.google.com/search?q=${encodeURIComponent(q || "tendências produtos virais")}`;
  const trendsHref = `https://trends.google.com/trends/explore?q=${encodeURIComponent(q || "pilates na parede")}`;

  const linkBtn =
    "inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-sm font-semibold text-[var(--text)]";

  return (
    <div>
      <ViewHeader
        title="Tendências pelo mundo"
        sub="Documentário do que as pessoas estão comentando e buscando agora — história por história, com país, fonte e data. Snapshot conferido em 06/12/2026; as atualizações do radar trazem histórias novas."
      />

      {/* Pesquisa livre: Google + Google Trends abrem de verdade */}
      <section className="mb-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3.5 shadow-sm" aria-label="Pesquisar tendências no Google e no Google Trends">
        <h2 className="font-display flex items-center gap-2 text-sm font-extrabold text-[var(--text)]">
          <Search size={16} aria-hidden className="text-[var(--accent)]" /> Pesquise qualquer tendência
        </h2>
        <div className="mt-2.5 flex flex-col gap-2 sm:flex-row">
          <label htmlFor="trend-search" className="sr-only">Tema da tendência para pesquisar</label>
          <input
            id="trend-search"
            value={trendQuery}
            onChange={(e) => setTrendQuery(e.target.value)}
            placeholder="Ex.: queda de cabelo, app de emagrecimento, pilates na parede…"
            className="min-w-0 flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)]"
          />
          <a className={`${linkBtn} justify-center`} href={googleHref} target="_blank" rel="noreferrer">
            Buscar no Google <ExternalLink size={13} aria-hidden />
          </a>
          <a className={`${linkBtn} justify-center`} href={trendsHref} target="_blank" rel="noreferrer">
            Ver no Google Trends <ExternalLink size={13} aria-hidden />
          </a>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-[var(--dim)]">
          Os botões abrem a pesquisa de verdade, sem limite de uso aqui no app. O que continua valendo é o limite
          das plataformas: o Google Trends mostra interesse relativo (0–100), não tem API pública geral nem
          “acesso total” — por isso cada história abaixo guarda a fonte aberta e a data da conferência.
        </p>
      </section>

      {storiesQuery.isPending || (stories.length === 0 && seedTrends.isPending) ? (
        <p className="py-14 text-center text-sm text-[var(--dim)]">Carregando as histórias de tendência…</p>
      ) : stories.length === 0 ? (
        <p className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 text-sm text-[var(--dim)]">
          Nenhuma história de tendência registrada ainda. Use “Atualizar agora” no Dashboard: a rodada busca o que
          está sendo comentado e salva as histórias verificadas aqui.
        </p>
      ) : (
        <>
          <div className="grid items-start gap-3 xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
            {/* Globo */}
            <section className="globe-stage overflow-hidden rounded-2xl p-4 text-white shadow-[0_14px_34px_rgba(10,21,38,0.4)] ring-1 ring-[#1d3a6e]" aria-label="Globo das tendências">
              <h2 className="font-display flex items-center gap-2 text-[15px] font-extrabold text-white">
                <Globe2 size={17} aria-hidden className="text-[#7db4ff]" /> De onde estão vindo as tendências
              </h2>
              <p className="mt-0.5 text-[13px] text-[#a9c2e8]">
                Cada alfinete é um país com história no ranking. Toque no alfinete, no país ou na história: o globo gira até lá.
              </p>
              <div className="mt-3">
                <GlobeView stories={stories} selected={selected} onSelect={(s) => selectStory(s)} />
              </div>
            </section>

            {/* Ranking */}
            <section className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm" aria-label="Ranking das tendências">
              <header className="px-4 pb-1 pt-3.5">
                <h2 className="font-display flex items-center gap-2 text-[15px] font-extrabold text-[var(--text)]">
                  <Trophy size={16} aria-hidden className="text-[#b45309]" /> Ranking das tendências
                </h2>
                <p className="mt-0.5 text-[13px] text-[var(--dim)]">O que está sendo mais comentado nesta rodada — toque para o globo girar até o país.</p>
              </header>
              <ol className="divide-y divide-[var(--border)]">
                {stories.map((s, i) => {
                  const isSel = selected?.id === s.id;
                  return (
                    <li key={s.id}>
                      <button
                        type="button"
                        onClick={() => selectStory(s)}
                        aria-pressed={isSel}
                        aria-label={`Tendência ${i + 1}: ${s.title} — ${s.country_name}. Girar o globo até ${s.country_name} e ver a história`}
                        className={`flex w-full items-center gap-3 px-3.5 py-3 text-left transition-colors ${
                          isSel ? "bg-[var(--nav-active-bg)]" : "hover:bg-[var(--surface2)]/70"
                        }`}
                      >
                        <RankBadge rank={i + 1} />
                        <span className="relative h-12 w-16 shrink-0 overflow-hidden rounded-lg">
                          {s.image_url ? (
                            <img src={s.image_url} alt="" className="h-full w-full object-cover" loading="lazy" decoding="async" />
                          ) : (
                            <span
                              className={`flex h-full w-full items-center justify-center bg-gradient-to-br ${
                                COVER_PALETTES[(s.category || s.title).split("").reduce((a, c) => a + c.charCodeAt(0), 0) % COVER_PALETTES.length]
                              } font-display text-sm font-extrabold text-white/90`}
                              aria-hidden
                            >
                              {initialsOf(s.title)}
                            </span>
                          )}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="font-display block text-sm font-bold leading-snug text-[var(--text)]">{s.title}</span>
                          <span className="mt-0.5 flex items-center gap-1 truncate text-xs text-[var(--dim)]">
                            <MapPin size={11} aria-hidden className="shrink-0" /> {s.country_name} · {s.category}
                          </span>
                          {s.buzz_label && (
                            <span className="mt-1 inline-block rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--accent-strong)]">
                              {s.buzz_label}
                            </span>
                          )}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>
            </section>
          </div>

          {/* Detalhe da história selecionada */}
          {selected && (
            <section
              ref={detailRef}
              className="mt-3 overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm"
              aria-label={`História: ${selected.title}`}
            >
              <TrendCover story={selected} height="h-56" />
              <div className="p-4 sm:p-5">
                <p className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 rounded-full bg-[var(--dash-btn)] px-2.5 py-1 text-[11px] font-extrabold text-white">
                    <MapPin size={12} aria-hidden /> {selected.country_name}
                  </span>
                  {selected.category && <Tag>{selected.category}</Tag>}
                  <Tag>Observada em {fmtDate(selected.observed_at)}</Tag>
                  {selected.buzz_label && (
                    <span className="inline-flex rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--accent-strong)]">
                      {selected.buzz_label}
                    </span>
                  )}
                </p>
                <h2 className="font-display mt-2.5 text-xl font-extrabold leading-tight text-[var(--text)] sm:text-2xl">
                  {selected.title}
                </h2>
                <p className="mt-2 max-w-3xl text-[15px] leading-relaxed text-[var(--text)]">{selected.summary}</p>
                {selected.why_trending && (
                  <div className="mt-3 max-w-3xl rounded-xl bg-[var(--surface2)]/70 p-3.5">
                    <p className="font-display text-xs font-extrabold uppercase tracking-wide text-[var(--dim)]">
                      Por que está virando tendência
                    </p>
                    <p className="mt-1 text-sm leading-relaxed text-[var(--text)]">{selected.why_trending}</p>
                  </div>
                )}
                <div className="mt-3 max-w-3xl rounded-xl border border-[var(--border)] p-3.5">
                  <p className="font-display flex items-center gap-2 text-xs font-extrabold uppercase tracking-wide text-[var(--dim)]">
                    <Radar size={14} aria-hidden className="text-[var(--dash-btn)]" />
                    Leitura de mercado — este país na base minerada
                  </p>
                  {countryOffers.list.length > 0 ? (
                    <>
                      <p className="mt-1.5 text-sm leading-relaxed text-[var(--text)]">
                        <strong>{countryOffers.list.length} oferta(s)</strong> de {selected.country_name} já estão
                        na base, somando <strong>~{fmtInt(countryOffers.totalAds)} ads ativos</strong>
                        {countryOffers.niches.length > 0 && (
                          <> nos nichos de {countryOffers.niches.join(" · ")}</>
                        )}
                        . É o sinal interno do Minerador para a conversa que esta história está puxando:
                      </p>
                      <ul className="mt-2 space-y-1.5">
                        {countryOffers.list.slice(0, 3).map((o) => (
                          <li key={o.id}>
                            <button
                              type="button"
                              onClick={() => onOpen(o)}
                              className="flex w-full flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 rounded-lg bg-[var(--surface2)]/70 px-3 py-2 text-left"
                              aria-label={`Abrir ficha de ${o.name}, oferta de ${selected.country_name} ligada a esta tendência`}
                            >
                              <span className="text-[13px] font-bold text-[var(--text)]">{o.name}</span>
                              <span className="text-xs text-[var(--dim)]">
                                {o.ads_active > 0 ? `~${fmtInt(o.ads_active)} ads` : "ads não confirmados"} · {o.price_label ?? "preço não visível"}
                              </span>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </>
                  ) : (
                    <p className="mt-1.5 text-sm leading-relaxed text-[var(--text)]">
                      Ainda não há oferta de {selected.country_name} na base minerada: a história está na frente
                      da mineração neste país — vale como sinal para as próximas rodadas procurarem ofertas
                      ligadas a ela, sem inventar nenhuma agora.
                    </p>
                  )}
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  {selected.source_url && (
                    <a className={`${linkBtn} font-bold`} href={selected.source_url} target="_blank" rel="noreferrer">
                      <Eye size={15} aria-hidden /> Abrir a fonte (foto e print reais) <ExternalLink size={13} aria-hidden />
                    </a>
                  )}
                  {selected.evidence_url && (
                    <a className={linkBtn} href={selected.evidence_url} target="_blank" rel="noreferrer">
                      Ver no Google Trends <ExternalLink size={13} aria-hidden />
                    </a>
                  )}
                  <a
                    className={linkBtn}
                    href={`https://www.google.com/search?q=${encodeURIComponent(selected.title)}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Pesquisar esta história no Google <ExternalLink size={13} aria-hidden />
                  </a>
                </div>
                <p className="mt-3 text-xs leading-relaxed text-[var(--dim)]">
                  Fonte: {selected.source_name || "fonte pública"} · conferida em {fmtDate(selected.observed_at)}.
                  A capa desta página é editorial; a foto e o print reais estão na fonte, no botão acima — nenhum
                  print de Google ou rede social foi fabricado aqui.
                </p>
              </div>
            </section>
          )}

          {/* Todas as histórias em cards */}
          <h2 className="font-display mt-6 text-lg font-extrabold text-[var(--text)]">Todas as histórias</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {stories.map((s) => (
              <article
                key={s.id}
                className={`cv-card flex flex-col overflow-hidden rounded-2xl border bg-[var(--surface)] shadow-sm transition-colors ${
                  selected?.id === s.id ? "border-[var(--dash-btn)]" : "border-[var(--border)]"
                }`}
              >
                <button type="button" onClick={() => selectStory(s)} className="block text-left" aria-label={`Ver história: ${s.title}`}>
                  <TrendCover story={s} height="h-40" />
                </button>
                <div className="flex flex-1 flex-col gap-1.5 p-3.5">
                  <p className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-[var(--dim)]">
                    <span className="inline-flex items-center gap-1">
                      <MapPin size={11} aria-hidden /> {s.country_name}
                    </span>
                    <span aria-hidden>·</span>
                    <span>{s.category}</span>
                    <span aria-hidden>·</span>
                    <span>{fmtDate(s.observed_at)}</span>
                  </p>
                  <button type="button" onClick={() => selectStory(s)} className="text-left" aria-label={`Ver história: ${s.title}`}>
                    <h3 className="font-display line-clamp-2 text-[15px] font-bold leading-snug text-[var(--text)]">{s.title}</h3>
                  </button>
                  <p className="line-clamp-3 text-[13px] leading-relaxed text-[var(--dim)]">{s.summary}</p>
                  <span className="mt-auto flex flex-wrap items-center gap-2 pt-1.5">
                    {s.source_url && (
                      <a
                        className="inline-flex items-center gap-1 text-[13px] font-bold text-[var(--dash-link)]"
                        href={s.source_url}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Abrir fonte de ${s.title}`}
                      >
                        Fonte <ExternalLink size={12} aria-hidden />
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => selectStory(s)}
                      className="inline-flex items-center gap-1 text-[13px] font-bold text-[var(--accent)]"
                      aria-label={`Girar o globo até ${s.country_name} e ver ${s.title}`}
                    >
                      <Globe2 size={13} aria-hidden /> Ver no globo
                    </button>
                  </span>
                </div>
              </article>
            ))}
          </div>
        </>
      )}

      {/* Sinais da base minerada — secundário, recolhido */}
      <details className="mt-5 rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
        <summary className="cursor-pointer px-3.5 py-3 font-display text-sm font-extrabold text-[var(--text)]">
          Sinais da base minerada (snapshot de 06/12/2026)
        </summary>
        <div className="px-3.5 pb-3.5">
          <p className="text-[13px] leading-relaxed text-[var(--dim)]">
            Volume de anúncios das ofertas já mineradas, por país de origem — é o sinal interno do Minerador,
            separado das histórias acima, que vêm do que as pessoas comentam e buscam.
          </p>
          <div className="mt-1 divide-y divide-[var(--border)]">
            {byCountry.map(([label, v], i) => (
              <BarRow key={label} label={`${countryNameOf(label)} (${label})`} ads={v.ads} count={v.count} max={maxCountry} rank={i + 1} />
            ))}
          </div>
        </div>
      </details>
    </div>
  );
}

/* ---------- Swipe file ---------- */

function SalvosView({ offers, onOpen, onToggleSave }: ViewProps) {
  const saved = offers.filter((o) => o.saved);
  return (
    <div>
      <ViewHeader title="Swipe file" sub="Suas ofertas salvas. A análise completa fica na ficha de cada uma." />
      {saved.length > 0 ? (
        <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
          {saved.map((o) => (
            <LibraryCardMemo key={o.id} offer={o} onOpen={onOpen} onToggleSave={onToggleSave} />
          ))}
        </div>
      ) : (
        <p className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 text-sm text-[var(--dim)]">
          Nada salvo ainda. Toque no marcador de qualquer card para guardar aqui.
        </p>
      )}
    </div>
  );
}

/* ---------- Acessos ---------- */

/** Guia recolhível: a aba abre escaneável (só os títulos) e o texto
 * completo aparece sob demanda — menos parede de texto, mesma informação. */
function GuideCard({ title, children, defaultOpen = false }: { title: string; children: ReactNode; defaultOpen?: boolean }) {
  return (
    <details open={defaultOpen} className="group rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
      <summary className="flex cursor-pointer items-center justify-between gap-2 px-3.5 py-3 font-display text-[15px] font-extrabold text-[var(--text)]">
        {title}
        <ChevronDown size={16} aria-hidden className="shrink-0 text-[var(--dim)] transition-transform group-open:rotate-180" />
      </summary>
      <div className="space-y-1.5 px-3.5 pb-3.5 text-sm leading-relaxed text-[var(--dim)]">{children}</div>
    </details>
  );
}

function PublicationPanel({ offers }: { offers: Offer[] }) {
  const completeCount = offers.filter(isCompleteOffer).length;
  const pendingCount = Math.max(0, offers.length - completeCount);
  const countryCount = new Set(offers.map((o) => o.country.toUpperCase())).size;
  const items = [
    {
      Icon: CheckCircle2,
      title: "Identidade da página",
      text: "Título, descrição em português, cores do navegador e cartões de compartilhamento configurados.",
    },
    {
      Icon: ShieldCheck,
      title: "Acesso pelo link",
      text: "O app abre direto, sem login, e fica fora do índice dos buscadores (noindex).",
    },
    {
      Icon: RefreshCw,
      title: "Radar automático",
      text: "Varredura global a cada 30 minutos, com atualização manual no Dashboard e nesta aba.",
    },
    {
      Icon: Globe2,
      title: "Base pronta para a vitrine",
      text: `${fmtInt(offers.length)} ofertas · ${fmtInt(completeCount)} completas · ${fmtInt(countryCount)} países. ${fmtInt(pendingCount)} pendente(s) ficam fora da vitrine.`,
    },
    {
      Icon: Palette,
      title: "Visual responsivo",
      text: "Temas claro e escuro, fundos animados e imagem personalizada salvos por aparelho.",
    },
    {
      Icon: ExternalLink,
      title: "Repositório no GitHub",
      text: "Código-fonte completo no repositório lucasmoraissantos33-collab/minerador-de-infoprodutos, com README, .gitignore e .vercelignore na raiz. O SDK do app vai dentro do repositório (pasta vendor/), então o build roda em qualquer máquina, sem depender de caminho local — testado em cópia limpa do código.",
    },
    {
      Icon: FileText,
      title: "Deploy na Vercel pelo GitHub",
      text: "vercel.json pronto: Install bun install · Build HATCH_SPACES_BUILD_DRIVER=1 bun run build:client (a variável libera o empacotador do SDK para rodar fora do Muse, como driver de build da Vercel) · Saída client/dist · Rewrite de SPA e cabeçalhos noindex. Importe o repositório em Add New → Project na Vercel e clique em Deploy; cada push na main publica de novo.",
    },
  ];
  const deploySteps = [
    "Suba o código-fonte para lucasmoraissantos33-collab/minerador-de-infoprodutos (branch main) — o .gitignore já deixa node_modules, builds e app.db fora.",
    "Na Vercel: Add New → Project → Import Git Repository e escolha esse repositório. Se pedir, autorize o acesso do GitHub a ele.",
    "Confira: Framework Other · Install bun install · Build HATCH_SPACES_BUILD_DRIVER=1 bun run build:client · Output client/dist (o vercel.json já preenche).",
    "Clique em Deploy e use a URL que a Vercel mostrar no painel. Domínio próprio: Settings → Domains no projeto.",
  ];
  return (
    <section className="mb-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-sm" aria-label="Configuração para publicação do site">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-extrabold text-[var(--text)]">Publicação do site</h2>
          <p className="mt-0.5 text-sm text-[var(--dim)]">Código-fonte completo, vercel.json e build prontos para publicar na Vercel a partir do GitHub.</p>
        </div>
        <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-1 text-xs font-extrabold uppercase tracking-wide text-[var(--accent-strong)]">
          Pronto para deploy
        </span>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <a
          href="https://github.com/lucasmoraissantos33-collab/minerador-de-infoprodutos"
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[var(--surface2)] px-3 py-1.5 text-[13px] font-bold text-[var(--text)] ring-1 ring-[var(--border)]"
        >
          <ExternalLink size={14} aria-hidden /> GitHub · lucasmoraissantos33-collab/minerador-de-infoprodutos
        </a>
        <a
          href="https://vercel.com/new"
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-[var(--accent)] px-3 py-1.5 text-[13px] font-bold text-white"
        >
          <ExternalLink size={14} aria-hidden /> Importar na Vercel
        </a>
      </div>
      <ol className="mt-3 space-y-1.5 rounded-lg bg-[var(--surface2)] p-3 ring-1 ring-[var(--border)]">
        {deploySteps.map((step, i) => (
          <li key={step} className="flex gap-2 text-[13px] leading-relaxed text-[var(--dim)]">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--surface)] text-[11px] font-extrabold text-[var(--accent)] ring-1 ring-[var(--border)]">{i + 1}</span>
            <span>{step}</span>
          </li>
        ))}
      </ol>
      <div className="mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-3">
        {items.map(({ Icon, title, text }) => (
          <div key={title} className="flex gap-2.5 rounded-lg bg-[var(--surface2)] p-3 ring-1 ring-[var(--border)]">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--surface)] text-[var(--accent)] ring-1 ring-[var(--border)]">
              <Icon size={16} aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-bold text-[var(--text)]">{title}</span>
              <span className="mt-0.5 block text-[13px] leading-relaxed text-[var(--dim)]">{text}</span>
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}

/* ---------- Saúde da base (auditoria visível, sem falha escondida) ----------
 * Pedido da usuária: "quero que chegue todas as informações das ofertas
 * corretamente, não quero falha nenhuma". Este painel mostra, com os
 * números reais da base, exatamente o que está completo e o que falta
 * em cada campo — nada de oferta "mais ou menos" disfarçada: o que
 * falta aparece contado aqui, e os botões do painel do radar (logo
 * abaixo) são o caminho para completar. Os números são calculados na
 * hora sobre a base carregada, com a mesma régua da vitrine
 * (offerCompleteness). */
function BaseHealthPanel({ offers }: { offers: Offer[] }) {
  const runsQuery = useQuery({
    queryKey: ["refreshRuns"],
    queryFn: () => api.listRefreshRuns({}),
    staleTime: 20_000,
    refetchOnWindowFocus: false,
    refetchInterval: (query) => (query.state.data?.runs[0]?.status === "solicitado" ? 15_000 : 60_000),
  });
  const runs = runsQuery.data?.runs ?? [];
  const latest = runs[0];
  const completeCount = offers.filter(isCompleteOffer).length;
  const pendingCount = offers.length - completeCount;
  const gaps: { label: string; count: number }[] = [
    { label: "Sem link do anúncio", count: offers.filter((o) => !o.ad_url).length },
    { label: "Sem link do anunciante", count: offers.filter((o) => !o.advertiser_url).length },
    { label: "Sem link da página da oferta", count: offers.filter((o) => !o.landing_url).length },
    { label: "Ads ainda não confirmados", count: offers.filter((o) => o.ads_active <= 0).length },
    { label: "Sem dias rodando registrados", count: offers.filter((o) => !o.days_label && o.days_running <= 0).length },
    { label: "Com VSL, mas sem o link direto dela", count: offers.filter((o) => o.has_vsl && !o.vsl_url).length },
    { label: "Sem print verificado (moderação)", count: offers.filter((o) => !coverInfo(o).verified).length },
    { label: "Sem preço visível registrado", count: offers.filter((o) => !o.price_label && o.price_brl == null).length },
    { label: "Sem checkout identificado", count: offers.filter((o) => !o.checkout).length },
  ].filter((g) => g.count > 0);
  const completePct = offers.length > 0 ? Math.round((completeCount / offers.length) * 100) : 0;
  return (
    <section
      aria-label="Saúde da base de ofertas"
      className="mb-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-3 shadow-sm"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <h2 className="font-display flex items-center gap-2 text-sm font-extrabold text-[var(--text)]">
          <ShieldCheck size={16} aria-hidden className="text-[var(--accent)]" />
          Saúde da base — o que está completo e o que falta
        </h2>
        {latest ? (
          <span className={`rounded-full px-2 py-0.5 text-xs font-extrabold ${RUN_STATUS_META[latest.status].cls}`}>
            Última rodada: {RUN_STATUS_META[latest.status].label} · {fmtDateTime(latest.requested_at)} · {latest.offers_found}{" "}
            {latest.offers_found === 1 ? "oferta nova" : "ofertas novas"}
          </span>
        ) : (
          <span className="rounded-full bg-[var(--surface2)] px-2 py-0.5 text-xs font-extrabold text-[var(--dim)]">
            Nenhuma rodada registrada ainda
          </span>
        )}
        <span className="text-xs text-[var(--dim)]">Radar automático a cada 30 minutos · ofertas novas aparecem sozinhas, sem reabrir o app</span>
      </div>
      <div className="mt-2.5 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm">
        <span>
          <strong className="kpi-number text-lg text-[var(--text)]">{offers.length}</strong>{" "}
          <span className="text-[var(--dim)]">ofertas na base</span>
        </span>
        <span>
          <strong className="kpi-number text-lg text-[var(--accent)]">{completeCount}</strong>{" "}
          <span className="text-[var(--dim)]">completas na vitrine do Dashboard ({completePct}%)</span>
        </span>
        <span>
          <strong className="kpi-number text-lg text-[var(--warn)]">{pendingCount}</strong>{" "}
          <span className="text-[var(--dim)]">pendentes de algum campo</span>
        </span>
      </div>
      <div
        className="mt-2 h-2.5 overflow-hidden rounded-full bg-[var(--surface3)]"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={completePct}
        aria-label={`Ofertas completas para a vitrine: ${completePct}%`}
      >
        <div className="update-bar-fill h-full rounded-full bg-[var(--accent)]" style={{ width: `${offers.length > 0 ? Math.max(completePct, 2) : 0}%` }} />
      </div>
      {gaps.length > 0 ? (
        <ul className="mt-2.5 grid gap-1.5 sm:grid-cols-2 xl:grid-cols-3" aria-label="Campos que faltam nas ofertas, por quantidade">
          {gaps.map((g) => (
            <li
              key={g.label}
              className="flex items-center justify-between gap-2 rounded-lg bg-[var(--surface2)]/60 px-2.5 py-1.5 text-[13px]"
            >
              <span className="font-semibold text-[var(--text)]">{g.label}</span>
              <span className="kpi-number shrink-0 text-[var(--warn)]">{g.count}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2.5 text-sm font-semibold text-[var(--accent)]">
          Nenhum campo faltando: todas as ofertas estão completas.
        </p>
      )}
      <p className="mt-2.5 text-[13px] leading-relaxed text-[var(--dim)]">
        Oferta pendente não entra na vitrine do Dashboard — fica na Biblioteca e na moderação até completar.
        Para preencher o que falta, use <strong className="text-[var(--text)]">“Completar ofertas pendentes”</strong> no
        painel do radar logo abaixo: a rodada abre o anúncio e a página de cada oferta incompleta, de qualquer país, e
        grava só o que a fonte pública confirmar. O servidor também faz a régua valer: oferta sem preço visível, sem
        página ou sem print com fonte não é gravada como “validada”, e oferta repetida não duplica.
      </p>
    </section>
  );
}

function AcessosView({ offers }: { offers: Offer[] }) {
  return (
    <div>
      <ViewHeader
        title="Acessos e fontes"
        sub="O caminho oficial de cada plataforma — o que é público, o que a API entrega e onde estão os limites."
      />
      <BaseHealthPanel offers={offers} />
      <PublicationPanel offers={offers} />
      {/* Painel COMPLETO de atualização (foco, histórico, completar
          pendentes) vive aqui, junto das fontes. A barrinha "Minerando
          agora" + botão Minerar agora também aparecem no topo do
          Dashboard (DashboardUpdateStrip/UpdateBar). */}
      <UpdatePanel />
      <div className="grid items-start gap-3 xl:grid-cols-2">
        <div className="space-y-3">
          <GuideCard title="Meta — Biblioteca de Anúncios (todos os países)" defaultOpen>
            <p>
              Consulta pública e gratuita em facebook.com/ads/library: o seletor de país da própria
              Biblioteca cobre todos os países disponíveis na plataforma, e a busca é por palavra-chave
              ou página do anunciante. De lá saem ads ativos, dias rodando, headline e o link da oferta —
              cada ficha guarda o link direto do anúncio conferido.
            </p>
            <p>
              A cada rodada, a mineração gira pelos países do seletor (BR, US, ES, MX, AR, CO, CL,
              PE, PT, FR, IT e demais) aplicando a MESMA régua de escala em todos — sem “Brasil
              primeiro”: oferta de outro país que esteja escalando nos mesmos critérios das
              brasileiras entra na Dashboard do mesmo jeito. O país registrado é o de veiculação
              confirmado na Biblioteca (onde o anúncio roda), e a oferta internacional fica no
              idioma original, sem tradução — ela serve de matéria-prima para modelar e rodar no
              Brasil. Limite honesto: a API oficial exige app de desenvolvedor, identidade confirmada
              e token, e a cobertura de anúncios comerciais varia por país — por isso o fluxo aqui é
              consulta pública + cadastro, sem promessa de acesso total.
            </p>
          </GuideCard>
          <GuideCard title="TikTok — Creative Center e Biblioteca">
            <p>
              <a href="https://ads.tiktok.com/business/creativecenter" target="_blank" rel="noreferrer" className="font-bold text-[var(--accent)] underline">
                TikTok Creative Center (Top Ads)
              </a>
              : criativos de melhor desempenho filtráveis por país/região, indústria e objetivo —
              ótimo para criativos e tendências em vídeo.
            </p>
            <p>
              <a href="https://library.tiktok.com" target="_blank" rel="noreferrer" className="font-bold text-[var(--accent)] underline">
                Biblioteca de Conteúdo Comercial do TikTok
              </a>
              : arquivo pesquisável por anunciante/palavra-chave, mas só de anúncios exibidos na
              Europa (EEE, Reino Unido, Suíça e Turquia).
            </p>
            <p>
              Limites: sem login, o Top Ads mostra só uma amostra (5 anúncios); nenhum dos dois mostra
              gasto, vendas ou ROAS do anunciante. O que não abrir publicamente entra no resumo da
              rodada como limitação — nunca é contornado.
            </p>
          </GuideCard>
          <GuideCard title="Google Trends — tendências por país">
            <p>
              <a href="https://trends.google.com/trends/" target="_blank" rel="noreferrer" className="font-bold text-[var(--accent)] underline">
                Google Trends
              </a>
              : interesse de busca por termo, país e período — é fonte de DESCOBERTA do radar: a rodada
              abre os termos em ascensão e as consultas relacionadas “rising” em vários países e usa
              cada uma como semente de palavra específica para buscar a oferta na Biblioteca.
            </p>
            <p>
              Limite: o Trends mostra interesse relativo (0–100), não volume absoluto de buscas, e não
              tem API pública geral — ele indica direção de demanda, não prova venda de nenhuma oferta.
            </p>
          </GuideCard>
          <GuideCard title="Radar inteligente — tendência primeiro, sem mínimo nem máximo">
            <p>
              A mineração <strong>começa pela tendência, não pela categoria</strong>: cada rodada varre
              Google Trends (termos e consultas em ascensão por país), TikTok Creative Center (Top Ads por
              país) e a Biblioteca de Anúncios (criativos novos e recorrentes) ao mesmo tempo. De cada
              tendência sai o produto/mecanismo concreto — e só então a busca pela oferta que vende aquilo.
            </p>
            <p>
              <strong>Palavra específica, nunca genérica:</strong> nada de buscar “emagrecimento”, “renda
              extra” ou “fitness” sozinhos. A busca combina mecanismo + público + formato + dor micro, no
              idioma do país — ex.: “pilates na parede 28 dias”, “calistenia militar 40+”, “chair yoga
              seniors app”. A cada rodada, dezenas de combinações novas giram por país e idioma.
            </p>
            <p>
              <strong>Sem mínimo nem máximo:</strong> não há corte de ads nem de dias. Escala é o conjunto
              de sinais — volume de ads, criativos novos, longevidade, vários formatos, mesma oferta em
              vários países e tendência subindo. Oferta nova explodindo em dias e oferta antiga rodando há
              meses com poucos ads podem entrar juntas. Prioridade: <strong>validadas escalando</strong>{" "}
              (preço visível + funil conferido). Low ticket confirmado (até ~R$ 97) vira “validada”; preço
              oculto com sinal forte entra como “candidata”, sem estimativa. Qualquer nicho que cumprir a
              régua entra, com o nicho real registrado.
            </p>
          </GuideCard>
          <GuideCard title="Moderação visual — print obrigatório em todas">
            <p>
              <strong>Toda oferta precisa de foto/print verificado</strong> da página da oferta ou do anunciante —
              brasileiras, de outros países e ofertas black com cloaker, sem exceção. A prova registrada em cada
              ficha é um destes tipos: print da página da oferta, print da página do anunciante ou foto/print do
              perfil público do anunciante, sempre com a fonte exata que foi aberta e conferida.
            </p>
            <p>
              Para ofertas com sinal de cloaker, o print faz parte da evidência: a ficha descreve o que cada lado
              público (white × black) mostra, junto dos links separados e da divergência escrita — “confirmado”
              exige white + black públicas, evidência e print verificado. Sem página/perfil público capturável
              (destino WhatsApp, captura ilegível, página não localizada), a oferta fica <strong>pendente de
              moderação</strong>, marcada em todos os cards — nunca completa e nunca com print fabricado.
            </p>
          </GuideCard>
          <GuideCard title="Escala da base — o máximo verificável, sem teto por rodada">
            <p>
              Não há limite de ofertas por rodada, por país ou por nicho: a rodada salva{" "}
              <strong>todas</strong> as que cumprirem a régua, uma a uma, assim que cada uma é confirmada
              — se uma fonte bloquear no meio, o que já foi salvo fica. A coleta começa pelas páginas de
              anunciante de maior volume (uma página rende várias ofertas) e não reconfirma o que já está
              completo, para a rodada render o máximo de ofertas novas.
            </p>
            <p>
              A leitura continua quase instantânea com centenas na base: Dashboard com carrosséis em
              janela (8 cards por vez), busca e filtros locais sobre a base já carregada e Biblioteca
              paginada de 12 em 12 por país, modelo, nicho, cloaker e volume. Cada oferta nova só entra
              com fonte aberta e conferida, país de veiculação, data e link — a base cresce no ritmo do
              que é verificável, rodada após rodada, sem promessa de infinito.
            </p>
          </GuideCard>
        </div>
        <div className="space-y-3">
          <GuideCard title="Como o detector de cloaking funciona (white × black)">
            <p>
              <strong>Cloaking</strong> é servir conteúdos diferentes para públicos diferentes a partir do mesmo
              anúncio/URL. A <strong>white page</strong> é a página limpa/de fachada que revisão, robôs ou uma
              visita direta veem; a <strong>black page</strong> (money page) é a oferta real que quem clica no
              anúncio vê. O anunciante usa isso para esconder a oferta verdadeira de revisores e de
              clonadores/modeladores.
            </p>
            <p>
              <strong>Não é cloaking por si só:</strong> ter dois ou mais anúncios da mesma oferta; vender a
              mesma oferta numa VSL e numa landing page; preço atrás de quiz, onboarding ou WhatsApp; domínio
              ou marca divergente. Isso é pista para investigar — nunca a conclusão.
            </p>
            <p>A investigação usa só fontes públicas e navegação normal:</p>
            <ul className="list-disc space-y-1 pl-5">
              <li>Biblioteca de Anúncios da Meta (Facebook/Instagram): o anúncio e o destino cadastrado;</li>
              <li>TikTok Creative Center e Biblioteca de Conteúdo Comercial: criativo e destino públicos;</li>
              <li>YouTube e Instagram públicos e busca do Google: páginas, canais e versões públicas da oferta;</li>
              <li>visita direta normal à URL, para registrar a white page quando ela é pública.</li>
            </ul>
            <p>
              Cada suspeita guarda, separados: <strong>link do anúncio</strong>, <strong>link da white
              page</strong> (página original/fachada) e <strong>link da black page</strong> (oferta real) —
              cada um só quando público e verificável — mais a evidência da divergência e o nível de certeza.
              “Confirmado” exige white + black públicas e a divergência descrita. O app <strong>não contorna
              cloaker</strong>: nada de spoofing de IP, user-agent ou localização, nada de fingir ser revisor —
              se a black page não for pública, ela fica registrada como “não identificada publicamente”.
            </p>
          </GuideCard>
          <GuideCard title="Acesso ao Minerador">
            <p>
              O Minerador abre direto, sem tela de login: é só abrir o app para usar o Dashboard,
              o ranking, a biblioteca e o radar. As ofertas, anotações e o histórico de atualizações
              ficam salvos na base do próprio app.
            </p>
          </GuideCard>
          <GuideCard title="Radar Profissional — alcance global máximo (30 min, piso de 200 por país)">
            <p>
              O radar não é uma busca avulsa: é uma <strong>operação contínua</strong>. A rodada automática
              roda a cada <strong>30 minutos (~48 rodadas/dia)</strong> trazendo mais ofertas e{" "}
              <strong>atualizando ranks e scores</strong> das ofertas revisitadas, e cada rodada salva
              cada oferta <strong>assim que ela é confirmada</strong> — se uma fonte bloquear no meio, o
              que já entrou fica na base. A <strong>barrinha de atualização</strong> no topo desta aba
              mostra quantas ofertas a rodada encontrou e o progresso da base, país a país.
            </p>
            <p>
              <strong>Alcance global máximo, com piso de 200 ofertas por país:</strong> não existe fatia
              rotativa nem teto para a base — o piso de <strong>200 por país</strong> (Brasil, EUA,
              Portugal, Itália, Espanha, França e México primeiro) é a meta mínima de acúmulo de cada
              país, nunca um limite: país que passou de 200 continua recebendo ofertas novas.{" "}
              <strong>Cada</strong> atualização é uma
              varredura global: <strong>todos os países</strong> disponíveis nas fontes, na mesma rodada,
              com as 3 ondas juntas — <strong>Longevas</strong> (anúncios rodando há 30+ dias — quem anuncia
              há meses está vendendo, mesmo com 10–20 ads), <strong>Volume</strong> (páginas-mãe de
              anunciante: uma página aberta rende várias ofertas de uma vez) e{" "}
              <strong>Explosão & cross-country</strong> (criativos novos dos últimos 7 dias e a mesma oferta
              em 2+ países). A rodada busca o máximo que der em cada país e só para por limite real da
              fonte (login, bloqueio, amostra parcial, fim da paginação pública) — nunca por cota. Oferta
              boa com 10, 15 ou 20 ads entra quando longevidade ou tendência sustenta o sinal — não existe
              corte de 50+ ads.
            </p>
            <p>
              <strong>Checkpoint obrigatório:</strong> toda rodada fecha o resumo com a linha “CHECKPOINT:
              parei em …, retomar primeiro: …” — a rodada seguinte segue global e máxima, mas retoma esse
              ponto logo no início, sem perder o que a anterior alcançou. Rodada que rende pouco precisa
              explicar, fonte a fonte e país a país, o que limitou. O painel “Atualizar o radar” no topo
              desta aba dispara a mesma varredura global na hora, com foco opcional. Fonte que exige login
              ou bloqueia entra como limitação — nunca é contornada nem inventada.
            </p>
          </GuideCard>
          <GuideCard title="Completar ofertas pendentes (acesso total)">
            <p>
              Ofertas que entraram por uma página pública — sem a contagem da Biblioteca confirmada —
              ficam com <strong>ads não confirmados</strong> (o 0 da base nunca é exibido como “zero
              anúncios”), e ofertas sem print ficam <strong>pendentes de moderação</strong>. O botão
              “Completar ofertas pendentes” (nesta aba, no painel do radar) dispara uma rodada que
              revisita cada oferta incompleta de <strong>qualquer país</strong>, abre o anúncio e a
              página dela e preenche o mesmo que as ofertas brasileiras receberam: link do anunciante,
              link da página, <strong>link direto da VSL</strong> quando o funil tem página de VSL
              própria, catálogo da página e funil descritos, contagem de ads quando a Biblioteca a
              mostra publicamente e a prova visual. Só entra o que a fonte pública confirmar — o que
              não confirmar continua pendente, com o motivo registrado.
            </p>
          </GuideCard>
          <GuideCard title="Aba Modelar — diferente do Ranking">
            <p>
              O Ranking ordena pelo score de escala (quem já roda muito anúncio). A aba{" "}
              <strong>Modelar</strong> é uma <strong>seleção curada para rodar em outros países</strong>{" "}
              (Latam, França, Espanha, Itália e outros): cada selecionada teve anúncio, anunciante,
              página e copy reverificados ponto a ponto, com países-alvo, como localizar a oferta e o
              erro da página original para corrigir na sua versão. Fora da seleção, a aba mostra todas
              as candidatas ordenadas pelo potencial de modelagem. Modelar é estudar a estrutura e
              criar com ângulo próprio, não copiar a peça do anunciante — e potencial não promete
              venda nem ROAS.
            </p>
          </GuideCard>
          <GuideCard title="Criativos dos anunciantes">
            <p>
              Ficam na ficha de cada oferta, logo abaixo da Classificação: toque em{" "}
              <strong>“Coletar criativos desta oferta”</strong> e a agente registra todos os
              anúncios/criativos públicos dela, com link para a Biblioteca de cada plataforma.
              Quando o arquivo do criativo é público e o download é permitido, a ficha baixa o
              arquivo original, sem marca d'água — um por um ou todos de uma vez. O dossiê da
              oferta (.md), com links, análise e suas anotações, continua na ficha também.
            </p>
          </GuideCard>
        </div>
      </div>
    </div>
  );
}

/* ---------- Navegação ---------- */

const NAV_GROUPS: { title: string; items: { id: Tab; label: string; Icon: typeof LayoutDashboard }[] }[] = [
  {
    title: "Radar",
    items: [
      { id: "dashboard", label: "Dashboard", Icon: LayoutDashboard },
      { id: "ranking", label: "Ranking", Icon: Trophy },
      { id: "escalando", label: "Escalando", Icon: TrendingUp },
      { id: "modelar", label: "Modelar", Icon: Layers },
      { id: "criativos", label: "Criativos", Icon: Clapperboard },
      { id: "tendencias", label: "Tendências", Icon: Globe2 },
    ],
  },
  {
    title: "Biblioteca",
    items: [
      { id: "buscar", label: "Biblioteca", Icon: Search },
      { id: "salvos", label: "Swipe file", Icon: Bookmark },
    ],
  },
  {
    title: "Sistema",
    items: [{ id: "acessos", label: "Acessos e fontes", Icon: KeyRound }],
  },
];

const ALL_TABS = NAV_GROUPS.flatMap((g) => g.items);

function tabBadge(id: Tab, offers: Offer[]): string | null {
  switch (id) {
    case "dashboard":
      // A vitrine do Dashboard só tem ofertas completas — o selo mostra
      // esse número, não o total da base (o total aparece na moderação).
      return String(offers.filter(isCompleteOffer).length);
    case "ranking":
      return String(offers.filter((o) => o.status === "validada").length);
    case "escalando":
      return String(offers.filter((o) => o.ads_active >= 150).length);
    case "modelar":
      return String(CURATED_MODELS.filter((c) => offers.some((o) => o.id === c.id)).length);
    case "criativos":
      return String(offers.filter((o) => o.ads_active >= 20).length);
    case "salvos":
      return String(offers.filter((o) => o.saved).length);
    case "tendencias":
      // Histórias vivem em outra consulta; sem selo aqui para não mostrar
      // um número que não é a contagem de histórias.
      return null;
    default:
      return null;
  }
}

type ThemeProps = {
  theme: ThemeMode;
  onTheme: (t: ThemeMode) => void;
  bg: BgId;
  onBg: (b: BgId) => void;
  customBg: string | null;
  onCustomBg: (dataUrl: string | null) => void;
};

function Sidebar({
  tab, setTab, offers, theme, onTheme, bg, onBg, customBg, onCustomBg,
}: {
  tab: Tab;
  setTab: (t: Tab) => void;
  offers: Offer[];
} & ThemeProps) {
  const alerts = offers.filter(
    (o) => o.cloaker_signal === "suspeito" || o.cloaker_signal === "forte",
  ).length;
  const totalAds = offers.reduce((s, o) => s + o.ads_active, 0);
  // Sidebar única para todas as abas: segue o tema escolhido (sol = branca,
  // lua = preta) pelas variáveis --sidebar/--nav-* do theme.css.
  return (
    <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r border-[var(--sidebar-border)] bg-[var(--sidebar)] lg:flex">
      <div className="flex items-center gap-3 px-6 pb-2 pt-6">
        <span className="flex h-[42px] w-[42px] items-center justify-center rounded-[13px] bg-[var(--dash-btn)] text-white">
          <Radar size={20} aria-hidden />
        </span>
        <span className="leading-tight">
          <span className="font-display block text-[19px] font-extrabold text-[var(--sidebar-text)]">Minerador</span>
          <span className="block text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--sidebar-dim)]">Radar de ofertas</span>
        </span>
      </div>
      <nav aria-label="Seções do minerador" className="flex-1 overflow-y-auto px-3.5 py-4">
        {NAV_GROUPS.map((group) => (
          <div key={group.title} className="mb-5">
            <p className="px-2.5 pb-2 text-[11px] font-bold uppercase tracking-[0.07em] text-[var(--sidebar-dim)]">
              {group.title === "Radar" ? "Menu principal" : group.title}
            </p>
            <ul className="space-y-1">
              {group.items.map(({ id, label, Icon }) => {
                const active = tab === id;
                const badge = tabBadge(id, offers);
                return (
                  <li key={id}>
                    <button
                      type="button"
                      onClick={() => setTab(id)}
                      aria-current={active ? "page" : undefined}
                      className={`relative flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-[15px] transition-colors ${
                        active
                          ? "bg-[var(--nav-active-bg)] font-bold text-[var(--nav-active-text)]"
                          : "font-medium text-[var(--sidebar-text)] hover:bg-[var(--nav-badge-bg)]"
                      }`}
                    >
                      {active && <span className="absolute left-0 top-1/2 h-7 w-1 -translate-y-1/2 rounded-full bg-[var(--nav-active-bar)]" aria-hidden />}
                      <Icon size={17} aria-hidden />
                      <span className="flex-1 text-left">{label}</span>
                      {badge != null && (
                        <span className={`font-mono2 rounded-md px-1.5 py-0.5 text-xs font-bold ${active ? "bg-[var(--nav-badge-active-bg)] text-[var(--nav-active-text)]" : "bg-[var(--nav-badge-bg)] text-[var(--sidebar-dim)]"}`}>
                          {badge}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="space-y-3 px-5 pb-5">
        <div className="rounded-2xl bg-[var(--surface2)] p-3.5 ring-1 ring-[var(--border)]">
          <p className="flex items-center gap-1.5 text-[13px] font-bold text-[var(--sidebar-text)]">
            <ShieldCheck size={14} aria-hidden className="text-[var(--warn)]" /> Radar protegido
          </p>
          <p className="mt-1 text-xs leading-relaxed text-[var(--sidebar-dim)]">
            Fontes públicas verificadas · {alerts > 0 ? `${alerts} sinal(is) de cloaker para investigar` : "sem sinal suspeito nesta leva"}
          </p>
          <p className="mt-1 text-xs text-[var(--sidebar-dim)]">Snapshot 06/12/2026 · ~{fmtInt(totalAds)} ads (est.)</p>
        </div>
        <div>
          <p className="px-1 pb-1.5 text-[11px] font-bold uppercase tracking-[0.07em] text-[var(--sidebar-dim)]">
            Aparência
          </p>
          <ThemeControls theme={theme} onTheme={onTheme} bg={bg} onBg={onBg} customBg={customBg} onCustomBg={onCustomBg} />
        </div>
      </div>
    </aside>
  );
}

function MobileNav({
  tab, setTab, offers, theme, onTheme, bg, onBg, customBg, onCustomBg,
}: {
  tab: Tab;
  setTab: (t: Tab) => void;
  offers: Offer[];
} & ThemeProps) {
  return (
    <div className="sticky top-0 z-40 border-b border-[var(--sidebar-border)] bg-[var(--sidebar)] lg:hidden">
      <div className="flex items-center gap-2.5 px-4 pt-4">
        <span className="rounded bg-[var(--dash-btn)] p-1.5 text-white">
          <Radar size={17} aria-hidden />
        </span>
        <span className="font-display flex-1 text-base font-extrabold text-[var(--sidebar-text)]">
          Minerador
          <span className="ml-2 text-xs font-semibold text-[var(--sidebar-dim)]">snapshot 06/12/2026</span>
        </span>
        <ThemeControls theme={theme} onTheme={onTheme} bg={bg} onBg={onBg} customBg={customBg} onCustomBg={onCustomBg} compact />
      </div>
      <nav aria-label="Seções do minerador" className="overflow-x-auto px-3 pb-3 pt-2">
        <div className="flex gap-1.5">
          {ALL_TABS.map(({ id, label, Icon }) => {
            const active = tab === id;
            const badge = tabBadge(id, offers);
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                aria-current={active ? "page" : undefined}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-semibold ${
                  active
                    ? "bg-[var(--nav-active-bg)] text-[var(--nav-active-text)]"
                    : "bg-[var(--nav-badge-bg)] text-[var(--sidebar-text)]"
                }`}
              >
                <Icon size={15} aria-hidden /> {label}
                {badge != null && <span className="font-mono2 rounded bg-black/20 px-1 text-xs font-bold">{badge}</span>}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

/* ---------- App ---------- */

/* ---------- Componentes memorizados (velocidade) ----------
 * As abas e os cards só redesenham quando as OFERTAS mudam de verdade
 * (nova rodada do radar, salvar, editar). Abrir/fechar a ficha, trocar
 * de aba ou mostrar um aviso NÃO redesenha a lista inteira por trás —
 * com centenas de ofertas, é isso que mantém tudo quase instantâneo.
 * Funciona porque o App passa callbacks estáveis (useCallback) e a
 * lista de ofertas mantém a mesma referência enquanto o cache vale. */
const DashboardViewMemo = memo(DashboardView);
const RankingViewMemo = memo(RankingView);
const EscalandoViewMemo = memo(EscalandoView);
const ModelarViewMemo = memo(ModelarView);
const BibliotecaViewMemo = memo(BibliotecaView);
const CriativosViewMemo = memo(CriativosView);
const TendenciasViewMemo = memo(TendenciasView);
const SalvosViewMemo = memo(SalvosView);
const AcessosViewMemo = memo(AcessosView);
const SidebarMemo = memo(Sidebar);
const MobileNavMemo = memo(MobileNav);
const DetailSheetMemo = memo(DetailSheet);
const DashOfferCardMemo = memo(DashOfferCard);
const LibraryCardMemo = memo(LibraryCard);
const CompactRowMemo = memo(CompactRow);

export function App() {
  const queryClient = useQueryClient();
  const [theme, setTheme] = useState<ThemeMode>(loadThemeMode);
  const [bg, setBg] = useState<BgId>(loadBgId);
  const [customBg, setCustomBg] = useState<string | null>(loadCustomBg);
  const [tab, setTab] = useState<Tab>("dashboard");
  const [selected, setSelected] = useState<Offer | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [preset, setPreset] = useState<TagFilter | null>(null);
  const seededRef = useRef(false);

  // Tema (sol/lua) e fundo animado: aplicados no <html> para o CSS trocar
  // todas as variáveis de cor, e salvos neste aparelho.
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    try {
      localStorage.setItem("minerador-theme", theme);
    } catch {
      /* aparelho sem storage: o tema vale só nesta sessão */
    }
  }, [theme]);

  useEffect(() => {
    document.documentElement.dataset.bg = bg;
    try {
      localStorage.setItem("minerador-background", bg);
    } catch {
      /* idem */
    }
  }, [bg]);

  const offersQuery = useQuery({
    queryKey: ["offers"],
    queryFn: () => api.listOffers({}),
    // A base muda por rodada (a cada 30 min ou a pedido) e a usuária
    // cobrou que a informação CHEGUE sem fechar e reabrir o app: com
    // 5 min de cache e nenhuma reconsulta automática, oferta salva pela
    // rodada ficava invisível na tela aberta — parecia que a mineração
    // não tinha trazido nada. Agora: 1 min de cache, reconsulta ao
    // voltar o foco e reconsulta automática a cada 2 min com o app
    // aberto. Buscar/filtrar seguem locais sobre o cache (instantâneo);
    // salvar, editar e pedir rodada nova invalidam na hora, como antes.
    staleTime: 60_000,
    refetchOnWindowFocus: true,
    refetchInterval: 120_000,
  });
  const offers = offersQuery.data?.offers ?? [];

  const seed = useMutation({
    mutationFn: () => api.seedOffers({}),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["offers"] }),
  });

  useEffect(() => {
    if (offersQuery.isSuccess && offers.length === 0 && !seededRef.current) {
      seededRef.current = true;
      seed.mutate();
    }
  }, [offersQuery.isSuccess, offers.length, seed]);

  const toggleSave = useMutation({
    mutationFn: (o: Offer) => api.setSaved({ id: o.id, saved: !o.saved }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["offers"] }),
    onError: (e) => setSaveError(e instanceof Error ? e.message : String(e)),
  });

  const selectedFresh = selected ? (offers.find((o) => o.id === selected.id) ?? null) : null;

  // Callbacks estáveis: são o que permite às abas e cards memorizados
  // não redesenharem quando só o estado do App muda (ficha aberta etc.).
  const { mutate: mutateToggleSave } = toggleSave;
  const handleToggleSave = useCallback((o: Offer) => mutateToggleSave(o), [mutateToggleSave]);
  const openNewOffer = useCallback(() => {
    setTab("buscar");
    setFormOpen(true);
  }, []);
  const handleTagFilter = useCallback((f: TagFilter) => {
    setPreset(f);
    setSelected(null);
    setTab("buscar");
  }, []);
  const closeSheet = useCallback(() => setSelected(null), []);

  // Sem porta de login (decisão da usuária, 06/12/2026): o Minerador abre
  // direto no Dashboard, sem pedir e-mail nem senha.
  return (
    <div className="relative min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <AnimatedBackground bg={bg} customBg={customBg} />
      <SafeAreaTopScrim backgroundColor="var(--sidebar)" />
      <SidebarMemo tab={tab} setTab={setTab} offers={offers} theme={theme} onTheme={setTheme} bg={bg} onBg={setBg} customBg={customBg} onCustomBg={setCustomBg} />
      <MobileNavMemo tab={tab} setTab={setTab} offers={offers} theme={theme} onTheme={setTheme} bg={bg} onBg={setBg} customBg={customBg} onCustomBg={setCustomBg} />

      <div className="relative z-10 lg:pl-64">
        <main className="mx-auto w-full max-w-[1400px] px-4 py-4 sm:px-6 lg:px-8 lg:py-6">
          {saveError && (
            <p className="mb-4 rounded-lg bg-[var(--danger-soft)] px-3 py-2 text-sm font-medium text-[var(--danger)]">
              Não deu para salvar: {saveError}
            </p>
          )}

          {offersQuery.isPending || (offers.length === 0 && seed.isPending) ? (
            <p className="py-16 text-center text-sm text-[var(--dim)]">Carregando as ofertas mineradas…</p>
          ) : offersQuery.isError ? (
            <div className="py-16 text-center">
              <p className="text-sm text-[var(--danger)]">Não foi possível carregar as ofertas.</p>
              <button
                type="button"
                onClick={() => offersQuery.refetch()}
                className="mt-3 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-bold text-white"
              >
                Tentar de novo
              </button>
            </div>
          ) : (
            <>
              {tab === "dashboard" && (
                <DashboardViewMemo
                  offers={offers}
                  onOpen={setSelected}
                  onToggleSave={handleToggleSave}
                  goTo={setTab}
                  onNewOffer={openNewOffer}
                />
              )}
              {tab === "ranking" && (
                <RankingViewMemo offers={offers} onOpen={setSelected} onToggleSave={handleToggleSave} />
              )}
              {tab === "escalando" && (
                <EscalandoViewMemo offers={offers} onOpen={setSelected} onToggleSave={handleToggleSave} />
              )}
              {tab === "modelar" && (
                <ModelarViewMemo offers={offers} onOpen={setSelected} onToggleSave={handleToggleSave} />
              )}
              {tab === "buscar" && (
                <BibliotecaViewMemo
                  offers={offers}
                  onOpen={setSelected}
                  onToggleSave={handleToggleSave}
                  formOpen={formOpen}
                  setFormOpen={setFormOpen}
                  preset={preset}
                />
              )}
              {tab === "criativos" && <CriativosViewMemo offers={offers} onOpen={setSelected} />}
              {tab === "tendencias" && <TendenciasViewMemo offers={offers} onOpen={setSelected} />}
              {tab === "salvos" && (
                <SalvosViewMemo offers={offers} onOpen={setSelected} onToggleSave={handleToggleSave} />
              )}
              {tab === "acessos" && <AcessosViewMemo offers={offers} />}
            </>
          )}
        </main>
      </div>

      {selectedFresh && (
        <DetailSheetMemo
          key={selectedFresh.id}
          offer={selectedFresh}
          onClose={closeSheet}
          onToggleSave={handleToggleSave}
          onTagFilter={handleTagFilter}
        />
      )}
    </div>
  );
}
