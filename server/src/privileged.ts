// Handlers privilegiados do Minerador.
//
// Único handler: gravar o snapshot estático dos dados do app
// (client/src/staticSnapshot.ts), gerado pela action exportStaticSnapshot
// a partir da base real. O site publicado sem backend (ex.: Vercel, que
// serve só o cliente estático) importa esse arquivo como reserva de dados
// quando as server actions não estão disponíveis. O destino é fixo —
// sempre esse arquivo dentro do diretório do app — e o handler recusa
// qualquer caminho que escape do diretório recebido.

import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import {
  definePrivilegedContracts,
  definePrivilegedHandlers,
  z,
} from "@hatch/space-sdk";

export const privileged = definePrivilegedContracts({
  writeStaticSnapshot: {
    request: z.object({
      space_dir: z.string().min(1),
      content: z.string().min(2),
    }),
    response: z.object({ ok: z.literal(true), bytes: z.number() }),
    timeoutMs: 30_000,
  },
});

export const privilegedHandlers = definePrivilegedHandlers(privileged, {
  async writeStaticSnapshot(args) {
    const root = resolve(args.space_dir);
    const target = resolve(join(root, "client", "src", "staticSnapshot.ts"));
    if (!target.startsWith(root + sep)) {
      throw new Error("Destino do snapshot fora do diretório do app.");
    }
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, args.content, "utf8");
    return { ok: true as const, bytes: Buffer.byteLength(args.content, "utf8") };
  },
});
