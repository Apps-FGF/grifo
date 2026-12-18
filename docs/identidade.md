# Identidade visual

Fonte: pacote **G. LAB — Branding** (tokens.css, tokens.json e ícones).

## Fórmula da marca

**G + símbolo + resto da palavra.** No G_rifo o símbolo é o `_` (o sublinhado: grifar).
Na fala, em URLs e nomes de arquivo: **Grifo** (o símbolo é só visual).

## Cores (tema escuro, padrão)

| Token | Valor | Uso no app |
| --- | --- | --- |
| `bg` | `#0b0b0c` | Fundo |
| `surface` | `#141416` | Cartões |
| `surface-raised` | `#1c1c1e` | Botões cinza, fundo do ícone |
| `border` | `#2c2c2e` | Linhas finas |
| `ink` | `#ffffff` | Texto e o G |
| `muted` | `#8e8e93` | Texto secundário |
| `grifo` | `#4a7bf7` | Acentos: `--accent` no `styles.css`, o `_` do wordmark, sublinhado e caneta do ícone |
| `grifo` (claro) | `#2f5fd9` | Reservado para o tema claro / fundos brancos |
| `--accent-soft` | `#141c30` | Fundo azul bem escuro de chips e avisos (derivado) |

Regras: o **G é sempre ink** (nunca azul); **só o `_` leva cor** no wordmark; nada de gradiente, brilho ou neon; nunca misturar a cor de outro app da família na mesma tela.

## Tipografia

Jost (arquivos em `fonts/`): Medium 500 para marca e títulos, Regular 400 para texto. Rótulos em caixa alta com tracking (ex.: o tipo do grifo na leitura).

## Ícone

`icons/icon.svg`: G branco sublinhado, com o traço terminando numa caneta inclinada (−40°), tudo em `grifo`, sobre grafite `#1C1C1E`.
PNGs gerados a partir dele: `icon-180.png` (iPhone), `icon-192.png`, `icon-512.png` e `icon-maskable-512.png` (Android, com margem de segurança). No app, o símbolo é o `<symbol id="i-logo">` do `index.html`.

## Assinatura

Wordmark G_rifo + filete vertical + "G./LAB" em `muted`, na tela de entrar e no Perfil.
