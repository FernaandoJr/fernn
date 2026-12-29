# Fernn Web • Plano de implementação

**Revisão 1 · 29 de dezembro de 2026 · Branch `rewrite` · Base `dda2b06`**

**Objetivo.** Navegar pelas 18 seções sem repetir leituras, editar sem perder trabalho e enxergar imediatamente o que foi enviado, confirmado ou recusado. Cada usuário deve ver apenas os dados e rascunhos que pode acessar no servidor selecionado.

**Estado.** Concluído em desenvolvimento com [a40c008](https://github.com/FernaandoJr/fernn/actions/runs/52462696865). 144 de 144 tarefas verificadas. Consulte o [diário técnico](fernn-web-execucao.md) para conferir as evidências. O plano cobre o site público, a dashboard, o contrato e as mudanças necessárias na ponte e no bot. O único banco remoto do projeto é `fernn_dev`. Ensaios automatizados usam bancos descartáveis e provedores simulados.

## Revisão visual do painel · PR #14

[Plano de design e verificação](fernn-dashboard-design.md) · [Antes e depois](design-14/README.md) · [Auditoria automatizada](fernn-dashboard-auditoria.md)

O redesign preserva a divisão entre URL, TanStack Query, formulários e preferências locais. O calendário passa a controlar os gráficos e a exportação. A visão geral preserva o resumo e adia a montagem da tabela até Ranking. As verificações e a CI da entrega ficam no [PR #14](https://github.com/FernaandoJr/fernn/pull/14).

## Como executar

1. Começar com as medições da etapa 01. Registrar a referência de desempenho antes de alterar dependências.
2. Entregar uma parte funcional por vez. A primeira atravessa Visão geral, Boas-vindas e troca de servidor. Usar o resultado para ajustar a migração das outras telas.
3. Marcar uma tarefa somente depois de associar código, teste e resultado à entrega. Se a validação falhar, manter a caixa aberta e registrar o motivo. Rodar os testes de cada parte durante a implementação.
4. Publicar no ambiente de desenvolvimento apenas o pacote do mesmo commit aprovado pela CI. Separar as entregas que exigem atualização do bot das que mudam somente o site.

| Entrega                        | Etapas | Dependência  | Resultado que permite avançar                                   |
| ------------------------------ | ------ | ------------ | --------------------------------------------------------------- |
| A · Medição e base             | 01–04  | Código atual | Contratos, transporte e cache com testes isolados               |
| B · Navegação e identidade     | 05–08  | A            | Sessão, rotas e rascunhos isolados entre servidores             |
| C · Primeira entrega funcional | 09–12  | A + B        | Leitura, edição, prévia, salvamento e conflito de Boas-vindas   |
| D · Operações especiais        | 13–15  | C            | Blob, moderação e atualizações otimistas com falhas simuladas   |
| E · Todas as telas             | 16–18  | C + D        | 18 seções, site público e três idiomas validados                |
| F · Publicação                 | 19–20  | A até E      | CI aprovada, pacote verificado, publicação e reversão ensaiadas |

**Atalhos** · [Base](#01-auditoria-e-referência) · [Navegação](#05-identidade-e-autorização) · [Primeira entrega](#09-consulta-compartilhada) · [Mídia](#13-imagens-e-square-cloud-blob) · [Moderação](#14-moderação-e-confirmação) · [18 seções](#16-matriz-das-18-seções) · [CI](#19-testes-e-auditoria) · [Publicação](#20-publicação-e-reversão)

## Diagnóstico inicial

Esta tabela descreve `dda2b06`. Para conferir o comportamento entregue, consulte o [guia web](fernn-web.md).

| Evidência no repositório                                                                                                   | Consequência para o plano                                                                                                                                                                              |
| -------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [Dashboard](../apps/web/components/dashboard.tsx) e [sidebar](../apps/web/components/app-sidebar.tsx)                      | As 18 seções usam um `Snapshot`. A chave atual usa a guilda, o cache inativo tem `gcTime: 0` e a atualização manual recria o editor.                                                                   |
| [Contrato](../packages/contract/index.ts) e [execução no bot](../apps/bot/src/database/dashboard.ts)                       | A leitura é um POST com `kind: "read"`. O salvamento já devolve os dados completos. Várias configurações compartilham uma revisão.                                                                     |
| [Ponte web](../apps/web/lib/bridge.ts) e [consumidor](../apps/bot/src/database/bridge.ts)                                  | O web verifica 24 operações por usuário em 60 s e aguarda até 14,5 s. O bot busca pedidos recentes, de até 10 s, e remove os antigos após cerca de um minuto. Uma resposta perdida não comprova falha. |
| [Editor](../apps/web/components/editor.tsx) e [moderação](../apps/web/components/moderation.tsx)                           | O editor concentra campos, mídia e envio. A moderação já usa React Hook Form, Zod e revisão antes da confirmação.                                                                                      |
| [Casos](../apps/bot/src/database/moderation.ts) e [histórico](../apps/bot/src/database/dashboard.ts)                       | O bot conhece `pending`, `done`, `failed` e `unknown`. A lista atual do painel inclui apenas casos concluídos.                                                                                         |
| [Sessão](../apps/web/lib/session.ts), [guia web](fernn-web.md) e [guia de imagens](fernn-media.md)                         | Preservar login Discord, isolamento de credenciais, upload direto, prévia autenticada e GIF animado.                                                                                                   |
| [Vitest](../apps/bot/vitest.config.ts), [Playwright](../apps/web/playwright.config.ts) e [CI](../.github/workflows/ci.yml) | O Vitest inclui `tests/**/*.test.ts` e mede `src`. O fluxo autenticado completo roda na CI com o pacote Linux e PostgreSQL isolado.                                                                    |

## Quem controla cada informação

| Informação                                | Fonte responsável                         | Regra de uso                                                                            |
| ----------------------------------------- | ----------------------------------------- | --------------------------------------------------------------------------------------- |
| Identidade e sessão                       | Better Auth no servidor                   | Expor ao cliente apenas identificação e perfil mínimos. Revalidar acesso no backend.    |
| Servidor, seção e filtros compartilháveis | URL do Next.js                            | Ler parâmetros com hooks. Manter o link ao voltar, avançar e recarregar.                |
| Dados confirmados do bot                  | TanStack Query                            | Uma chave por conta e servidor. Usar seletores para cada tela.                          |
| HTTP da interface                         | Axios                                     | Clientes separados por destino. Normalizar falhas antes de devolvê-las aos hooks.       |
| Envio, resultado e operações em curso     | TanStack Mutation                         | Acompanhar com `mutationKey` e `useMutationState`. O backend confirma efeitos externos. |
| Valores digitados e validação             | React Hook Form + Zod                     | O formulário ativo controla os campos. `useWatch` alimenta prévias.                     |
| Rascunhos entre telas                     | Zustand em memória                        | Guardar alterações necessárias, seção, conta, servidor e revisão de origem.             |
| Preferências visuais                      | Zustand com persistência seletiva         | Começar com densidade da tabela. Persistir somente opções aprovadas.                    |
| Contextos                                 | Providers estáveis                        | Distribuir instâncias e dependências. Evitar cópias do `Snapshot` e da sessão.          |
| Sidebar, idioma, tabela e estado local    | shadcn, next-intl, TanStack Table e React | Cada recurso conserva o controle já existente.                                          |

## 01 Auditoria e referência

- [x] Registrar SHA, versão de Node 24, Bun, Next.js e dependências de `apps/web/package.json`. Conferir o lockfile e o estado da branch.
- [x] Inventariar as requisições do navegador, chamadas do servidor, rotas de mídia, OAuth e monitoramento. Anotar destino, consumidor, credencial necessária, tempo limite e resposta.
- [x] Medir entrada, mudança de seção, troca A → B → A, salvamento e upload. Contar requisições do navegador e registros da ponte separadamente.
- [x] Capturar bytes transferidos, CLS, duração mediana e p95 em execuções repetidas com as mesmas respostas simuladas. Registrar quantas amostras foram usadas.
- [x] Registrar com o React Profiler quais componentes renderizam ao digitar, paginar, abrir o menu e atualizar os dados. Repetir depois da migração.

**Aceite.** A equipe consegue reproduzir os números com as mesmas telas, permissões, dados e larguras. O [CI de referência](https://github.com/FernaandoJr/fernn/actions/runs/52449941623) tinha 721 testes Vitest e 9 Playwright. Os números são históricos e não substituem a verificação de cenários.

## 02 Dependências e limites do código

- [x] Adicionar Axios e Zustand ao workspace `apps/web` com Bun. Reaproveitar TanStack Query v5, React Hook Form, Zod, next-intl, Sonner e shadcn já instalados.
- [x] Adicionar React Query Devtools somente ao desenvolvimento. Avaliar MSW para testes que exijam interceptação de rede. Reaproveitar as simulações de Playwright onde forem suficientes.
- [x] Verificar compatibilidade das regras do TanStack com Oxlint. Preferir verificações já suportadas e registrar eventuais regras ausentes, sem criar uma segunda cadeia de lint por padrão.
- [x] Separar `lib/http`, `lib/query`, `features/<domínio>`, `stores`, `components/providers` e `hooks` comuns. Criar arquivos conforme surgirem consumidores.
- [x] Atualizar [AGENTS.md do web](../apps/web/AGENTS.md) com regras de estado, dados, erros e testes. Preservar shadcn, Tailwind, componentes acessíveis e as rotas públicas separadas.
- [x] Verificar instalação limpa, auditoria de dependências, tipos e diferença de tamanho do pacote.

**Aceite.** Nenhuma dependência de desenvolvimento, simulador ou ferramenta de inspeção entra no pacote publicado. A landing continua sem carregar o editor e as stores privadas.

## 03 Transporte HTTP e contratos

| Ponto de entrada                                                   | Mudança planejada                                                                                        |
| ------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------- |
| [Dashboard](../apps/web/components/dashboard.tsx)                  | Extrair leitura e gravação para funções Axios tipadas. Preservar os códigos do contrato.                 |
| [Login](../apps/web/components/login.tsx)                          | Extrair chamadas ao Better Auth. Manter cookies, origem e validação do destino OAuth.                    |
| [Mídia](../apps/web/lib/media.ts)                                  | Separar intenção, upload externo, consulta de status e vínculo final.                                    |
| [Discord](../apps/web/lib/session.ts)                              | Isolar o cliente de servidor. Manter `no-store`, tempo limite de 6,5 s e credencial restrita ao Discord. |
| [Prévia protegida](../apps/web/app/api/media/%5Bguild%5D/route.ts) | Preservar leitura limitada por fluxo, validação do host, tamanho e SHA-256.                              |
| [Saúde](../apps/web/scripts/start.mjs)                             | Manter a verificação de processo independente do React. Preservar o diagnóstico em respostas 503.        |

- [x] Criar `apiClient` para caminhos internos, cliente exclusivo do servidor para destinos permitidos e `blobClient` para o envio externo. Nunca compartilhar cabeçalhos de autorização entre eles.
- [x] Definir tempo limite inicial de 20 s para a ponte e medir sob carga. Combinar timeout com `AbortSignal`. Diferenciar cancelamento voluntário, falha de rede e resposta tardia.
- [x] Garantir `Content-Type: application/json` exato nas rotas internas que o exigem. Deixar o navegador criar o delimitador de `FormData`. Preservar os limites de 65.536 bytes da dashboard e 1.024 bytes do POST de mídia.
- [x] Adicionar schemas de resposta em `packages/contract` para `Snapshot`, sucesso e erro. Conferir identidade, servidor, opcionais e compatibilidade com as respostas atuais antes de gravar no cache.
- [x] Converter erros HTTP, `ok: false`, JSON inválido e falhas de validação em erros tipados. Nunca lançar para a interface o objeto Axios bruto com configuração, corpo ou credenciais.
- [x] Manter acesso direto à sessão e ao banco nos Server Components. Documentar transportes nativos que precisem preservar streaming, redirecionamento ou monitoramento. Bloquear novas requisições avulsas em componentes.

**Aceite.** Falhas de negócio não aparecem como dados válidos. Uma resposta inválida não substitui um snapshot confirmado. Nenhuma credencial interna segue para o Blob.

## 04 QueryClient e política de cache

- [x] Criar `QueryProvider` com cliente estável no navegador e isolamento por requisição no servidor. Montá-lo no layout que usa as consultas. Compartilhar a fábrica com as páginas públicas que precisarem dela.
- [x] Criar chaves tipadas e `queryOptions`. Uma leitura compartilhada usa `["dashboard", actorId, guildId, "snapshot"]`. Usar identidade validada no servidor e nunca incluir segredos.
- [x] Passar o `signal` da query ao Axios. Interromper leituras obsoletas ao sair, trocar de conta ou mudar de servidor. Descartar respostas de uma sessão já encerrada.
- [x] Evitar duplicação entre temporizador, foco, reconexão e atualização manual. Manter um único responsável pelo polling do snapshot. Suspender atualizações periódicas em segundo plano.
- [x] Medir o consumo da ponte em várias abas. Adiar consultas não urgentes durante uploads ou limite de uso. Respeitar `Retry-After` quando fornecido.
- [x] Preservar `Cache-Control: no-store` nas rotas privadas. Manter o cache do TanStack somente em memória. Limpar dados restritos quando a autorização mudar.

| Recurso                                                  | `staleTime` inicial    | `gcTime` inicial       | Quando consultar                                                                       |
| -------------------------------------------------------- | ---------------------- | ---------------------- | -------------------------------------------------------------------------------------- |
| Snapshot da dashboard                                    | 30 s                   | 5 min                  | Ao abrir, a cada 60 s em aba visível e ao recuperar foco ou conexão com dados vencidos |
| Perfil, ranking, histórico, estatísticas e configurações | Herdado                | Herdado                | Seletores da mesma consulta                                                            |
| Lista de servidores                                      | 2 min                  | 10 min                 | Somente se ganhar atualização interativa. Até lá, manter a leitura no servidor         |
| Saúde pública                                            | 15 s                   | 1 min                  | Se interativa, a cada 30 s com página visível. Preservar a renderização inicial        |
| Status de upload                                         | 0                      | 0                      | Apenas durante o envio, com prazo e limite de consultas                                |
| Sessão e segredos efêmeros                               | Fora do cache de dados | Fora do cache de dados | Pela operação autorizada                                                               |

**Aceite.** Dois consumidores simultâneos compartilham uma leitura. Uma nova visita com dados válidos dispensa consulta, e uma revogação conhecida tem prioridade sobre qualquer prazo de cache.

## 05 Identidade e autorização

- [x] Criar `useCurrentUser`, `useDiscordLogin` e `useLogout`. Aproveitar os dados mínimos validados no servidor. Adicionar um contexto de sessão apenas se houver consumidores que precisem dele.
- [x] Preservar escopos `identify` e `guilds`, cookies seguros, validação de origem, tokens cifrados e retorno ao idioma correto. Restringir o redirecionamento de autorização à origem esperada do Discord.
- [x] Diferenciar na API sessão ausente ou expirada de permissão negada. Hoje a dashboard usa `denied` também para sessão ausente. Testar compatibilidade na transição para 401 e 403.
- [x] No logout, ocultar dados privados, cancelar leituras e impedir novas gravações. Confirmar a saída no Better Auth, limpar queries, mutations e stores e avisar as demais abas sem enviar dados pessoais.
- [x] Se a saída falhar, revalidar a sessão antes de voltar a exibir dados. Testar troca de conta no mesmo navegador, retorno pelo histórico e aba reativada.
- [x] Manter autorização no bot a cada operação. Ao perder administração, remover consultas e rascunhos administrativos, fechar prévias privadas e recuperar apenas os dados ainda permitidos.
- [x] Tratar servidor sem bot, usuário sem servidor, Discord indisponível e bot fora do ar. Mostrar convite apenas para quem puder instalar a Fernn.

**Aceite.** A conta B nunca vê conteúdo da conta A. Acesso direto por URL ou chamada manual continua sujeito à autorização da API e do bot.

## 06 Rotas e navegação

- [x] Preservar `/[locale]/dashboard` como entrada. Encaminhar para um servidor acessível ou mostrar seleção, convite ou login conforme a sessão.
- [x] Criar `/[locale]/dashboard/[guildId]/[section]`. Usar a matriz da etapa 16 como registro tipado de seções, tradução, ícone e acesso.
- [x] Mover o layout persistente para cima do segmento que muda na navegação. Conservar a separação do grupo `(site)`, sem cabeçalho ou rodapé público na dashboard.
- [x] Ler servidor e seção diretamente da rota em `useCurrentGuild` e `useDashboardNavigation`. Remover estados concorrentes. Validar IDs, seções inexistentes e links sem permissão.
- [x] Preservar filtros que possam ser compartilhados ao copiar a URL. Excluir termos sensíveis, motivos de moderação e conteúdo de formulários.
- [x] Testar F5, links diretos, voltar e avançar, mudança de idioma, alternância de servidor, Ctrl/Cmd+B e fechamento do menu móvel. Manter foco e título coerentes após a navegação.

**Aceite.** Abrir `/pt-BR/dashboard/{guildId}/welcome` restaura a tela autorizada. O botão Voltar do navegador percorre as seções e a navegação não reinicia o cache da conta.

## 07 Zustand, contexts e rascunhos

- [x] Criar `createDashboardStore` com `zustand/vanilla`. Instanciar por montagem do provider autenticado com inicializador de `useState`. Recriar a instância ao mudar de conta.
- [x] Usar React Context para distribuir a instância estável. Consumir seletores estreitos com `useStore` e `useShallow` quando necessário. Manter `SidebarProvider` e `NextIntlClientProvider` existentes.
- [x] Criar `useSectionDraft`, `useHasUnsavedChanges` e `useDiscardDraft`. Usar chaves por conta, servidor e seção. Guardar somente campos alterados e revisão de origem em memória.
- [x] Registrar o estado de edição quando o formulário ficar alterado. Capturar os valores antes de trocar de tela. Evitar duplicar todos os campos no Zustand a cada tecla.
- [x] Mostrar na sidebar quais seções têm alterações, com indicação acessível. Restaurar rascunhos ao retornar ao servidor correto. Remover ao confirmar o salvamento, descartar, sair ou perder acesso.
- [x] Manter credenciais, arquivos, URLs temporárias e motivos de punição fora das stores. Antes de sair de uma tela com arquivo local, avisar que será necessário selecioná-lo de novo.
- [x] Criar store separada de preferências quando a densidade da tabela estiver disponível. Usar `persist` com `partialize`, versão e validação dos valores. Testar armazenamento indisponível, dado antigo, dado corrompido e hidratação.
- [x] Advertir antes de recarregar ou fechar uma aba com edições pendentes quando o navegador permitir. Explicar que os rascunhos em memória não sobrevivem a um recarregamento completo.

**Aceite.** Editar Boas-vindas em A, abrir Cargos, visitar B e retornar a A restaura somente o rascunho de A. Digitar no editor não redesenha toda a sidebar. O armazenamento persistente contém somente preferências permitidas.

## 08 Organização por funcionalidade e hooks

| Pasta proposta em `apps/web`          | Conteúdo                                                                         |
| ------------------------------------- | -------------------------------------------------------------------------------- |
| `app`                                 | Layouts, páginas, parâmetros e Route Handlers                                    |
| `components/ui` e `components/shared` | Componentes shadcn e composições realmente reutilizadas                          |
| `components/providers` e `stores`     | Providers, fábricas de store, seletores e reset                                  |
| `lib/http` e `lib/query`              | Transporte, erros, chaves, políticas e cliente                                   |
| `features/<domínio>`                  | Componentes, funções de API, hooks, schemas e testes do domínio                  |
| `hooks`                               | Hooks sem domínio específico, como viewport e cópia para a área de transferência |
| `packages/contract` na raiz           | Contratos compartilhados entre web e bot                                         |

- [x] Separar domínio público, identidade, servidores, dashboard, perfil, comunidade, segurança e mídia. Extrair um módulo por vez com testes do comportamento anterior.
- [x] Reduzir `dashboard.tsx` à composição de layout e estados da página. Separar seleção, autorização, comunicação e renderização de cada seção.
- [x] Substituir o editor único por formulários tipados por domínio. Compartilhar apenas controles, prévias e regras comuns. Preservar os dois modos de cargos por reação.
- [x] Remover parâmetros intermediários como `save` e `data` completos onde um hook especializado puder ler o recorte necessário.
- [x] Manter `useState` para interações isoladas, como revisão de uma punição. Criar contexto de diálogo somente quando o mesmo diálogo precisar ser aberto por vários componentes.
- [x] Evitar criar duas abstrações para a mesma tarefa. Remover tipos, imports e funções órfãos a cada migração.

**Aceite.** A primeira funcionalidade migrada pode ser testada separadamente. Componentes de interface não precisam conhecer Axios, credenciais, SQL ou detalhes da ponte.

## 09 Consulta compartilhada

- [x] Criar `dashboardOptions(actorId, guildId)` e `useDashboard`. Usar `useQuery` para a leitura via POST e habilitá-la somente para sessão válida e bot instalado.
- [x] Implementar seletores para `useProfile`, `useExperience`, `useRanking`, `useStatistics`, `useActivityHistory`, `useGuildPermissions` e configurações de cada módulo.
- [x] Validar as respostas na função de consulta antes dos seletores. Manter referências estáveis quando os dados não mudarem.
- [x] Distinguir carregamento inicial, atualização em segundo plano, erro com dados anteriores, acesso revogado e ausência de dados. Mostrar a hora da última confirmação quando houver falha temporária.
- [x] Criar `useDashboardRefresh`. Remover o incremento de `version` e a remontagem do editor por atualização manual. Atualizar os dados sem perder campos em edição.
- [x] Manter filtros de 7 e 30 dias e paginação do ranking locais enquanto os dados necessários vierem no snapshot. Medir volume antes de considerar novos endpoints.
- [x] Comparar carregamento atual com prefetch e hidratação por requisição. Adotar `HydrationBoundary` apenas se reduzir o tempo inicial sem repetir a leitura nem serializar informações privadas indevidas.

**Aceite.** Abrir visão geral, ranking e perfil com dados válidos gera uma leitura total do snapshot. Uma resposta atrasada de A nunca ocupa a tela de B.

## 10 Formulários e experiência de edição

- [x] Usar Boas-vindas como primeiro formulário completo. Extrair campos, prévia, envio, validação e ações. Ligar `useForm` ao schema Zod e usar `FormProvider` quando houver campos profundos.
- [x] Usar `useFormState` para `isDirty` e erros, `useWatch` para prévias e `useFieldArray` em listas dinâmicas. Fornecer valores iniciais completos para que o descarte seja previsível.
- [x] Exibir barra de alterações apenas enquanto houver diferenças. Disponibilizar Salvar e Descartar com teclado, foco visível, feedback em região acessível e tradução.
- [x] Atualizar campos intactos quando chegarem dados compatíveis. Manter as alterações locais e a revisão de origem. Se o mesmo campo for alterado remotamente, exibir comparação antes de reaplicar.
- [x] Preservar edições feitas depois do clique em Salvar. Limpar somente a versão do rascunho que foi confirmada. Restaurar os valores mais recentes do servidor ao descartar.
- [x] Tratar conflito entre dois administradores e entre duas abas da mesma conta. Nunca avançar a revisão de um formulário sujo de forma silenciosa.

**Aceite.** Digitar enquanto chega uma atualização automática ou manual preserva o texto, a seleção e o foco. Um conflito permite revisar diferenças sem perder a edição nem sobrescrever outra pessoa.

## 11 Mutations, invalidação e erros

- [x] Criar `useDashboardMutation` para o contrato comum e hooks específicos para gravação, autenticação, upload e moderação. Atribuir `mutationKey` por conta, servidor e operação sem incluir conteúdo sensível.
- [x] Cancelar leituras antigas antes da gravação otimista. Impedir que uma consulta iniciada durante o envio substitua o resultado confirmado. Descartar respostas fora de ordem.
- [x] Aplicar o snapshot validado com `setQueryData` de forma imutável somente na chave correspondente. Invalidar dados relacionados apenas quando a resposta não for suficiente.
- [x] Coordenar salvamentos de configurações que usam a mesma revisão de servidor. Bloquear submissões conflitantes e revisar a versão antes do próximo envio. Tratar o cartão e o idioma conforme seus contratos próprios.
- [x] Impedir clique duplo. Desativar repetição automática de escrita e envio posterior ao reconectar. Verificar conectividade antes de aceitar uma ação administrativa e testar a queda durante o envio.
- [x] Centralizar tradução de falhas e distinguir mensagens de campo, avisos de permissão e falha geral. Evitar que o interceptor, o hook e o componente produzam três avisos para o mesmo erro.

| Resposta                | Reação da interface                                        | Política de repetição                                                                    |
| ----------------------- | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| 400 ou `invalid`        | Indicar o que precisa ser corrigido                        | Aguardar correção                                                                        |
| 401                     | Proteger dados e revalidar sessão                          | Novo login se necessário                                                                 |
| 403 ou `denied`         | Retirar acesso e limpar o recorte restrito                 | Aguardar nova autorização                                                                |
| 404                     | Explicar recurso ausente e oferecer navegação válida       | Sem repetição automática                                                                 |
| 409 ou `conflict`       | Conservar rascunho e carregar revisão atual                | Exigir revisão antes de novo envio                                                       |
| 429 ou `limited`        | Mostrar espera, suspender polling concorrente              | Respeitar o prazo indicado pelo serviço                                                  |
| 5xx, rede ou timeout    | Distinguir leitura indisponível de escrita sem confirmação | No máximo uma nova tentativa de leitura segura se houver orçamento. Reconciliar escritas |
| Cancelamento voluntário | Encerrar o indicador sem aviso de falha                    | Não repetir                                                                              |

**Aceite.** Um salvamento simples envia uma gravação e nenhuma leitura adicional quando o snapshot é completo. Um erro de rede não provoca um segundo efeito no Discord.

## 12 Atualizações otimistas

**Regra de produto.** Exibir a intenção do usuário imediatamente. Reservar a confirmação final para o resultado comprovado. A prévia durante a digitação pertence ao formulário. A atualização otimista começa no envio.

| Operação                                          | Resposta imediata                                               | Após confirmação ou recusa                                            |
| ------------------------------------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------- |
| Tema, cor e idioma pessoal                        | Mostrar seleção e estado de salvamento                          | Confirmar o valor normalizado ou voltar ao anterior e manter a edição |
| Boas-vindas, despedida, XP, cargos, voz e eventos | Atualizar a configuração visível com indicação de envio         | Aplicar resposta ou remover só a alteração recusada                   |
| AutoMod, raids e canal de moderação               | Mostrar configuração proposta como “Aplicando”                  | Manter explícito o último modo de proteção confirmado até a resposta  |
| Mensagem com cargo por reação                     | Mostrar item temporário “Publicando” ou “Vinculando”            | Substituir pelo vínculo real ou orientar a conferência do resultado   |
| Advertência, timeout e remoção                    | Exibir linha pendente após confirmação humana                   | Mostrar estado do caso e reconciliar pelo identificador               |
| Enviar ou remover imagem                          | Mostrar prévia local ou ocultar a anterior                      | Atualizar revisão ou restaurar imagem vinculada                       |
| Entrar e sair                                     | Mostrar progresso, bloquear duplicatas e proteger dados ao sair | Concluir ou revalidar a sessão                                        |

- [x] Preferir `useMutationState` quando a mudança provisória interessar à interface. Usar `onMutate` e cache compartilhado quando vários consumidores precisarem do mesmo valor provisório.
- [x] Identificar cada alteração provisória. Em erro comprovado, reverter apenas os campos dela, preservando gravações posteriores e edições independentes.
- [x] Em resultado incerto, consultar o estado real antes de liberar uma repetição. Evitar tanto o sucesso antecipado quanto o falso aviso de falha.
- [x] Testar duas respostas em ordem invertida, troca de servidor durante o envio, revogação de acesso e atualização da página com operação pendente.

**Aceite.** A interface responde ao primeiro clique. Nenhuma ação externa aparece como concluída enquanto houver dúvida sobre o resultado.

## 13 Imagens e Square Cloud Blob

- [x] Extrair `useImagePreview`, `useImageUpload`, `useUploadStatus` e remoção de imagem. Preservar o fluxo do [guia de mídia](fernn-media.md) e a separação entre banner e imagem pessoal.
- [x] Validar tipo, tamanho e prévia antes do envio. Manter a validação final no bot, incluindo limites de 512 bytes a 5 MiB, 32 milhões de pixels somados e 150 quadros.
- [x] Criar intenção somente ao salvar. Manter a chave da Square Cloud exclusiva do bot. Usar o token efêmero apenas na chamada ao host permitido, sem cookies, referenciador ou redirecionamentos.
- [x] Validar as garantias do adaptador Axios no navegador com um redirecionamento simulado. Se o adaptador não preservá-las, manter um transporte específico encapsulado e testado.
- [x] Mostrar progresso real quando disponível. Nos outros casos, indicar as fases de autorização, envio, processamento e confirmação sem inventar porcentagens.
- [x] Substituir o laço manual por consulta limitada por intenção, finalidade, revisão, servidor e conta. Como ponto inicial, preservar até 12 consultas e prazo total de 60 s. Interromper ao concluir, falhar, cancelar ou expirar.
- [x] Contabilizar autorização, status, leitura de prévia e salvamento na ponte. Respeitar o limite de seis intenções por minuto por usuário ou servidor. Uma intenção expira em cinco minutos e o token de uso único dura até 120 s.
- [x] Confirmar vínculo só depois do processamento. Diferenciar omissão da imagem, substituição por UUID e remoção com `null`. Atualizar a URL da prévia com a revisão confirmada.
- [x] Revogar URLs locais, cancelar esperas e liberar referências a arquivos e tokens. Garantir que dados sensíveis não fiquem em variáveis de mutations, ferramentas de inspeção ou mensagens de erro após a operação.
- [x] Testar GIF animado em entrada e saída, primeiro quadro no cartão, arquivo adulterado, hash incorreto, token vencido, cancelamento e mesmo arquivo em dois usos. Conferir deduplicação e coleta sem remover vínculo ativo.

**Aceite.** A imagem anterior permanece recuperável em caso de falha. Upload cancelado não deixa consultas rodando. Nenhum binário volta ao PostgreSQL e o GIF de saudação continua animado.

## 14 Moderação e confirmação

**Exemplo.** Ao confirmar um timeout de 10 minutos, o histórico mostra “Aplicando”. Se o Discord aceitar e o bot concluir o caso, a linha passa para “Concluído”. Uma recusa comprovada mostra “Não aplicado”. Se a comunicação cair sem resultado definitivo, a linha passa para “Aguardando confirmação”.

- [x] Manter formulário, validação e revisão explícita de alvo, operação, motivo e duração. Criar `useModeration`, `usePendingModeration` e `useModerationHistory`.
- [x] Estender o contrato com identificador da operação criado antes do envio, identificador do caso e estado. Cobrir advertência, timeout e retirada de timeout. Não incluir motivo nos índices de cache ou logs.
- [x] No bot, associar a intenção à conta, servidor e conteúdo validado. Garantir unicidade por restrição transacional e retornar o resultado conhecido em duplicatas. Rejeitar a mesma chave com conteúdo diferente.
- [x] Garantir que a associação sobreviva à limpeza de `bridge.requests`. Avaliar coluna ou tabela própria junto aos casos e definir retenção. Testar migração aditiva e compatibilidade com o cliente anterior.
- [x] Criar consulta autorizada por operação, sem expor casos de outras guildas. Usar prazos e quantidade limitada de consultas. Revalidar o acesso em cada leitura.
- [x] Mapear `pending`, `done`, `failed` e `unknown`. Diferenciar uma ação recusada antes de criar o caso de um efeito cuja resposta foi perdida depois do envio.
- [x] Unir linha temporária e caso confirmado por identificador. Não inferir correspondência por nome ou horário. Impedir reenvio automático, inclusive após F5, reconexão ou troca de aba.
- [x] Manter estado incerto quando não houver evidência. Oferecer consulta do caso e orientação para conferir no Discord. Registrar separadamente falha de notificação e resultado da ação.
- [x] Ensaiar falta de permissão, hierarquia, alvo inválido, clique duplo, dois pedidos concorrentes com a mesma chave, falha do Discord e queda após o efeito externo. Usar alvos simulados.

**Aceite.** Enviar duas vezes a mesma intenção em paralelo produz no máximo uma tentativa de efeito externo no teste. Em falha ambígua, o sistema não repete a punição. O histórico mostra uma única linha por caso.

## 15 Componentes e feedback

- [x] Usar Skeleton no primeiro carregamento, indicador discreto no refetch, Spinner nos envios, Progress em uploads mensuráveis, Empty em listas vazias e Alert em falhas que exigem atenção.
- [x] Exibir erros de campo com FieldError, conflitos com AlertDialog e confirmações breves com Sonner. Evitar o aviso informativo azul genérico.
- [x] Manter a sidebar baseada em `dashboard-01`, identificação da Fernn, conta com e sem avatar, idioma, seleção de servidor e navegação de volta ao site.
- [x] Usar os componentes de `components/ui` e utilitários Tailwind. Preservar o seletor de cor, os controles de teclado e o estilo atual do painel. Não criar regras CSS manuais por tela.
- [x] Usar nomes acessíveis, foco após diálogos, `aria-live` quando adequado e texto além da cor em alterações, erros e progresso. Respeitar redução de movimento.
- [x] Traduzir feedback, conflitos, navegação e erros nos três catálogos JSON. Conferir pluralização, datas, números e fallback em português brasileiro, inglês americano e espanhol.

**Aceite.** Operações pendentes são identificáveis por teclado e leitor de tela. O painel permanece utilizável durante consultas em segundo plano.

## 16 Matriz das 18 seções

Cada linha é uma entrega verificável. Os identificadores entre parênteses são os atuais. Os caminhos propostos usam esses identificadores para evitar um segundo mapa de navegação. As cinco telas do grupo Membros ficam disponíveis a quem tem acesso ao servidor. As demais exigem administração no painel atual.

### Membros

- [x] **Visão geral (`overview`)** · Conferir membros, XP, nível, posição, histórico e ranking contra o mesmo snapshot. Validar primeiro acesso sem atividade.
- [x] **Ranking (`ranking`)** · Paginar localmente, testar última página, empates, nomes longos, densidade da tabela e lista vazia.
- [x] **Meu perfil (`profile`)** · Conferir dados exclusivos da conta, evolução, imagem pessoal e troca de membro entre sessões.
- [x] **Cartão de rank (`card`)** · Editar tema, cor e fundo, testar prévia, remoção, revisão própria e conflito em duas abas.
- [x] **Idioma (`language`)** · Salvar preferência pessoal, retornar ao padrão e distinguir idioma do bot da localidade da página.

### Administração

- [x] **Estatísticas (`statistics`)** · Conferir mensagens, voz, entradas e saídas separadas do XP. Alternar 7 e 30 dias sem chamadas extras.
- [x] **Boas-vindas (`welcome`)** · Ativar, editar, testar variáveis, anexar GIF, editar somente o texto, trocar canal e desativar sem perder rascunhos.
- [x] **Despedida (`farewell`)** · Validar saída voluntária, expulsão e banimento, inclusive seleção vazia, imagem e desativação.
- [x] **Níveis e XP (`levels`)** · Preservar progressão, recompensas por nível, limites e permissões. Conferir que não foram introduzidos multiplicadores ou temporadas.
- [x] **Cargos (`roles`)** · Separar membros humanos, bots e cargos selecionáveis. Recusar cargos que a Fernn não pode atribuir.
- [x] **Cargos por reação (`reaction`)** · Validar criação de mensagem da Fernn e vínculo a mensagem existente como fluxos separados. Testar emoji inválido e publicação sem resposta.
- [x] **Salas de voz (`voice`)** · Selecionar canal gerador, desativar e simular canal removido durante a edição.
- [x] **Moderação (`moderation`)** · Verificar revisão, confirmação, histórico, operação incerta e deduplicação nos três tipos de ação.
- [x] **AutoMod (`protection`)** · Testar filtros, listas de palavras e domínios, modo de simulação, exclusão e exigências do canal privado.
- [x] **Proteção contra raids (`raid`)** · Validar limites, canais protegidos, modo ativo, simulação e perda de permissão durante a alteração.
- [x] **Canal de moderação (`logs`)** · Garantir canal privado e impedir remoção que quebre a proteção configurada.
- [x] **Registro de eventos (`events`)** · Salvar destino e grupos, testar ausência de seleção, canal inválido e desativação.
- [x] **Auditoria (`audit`)** · Conferir ator, alvo, datas e traduções. Remover conteúdo imediatamente quando a consulta informar perda de acesso.

**Aceite.** Todas as seções permitidas abrem por menu e URL. Uma conta comum acessa as cinco áreas pessoais e recebe recusa ao tentar operações administrativas diretamente.

## 17 Site público, acessibilidade e idiomas

- [x] Testar a landing, guias, comandos, novidades, privacidade, status, login e retorno ao site em `pt-BR`, `en-US` e `es-ES`. Preservar links existentes e a nova marca. Manter a demonstração removida.
- [x] Verificar que o site público continua independente da sidebar e que a página de login tem layout próprio. Conferir catálogo, busca local e ausência de requisições privadas desnecessárias.
- [x] Manter a página pública de status funcional quando o bot ou banco estiver indisponível. Verificar o corpo de `/api/health` inclusive com 503. Preservar a consulta independente do monitor de processo.
- [x] Conferir 320, 375, 800 e 1390 px, textos longos, zoom e rolagem. Verificar que menu recolhido sai da ordem de foco e da árvore de acessibilidade.
- [x] Rodar axe nas páginas públicas, login e painel autenticado, inclusive sidebar desktop. Fazer uma passagem manual por teclado e leitor de tela, registrando o que foi efetivamente verificado.

**Aceite.** As rotas públicas mantêm o comportamento atual e as transições entre site e painel preservam idioma e sessão. Nenhuma violação nova nas regras de acessibilidade executadas.

## 18 Desempenho e observabilidade

Medir com uma aba visível, sessão válida, respostas estáveis e relógio controlado. Contar `kind: "read"` separadamente de mídia, OAuth e verificações de saúde. Repetir com duas abas para medir concorrência.

| Cenário                                              | Meta de aceitação                                                                            |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Entrada em servidor instalado sem cache              | 1 leitura do snapshot                                                                        |
| Múltiplos consumidores simultâneos da mesma chave    | 1 leitura compartilhada                                                                      |
| Visita às 18 seções dentro dos 30 s de validade      | 0 leituras adicionais do snapshot                                                            |
| Período do gráfico e paginação local                 | 0 chamadas para mudar a visualização                                                         |
| A → B → A com A válido                               | 1 leitura para B se ainda não carregado, 0 ao retornar a A                                   |
| Salvar configuração sem upload com resposta completa | 1 escrita, 0 leituras extras                                                                 |
| Aba oculta após concluir requisições em curso        | 0 novos ciclos periódicos da dashboard                                                       |
| Logout confirmado ou permissão revogada              | 0 dados privados indevidos na tela e no cache acessível                                      |
| Queda de rede durante a moderação                    | 0 reenvios automáticos                                                                       |
| Peso e estabilidade nos cenários já medidos          | Menos de 1.600.000 bytes transferidos por página testada e CLS menor que 0,1 no painel móvel |

- [x] Comparar os resultados com as medições de 01. Investigar regressões por rota, duração, tamanho dos dados e quantidade de renderizações antes de aceitar a entrega.
- [x] Carregar gráficos e editores pesados sob demanda quando as medições justificarem. Garantir que os imports do navegador não incluam código do banco, segredos ou bibliotecas exclusivas do servidor.
- [x] Registrar duração por operação, contagem de consultas e gravações, 429, 5xx, cancelamentos, conflitos, tentativas e resultados incertos. Separar erros do Discord, ponte, rede e Blob.
- [x] Usar métricas agregadas e identificadores técnicos de correlação. Excluir tokens, cookies, conteúdo digitado, motivos de punição, URLs assinadas e dados pessoais.
- [x] Verificar Devtools somente em desenvolvimento. Comparar a frequência de refetch por foco e reconexão e ajustar prazos conforme as evidências.

**Aceite.** Anexar uma tabela antes/depois por cenário e justificar desvios. Não elevar o orçamento dos testes para acomodar uma regressão.

## 19 Testes e auditoria

- [x] Criar suíte Vitest específica do web para arquivos `.ts` e `.tsx`. Incluir hooks e componentes que precisarem de DOM, configurar aliases e incorporar a suíte à CI. Manter os limites atuais do bot em 90% para linhas, funções e instruções e 85% para desvios.
- [x] Medir cobertura do web separadamente, publicar relatório e estabelecer limites a partir da primeira medição. Cobrir as decisões de permissão, concorrência e erro explicitamente.
- [x] Usar uma instância nova de QueryClient e de cada store por teste. Isolar relógio, armazenamento, rede e sessão. Simular lentidão, respostas invertidas, timeout, 429 e perda de acesso sem atingir serviços reais.
- [x] Testar contratos válidos e inválidos, chaves, seletores, expiração, cancelamento, revalidação, isolamento SSR e reset. Verificar que respostas inválidas não viram sucesso e que mensagens nunca expõem dados confidenciais.
- [x] Validar revisões, operação repetida, limites, permissões e vinculação de mídias em PostgreSQL descartável. Executar duas vezes a migração que deva ser repetível. Preservar privilégios mínimos do papel web.
- [x] Estender o [teste autenticado](../apps/web/tests/dashboard.spec.ts) com cenários independentes de navegação, edição, concorrência, moderação e mídia. Contar pedidos na rede e registros da ponte. Manter Discord e Blob simulados.
- [x] Testar React em modo estrito no desenvolvimento, pacote final da CI, armazenamento indisponível, hidratação, duas abas, troca rápida de conta e remoção de permissões.
- [x] Verificar que nenhum cenário da base foi excluído, enfraquecido ou ignorado para fazer a CI passar. Registrar testes dependentes de ambiente separadamente dos que passaram.
- [x] Revisar o diff por etapa, tipos, dependências, traduções, duplicação de código, acessibilidade, logs e fronteiras cliente/servidor. Reexecutar os cenários após cada correção.

### Comandos existentes na raiz

Executar os comandos aplicáveis em ambiente configurado para testes. O [workflow da CI](../.github/workflows/ci.yml) também verifica migrações, gera o catálogo, monta o pacote Linux e inicia os serviços simulados. O script `check` da raiz não abrange toda a validação web.

| Momento                     | Comando ou verificação                                                                                          |
| --------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Instalação limpa em CI      | `bun ci`                                                                                                        |
| Contratos e migrações       | `bun run db:check`, `bun run db:generate` e conferir ausência de diferenças inesperadas em `drizzle/migrations` |
| Traduções e catálogo        | `bun run i18n:check`, `bun run web:catalog` e revisar o diff dos catálogos gerados                              |
| Formatação, análise e tipos | `bun run format:check`, `bun run lint`, `bun run typecheck` e `bun run web:check`                               |
| Testes atuais e cobertura   | `bun run test:coverage` com banco isolado e nova suíte web depois de criada                                     |
| Compilação e auditoria      | `bun run build`, `bun run web:build` e `bun audit --audit-level=high`                                           |
| Navegador                   | `bun run web:test` contra a aplicação iniciada. Exigir também a execução autenticada no pacote Linux da CI      |

**Aceite.** CI verde no commit exato, com relatórios de cobertura, contagem de testes, testes de regressão, orçamento de rede, axe e pacote final. Registrar separadamente qualquer validação manual pendente.

## 20 Publicação e reversão

- [x] Conferir SHA aprovado, artefato `fernn-web.zip` e versão compatível do bot. Registrar pacote anterior validado e procedimento de recuperação. Preservar variáveis de ambiente fora dos artefatos.
- [x] Ensaiar primeiro a sequência de atualização em ambiente isolado. Quando houver alteração em casos de moderação, aplicar extensão de schema compatível, atualizar o bot leitor dos dois formatos e só depois habilitar o novo cliente.
- [x] Validar o site contra o bot atual antes de publicar mudanças só de interface. Para mudanças de contrato, testar cliente antigo com bot novo e bloquear recursos que dependam de capacidade ausente.
- [x] Publicar exclusivamente no ambiente de desenvolvimento da Square Cloud conectado a `fernn_dev`. Manter uma única instância do bot por token. Evitar reinício do bot em entregas exclusivamente web.
- [x] Verificar [saúde](https://fernn.squareweb.app/api/health), [site](https://fernn.squareweb.app/pt-BR), [painel](https://fernn.squareweb.app/pt-BR/dashboard) e os três idiomas. Conferir erros, latência, 429, login e cache após a troca de versão.
- [x] Executar os testes públicos com `TEST_WEB_URL` definido para o site de desenvolvimento e `bun run web:test navigation.spec.ts mobile.spec.ts session.spec.ts`. Reservar alterações de dados e punições simuladas à suíte isolada.
- [x] Interromper a publicação se houver exposição de dados, duplicação de ação, falha de login, perda de rascunhos confirmada ou indisponibilidade persistente. Retirar primeiro a funcionalidade afetada ou restaurar o pacote anterior.
- [x] Se for necessário reverter o bot, retornar primeiro ao cliente compatível. Preservar registros de operações incertas e mudanças aditivas de schema. Verificar saúde novamente antes de reabrir o fluxo.
- [x] Atualizar [guia web](fernn-web.md), [guia de mídia](fernn-media.md), instruções do projeto e registro de validação. Remover caminhos antigos somente após comprovar equivalência.

**Aceite.** O pacote publicado corresponde ao commit aprovado. Há evidências de funcionamento e um caminho de restauração testado sem exclusão de dados.

## Registro de entregas

As seis entregas foram verificadas. O [diário técnico](fernn-web-execucao.md) registra os resultados, os ambientes e os limites de cada ensaio.

| Entrega | Commit e CI                                                                                                                                         | Evidência                                                        | Situação |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | -------- |
| A       | [15eae5b](https://github.com/FernaandoJr/fernn/actions/runs/52453550831) e [3b05fb4](https://github.com/FernaandoJr/fernn/actions/runs/52462166882) | Referência, contratos e oito leituras concorrentes               | Validada |
| B       | [87322d3](https://github.com/FernaandoJr/fernn/actions/runs/52459616600)                                                                            | Rotas, duas contas, rascunhos e sessão                           | Validada |
| C       | [2476e75](https://github.com/FernaandoJr/fernn/actions/runs/52458925570)                                                                            | Edição e revisão concorrente entre abas                          | Validada |
| D       | [3b05fb4](https://github.com/FernaandoJr/fernn/actions/runs/52462166882)                                                                            | Blob, GIF, operação pendente, recarga e deduplicação             | Validada |
| E       | [a40c008](https://github.com/FernaandoJr/fernn/actions/runs/52462696865)                                                                            | Matriz das 18 seções, três idiomas e desempenho                  | Validada |
| F       | [a40c008](https://github.com/FernaandoJr/fernn/actions/runs/52462696865) e [diário de execução](fernn-web-execucao.md)                              | Pacote Linux, ensaio de reversão e publicação de desenvolvimento | Validada |

## Melhorias opcionais depois da entrega

Estas ideias dependem de decisão de produto ou de medições. Não bloqueiam a migração.

- Seções favoritas, modo compacto geral, colunas personalizáveis e paleta de comandos com Ctrl/Cmd+K.
- Editor visual de cartão com zoom, posição, comparação, desfazer e refazer. Criar uma store própria quando houver necessidade.
- Separação de consultas do snapshot somente se o tamanho ou o custo de leitura justificar novas rotas na ponte.
- Compartilhamento de sinais de atualização entre abas caso se comprove pressão no limite da ponte. Manter mensagens sem dados privados.

## Referências de implementação

- **TanStack Query** — [estado remoto e estado local](https://tanstack.com/query/latest/docs/framework/react/guides/does-this-replace-client-state), [padrões de cache](https://tanstack.com/query/latest/docs/framework/react/guides/important-defaults), [chaves](https://tanstack.com/query/latest/docs/framework/react/guides/query-keys), [opções tipadas](https://tanstack.com/query/latest/docs/framework/react/guides/query-options) e [seletores](https://tanstack.com/query/latest/docs/framework/react/guides/render-optimizations).
- **Gravações** — [atualizações otimistas](https://tanstack.com/query/latest/docs/framework/react/guides/optimistic-updates), [aplicação da resposta](https://tanstack.com/query/latest/docs/framework/react/guides/updates-from-mutation-responses), [cancelamento](https://tanstack.com/query/latest/docs/framework/react/guides/query-cancellation), [conectividade](https://tanstack.com/query/latest/docs/framework/react/guides/network-mode) e [testes](https://tanstack.com/query/latest/docs/framework/react/guides/testing).
- **Zustand** — [Next.js e isolamento](https://zustand.docs.pmnd.rs/learn/guides/nextjs.html), [seletores](https://zustand.docs.pmnd.rs/learn/guides/prevent-rerenders-with-use-shallow.html), [persistência](https://zustand.docs.pmnd.rs/reference/middlewares/persist.html) e [testes](https://zustand.docs.pmnd.rs/learn/guides/testing.html).
- **React e Next.js** — [hooks](https://react.dev/learn/reusing-logic-with-custom-hooks), [contextos](https://react.dev/reference/react/useContext), [layouts](https://nextjs.org/docs/app/getting-started/layouts-and-pages), [acesso a dados](https://nextjs.org/docs/app/guides/backend-for-frontend) e [hidratação de consultas](https://tanstack.com/query/latest/docs/framework/react/guides/advanced-ssr).
- **Formulários e interface** — [FormProvider](https://react-hook-form.com/docs/formprovider), [useFormState](https://react-hook-form.com/docs/useformstate), [reset](https://react-hook-form.com/docs/useform/reset) e [sidebar do shadcn](https://ui.shadcn.com/docs/components/radix/sidebar).
- **Axios** — [instâncias](https://axios-http.com/docs/instance), [configuração](https://axios-http.com/docs/req_config), [cancelamento](https://axios-http.com/docs/cancellation) e [erros](https://axios-http.com/docs/handling_errors).
- **Integrações** — [Better Auth no Next.js](https://www.better-auth.com/docs/integrations/next), [sessões](https://www.better-auth.com/docs/concepts/session-management), [modificação de membros no Discord](https://docs.discord.com/developers/resources/guild#modify-guild-member) e [tokens do Square Cloud Blob](https://docs.squarecloud.app/pt-br/blob-reference/endpoint/upload-tokens).

## Redesenho do painel · PR 12

Acompanhe [as nove etapas, critérios e evidências](https://github.com/FernaandoJr/fernn/pull/12) na descrição do único PR. A implementação usa uma worktree dedicada e serviços de teste isolados.

- [x] Registrar referência em dois temas e 13 larguras. Isolar a tipografia Geist, os temas e os portais da área autenticada.
- [x] Implantar sidebar em três estados, busca por teclado, seletor de servidores e menu da conta. Rodar a navegação das 18 seções e a perda de acesso com Discord simulado.
- [x] Integrar períodos, indicadores e tabelas.
- [x] Validar configuração, diagnóstico e notificações.
- [x] Conferir acessibilidade, performance e comparação visual final. Ver [método e resultados](fernn-dashboard-auditoria.md) e [PR #12](https://github.com/FernaandoJr/fernn/pull/12).

A primeira passagem local com o site compilado verificou 96 testes unitários, lint e tipos. O teste do painel autenticado conferiu os 18 destinos em celular, busca por “welcome”, menu de ícones, temas, acessibilidade, troca de servidor, rascunhos, anexos, duas sessões e oito leituras concorrentes. O acesso às seções usou uma única leitura inicial. O cookie de tema e o da sidebar só guardam a preferência visual. A seleção do servidor dura a sessão do navegador e é conferida contra a lista autorizada.

### Períodos no painel

A URL guarda o intervalo UTC. Um intervalo inválido volta a 30 dias no servidor. A exportação confirma a autorização com uma nova leitura e separa o resultado por usuário, servidor, métrica, início inclusivo, fim exclusivo e fuso UTC. Essa consulta tem tempo de coleta zero, é cancelada quando a seleção muda e é removida ao revogar o acesso. O navegador atualiza os indicadores, os gráficos e a atividade recente sobre uma única leitura por usuário e servidor. Cada intervalo inclui o primeiro dia e exclui o início do dia seguinte ao último. Os totais diários do servidor passam a ter retenção de 180 dias, suficiente para duas janelas de até 90 dias. A mudança é prospectiva. XP pessoal mantém a retenção de 90 dias. A interface informa quantos dias têm registros.

### Tabelas e privacidade

A primeira página compartilha a leitura do painel. Lotes adicionais de ranking, moderação e auditoria passam pelo bot com autorização renovada. A chave separa usuário, servidor, coleção e página e os dados saem do cache ao desmontar. Busca, filtros e exportação cobrem somente o lote carregado. Antes do download, outra leitura confirma a permissão e o conteúdo. A exportação em lote é indivisível e protege células de texto contra fórmulas.

O histórico mostrado em logs e eventos é a auditoria disponível. O painel de um membro mostra o seu cartão, histórico e cargos de nível confirmados somente na própria conta. Outras linhas apresentam dados públicos do ranking.

### Diagnóstico administrativo

Cada leitura autorizada confere os recursos configurados no cache do Discord. Nenhuma consulta adicional por cargo ou canal. O painel indica problemas por seção e deixa de tratar como atual uma verificação com mais de dois minutos. Falta de resposta deixa o diagnóstico desconhecido. A latência usa exclusivamente o ping medido pelo Gateway. Ocultar o guia afeta apenas o servidor e a conta na sessão atual. O idioma do servidor continua sendo configurado pelo comando de configurações do Discord.

### Notificações administrativas

A migração aditiva 0017 cria os avisos e os recibos individuais com exclusão em cascata. Os alertas de antirraid e as falhas de entrega vêm dos eventos do bot. Uma leitura administrativa verifica a configuração e encerra problemas corrigidos. Leituras repetidas do mesmo problema renovam a ocorrência. A janela é de 30 dias desde o último sinal e a limpeza roda com a manutenção do bot. Uma ocorrência nova após a correção volta a aparecer como não lida. Abrir o sino não altera recibos.

Aplicar as migrações antes de atualizar o bot e só então publicar o site. Uma versão anterior do site pode ignorar os campos novos. Em uma reversão, restaurar primeiro o site e depois o bot, mantendo as tabelas e os recibos. Executar o teste de integração em banco descartável antes da publicação.

### Movimento da barra lateral

- [x] Reproduzir o salto com dois grupos abertos. Alinhar largura, espaçamento e altura em 240 ms e manter a marca com 24 px.
- [x] Conferir as posições intermediárias, o foco, a inversão e o modo de movimento reduzido. Ver [auditoria do movimento](fernn-dashboard-auditoria.md#transição-da-barra-lateral).

### Cor do cartão de ranking

- [x] Integrar o campo do `@reui/c-color-picker-3` com Radix, shadcn, React Hook Form e as traduções do painel. Carregar o seletor apenas no cartão.
- [x] Preservar a cor do tema no modo automático. Confirmar a digitação com Enter ou ao sair do campo. Esc cancela a edição do texto.
- [x] Converter as cores em `#rrggbb` sem transparência. A opção Automático restaura `null`. As alterações ficam no rascunho até o usuário salvar.

### Busca do painel

- [x] Instalar e executar `@reui/c-command-4` em ambiente temporário. Adaptar o modal a páginas, servidores, ações e comandos da Fernn.
- [x] Cobrir permissões e atalhos, conferir a geometria do diálogo e incluir a análise de acessibilidade na [auditoria da busca](fernn-dashboard-auditoria.md#busca-por-teclado).
