# SDK vendorizado (`@hatch/space-sdk` 0.19.0)

Esta pasta é o código-fonte do pacote `@hatch/space-sdk` (versão
0.19.0), incluído no repositório como arquivos de texto para o build
não depender de nenhum caminho local nem de arquivo binário: o
`package.json` da raiz aponta `"@hatch/space-sdk": "file:./vendor/space-sdk"`.

O pacote não é publicado no registro público do npm (consulta a
`registry.npmjs.org/@hatch/space-sdk` retorna 404), por isso a
vendorização em código é a forma de o repositório ser autossuficiente
no GitHub e na Vercel.

Conteúdo idêntico ao pacote original, com uma única omissão
deliberada: `dist/pdfjs-assets/` (mapas de caracteres `.bcmap`,
fontes `.pfb`/`.ttf` e módulos `.wasm` do visualizador de PDF) não
foi incluído porque são arquivos binários e este app não usa o
visualizador de PDF do SDK — nenhum arquivo do cliente ou do
servidor importa `@hatch/space-sdk/pdf`, e o empacotador só copia
esses assets quando o bundle usa o visualizador. Todo o restante
(JS, declarações de tipos, CSS, `package.json`, `styles.css`) está
byte a byte igual ao pacote instalado.
