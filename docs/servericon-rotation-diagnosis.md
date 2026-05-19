# Diagnóstico — rotação de ícone do servidor (server-icon)

Documento de análise profunda sobre ordem, repetição e inconsistência percebida na rotação automática de ícones. Baseado no código em `src/features/serverIcon/` e nos logs reais de 2026-05-18/19.

---

## 1. Como o sistema funciona hoje

### 1.1 Modelo de dados (`ServerIconRotation`)

| Campo | Significado |
|--------|-------------|
| `images[]` | Lista ordenada (ordem de inserção via `$push` no MongoDB). Índice `0` = primeira imagem da fila. |
| `cursor` | Índice da **próxima** imagem a aplicar no próximo tick elegível. Após rotacionar, vira `(cursor + 1) % n`. |
| `lastRotationAt` | Timestamp da última rotação bem-sucedida (usado para respeitar `intervalMinutes`). |
| `enabled` | Se a guild entra no scheduler. |
| `intervalMinutes` | Intervalo mínimo entre duas rotações (2–10080 min). |

### 1.2 Scheduler (`scheduler.ts`)

```
A cada SERVER_ICON_SCHEDULER_TICK_MS (60s):
  1. findEnabledServerIconRotations() — snapshot de todas as guilds ativas
  2. Para cada guild:
     - Se elapsed < intervalMinutes → skip
     - idx = cursor % n
     - entry = images[idx]
     - r2GetBuffer(entry.r2Key) → guild.setIcon(buffer)
     - cursor ← (cursor + 1) % n
     - lastRotationAt ← now
     - log [server-icon] rotated guild=... image=... idx=X/n ...
```

### 1.3 Painel (`panel.ts`) — **independente** da rotação

- O índice `imageIndex` nos botões Prev/Next/Remove é **só UI** (vai no `customId`, ex.: `servericon:prev:2`).
- Não altera `cursor` no banco.
- A ordem visual no painel = ordem do array `images[]`, não necessariamente “qual ícone o Discord está mostrando agora”.

### 1.4 Log atual

```
[server-icon] rotated guild=<guildId> image=<imageId> idx=<1-based>/<n> at=<ISO8601>
```

- `idx` é **1-based** (humano): `idx=4/4` = elemento `images[3]`.
- `image` = `entry.id` (ObjectId string), não o label nem a posição no painel.

---

## 2. Análise dos seus logs

Logs fornecidos (ordem cronológica):

| Timestamp (UTC) | Guild | idx | imageId (sufixo) |
|-----------------|-------|-----|------------------|
| 23:59:16 | `1494831904292343858` | 4/4 | `6a0ba6aa7dcd5c21ac6c023d` |
| 00:00:15 | `898689266903834664` | 3/4 | `69d277236dbe3106074121c2` |
| 00:02:15 | `1494831904292343858` | 1/4 | `6a0b980d5dde29fe7b0ccd10` |
| 00:05:15 | `1494831904292343858` | 2/4 | `6a0b98405dde29fe7b0ccd11` |
| 00:06:15 | `898689266903834664` | 4/4 | `69d277306dbe3106074121c3` |
| 00:08:15 | `1494831904292343858` | 3/4 | `6a0b98585dde29fe7b0ccd13` |
| 00:11:15 | `1494831904292343858` | 4/4 | `6a0ba6aa7dcd5c21ac6c023d` |

### 2.1 Guild `1494831904292343858` (Fernn) — sequência **consistente**

Para esta guild, a sequência de `idx` é: **4 → 1 → 2 → 3 → 4**.

Isso é exatamente um ciclo completo em ordem circular:

- Depois de mostrar a 4ª imagem, `cursor` volta a `0` → próxima exibição é `idx=1/4`.
- A mesma `imageId` (`6a0ba6aa…`) em `23:59` e `00:11` **não é bug** — é a 4ª imagem do array aparecendo de novo no fim do ciclo.

Intervalos entre ticks (~3 min): compatível com intervalo configurado (ex. 2–3 min) + granularidade do scheduler (ver §3.2).

### 2.2 Guild `898689266903834664` — amostra parcial

Só dois eventos no recorte: `3/4` e `4/4` com ~6 min de diferença. Com intervalo de 5 min, isso é plausível. Não dá para afirmar “ordem errada” só com duas linhas.

### 2.3 Conclusão da leitura dos logs

**Os logs não mostram salto aleatório de índice** para a guild Fernn; mostram rotação circular estável. Se a percepção no Discord ou no painel diverge, a causa provável está em outro lugar (cursor desalinhado após remoção, cache, ou confusão painel vs rotação), não em “idx pulando” no scheduler.

---

## 3. Causas prováveis de “ordem errada” ou “repetição estranha”

### 3.1 🔴 Alta — `cursor` não é ajustado ao remover imagem

**Arquivo:** `pullServerIconImageById` — só faz `$pull`; **não** atualiza `cursor`.

**Exemplo:**

```
images: [A, B, C, D]   cursor = 2  → próxima rotação mostra C (índice 2)
Remove B (índice 1)
images: [A, C, D]      cursor = 2  → próxima rotação mostra D (índice 2)
                         ↑ C nunca mais aparece na rotação
```

Outros casos: repetir imagem “cedo”, pular imagens, ou parecer que a ordem “mudou” depois de apagar uma entrada no painel.

**Como confirmar:** Antes/depois de um remove, comparar no Mongo:

```js
db.servericonrotations.findOne(
  { guildId: "1494831904292343858" },
  { images: 1, cursor: 1, enabled: 1 }
)
```

Ver se `cursor >= images.length` ou se o índice `cursor` aponta para outra imagem do que você espera na lista.

---

### 3.2 🟠 Média — Granularidade do tick (até +60s de atraso)

`SERVER_ICON_SCHEDULER_TICK_MS = 60_000`. A rotação só é **avaliada** uma vez por minuto. O intervalo real entre ícones é:

```
intervalMinutes ≤ tempo_real ≤ intervalMinutes + ~60s
```

Nos logs da Fernn, ~3 min entre rotações sugere `intervalMinutes` ≈ 2–3, não 5.

**Não inverte ordem**, mas pode parecer “atrasado” ou “duas trocas seguidas” se você olhar o relógio vs o painel.

---

### 3.3 🟠 Média — Ativar rotação não reseta `cursor` nem aplica ícone imediato

**Arquivo:** `panel.ts` — ao ligar rotação:

```ts
enabled: true,
lastRotationAt: new Date(),  // atrasa a primeira troca por um intervalo inteiro
// cursor NÃO é resetado para 0
```

Efeitos:

- Primeira troca só depois de `intervalMinutes` completos.
- O ícone no Discord pode continuar sendo um upload manual antigo até a primeira rotação.
- A “primeira” imagem da fila no log pode ser `idx=4/4` se `cursor` já estava em 3 — **parece ordem errada**, mas é estado antigo do cursor.

---

### 3.4 🟠 Média — Painel vs Discord (dois índices diferentes)

| Onde | Índice |
|------|--------|
| Painel Prev/Next | `imageIndex` no `customId` |
| Rotação automática | `cursor` no MongoDB |

Navegar no painel **não** muda qual imagem o scheduler aplica. Comparar “imagem 1 no painel” com “ícone do servidor” sem olhar `cursor` gera falsa impressão de desordem.

---

### 3.5 🟡 Baixa — Falha entre `setIcon` e `updateCursor`

Fluxo atual:

1. `setIcon` (Discord)
2. `updateServerIconRotationCursor`

Se (2) falhar após (1) suceder, no próximo tick a **mesma** imagem é aplicada de novo → log com **mesmo** `image` e **mesmo** `idx` em ticks consecutivos (duplicata real de bug, não fim de ciclo).

**Como confirmar:** Procurar duas linhas seguidas **mesma guild**, **mesmo idx**, **&lt; intervalMinutes** de diferença.

---

### 3.6 🟡 Baixa — Cache CDN do Discord

`guild.setIcon(buffer)` atualiza o ícone, mas clientes podem mostrar URL antiga por alguns segundos/minutos. Não aparece nos logs; parece “ícone repetido” ou “ícone errado” na UI do Discord.

---

### 3.7 🟡 Baixa — Logs de várias guilds intercalados

Ordenar só por horário mistura `149483…` e `898689…`. Para validar ordem, **filtre por `guild=`**:

```powershell
Select-String "\[server-icon\].*guild=1494831904292343858" <logfile>
```

---

### 3.8 Ordem do array `images[]`

Ordem de rotação = ordem do array no documento Mongo (ordem de `$push` ao adicionar). Não é ordenação por `createdAt` nem por label. Re-upload ou migração manual pode deixar a ordem diferente da expectativa “cronológica”.

---

## 4. O que **não** é bug (falsos positivos)

| Sintoma | Explicação |
|---------|------------|
| Mesma `imageId` em `idx=4/4` duas vezes com ~12 min | Fim e recomeço do ciclo de 4 imagens. |
| Primeiro log é `4/4` e não `1/4` | `cursor` já estava em 3 antes do recorte do log. |
| Intervalos ~3 min com intervalo “5” no painel | Tick de 60s + valor real no DB pode ser 2–3 min; conferir `intervalMinutes` no Mongo. |
| Painel mostra imagem 2, Discord mostra outra | `imageIndex` do painel ≠ `cursor` da rotação. |

---

## 5. Plano de diagnóstico (passo a passo)

### 5.1 Snapshot no MongoDB

```js
db.servericonrotations.find(
  { guildId: { $in: ["1494831904292343858", "898689266903834664"] } },
  { guildId: 1, enabled: 1, intervalMinutes: 1, cursor: 1, lastRotationAt: 1, images: 1 }
).pretty()
```

Anote para cada guild:

- `images[i].id` e opcionalmente `label` / `createdAt`
- `cursor` atual
- Qual seria a próxima: `images[cursor % images.length]`

### 5.2 Correlacionar log ↔ array

Para cada linha de log:

```
idx=K/n  →  images[K-1].id deve == image= no log
```

Se bater, o scheduler está coerente com o banco naquele instante.

### 5.3 Teste controlado (guild de teste)

1. Desligar rotação.
2. Limpar biblioteca ou usar guild nova com exatamente 4 imagens nomeadas A,B,C,D (labels distintos).
3. `cursor: 0`, `lastRotationAt: null`, `enabled: true`, `intervalMinutes: 2`.
4. Aguardar 4 rotações (~8–12 min).
5. Esperado nos logs: `idx=1/4 → 2/4 → 3/4 → 4/4 → 1/4` com IDs na ordem do array.

### 5.4 Teste de remoção (reproduz bug §3.1)

1. Com 4 imagens e `cursor=2`, remover imagem no índice 1 pelo painel.
2. Observar se a próxima rotação pula uma imagem.
3. Comparar `cursor` antes/depois no Mongo.

---

## 6. Melhorias recomendadas (implementação)

Prioridade sugerida:

### P0 — Corrigir cursor ao remover imagem

Em `pullServerIconImageById` (ou no handler do painel após remove):

- Após `$pull`, recalcular `cursor`:
  - `newCursor = min(cursor, newLength - 1)` se `newLength > 0`, senão `0`
  - Se removeu índice `i` e `cursor > i`, `cursor -= 1`
- Opcional: se `cursor` apontava para o item removido, manter semântica “próxima na fila”.

### P1 — Log enriquecido

Incluir no log (uma linha):

- `cursorBefore` / `cursorAfter`
- `nextImageId` (opcional)
- `intervalMinutes`
- Lista curta `order=[id0,id1,...]` só em debug ou comando admin

Exemplo:

```
[server-icon] rotated guild=... cursor 3→0 idx=4/4 image=... interval=3m order=[980d,840,858,6aa]
```

### P2 — Ativar rotação de forma previsível

Ao `enabled: true`:

- Opção A: `cursor: 0` + aplicar `images[0]` imediatamente + `lastRotationAt: now`
- Opção B: só resetar `cursor: 0` e documentar que a primeira troca espera o intervalo

### P3 — Rotação atômica

`findOneAndUpdate` com condição em `lastRotationAt` / versão, ou transação: evita duplicata se dois ticks sobrepuserem (improvável hoje, mas endurece).

### P4 — Ordem explícita no schema

Campo `sortOrder: number` em cada imagem e `$sort` ao ler; evita depender só da ordem de `$push` após operações futuras.

---

## 7. Checklist rápido para você

- [ ] Filtrar logs por uma guild por vez
- [ ] Conferir `intervalMinutes` e `cursor` no Mongo
- [ ] Mapear `images[0..n-1].id` e comparar com sequência do log
- [ ] Lembrar se removeu imagens com rotação ligada (bug §3.1)
- [ ] Não comparar índice do painel com ícone do Discord sem olhar `cursor`
- [ ] Descartar cache do Discord (refresh / outro cliente)

---

## 8. Referências no repositório

| Arquivo | Responsabilidade |
|---------|------------------|
| `src/features/serverIcon/scheduler.ts` | Tick, `setIcon`, log, avanço de `cursor` |
| `src/database/models/ServerIconRotation.ts` | Persistência, `$push` / `$pull` |
| `src/features/serverIcon/panel.ts` | UI, toggle, remove (sem ajuste de `cursor`) |
| `src/constants/serverIcon.ts` | `SERVER_ICON_SCHEDULER_TICK_MS`, limites |
| `src/storage/r2Client.ts` | `r2GetBuffer` para ícone no Discord |

---

## 9. Resumo executivo

- **Seus logs da guild Fernn indicam rotação circular correta (4→1→2→3→4)**, incluindo repetição da 4ª imagem no fim do ciclo.
- O problema mais provável no código é **`cursor` desatualizado após remover imagem**, não o algoritmo `(cursor + 1) % n` em si.
- Segunda causa de confusão: **painel (índice UI) ≠ rotação (`cursor`)** e **ativar rotação sem resetar cursor / sem troca imediata**.
- Próximo passo prático: rodar query §5.1 e teste §5.4; se confirmar skip após remove, implementar **P0**.
