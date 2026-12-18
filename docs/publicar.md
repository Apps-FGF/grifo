# Publicar

## Primeira vez (uma vez só)

1. No GitHub, em **Settings › Pages** do repositório `Apps-FGF/grifo`, escolha **Deploy from a branch**, branch `main`, pasta `/ (root)`. (No G/inga e no G+iro o site sai do branch `gh-pages`; aqui o código vive no `main`, então é só apontar o Pages para ele.)
2. No **Google Cloud** (mesmo cliente OAuth do G/inga e G+iro), em *URIs de redirecionamento autorizadas* e *Origens JavaScript autorizadas*, inclua `https://apps-fgf.github.io/grifo/` (e `https://apps-fgf.github.io`).
3. Na tela de consentimento do Google, os links de privacidade e termos são `https://apps-fgf.github.io/grifo/privacidade.html` e `.../termos.html`.

## Cada versão nova

1. Suba `VERSAO` no `app.js` e o nome do `CACHE` no `sw.js` (ex.: `grifo-v0.2.0`).
2. Atualize o `CHANGELOG.md` e os arquivos de `docs/` que mudaram.
3. Abra o PR para o branch `main`. Ao fazer o merge, o GitHub Pages publica em ~1 minuto e quem está com o app aberto vê "Nova versão disponível".

## Testar no computador

Na pasta do projeto: `python3 -m http.server 8000` e abra `http://localhost:8000`. O modo "sem conta" funciona direto; o login Google só funciona no endereço publicado.
