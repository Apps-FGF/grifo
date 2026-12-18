# Dados

Definidos em `TABELAS` no `app.js`. No modo Google, cada tabela é uma aba da planilha **"Grifo - dados"**; no modo sem conta, uma lista no `localStorage`. O app cria abas e colunas que faltarem na próxima sincronização.

| Aba | Colunas |
| --- | --- |
| `Grifos` | id, tipo, titulo, texto, fonte_id, fonte, pagina, link, colecao_id, colecao, tags, favorito, criado_em, registrado_em |
| `Fontes` | id, titulo, tipo, autor, link, registrado_em |
| `Colecoes` | id, nome, registrado_em |
| `Preferencias` | id, chave, valor, registrado_em |

## Regras

- `tipo` do grifo: `nota`, `citacao`, `link` ou `ideia`.
- `tipo` da fonte: `livro`, `artigo`, `video`, `podcast`, `curso`, `site` ou `outro`.
- `fonte` e `colecao` guardam o **nome da época**: renomear ou apagar o cadastro não muda os grifos antigos.
- `tags`: texto em minúsculas separado por vírgula (`hábitos, foco`). O app tira `#`, espaços e repetidas.
- `favorito`: `1` ou `0`.
- `criado_em`: data do grifo, não muda ao editar. `registrado_em`: data da última alteração (editar = apagar a linha antiga e incluir a nova).
- `link`: sempre `http`/`https`; o app completa `https://` quando falta.
- Envio para a planilha em modo `RAW`: um texto que começa com `=` continua texto (não vira fórmula).
- Coleções prontas têm id fixo (`col-estudos`, `col-trabalho`, `col-leituras`, `col-ideias`, `col-pessoal`) para dois aparelhos não duplicarem. A preferência `base_colecoes` marca que já foram criadas.
- Preferências usadas: `boas_vindas`, `base_colecoes`.

## Chaves no aparelho

Todas começam com `grifo-` (o G/inga, o G+iro e o G_rifo dividem o `localStorage` de `apps-fgf.github.io`).
