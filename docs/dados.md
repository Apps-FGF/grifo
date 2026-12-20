# Dados

Definidos em `TABELAS` no `app.js`. No modo Google, cada tabela é uma aba da planilha **"Grifo - dados"**; no modo sem conta, uma lista no `localStorage`. O app cria abas e colunas que faltarem na próxima sincronização.

| Aba | Colunas |
| --- | --- |
| `Grifos` | id, tipo, titulo, texto, fonte_id, fonte, pagina, link, colecao_id, colecao, tags, favorito, criado_em, registrado_em, pasta_id, pasta |
| `Fontes` | id, titulo, tipo, autor, link, registrado_em |
| `Colecoes` | id, nome, registrado_em, icone |
| `Pastas` | id, nome, colecao_id, icone, registrado_em |
| `Preferencias` | id, chave, valor, registrado_em |

## Regras

- **Colunas novas entram sempre no fim da aba.** O app lê as linhas pela posição das colunas; inserir no meio desalinharia as linhas antigas.
- Pastas (0.4.0): um nível só, dentro de uma coleção. `pasta` guarda o nome da época, como `colecao`. `icone` é um dos nomes de `ICONES` no `app.js` (vazio = ícone padrão; as coleções prontas têm ícone próprio).

- `tipo` do grifo: `nota`, `citacao`, `link` ou `ideia`.
- `tipo` da fonte: `livro`, `artigo`, `video`, `podcast`, `curso`, `site` ou `outro`.
- `fonte` e `colecao` guardam o **nome da época**: renomear ou apagar o cadastro não muda os grifos antigos.
- `texto`: em **Markdown** (desde a 0.2.0), para continuar legível na planilha:
  `**negrito**`, `*itálico*`, `++sublinhado++`, `==marca-texto==`, `` `código` ``, `[texto](https://link)`, `{azul}texto{/azul}` (cores: azul, celeste, cinza, vermelho);
  linhas `# título`, `## subtítulo`, `- item`, `1. item`, `- [ ] tarefa`, `- [x] feita`, `> citação`, `---` e blocos entre ```` ``` ````. Caracteres especiais digitados como texto vão escapados com `\`. Textos da 0.1.0 (sem marcação) continuam iguais.
- `tags`: texto em minúsculas separado por vírgula (`hábitos, foco`). O app tira `#`, espaços e repetidas. Desde a 0.5.0 o campo é em chips e o espaço separa as tags, então tags novas são uma palavra só; as antigas com espaço continuam valendo.
- `favorito`: `1` ou `0`.
- `criado_em`: data do grifo, não muda ao editar. `registrado_em`: data da última alteração (editar = apagar a linha antiga e incluir a nova).
- `link`: sempre `http`/`https`; o app completa `https://` quando falta.
- Envio para a planilha em modo `RAW`: um texto que começa com `=` continua texto (não vira fórmula).
- Coleções prontas têm id fixo (`col-estudos`, `col-trabalho`, `col-leituras`, `col-ideias`, `col-pessoal`) para dois aparelhos não duplicarem. A preferência `base_colecoes` marca que já foram criadas.
- Preferências usadas: `boas_vindas`, `base_colecoes`.

## Chaves no aparelho

Todas começam com `grifo-` (o G/inga, o G+iro e o G_rifo dividem o `localStorage` de `apps-fgf.github.io`).
