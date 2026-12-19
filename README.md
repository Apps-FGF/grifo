# G_rifo (Grifo)

App de conhecimento pessoal da família **G./LAB**. *Grifar = destacar o que importa.* Marca: azul `#4a7bf7` só nos acentos (e no "_" do nome), fundo preto/grafite, fonte Jost (em `fonts/`), ícone do G sublinhado com a caneta em `icons/`.

Endereço do app: **https://apps-fgf.github.io/grifo/**

O G_rifo usa a mesma base do G/inga ([apps-fgf/ginga](https://github.com/apps-fgf/ginga)) e do G+iro ([apps-fgf/giro](https://github.com/apps-fgf/giro)), branch `gh-pages`: mesma stack, mesmo jeito de salvar dados e mesmo deploy. Só mudam a cor e as funcionalidades.

## Como funciona

- App instalável (PWA) em HTML/CSS/JS puro, sem build, publicado pelo GitHub Pages a partir do branch `main` (no G/inga e no G+iro é o `gh-pages`).
- **Sem servidor e sem banco central.** Duas formas de entrar:
  - **Google**: os dados ficam numa planilha "Grifo - dados" no Google Drive da pessoa. Permissão pedida: só `drive.file`.
  - **Sem conta**: nome + PIN, dados só no navegador do aparelho (`localStorage`, chave `grifo-local-<id>`), com backup e restauração em `.json`.
- Funciona sem internet: salva no aparelho e sincroniza com a planilha quando houver conexão.

## Funcionalidades (V1)

- **Grifos** de quatro tipos: nota, citação, link e ideia. Cada um tem título, texto, fonte, página, link, coleção, tags e favorito.
- **Fontes**: livro, artigo, vídeo, podcast, curso, site ou outro, com autor e link.
- **Coleções e pastas**: 5 coleções prontas (Estudos, Trabalho, Leituras, Ideias, Pessoal), pastas dentro delas e ícones para as duas.
- **Início**: números do acervo, botão Novo grifo, "Para relembrar" (um grifo por dia) e os últimos grifos.
- **Biblioteca**: busca por palavra-chave (sem diferenciar acentos, com "frase exata" e #tag), filtros por tipo, favoritos, tag e coleção, e as palavras achadas com marca-texto.
- **Texto formatado** (0.2.0): negrito, itálico, sublinhado, marca-texto, código, link, títulos, cor, listas, checklist, citação, linha, bloco de código, desfazer e limpar. Salvo em Markdown na planilha.
- **Leitura**: abre o grifo inteiro, com Favoritar, Copiar (texto pronto com a fonte) e Editar.

## Documentação

Tudo em [`docs/`](docs/README.md): visão do produto, identidade visual, dados, arquitetura, decisões e como publicar. O histórico de versões fica no [CHANGELOG.md](CHANGELOG.md).
