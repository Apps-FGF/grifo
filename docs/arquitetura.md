# Arquitetura

Mesma base do G/inga e do G+iro: PWA em HTML/CSS/JS puro, sem build, sem servidor.

## Arquivos

| Arquivo | O que é |
| --- | --- |
| `index.html` | Telas (entrar, boas-vindas, Início, Biblioteca, Cadastros, Perfil), folha que sobe de baixo e ícones em `<symbol>` |
| `app.js` | Toda a lógica: login, sincronização com o Drive, cadastros, grifos, busca |
| `texto-rico.js` | Editor do texto (barra de formatação, `contenteditable`) e conversão Markdown ↔ HTML. O HTML é sempre gerado a partir do Markdown escapado, só com as tags conhecidas |
| `styles.css` | Tema escuro da família com o azul do G_rifo (seção "G_rifo" no fim) |
| `config.js` | ID do cliente Google (o mesmo dos outros apps). Vazio = só "sem conta" |
| `sw.js` | Service worker: offline e aviso de nova versão (trocar `CACHE` a cada versão) |
| `manifest.webmanifest`, `icons/`, `fonts/` | Instalação, ícones e Jost |
| `privacidade.html`, `termos.html` | Páginas para a tela de consentimento do Google |
| `docs/` | Esta documentação |

## Fluxo de dados

1. Tudo é salvo primeiro no aparelho (`estado`) e, no modo Google, entra numa **fila** (`add`/`del`).
2. `sincronizar()` acha ou cria a planilha, envia a fila e baixa tudo de novo.
3. Sem internet, a fila espera; o status embaixo do menu avisa.

## Telas e navegação

`SECOES` no `app.js` define título, ícone, tela pai (botão voltar) e bloco de cada tela. `irPara()` troca a tela e `desenhar()` redesenha a atual.

## Onde mexer para…

- **Novo campo num grifo**: coluna em `TABELAS.Grifos`, campo em `abrirGrifo()`, exibição em `abrirLeitura()`/`itemGrifo()`, busca em `textoDeBusca()`.
- **Novo cadastro**: aba em `TABELAS` e `CHAVES`, entrada em `CADASTROS` e em `SECOES`, botão na grade do Início.
- **Pastas e ícones**: `ICONES`, `escolherIcone()`, `CAD_PASTA`, telas `colecao` e `pasta` (`desenharColecao()`, `desenharPasta()`) no `app.js`.
- **Busca**: `lerBusca()` (palavras, "frases" e #tags), `filtrados()` e `destacar()` (marca-texto nas palavras achadas) no `app.js`.
- **Nova opção de formatação**: botão em `BOTOES` e ação em `ACOES` (`texto-rico.js`), leitura em `paraHtml()`/`inline()` e gravação em `paraMarkdown()`/`inlineMd()`.
- **Nova tela**: bloco `data-secao` no `index.html`, entrada em `SECOES`, função `desenharX()` chamada em `desenhar()`.
