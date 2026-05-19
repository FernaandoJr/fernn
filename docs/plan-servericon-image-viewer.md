# Plan — Server Icon Panel: Image Viewer

## Situação atual

`buildServerIconPanel` em `src/features/serverIcon/panel.ts` constrói um embed
que lista **todas** as imagens da biblioteca como linhas de texto, mais dois
`StringSelectMenu` (um para intervalo, outro para remover) e dois botões
(toggle/refresh).

O resultado é um painel puramente textual — nenhuma imagem é renderizada.

---

## Objetivo

Transformar o painel num **visualizador de imagens** com navegação:

- O embed exibe **uma imagem por vez** via `embed.setImage(url)` usando a URL
  pública do bucket R2.
- Três botões na linha inferior: **Anterior · Próximo · Remover**.
- O `StringSelectMenu` de remoção é eliminado.
- O índice da imagem exibida viaja dentro dos `customId` dos botões — sem estado
  extra no banco.

---

## Visão geral do novo embed

### Com imagens

```
╔══════════════════════════════════════╗
║  Server Icon Library                 ║
║  ─────────────────────────────────   ║
║  Rotação: ligada  •  Intervalo: 5min ║
║  Imagens: 3 / 15                     ║
║                                      ║
║  2 / 3 — summer_icon.png             ║
║  Adicionado por @user                ║
║                                      ║
║  ┌──────────────────────────────┐    ║
║  │                              │    ║
║  │         [imagem]             │    ║
║  │                              │    ║
║  └──────────────────────────────┘    ║
╚══════════════════════════════════════╝
[ ← Anterior ]  [ Próximo → ]  [ Remover ]
[ ▶ Ativar rotação ]
[ Intervalo ▾ ]
```

### Sem imagens

```
╔══════════════════════════════════════╗
║  Server Icon Library                 ║
║  ─────────────────────────────────   ║
║  Rotação: desligada  •  5min         ║
║  Imagens: 0 / 15                     ║
║                                      ║
║  Nenhuma imagem ainda. Anexe uma ao  ║
║  usar /server-icon para adicionar.   ║
╚══════════════════════════════════════╝
[ ▶ Ativar rotação ]
[ Intervalo ▾ ]
```

---

## Como a imagem é entregue ao Discord

O bucket R2 tem domínio público configurado. A URL segue o padrão:

```
https://{R2_PUBLIC_URL}/{r2Key}
# ex: https://fernn-bucket.fernaandojr.dev/server-icons/1494831904292343858/6a0b980d5dde29fe7b0ccd10.webp
```

O `r2Key` já está armazenado em cada `ServerIconImageEntry` — portanto a URL é
construída sem nenhuma chamada de rede:

```
embed.setImage(`${config.r2.publicUrl}/${img.r2Key}`)
```

Sem `r2GetBuffer`, sem `AttachmentBuilder`, sem I/O extra no caminho do painel.

### Alteração em `config.ts`

Adicionar `R2_PUBLIC_URL` como variável de ambiente obrigatória:

```
R2_PUBLIC_URL=https://fernn-bucket.fernaandojr.dev
```

E expor em `config.r2.publicUrl`.

### Helper em `r2Client.ts`

```typescript
export function r2PublicUrl(r2Key: string): string {
  return `${config.r2.publicUrl}/${r2Key}`;
}
```

Centraliza a composição da URL; `panel.ts` só chama `r2PublicUrl(img.r2Key)`.

---

## Assinatura atualizada de `buildServerIconPanel`

```typescript
// Antes
buildServerIconPanel(guild: Guild, t: Translator)
  : Promise<Pick<InteractionReplyOptions, "components" | "embeds">>

// Depois  — return type não muda, apenas adiciona o parâmetro imageIndex
buildServerIconPanel(guild: Guild, t: Translator, imageIndex?: number)
  : Promise<Pick<InteractionReplyOptions, "components" | "embeds">>
```

`imageIndex` é opcional — padrão `0`.
A função agora chama `r2PublicUrl` em vez de `r2GetBuffer`.

---

## Esquema de `customId`

| CustomId | Tipo | Descrição |
|---|---|---|
| `servericon:interval` | SelectMenu | Intervalo de rotação (mantido) |
| `servericon:toggle` | Button | Liga/desliga rotação (mantido) |
| `servericon:prev:{index}` | Button | Vai para `index - 1` |
| `servericon:next:{index}` | Button | Vai para `index + 1` |
| `servericon:remove:{index}` | Button | Remove a imagem em `{index}` |

**Removidos:** `servericon:refresh` e `servericon:remove` (select menu).

`{index}` é um inteiro de 0 a `images.length - 1` serializado como string.

---

## Layout de componentes (Action Rows)

| # | Conteúdo | Condição |
|---|---|---|
| 1 | SelectMenu de intervalo | sempre |
| 2 | Botões Anterior · Próximo · Remover | `images.length > 0` |
| 3 | Botão Toggle | sempre |

Máximo de 3 linhas — bem abaixo do limite de 5 do Discord.

### Estados dos botões de navegação

- **Anterior** — `disabled: true` quando `index === 0`
- **Próximo** — `disabled: true` quando `index === images.length - 1`
- **Remover** — sempre habilitado quando há imagens

---

## Lógica dos handlers novos

### `servericon:prev:{index}`

```
parsedIndex = parseInt(index)
newIndex    = Math.max(0, parsedIndex - 1)
await interaction.update(await buildServerIconPanel(guild, t, newIndex))
```

### `servericon:next:{index}`

```
parsedIndex = parseInt(index)
newIndex    = Math.min(images.length - 1, parsedIndex + 1)
await interaction.update(await buildServerIconPanel(guild, t, newIndex))
```

### `servericon:remove:{index}`

```
parsedIndex = parseInt(index)
entry       = images[parsedIndex]
r2DeleteObject(entry.r2Key)              // best-effort, não bloqueia
pullServerIconImageById(guild.id, entry.id)
newIndex    = Math.max(0, Math.min(parsedIndex, newImages.length - 1))
await interaction.update(await buildServerIconPanel(guild, t, newIndex))
```

---

## Chaves i18n

### Adicionar (nos 3 locales)

| Chave | EN | PT-BR | ES |
|---|---|---|---|
| `servericonPanelPrev` | `Previous` | `Anterior` | `Anterior` |
| `servericonPanelNext` | `Next` | `Próximo` | `Siguiente` |
| `servericonPanelRemoveBtn` | `Remove` | `Remover` | `Quitar` |
| `servericonPanelCounter` | `{{current}} / {{total}} — {{label}}` | `{{current}} / {{total}} — {{label}}` | `{{current}} / {{total}} — {{label}}` |
| `servericonPanelAddedBy` | `Added by <@{{userId}}>` | `Adicionado por <@{{userId}}>` | `Agregado por <@{{userId}}>` |
| `servericonPanelEmpty` | `No images yet. Attach one when running \`/server-icon\` to add it.` | `Nenhuma imagem ainda. Anexe uma ao usar \`/server-icon\` para adicioná-la.` | `Sin imágenes aún. Adjunta una al usar \`/server-icon\` para añadirla.` |

### Remover

| Chave | Motivo |
|---|---|
| `servericonPanelRemovePlaceholder` | era do select menu de remoção |
| `servericonPanelImagesSection` | era cabeçalho da lista de texto |
| `servericonPanelImageLine` | era linha por imagem na lista |
| `servericonPanelNoImages` | substituída por `servericonPanelEmpty` |
| `servericonPanelHint` | coberta por `servericonPanelEmpty` |

---

## Arquivos a alterar

| Arquivo | O que muda |
|---|---|
| `src/config.ts` | Adiciona `R2_PUBLIC_URL` como env var obrigatória e expõe `config.r2.publicUrl` |
| `src/storage/r2Client.ts` | Adiciona helper `r2PublicUrl(r2Key: string): string` |
| `src/features/serverIcon/panel.ts` | Reescreve `buildServerIconPanel` (aceita `imageIndex`, usa `r2PublicUrl`, remove lista de texto e select de remoção, adiciona 3 botões de navegação) · Atualiza `handleServerIconPanelInteraction` (novos cases `prev:{index}`, `next:{index}`, `remove:{index}`; remove cases `refresh` e select `remove`) |
| `src/i18n/locales/en/common.json` | Adiciona novas chaves, remove obsoletas |
| `src/i18n/locales/pt-BR/common.json` | Idem |
| `src/i18n/locales/es/common.json` | Idem |

---

## O que NÃO muda

- Fluxo de upload (`processServerIconAdd` no comando)
- Modelo do banco (`ServerIconRotation`) e helpers do banco
- `r2GetBuffer`, `r2PutImage`, `r2DeleteObject`
- Scheduler de rotação automática (`scheduler.ts`)
- Permissões e guards de guild
- `SERVERICON_PANEL_PREFIX` e registro em `components/index.ts`
- Select menu de intervalo e botão de toggle
