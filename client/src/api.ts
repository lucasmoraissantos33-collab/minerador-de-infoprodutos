// Typed RPC client. Types come straight from `server/src/actions.ts` — no
// codegen. `createActionClient` returns a proxy that POSTs `{action, args}`
// to `./actions` and returns the typed response.
//
// `import type { Actions }` is type-only by design: the client bundle never
// pulls in any server runtime (bun:sqlite, file APIs, etc.). With
// `verbatimModuleSyntax: true`, dropping `type` is a compile error.

import type { Actions } from "../../server/src/actions";
import {
  bytesToBase64,
  createActionClient,
  SpaceActionError,
  type ApiResponse,
} from "@hatch/space-sdk/client";
import { STATIC_SNAPSHOT } from "./staticSnapshot";

const remote = createActionClient<typeof Actions>();

// ---------------------------------------------------------------------------
// Reserva estática (snapshot)
//
// Dentro do Muse, as server actions respondem e nada muda. No site
// publicado só com o cliente estático (Vercel: sem backend e sem o banco
// do app), a chamada para `./actions` não encontra servidor — a resposta
// é a própria página (HTML) ou um 404, e o cliente do SDK rejeita com
// SpaceActionError de status 0/404. Nesses casos — e só nesses —, as
// leituras (listOffers, listTrendStories, listRefreshRuns, listCreatives
// e fetchCreativeFile) respondem com o snapshot embutido no build
// (client/src/staticSnapshot.ts, gerado da base real pela action
// exportStaticSnapshot). Erros de verdade vindos de um backend presente
// (validação, regra da action) continuam subindo para a interface, como
// sempre. Escrita nenhuma é simulada: salvar, editar, atualizar o radar
// etc. seguem chamando o backend e falhando sem ele, igual a hoje.
// ---------------------------------------------------------------------------

type OffersResult = ApiResponse<typeof remote, "listOffers">;
type StoriesResult = ApiResponse<typeof remote, "listTrendStories">;
type RunsResult = ApiResponse<typeof remote, "listRefreshRuns">;
type CreativesResult = ApiResponse<typeof remote, "listCreatives">;
type Creative = CreativesResult["creatives"][number];
type CreativeFetch = NonNullable<CreativesResult["latest_fetch"]>;
type CreativeFileResult = ApiResponse<typeof remote, "fetchCreativeFile">;

interface StaticSnapshotShape {
  generated_at: string;
  offers: OffersResult;
  trend_stories: StoriesResult;
  refresh_runs: RunsResult;
  creatives: Creative[];
  latest_fetches: Record<string, CreativeFetch>;
}

const SNAPSHOT = STATIC_SNAPSHOT as StaticSnapshotShape;

// Backend indisponível = a chamada nem chegou a uma action: erro de rede
// ou de leitura da resposta (status 0), ou o endpoint não existe no host
// estático (404/405/501). Qualquer outro SpaceActionError nasceu de um
// backend presente (validação, regra da action) e não vira reserva.
function isBackendUnavailable(error: unknown): boolean {
  if (error instanceof SpaceActionError) {
    return (
      error.status === 0 ||
      error.status === 404 ||
      error.status === 405 ||
      error.status === 501
    );
  }
  return true;
}

async function readWithSnapshot<T>(
  call: () => Promise<T>,
  fallback: () => T | Promise<T>,
): Promise<T> {
  try {
    return await call();
  } catch (error) {
    if (!isBackendUnavailable(error)) throw error;
    return fallback();
  }
}

// Download de criativo sem backend: baixa o arquivo público direto da
// fonte (a mesma media_url pública registrada na base) e monta a mesma
// resposta da action fetchCreativeFile. As recusas da action são
// repetidas aqui com as mesmas mensagens: sem download liberado ou sem
// arquivo público, nada é baixado.
async function fetchCreativeFileFromSnapshot(id: number): Promise<CreativeFileResult> {
  const creative = SNAPSHOT.creatives.find((c) => c.id === id);
  if (!creative) throw new Error("Criativo não encontrado.");
  if (!creative.download_allowed || !creative.media_url) {
    throw new Error(
      "Este criativo não tem download liberado: o arquivo não é público para baixar. Ele pode ser visto na biblioteca pública pelo link do anúncio.",
    );
  }
  const url = creative.media_url;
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
    filename: `criativo-oferta-${creative.offer_id}-${creative.id}.${ext}`,
    mime_type: mime,
    data_base64: bytesToBase64(new Uint8Array(buf)),
  };
}

export const api: typeof remote = new Proxy(remote, {
  get(target, prop) {
    switch (prop) {
      case "listOffers":
        return (args: { [key: string]: never }) =>
          readWithSnapshot(() => target.listOffers(args), () => SNAPSHOT.offers);
      case "listTrendStories":
        return (args: { [key: string]: never }) =>
          readWithSnapshot(
            () => target.listTrendStories(args),
            () => SNAPSHOT.trend_stories,
          );
      case "listRefreshRuns":
        return (args: { [key: string]: never }) =>
          readWithSnapshot(
            () => target.listRefreshRuns(args),
            () => SNAPSHOT.refresh_runs,
          );
      case "listCreatives":
        return (args: { offer_id: number }) =>
          readWithSnapshot(
            () => target.listCreatives(args),
            () => ({
              creatives: SNAPSHOT.creatives.filter((c) => c.offer_id === args.offer_id),
              latest_fetch: SNAPSHOT.latest_fetches[String(args.offer_id)] ?? null,
            }),
          );
      case "fetchCreativeFile":
        return (args: { id: number }) =>
          readWithSnapshot(
            () => target.fetchCreativeFile(args),
            () => fetchCreativeFileFromSnapshot(args.id),
          );
      default:
        return Reflect.get(target, prop);
    }
  },
});

// Re-exported for convenience so client code can do
//
//     import { api, type ApiResponse } from "./api";
//     type Article = ApiResponse<typeof api, "listArticles">["articles"][number];
//
// They are also available directly from "@hatch/space-sdk/client".
export type { ApiRequest, ApiResponse } from "@hatch/space-sdk/client";
