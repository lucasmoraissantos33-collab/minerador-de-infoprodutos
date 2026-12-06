# Minerador de Infoprodutos

Radar profissional de ofertas low ticket: Dashboard, Ranking, ofertas
escalando, aba Modelar (modelagem internacional), Criativos, Tendências
com globo, Biblioteca, detector de sinais públicos de cloaking
(white page × black page) e atualização do radar a cada 30 minutos.

- **Repositório:** `lucasmoraissantos33-collab/minerador-de-infoprodutos`
- **Hospedagem:** Vercel, a partir deste repositório no GitHub
- **Stack:** React 19 + TypeScript + Tailwind CSS 4, build com Bun

## Estrutura do código-fonte

```
client/
  index.html          # título, descrição, Open Graph, tema antes da pintura
  build.mjs           # build do cliente (Bun + SDK do espaço)
  src/
    App.tsx           # o app inteiro (todas as abas)
    main.tsx          # entrada React
    api.ts            # cliente tipado das ações do servidor
    theme.css         # temas claro/escuro, fundos animados, carrosséis
    assets/offers/    # prints reais verificados das páginas das ofertas
server/
  src/actions.ts      # ações do servidor (ofertas, radar, tendências)
  src/schema.ts       # schema do banco (ofertas, tendências, rodadas)
drizzle/              # migrações SQL
vendor/
  space-sdk/          # SDK do app vendorizado como código-fonte (texto):
                      # o build não depende de nenhum caminho local
                      # desta máquina nem de arquivo binário
vercel.json           # configuração de deploy na Vercel (pronta)
package.json          # scripts e dependências
```

## Rodar e gerar o build localmente

Pré-requisito: [Bun](https://bun.sh) 1.3+.

```bash
bun install
bun run vercel-build   # gera client/dist (o mesmo build da Vercel)
bun run build          # servidor + cliente (dentro do ambiente Muse)
bun run typecheck      # confere os tipos (cliente e servidor)
```

O build que a Vercel executa é
`HATCH_SPACES_BUILD_DRIVER=1 bun run build:client`, com saída em
`client/dist` — declarado no `vercel.json` e no script `vercel-build`
do `package.json`. A variável `HATCH_SPACES_BUILD_DRIVER=1` avisa ao
empacotador do SDK que quem está dirigindo o build é a plataforma de
hospedagem (a Vercel), e não uma execução manual dentro do Muse.
Sem ela, o empacotador recusa rodar fora do pipeline do Muse.

Nenhuma dependência aponta para caminho local: o SDK do app
(`@hatch/space-sdk`, que não é publicado no npm) é consumido do
código-fonte vendorizado em `vendor/space-sdk/`, dentro do próprio
repositório — só arquivos de texto (JS, tipos e CSS), nenhum binário —
e o restante vem do registro público do npm. O build foi testado numa cópia limpa
do código-fonte (sem `node_modules`, sem caches e sem nenhum arquivo
desta máquina): `bun install` + o comando acima geraram o
`client/dist` completo.

## Publicar na Vercel a partir do GitHub (passo a passo)

1. **Suba este código para o repositório**
   `lucasmoraissantos33-collab/minerador-de-infoprodutos` (branch `main`).
   O `.gitignore` já exclui `node_modules`, builds, `app.db` e caches —
   só o código-fonte sobe.
2. **Na Vercel, importe o repositório:** painel da Vercel →
   **Add New → Project → Import Git Repository** → escolha
   `lucasmoraissantos33-collab/minerador-de-infoprodutos`.
   Se a Vercel pedir para conectar o GitHub, autorize o acesso a esse
   repositório e volte à importação.
3. **Confira as configurações do projeto** (a Vercel lê o `vercel.json`,
   então normalmente já vem preenchido):

   | Campo | Valor |
   | --- | --- |
   | Project Name | `minerador-de-infoprodutos` |
   | Framework Preset | Other |
   | Root Directory | `./` (raiz do repositório) |
   | Install Command | `bun install` |
   | Build Command | `HATCH_SPACES_BUILD_DRIVER=1 bun run build:client` |
   | Output Directory | `client/dist` |

4. **Clique em Deploy** e aguarde o build terminar. A Vercel mostra a
   URL pública do projeto ao final do deploy.
5. **Domínio (opcional):** no projeto, **Settings → Domains**, ligue o
   domínio escolhido e siga as instruções de DNS da própria Vercel.
6. **Atualizações seguintes:** cada push na branch `main` do GitHub
   dispara um deploy novo automaticamente. Para republicar sem push:
   **Deployments → ⋯ → Redeploy**.

### O que o `vercel.json` já configura

- Build e saída acima, `cleanUrls` e sem barra final.
- Rewrite de SPA: qualquer rota cai no `index.html` (menos `/assets/`).
- Cabeçalhos: `noindex` (o app fica fora dos buscadores, como pedido),
  `Referrer-Policy`, `nosniff` e cache imutável de 1 ano para `/assets/`.

### Observação honesta sobre os dados

As ofertas, o radar a cada 30 minutos e as ações do servidor vivem na
base do app (Muse). A publicação na Vercel leva a interface completa
do app; a base de ofertas continua sendo alimentada pelas rodadas do
radar neste app. Nenhuma URL pública é inventada neste guia: a URL
final é a que a Vercel mostrar no seu painel após o deploy.
