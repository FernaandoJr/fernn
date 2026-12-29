# Fernn · Plano de design do painel

**Plano de implementação do [PR #14](https://github.com/FernaandoJr/fernn/pull/14)** · Base `main` em `92f6e12` · 29 de dezembro de 2026

## 1. O que precisa mudar

A primeira tela precisa responder a três perguntas de quem administra um servidor. Em qual servidor estou? O que aconteceu no período? Há algo que precisa da minha intervenção? Para quem é membro, a prioridade é entender o próprio nível, a evolução do XP e a posição no ranking.

Preservar o seletor no alto da barra, a transição entre barra aberta e recolhida, as curvas squircle recém-aprovadas, o visual neutro, a busca com teclado, as permissões e a separação da landing. Manter Tailwind e shadcn. Não adicionar uma segunda biblioteca de componentes.

### Base da análise

- O [PR #13](https://github.com/FernaandoJr/fernn/pull/13) e o merge têm a mesma árvore de arquivos. Comparei o código com capturas da [CI do PR](https://github.com/FernaandoJr/fernn/actions/runs/52614792772), em ambiente isolado. O conteúdo das imagens é de teste.
- A partir de `apps/web/components/dashboard.tsx`, o levantamento de imports locais encontrou 44 arquivos TSX de composição e 36 de componentes compartilhados. A navegação declara 18 destinos em oito grupos. A análise estática identifica candidatos a revisão. Ela não prova que cada variante apareça em produção.
- A auditoria visual inicial se concentra na Visão geral, na navegação e nos menus. Formulários, moderação e tabelas foram inspecionados no código. A verificação interativa de cada estado e idioma faz parte da execução. As conclusões de uso abaixo são hipóteses de design a testar.

## 2. Decisões em ordem de impacto

| Prioridade      | Hoje                                                                                                                                              | Proposta e motivo                                                                                                                                                                                                                                                                                               |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0 · Período    | Calendário do topo e opções do gráfico alteram o mesmo parâmetro `range`. Em Estatísticas, os dois gráficos também compartilham o filtro.         | Um seletor na barra de ações com 7, 30, 90 dias e intervalo personalizado. Mostrar o intervalo ativo e UTC uma vez. O CSV segue o mesmo recorte. Deixar explícito que membros atuais e XP acumulado têm outros horizontes.                                                                                      |
| P0 · Celular    | Em 390 px, quatro cartões de 115 px e três intervalos de 16 px ocupam 508 px. O gráfico começa em y=692. O período vira um ícone.                 | Usar uma grade 2 × 2 compacta e um seletor legível como “30 dias”. Se as traduções ou números não couberem, usar linhas compactas de rótulo e valor. Meta de início do gráfico até y=480 em 390 px, com texto padrão e dados completos. Não ocultar alertas para cumprir a meta.                                |
| P0 · Ranking    | A visão geral administrativa entrega uma lista de quatro membros, o acesso ao ranking e a tabela completa mais abaixo.                            | Ficar com a prévia e “Ver ranking”. Reservar filtros, paginação, exportação e detalhes para Ranking. Para membros, manter posição, progresso e um acesso direto à classificação. Verificar que a tabela e suas consultas adicionais não montem na Visão geral.                                                  |
| P0 · Orientação | A página ativa aparece na barra, no título e nas abas. No celular o servidor some ao fechar a gaveta.                                             | No desktop, manter título e navegação lateral. Retirar as abas duplicadas quando a barra expandida já oferece os destinos. Na barra compacta e no celular, preservar uma rota rápida entre as três páginas. Exibir o servidor no cabeçalho móvel e usá-lo para abrir a troca sem duplicar o seletor no desktop. |
| P1 · Ações      | Há sete ações de ícone nas duas faixas superiores do celular, além do perfil. O ícone de pasta representa CSV.                                    | Preservar menu, servidor, notificações e perfil. Reunir idioma e tema no menu da conta em telas estreitas. Deixar data visível e colocar “Exportar CSV” e “Atualizar” em “Mais ações” no celular. Manter rótulos de texto no desktop quando couberem. Usar Download para CSV.                                   |
| P1 · Hierarquia | O convite no rodapé tem a maior área de preenchimento contrastante. Uma pendência do bot concorre com um bloco de boas-vindas e cartões de dados. | Manter convite no seletor e promover “Adicionar a um servidor” no estado sem instalação. Em servidor ativo, remover a duplicação do rodapé. Mostrar uma pendência real com ação próxima, como “Escolher canal”. Recolher o diagnóstico saudável e respeitar o estado de configuração já salvo.                  |
| P1 · Busca      | O teclado aceita Control e Meta, mas o rótulo mostra ⌘K em qualquer plataforma. Alguns ícones de destino também variam entre barra e busca.       | Mostrar Ctrl K no Windows/Linux, ⌘ K no macOS. Ocultar a tecla em interação só por toque. Compartilhar o ícone por destino, conservar busca de comandos e servidores, atalhos e retorno de foco.                                                                                                                |
| P1 · Métricas   | Datas idênticas se repetem nos cartões. O gráfico repete o total de mensagens e a linha secundária tem pouco destaque.                            | Remover apenas contexto já indicado pelo filtro. Reservar a linha auxiliar para comparação, escopo ou cobertura incompleta. Usar legenda direta com unidades, traços distintos e valores disponíveis por teclado.                                                                                               |
| P2 · Edição     | Erros podem aparecer em bloco perto das ações. Há barra de rascunho, conflitos e revisão já implementados.                                        | Aproximar o erro do campo e fornecer uma ação corretiva. Preservar revisão de conflito e descarte. Mostrar uma única confirmação de sucesso. Exigir retorno do servidor antes de confirmar moderação.                                                                                                           |

**O que não remover** · Contagem de dias ausentes, distinção entre zero e dados indisponíveis, escopo do XP, histórico limitado, permissões, acessibilidade, confirmação de ações de risco e rascunhos. O convite precisa continuar disponível para quem ainda não tem servidor instalado.

### Organização proposta para a Visão geral

1. **Navegação** com servidor, busca e seções. Cabeçalho com ações globais e perfil.
2. **Título e ações da página** com período legível e exportação. Mostrar a última atualização enquanto houver dados desatualizados.
3. **Pendência acionável**, somente quando existir e o usuário puder corrigi-la. Estado desconhecido nunca aparece como saudável.
4. **Indicadores** com membros agora, mensagens, entradas e saídas para administradores. Para membros, priorizar nível, XP e posição sem duplicar a mesma informação no bloco de progresso.
5. **Atividade** em dois terços da largura e **ranking resumido** no terço restante. Em larguras menores, gráfico antes da lista.
6. **Configuração e histórico recente** abaixo, quando aplicáveis. Um link por destino. Estatísticas concentra a análise completa e Ranking concentra a tabela.

## 3. Especificações de design

### Espaçamento e geometria

Usar apenas **4, 8, 12, 16, 24, 32 e 48 px** para espaçamento não nulo. Em Tailwind, correspondem a 1, 2, 3, 4, 6, 8 e 12. Zero significa ausência de espaço. Medidas de bordas, fonte, dimensão de controle e duração têm escalas próprias.

| Token de espaço | Uso                                                                    |
| --------------- | ---------------------------------------------------------------------- |
| 4               | Rótulo e metadado, recuo interno de grupo segmentado, separação mínima |
| 8               | Ícone e texto, ações relacionadas, linhas de menu                      |
| 12              | Interior de controle, distância entre campos relacionados              |
| 16              | Cartão compacto, grade de indicadores, margem do conteúdo móvel        |
| 24              | Margem horizontal de desktop e separação entre seções                  |
| 32              | Grupos independentes de edição                                         |
| 48              | Separação entre blocos principais em páginas longas                    |

- Critério de alinhamento único para título, alertas, carregamento, indicadores, gráficos e tabelas. Aplicar a margem no contêiner da página. Remover compensações locais como o padding de 7 px da busca. Usar borda interna quando o traço precisar preservar a posição do ícone.
- Controles de 32 px no modo compacto e 40 px no padrão. Alvo de toque de 48 px em ações móveis. Barra superior de 48 px com ações auxiliares migradas para menus só quando faltar espaço. Preservar os avatares já aprovados de 24, 32 e 36 px.
- **Cantos** de 8 px em controles, 12 px em cartões, 16 px em menus e diálogos. Manter squircle no seletor e perfil, com raio equivalente a metade da altura no botão, e 24 px na moldura. Em navegadores sem suporte, manter o arredondamento proporcional. Reservar círculos para indicadores e avatares que continuem circulares.
- **Bordas** de 1 px como token de traço. Não empilhar borda de cartão, tabela e linhas na mesma superfície. Usar divisores internos onde há continuidade de conteúdo.
- **Elevação** plana para páginas e cartões. Menus e popovers com sombra de 0 / 4 / 16 px a 12% no claro e 24% no escuro. Diálogos e gavetas com 0 / 8 / 32 px a 16% e 32%. Reservar fundo escurecido e blur de 4 px para superfícies modais. Estado ativo não depende da sombra.

### Tipografia e ícones

Manter Geist Sans. Valores em px de referência com implementação em rem. Usar algarismos tabulares em colunas, variações e totais.

| Papel                                    | Tamanho / linha | Peso                 |
| ---------------------------------------- | --------------- | -------------------- |
| Indicador principal                      | 32 / 40         | 600                  |
| Título de página e indicadores compactos | 24 / 32         | 600                  |
| Título móvel                             | 20 / 28         | 600                  |
| Seção e servidor ativo                   | 16 / 24         | 600                  |
| Campo móvel                              | 16 / 24         | 400                  |
| Corpo, tabela e navegação                | 14 / 20         | 400 ou 500 para ação |
| Metadado, unidade e atalho               | 12 / 16         | 400 ou 500           |

Lucide com traço de 2, terminais arredondados e ícones de 16 px em linha, 20 px em ações e 24 px em estados vazios. Uma associação por destino na sidebar, busca e atalhos. Usar setas para expandir, marca de seleção para escolhido e indicador de foco independente. Preservar a marca oficial do Discord. Não usar cor ou ícone isolado para comunicar falha.

### Paleta semântica proposta

Valores iniciais a validar por contraste e com capturas lado a lado. Restringir ao tema do painel. A landing mantém seus próprios tokens.

| Papel                       | Claro   | Escuro  |
| --------------------------- | ------- | ------- |
| Fundo                       | #FFFFFF | #0A0A0A |
| Barra lateral               | #FAFAFA | #171717 |
| Cartão                      | #FFFFFF | #171717 |
| Menu elevado                | #FFFFFF | #202020 |
| Texto principal             | #171717 | #FAFAFA |
| Texto auxiliar              | #525252 | #B8B8B8 |
| Divisor discreto            | #E5E5E5 | #303030 |
| Contorno funcional de campo | #7A7A7A | #909090 |
| Hover                       | #F5F5F5 | #262626 |
| Seleção                     | #E5E5E5 | #383838 |
| Foco                        | #525252 | #D4D4D4 |
| Sucesso                     | #166534 | #86EFAC |
| Atenção                     | #92400E | #FCD34D |
| Erro                        | #B91C1C | #FCA5A5 |

Conferência numérica da proposta em cores sólidas · 84 combinações nos dois temas. O menor contraste calculado para textos e estados foi 5,14 para 1. Para contornos funcionais e foco, foi 3,41 para 1. A medição após renderização ainda precisa incluir transparências e sobreposições.

A ação primária inverte fundo e texto principal. Um botão primário por região de decisão. Ação secundária com borda para alternativas explícitas, discreta para navegação e destrutiva para efeitos irreversíveis. No gráfico, testar texto principal e texto auxiliar como cores das duas séries, com linha contínua e tracejada. Usar o mesmo mapeamento nos dois temas.

### Estados e comportamento

| Estado                             | Resposta do sistema                                                                                                                                                 |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Repouso, hover e pressionado       | Forma estável, fundo progressivo, nenhuma mudança de tamanho. Em ações por ícone, nome acessível e tooltip por foco ou mouse.                                       |
| Seleção e foco                     | Seleção persistente com marca ou peso 500. Foco visível de 2 px com afastamento de 4 px, sem corte pelo contêiner.                                                  |
| Indisponível                       | Explicar a condição perto do controle. Ocultar ações sem permissão. Manter contexto para uma ação temporariamente indisponível.                                     |
| Carregamento inicial e atualização | Esqueleto com o mesmo grid no primeiro acesso. Ao atualizar, preservar o conteúdo, mostrar progresso e bloquear pedidos duplicados.                                 |
| Vazio e filtro sem resultado       | No primeiro caso, próximo passo útil. No segundo, ação “Limpar filtros”. Diferenciar falta de coleta, zero e período incompleto.                                    |
| Erro e conflito                    | Erro junto ao campo, foco no primeiro erro, nova tentativa quando segura, rascunho preservado e comparação antes de reaplicar.                                      |
| Sucesso e moderação                | Confirmação única e acessível. Em ações sensíveis, indicar alvo e efeito antes de executar e aguardar o resultado real.                                             |
| Teclado e movimento                | Escape fecha uma camada e devolve o foco ao acionador. Preservar a animação da sidebar de 240 ms, transições simples de 120 ms e preferência de movimento reduzido. |

## 4. Execução proposta em um único PR

- [ ] **Inventário e referência.** Abrir draft a partir da main atualizada. Registrar por componente os usos e estados renderizados. Conferir as 18 seções, os dois perfis, a ausência de servidor e a permissão perdida. Capturar as telas antes de qualquer ajuste. Preservar imagens anteriores.
- [ ] **Fundação.** Consolidar tokens semânticos do painel com Tailwind e variantes shadcn. Auditar botão, campo, seletor, checkbox, switch, tooltip, cartão, tabela, abas, avatar e sobreposições. Verificar componentes usados fora do painel antes de mudar padrões compartilhados. Criar verificação de espaçamento que distinga layout de traços, ícones e geometria de gráficos.
- [ ] **Primeira fatia visual.** Implementar barra, cabeçalho e Visão geral em 390 e 1440 px nos dois temas. Comparar lado a lado e validar a localização do servidor, o período único, a densidade e o acesso a Ranking. Expandir depois para as demais larguras.
- [ ] **Dados e navegação.** Consolidar período na URL, histórico do navegador, calendário, atalhos e exportação. Preservar os indicadores em tempo real e o XP acumulado. Rever busca, perfil, convites, alertas e menus. Validar foco na gaveta e na barra compacta.
- [ ] **Demais fluxos.** Revisar Estatísticas, Ranking, perfil, cartão, idioma, recepção, níveis, cargos, voz, segurança e registros. Padronizar pesquisa, filtros, seleção em lote, paginação e detalhes. Revisar formulários, mídia, seletor de cor, erros, conflitos e confirmação de moderação.
- [ ] **Validação e edição final.** Comparar antes e depois por tarefa. Registrar diferenças deliberadas na referência e revisar áreas alteradas com novos testes de geometria. Manter tolerâncias das áreas preservadas. Executar TypeScript, lint, Prettier, Knip, testes unitários, Playwright, auditoria de acessibilidade e CI. Marcar pronto para revisão e aguardar pedido de merge.

### Critérios de aceite

- [ ] Sem gaps, margens ou paddings fora da escala nas composições do painel. Inspecionar estilos calculados também em componentes compartilhados ativos. Nenhuma exceção silenciosa.
- [ ] Um período ativo por página. Mudar a data, voltar pelo navegador e exportar refletem o mesmo intervalo. O usuário identifica números atuais e acumulados sem abrir ajuda.
- [ ] Em 390 px, o início do gráfico sobe de 692 px para até 480 px no cenário de referência. Sem perda de leitura a 320 px, com nomes longos, números grandes ou zoom de 200%.
- [ ] Testar 320, 390, 639, 640, 767, 768, 900, 991, 992, 1024, 1280, 1440 e 1920 px. Cobrir pt-BR, en-US e es-ES, temas claro e escuro, administrador e membro. Validar teclado, toque e movimento reduzido.
- [ ] Contraste mínimo de projeto de 4,5 para 1 em texto comum e 3 para 1 em controles e gráficos que transmitam informação. Verificar as combinações efetivamente renderizadas.
- [ ] Tarefas práticas sem orientação prévia. Trocar de servidor, encontrar mensagens dos últimos sete dias, exportar esse período, abrir ranking, corrigir um canal ausente e resolver um conflito de edição. Registrar dúvidas, cliques errados e retorno de foco.
- [ ] Preservar dados, permissões, tradução, comandos, serviços locais e navegação direta. Usar dados isolados nos testes. Comparar requisições, tamanho do pacote e tempo de exibição antes e depois.
- [ ] Manter CI verde e anexar evidências visuais ao PR.

### Onde verificar no código

Caminhos relativos a `apps/web`.

| Área                            | Fontes                                                                                                                             |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Navegação e duplicação de abas  | `components/dashboard.tsx` linhas 184–245, `components/app-sidebar.tsx` linhas 62–80, `features/dashboard/sections.ts`             |
| Período                         | `features/dashboard/use-period.ts`, `features/dashboard/period-picker.tsx`, `components/chart-area-interactive.tsx` linhas 103–138 |
| Métricas e repetição de ranking | `components/section-cards.tsx` linhas 30–116, `features/dashboard/summary.tsx`, `features/dashboard/section-content.tsx`           |
| Estados e ações                 | `features/settings/form-actions.tsx`, `components/editor.tsx`, `components/record-table.tsx`, `features/dashboard/setup.tsx`       |
| Tokens e validação              | `features/dashboard/theme.tsx`, `components/ui`, `tests/visual.spec.ts`, `tests/visual-compare.ts`, `tests/sidebar-motion.ts`      |

## 5. Comparação final de antes e depois

**Entrega solicitada para o encerramento do redesign.** O PR deve incluir o comparativo por tarefa e por componente antes de ser marcado como pronto para revisão. Entregar também um link direto no chat.

- [x] Preservar a galeria original e o inventário locais do commit 92f6e12. São 48 capturas, incluindo duas de fechamento do seletor, e 61 arquivos de medições e resultados. As referências externas, sobreposições e imagens de diferenças do PR anterior ficam fora da base visual.
- [ ] Antes da primeira alteração em cada fluxo, preencher lacunas com a versão 92f6e12 em ambiente isolado. Incluir as 18 seções aplicáveis aos dois perfis, com destaque para pt-BR. Capturar também estados vazios, carregamento, perda de permissão, erros e conflitos. Guardar cada captura adicional com cenário e versão próprios.
- [ ] Produzir pares da mesma tela com navegador, fonte, escala, janela, zoom, rolagem, tema, idioma, papel, dados e relógio equivalentes. Usar o mesmo servidor de teste e o mesmo intervalo. Identificar diferenças inevitáveis. Preservar as imagens originais.
- [ ] Entregar uma galeria lado a lado com imagem inteira e detalhes ampliados. Para transições, incluir vídeos curtos com a mesma sequência e velocidade, além de quadros de abertura, meio e fim. Cobrir a preferência por movimento reduzido.
- [ ] Cada par deve mostrar o problema, a mudança observada, o motivo, a medida inicial, a medida final, o resultado e qualquer limitação. Quando algo for removido, demonstrar onde a tarefa continua disponível. Identificar metas não atingidas e regressões.
- [ ] Validar os links e anexar o relatório e as evidências ao PR. Registrar os commits inicial e final. Confirmar a CI do commit comparado. Manter separadas a comparação com o design externo e a comparação entre as versões da Fernn.

### Roteiro do relatório final

| Tema                                | Evidência que deve acompanhar o antes e depois                                                                                                                                                        |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Espaçamento e alinhamento           | Sobrepor guias de título, busca, cartões e tabelas. Contar distâncias fora da escala e medir a posição das bordas em repouso, foco e hover.                                                           |
| Identidade e hierarquia             | Comparar tamanho, peso e altura de linha dos títulos, números e legendas. Exibir ícones, curvas, sombras e contraste nos dois temas.                                                                  |
| Navegação e servidor                | Comparar barra aberta, recolhida e gaveta. Mostrar seleção, nomes longos, convite, abas e retorno do foco. Gravar a transição de ida e volta.                                                         |
| Busca, perfil e avisos              | Mostrar Ctrl K e ⌘ K conforme a plataforma, busca vazia, filtro sem resultado, atalhos, troca de tema e idioma, leitura de alerta e fechamento por Escape.                                            |
| Visão geral e ações                 | Comparar separadamente administrador e membro. Verificar prioridade de pendências, convite, ações da página e acesso ao diagnóstico saudável.                                                         |
| Período e estatísticas              | Executar a mesma seleção de sete dias, intervalo personalizado, retorno do navegador e exportação CSV. Conferir valores, datas, informações parciais e dados acumulados.                              |
| Responsividade                      | Em 390 px, medir o início do gráfico contra a base de 692 px e a meta de até 480 px. Repetir em 320 px e nos pontos de quebra da grade. Registrar zoom de 200% e conteúdo longo.                      |
| Ranking, registros e tabelas        | Comparar resumo, acesso à tabela completa, pesquisa, filtros, paginação, detalhes, seleção e CSV. Medir consultas da Visão geral e número de passos até o ranking.                                    |
| Configurações e moderação           | Mostrar edição, validação próxima ao campo, mídia, escolha de cor, salvamento, descarte, conflito, confirmação e falha. Usar ações simuladas e preservar restrições de acesso.                        |
| Acessibilidade, desempenho e edição | Medir passos por tarefa, ordem do foco, contraste, sobreposição, volume do pacote, requisições e tempo de exibição em condições equivalentes. Relacionar cada elemento eliminado à tarefa preservada. |

A seção de resultados será preenchida somente com medições da implementação final. Uma proposta ou meta ainda não verificada permanece identificada como tal.
