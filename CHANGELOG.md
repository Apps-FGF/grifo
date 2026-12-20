# Changelog

Todas as mudanças do G_rifo, por versão. A versão aparece no Perfil e no nome do cache do `sw.js`.

## 0.5.0 · 20/12/2026

- **Tags em chips**: o espaço já fecha a tag (vírgula, `#` e Enter também). Cada tag vira um chip com × para tirar; apagar com o campo vazio tira a última.
- As tags já usadas aparecem embaixo do campo e vão sendo filtradas pelo que você digita; tocar inclui.
- Tags antigas com espaço no meio continuam valendo. A planilha não muda.

## 0.4.0 · 18/12/2026

- **Pastas dentro das coleções** (um nível: Coleção › Pasta › grifos).
- **Ícones** para coleções e pastas, escolhidos numa grade de 26 ícones de traço fino. As coleções prontas já vêm com ícone (Estudos, Trabalho, Leituras, Ideias, Pessoal).
- Biblioteca mostra as coleções em cartões com ícone, quantidade de grifos e de pastas. Tocar abre a coleção, com as pastas e os grifos fora das pastas; tocar na pasta abre os grifos dela.
- "Novo grifo nesta coleção/pasta" já vem com a coleção e a pasta escolhidas. No formulário, Coleção e Pasta ficam lado a lado.
- Mudar uma pasta de coleção leva os grifos dela junto. Apagar uma coleção apaga as pastas dela (os grifos ficam, com o nome gravado).
- A busca também procura no nome da pasta. A leitura e a lista mostram "Coleção › Pasta".
- Planilha: aba nova `Pastas`; colunas novas no fim de `Grifos` (`pasta_id`, `pasta`) e de `Colecoes` (`icone`).

## 0.3.0 · 18/12/2026

- Biblioteca: campo de **busca por palavra-chave** (título, texto, fonte, autor, tags e link), sem diferenciar acentos e maiúsculas.
- Busca por frase exata entre "aspas" e por `#tag` direto no campo (vale o começo da tag: `#est` acha `#estudo`).
- Filtro de **tag** no topo, ao lado do filtro de coleção (as tags mais usadas primeiro, com a quantidade).
- As palavras encontradas aparecem com marca-texto na lista, e a prévia do texto começa perto delas.

## 0.2.0 · 18/12/2026

- Início com um botão só, **Novo grifo** (o tipo é escolhido no formulário), no lugar de Nota e Grifar.
- No formulário, o texto passou a ser o último campo.
- Texto formatado com uma barra de duas linhas: negrito, itálico, sublinhado, marca-texto, código, link, título e subtítulo, cor (azul, celeste, cinza, vermelho), lista, lista numerada, checklist, citação, linha divisória, bloco de código, desfazer e limpar formatação.
- O texto é salvo em Markdown na planilha e aparece formatado na leitura e no "Para relembrar". Na lista e na busca vale o texto sem marcação.
- Na leitura, tocar numa tarefa do checklist marca ou desmarca e salva.
- Colar texto no editor traz só o texto (sem a formatação de sites e apps).
- Novo arquivo `texto-rico.js` (editor e conversão Markdown ↔ HTML).

## 0.1.0 · 18/12/2026

Primeira versão, reconstruída com a mesma estrutura do G/inga e do G+iro.

- Base copiada do G+iro: PWA sem build, entrar com Google (planilha "Grifo - dados" no Drive, só `drive.file`) ou sem conta (nome + PIN no aparelho), troca da forma de acesso, funcionamento offline com fila de sincronização, backup (.csv no Google, .json sem conta), aviso de nova versão.
- Marca G_rifo: azul `#4a7bf7`, ícone do G sublinhado com a caneta, wordmark G_rifo (só o "_" em azul).
- Grifos de quatro tipos (nota, citação, link, ideia) com título, texto, fonte, página, link, coleção, tags e favorito.
- Cadastro de fontes (livro, artigo, vídeo, podcast, curso, site, outro) e de coleções (5 prontas, editáveis).
- Início com números do acervo, "Para relembrar" e últimos grifos.
- Biblioteca com busca, filtros por tipo, favoritos, coleção e tags.
- Tela de leitura com Favoritar, Copiar e Editar.
- Política de privacidade e termos de uso do G_rifo.
