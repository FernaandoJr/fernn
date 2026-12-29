# Fernn Web • Diário técnico

Acompanhe as caixas no [plano](fernn-web-plano.md). Este registro separa medições da versão anterior, trabalho em validação e resultado publicado.

## 01 · Referência da dashboard

Base da aplicação `dda2b06`. Medição [15eae5b na CI](https://github.com/FernaandoJr/fernn/actions/runs/52453550831) em Node 24.18.1 e Bun 1.3.14, Next.js 16.5.3, React 19.3.1 e TanStack Query 5.109.0. A branch `rewrite` continha apenas o plano e o índice de documentação antes da instrumentação. Teste com Discord simulado, PostgreSQL descartável e pacote Linux. A contagem compara POSTs/GETs do navegador com os registros da ponte na mesma ordem.

| Cenário                                              | Pedidos adicionais no navegador | Trabalhos adicionais na ponte |
| ---------------------------------------------------- | ------------------------------- | ----------------------------- |
| Entrada                                              | 1 leitura                       | 1                             |
| Visitar as 18 seções                                 | 0                               | 0                             |
| Salvar saudação sem upload                           | 1 gravação                      | 1                             |
| Advertência e cartão                                 | 2 gravações                     | 2                             |
| Enviar imagem, consultar status, salvar e ler prévia | 4 internas + 1 envio direto     | 4                             |
| Revalidar após perda de permissão                    | 1 leitura                       | 1                             |
| A → servidor com convite → A                         | 1 leitura                       | 1                             |

Na medição inicial a 375 × 812, o teste registrou 610.062 bytes em recursos e CLS de 0,00032. No retorno a A o objetivo é eliminar a última leitura. O servidor de convite não recebe consulta.

### Medição local de interação

Chrome a 1390 × 927, movimento reduzido, React em modo profiling, 16 linhas, duas guildas simuladas e resposta com atraso de 65 ms. Foram feitas dez interações por linha. O tempo inclui a espera do Playwright pela ação. O p95 é o elemento de ordem 10 nesta amostra pequena. Contagens de commits do React Profiler incluem descendentes, não equivalem a chamadas da função pai. Esta simulação local não mede latência real do Discord.

| Interação       | Mediana inferior | p95    | Commits observados                                  |
| --------------- | ---------------- | ------ | --------------------------------------------------- |
| Paginar         | 28 ms            | 181 ms | 10 na tabela                                        |
| Alternar menu   | 90 ms            | 108 ms | 10 na barra lateral, 10 no cabeçalho                |
| Editar mensagem | 9 ms             | 17 ms  | 11 no editor, 0 na barra lateral                    |
| Atualizar       | 104 ms           | 122 ms | 59 no editor, 20 no cabeçalho e 20 na barra lateral |

### Inventário HTTP

| Consumidor          | Destino e autorização                                      | Prazo de referência                    | Resultado                                                     |
| ------------------- | ---------------------------------------------------------- | -------------------------------------- | ------------------------------------------------------------- |
| Login e saída       | Better Auth, origem e cookies de sessão                    | Sem limite explícito do cliente antigo | URL do Discord ou confirmação                                 |
| Lista de servidores | Servidor → Discord, credencial de acesso                   | 6,5 s                                  | Servidores filtrados pelo sinal do bot e permissão de convite |
| Painel              | POST interno, sessão, origem e autorização do bot          | Espera da ponte de 14,5 s              | Snapshot ou erro de negócio                                   |
| Intenção e status   | POST interno de mídia, sessão e origem                     | Fluxo de até 60 s no editor            | Autorização temporária ou processamento                       |
| Envio               | Blob, token para um único envio                            | Mesmo prazo do editor                  | Confirmação HTTP                                              |
| Prévia              | GET autenticado, servidor confere hash e origem do arquivo | 10 s no download externo               | Binário privado validado                                      |
| Monitor             | GET local em saúde, sem dados privados                     | 8 s                                    | Estado do bot e do banco                                      |

## 02 · Primeira integração

Em `ef1b5f9`, o contrato passa a validar snapshots, conta e guilda. O cliente web usa Axios 1.23.0 para autenticação e dashboard. O cache fica no layout da dashboard. O Vitest do web tem configuração e relatório separados. Os 24 testes iniciais passaram localmente. A suíte atual cobre a base, com testes de UI, lojas e falhas concorrentes ainda em expansão.

A equipe mantém Oxlint com verificação de tipos. Não há segundo linter nesta entrega. Playwright já intercepta os serviços externos, portanto não foi adicionado MSW. A leitura do Discord continua no servidor com prazo e cache explícitos. O monitor de processo e a leitura de prévias por fluxo permanecem independentes da aplicação React.

## 03 · Navegação, cache e edição

No [CI de 97550b7](https://github.com/FernaandoJr/fernn/actions/runs/52455514299) passaram 721 testes Vitest da raiz, 30 do web e os nove testes de navegador. O Playwright agora coleta apenas arquivos `*.spec.ts`. O teste autenticado mede o caminho de ida e volta no histórico, restauração e descarte do rascunho de Boas-vindas, perda de permissão, login e saída.

O trecho completo caiu de dez para nove trabalhos na ponte. A leitura que ocorria ao voltar do servidor com convite desapareceu. A navegação pelas 18 seções manteve uma única leitura inicial. O painel móvel transferiu 683.148 bytes, 73.086 a mais que a referência, e teve CLS zero nessa execução. O custo adicional ainda precisa ser avaliado com o pacote completo.

Os testes locais cobrem ainda conflito por revisão, rascunhos entre servidores e isolamento entre instâncias. Um alerta de saída protege edições em memória. Por causa do ciclo de vida dos componentes, a seleção de arquivo é local. O usuário precisa selecionar o arquivo de novo depois de sair da seção.

## 04 · Imagens e preferências

O envio usa uma instância Axios exclusiva do Blob com adaptador fetch, credenciais omitidas e redirecionamentos recusados. O status é observado por intenção até 12 vezes dentro dos 60 segundos do fluxo. A interface descreve as fases reais em três idiomas. Testes locais cobrem expiração do limite de tentativas, cancelamento e a requisição construída pelo adaptador. A preferência de tabela compacta é o único campo de Zustand persistido. A suíte local passou com 41 testes. O [CI de ca002f1](https://github.com/FernaandoJr/fernn/actions/runs/52456035348) confirmou o pacote Linux com os nove testes do Playwright.

## 05 · Moderação e isolamento

O [CI de 33f5e85](https://github.com/FernaandoJr/fernn/actions/runs/52456609924) passou com a extensão aditiva 0016 e os nove testes de navegador. No PostgreSQL isolado, duas confirmações concorrentes da mesma operação fizeram uma chamada simulada de timeout. A associação fica no próprio caso e acompanha sua retenção, inclusive após a limpeza da ponte. A consulta manual exige autorização, usa um pedido por clique e mantém o estado incerto quando não há confirmação. O cliente exige `moderationTracking` para enviar. A migração remota ainda está pendente.

## 06 · Seções, concorrência e formulários

A extração de perfil, comunidade, segurança e mídia mantém os dois modos de reação e valida os campos com o schema do domínio. As listas de opções são seleções sobre catálogos fixos do Discord. Nenhum formulário atual adiciona ou remove linhas de objetos editáveis para justificar `useFieldArray`. A revisão de origem acompanha as alterações locais. Um valor remoto novo em um campo intacto já aparece durante a edição.

Passaram `bun run web:check` e os 51 testes de `bun run web:coverage`. Com React em modo estrito, a suíte confirmou seis seletores compartilhando a mesma leitura, cancelamento de resposta atrasada, rejeição de clique duplo, troca de guilda durante gravação, preservação da edição posterior, remoção do recorte administrativo e descarte de dados após 403. Também cobriu 429 e bloqueio de envio offline. As linhas cobertas passaram a 56,46% nesta medição intermediária.

## 07 · Transporte, feedback e permissões

O [CI de 7bd3c55](https://github.com/FernaandoJr/fernn/actions/runs/52457709918) manteve nove trabalhos no cenário original. O painel móvel transferiu 624.079 bytes com CLS de 0,00032. A aplicação carrega gráficos e formulários por demanda. A primeira comparação local de dez atualizações registrou 20 commits React do painel e nenhum do editor, ante 59 de cada um na base. O primeiro acesso aos módulos assíncronos elevou os piores tempos de edição e paginação. A medição final deve separar o tempo de abrir a seção do tempo de interagir com os controles.

O servidor usa um cliente Axios exclusivo com destino fixo para listar guildas. A prévia por streaming e o monitor do processo preservam o transporte nativo. O teste `boundaries.test.ts` fiscaliza os limites de importação e acesso à rede. Os contadores locais agrupam por operação, sem armazenar dados da solicitação. Nenhum coletor externo foi conectado.

A lista de regras de `oxlint --rules` na versão 1.100.0 inclui `react/exhaustive-deps`. As regras do [plugin do TanStack](https://tanstack.com/query/latest/docs/eslint/eslint-plugin-query) como `stable-query-client` e `no-unstable-deps` não são nativas. O [suporte a plugins JS](https://oxc.rs/docs/guide/usage/linter/js-plugins) é uma opção a avaliar se surgirem violações recorrentes. A validação atual usa Oxlint e testes de instanciação, chaves e concorrência.

O teste de integração do dashboard executou as migrações duas vezes. Passaram as chamadas simuladas de mensagem nova e existente, despedida com três motivos, recusa de cargo gerenciado, logs necessários à proteção, eventos sem canal, cliente antigo sem identificador e reconsulta de recusa do Discord. O teste de redirecionamento do Blob no [CI de 2c2f813](https://github.com/FernaandoJr/fernn/actions/runs/52458208799) detectou anúncios duplicados de progresso. Os ícones decorativos foram ocultados da árvore acessível e a repetição está em andamento.

## 08 · Duas abas e proteção da sessão

O [CI de 2476e75](https://github.com/FernaandoJr/fernn/actions/runs/52458925570) passou nos nove testes de navegador. Um redirecionamento 307 simulado do Blob não encaminhou o arquivo nem o token. Uma nova intenção autorizada pelo usuário completou o envio. A leitura de entrada, as 18 telas, os salvamentos, as duas intenções de upload e a troca de servidor usaram dez trabalhos. A recarga da segunda aba e a resolução explícita do conflito elevaram o total a 16, abaixo dos 24 permitidos por minuto por conta. O encerramento da sessão limpou ambas as abas. O pacote transferiu 634.443 bytes e teve CLS 0,00032.

A suíte local passou com 78 testes. Ela verificou os 12 editores, o limite de XP, os três grupos de cargos, revogação de uma URL temporária de GIF, perda de resposta antes da reconciliação, revisão antiga de outro administrador e respostas de saúde 200 e 503. Os oito testes locais de navegador passaram nas páginas públicas, catálogo, identidade visual, sessão, teclado e OAuth isolado. O teste autenticado do pacote roda apenas na CI. A troca completa de conta e a indisponibilidade ao sair entram na próxima execução.

O painel recebe a identidade mínima da página de servidor. Ao voltar à aba, a interface permanece oculta até confirmar o ID pelo endpoint privado `/api/identity`, sem leitura extra pela ponte. Uma sessão diferente, inválida ou indisponível exige nova renderização pelo servidor. A sessão continua sob responsabilidade do Better Auth.

## 09 · Medição e acessibilidade

O [CI de 87322d3](https://github.com/FernaandoJr/fernn/actions/runs/52459616600) completou o fluxo com uma segunda conta no mesmo navegador, erro simulado no logout, nova verificação da sessão e retorno pelo histórico. Transferência móvel de 634.771 bytes com CLS de 0,00032. A diferença de 24.709 bytes frente à base inclui bibliotecas de transporte, estado e formulários. O carregamento sob demanda reduziu o custo observado na primeira migração. A landing continuou sem chamadas privadas.

Com a mesma configuração de profiling da referência, os tempos mediano e p95 em ms e a soma dos commits React do painel foram os seguintes. O ensaio separa o primeiro carregamento do editor e a interação já pronta. Houve uma leitura de entrada e dez atualizações solicitadas, sem pedidos extras ao editar ou paginar.

| Ação, dez amostras | Base em ms | Atual em ms | Commits antes e depois |
| ------------------ | ---------- | ----------- | ---------------------- |
| Paginar            | 28 / 181   | 41 / 55     | 10 → 10                |
| Menu               | 90 / 108   | 97 / 135    | 416 → 259              |
| Digitar            | 9 / 17     | 15 / 43     | 11 → 10                |
| Atualizar          | 104 / 122  | 115 / 142   | 59 → 20                |

A primeira abertura do editor levou 463 ms no ensaio local com módulos assíncronos. A digitação inclui a validação e a atualização do rascunho. O primeiro caractere alterou a indicação da sidebar uma vez. Dez atualizações de dados idênticos geraram zero commits do editor. Os tempos de menu e edição subiram nessa amostra pequena, mesmo com menos renderizações. Mantivemos o orçamento original e os testes de estabilidade.

No comparativo local com atraso simulado de 300 ms, a consulta após montagem levou 665 a 1.081 ms em seis entradas. A antecipação no navegador com as mesmas opções de consulta levou 448 a 1.602 ms em seis entradas, cinco abaixo de 600 ms. A hidratação simulada levou 491 a 597 ms em três entradas e serializou 6.650 caracteres com o snapshot administrativo. Adotamos `usePrefetchQuery` no navegador para a guilda instalada e autorizada. A hidratação de dados privados não foi adotada. O teste com relógio controlado confirmou zero consultas periódicas com a aba oculta, uma única chamada ao combinar foco, reconexão e atualização manual, e uma leitura após outros 60 segundos.

Em Chrome com dados simulados, as larguras de 320, 375, 800 e 1.390 px e o zoom de 200% mantiveram a largura do documento dentro da janela. Inspecionamos o foco no título, Ctrl+B, o menu recolhido pela árvore AX e a ordem de Tab. O leitor virtual Guidepup 0.36.0 anunciou o canal, a mensagem, variáveis, estado pendente e os controles de descarte e salvamento. Não foi realizada uma sessão de áudio com NVDA ou VoiceOver. O axe do pacote validou login, página pública, catálogo, painel móvel e sidebar desktop.

O roteiro local também conferiu ranking, filtros de 7 e 30 dias nas estatísticas, auditoria, idioma pessoal e padrão automático, substituição das três variáveis de saudação, mudança de canal, desativação, despedida com imagem, voz, listas de AutoMod, raids e conflito de cor no cartão. As verificações de saída gravaram somente em respostas simuladas. Quatro testes de mídia em PGlite incluíram GIF com dois quadros, primeiro quadro no cartão e integridade dos vínculos compartilhados.

Após a expansão passaram 89 testes web. Cobertura Vitest dos módulos configurados de 62,93% em instruções, 57,92% em desvios, 64,31% em funções e 65,63% em linhas. Pisos de 60%, 54%, 60% e 63%, respectivamente. Os pisos do bot permanecem intactos. O i18ninja passou em `app` e `features` para os três catálogos. Em `components` sobraram nove apontamentos revisados, três atributos decorativos `alt=""`, quatro valores de protocolo `7d` e `30d` e duas referências ao nome Discord.

## 10 · Auditoria de lançamento

O [CI de fe39835](https://github.com/FernaandoJr/fernn/actions/runs/52460945265) reabriu a operação pendente e confirmou seu resultado por ID, depois identificou título genérico após mudança de idioma. A nova implementação usa a rota na geração dos metadados e atualiza o título ao navegar. A confirmação do novo pacote ainda depende da CI.

Os 95 testes locais cobrem a paridade de chaves de navegação e auditoria, horários, contagens e erros nos três idiomas. O aplicativo recusa localidades desconhecidas e usa o catálogo da localidade válida. A autorização de envio do Blob é independente da sessão Discord. Os testes de transporte cobrem 401 e 403 externos. A falha interna de acesso apaga o estado restrito. A seleção de arquivo sem outras edições também ativa o aviso de saída.

Em duas abas do mesmo contexto no Chrome, com respostas simuladas, testamos a prévia e a remoção do fundo do cartão, seguida de uma troca de cor concorrente. A primeira aba enviou a revisão 1. A segunda mostrou a nova cor remota, preservou a local, exigiu revisão e enviou a versão 2. O servidor simulado terminou na revisão 3 com a cor escolhida. A prova de domínio cobre os dois salvamentos independentes.

A conferência prévia confirmou `fernn_dev` nos três perfis. A conta web pode inserir a coluna de ação na ponte e não pode consultar nem atualizar casos de moderação. A base estava na 0015. No Linux isolado, o pacote de retorno `dda2b06` passou pela leitura integral do ZIP, inspeção de 42 scripts cliente, inicialização, navegação pública e resposta HTTP 503 com o banco de teste indisponível. O SHA-256 do arquivo preservado é `219d8872238880cfdaac8196938e0308669d0906c8969071057c7d1e5fa01297`.

## 11 · Recuperação de operações e carga

O [CI de 3b05fb4](https://github.com/FernaandoJr/fernn/actions/runs/52462166882) aprovou o pacote com os nove testes de navegador em 39,8 s. O painel transferiu 635.252 bytes e registrou CLS zero. Oito leituras privadas simultâneas completaram em 360 ms com PostgreSQL descartável e consumidor simulado. A medição cobre o caminho HTTP e a fila, sem a latência real do Discord. O limite do cliente segue em 20 segundos.

O Playwright validou reabertura de um caso pendente por link e recarga, consulta de resultado, linha única, mudança para inglês com título correto e retorno ao português. A contagem final de ações de moderação permaneceu em uma. A suíte manteve todos os cenários anteriores. A mudança de 403 para 401 corresponde a sessão ausente, enquanto origem ou permissão inválida mantém 403. A duração máxima do cenário autenticado subiu de 60 para 90 segundos para incluir duas contas, duas abas e o lote simultâneo. Nenhum limite de bytes, estabilidade ou cobertura existente foi reduzido.

A revisão subsequente extraiu `useCurrentGuild`, `useDashboardRefresh` e `useUploadStatus` e passou em 96 testes locais. O cabeçalho opcional `X-Fernn-Actor` impede enfileirar uma escrita de aba antiga após a troca do cookie de conta. A identidade válida sempre vem do Better Auth. Uma divergência não autentica ninguém e exige a recarga da sessão.

## 12 · Publicação em desenvolvimento em 29/12/2026

A [CI de a40c008](https://github.com/FernaandoJr/fernn/actions/runs/52462696865) aprovou a revisão `a40c008fb8ca9db06e60181603b44502f4387167`. Passaram 722 testes do bot, 96 da web e 9 do Playwright em 46,8 s na etapa de navegador. A cobertura de linhas foi de 96,46% no bot e 64,92% na web. Tipos, lint, formatação, builds, contratos gerados, migrações, auditoria de dependências de gravidade alta e verificações de acessibilidade passaram. A revisão da diferença com `dda2b06` abrangeu 98 arquivos. O Git não indicou problemas de espaços em branco.

### Resultado do mesmo roteiro móvel

| Medição                                     | Referência                    | Versão publicada              |
| ------------------------------------------- | ----------------------------- | ----------------------------- |
| Recursos na entrada a 375 × 812             | 610.062 bytes                 | 635.405 bytes                 |
| CLS na entrada                              | 0,00032                       | 0,00032                       |
| Entrada e passagem pelas 18 seções          | 1 leitura                     | 1 leitura                     |
| Salvar saudação sem imagem                  | 1 gravação                    | 1 gravação                    |
| Advertência e cartão                        | 2 gravações                   | 2 gravações                   |
| Imagem, status, salvamento e prévia         | 4 trabalhos e um envio direto | 4 trabalhos e um envio direto |
| Atualização explícita para reavaliar acesso | 1 leitura                     | 1 leitura                     |
| Retorno do servidor com convite ao original | 1 leitura                     | 0 leituras                    |
| Total na ponte para essas etapas            | 10                            | 9                             |

A atualização manual explica a segunda leitura no log acumulado de retorno. O log completo chega a dez trabalhos porque agora inclui uma autorização extra de upload para o teste de redirecionamento 307. O navegador bloqueou esse desvio sem encaminhar arquivo ou token. O envio seguinte partiu de uma nova confirmação explícita. Oito consultas simultâneas levaram 399 ms no ambiente isolado. Com os novos módulos de transporte, formulários e estado, o painel transfere 25.343 bytes a mais que a base (+4,2%) e 47.743 a menos que na primeira migração. Gráficos e editores continuam sob demanda. Mantivemos o limite de 1.600.000 bytes e CLS inferior a 0,1. Os custos de interação e os testes de foco e reconexão estão na medição local acima.

### Sequência da entrega

1. Conferimos os três perfis de `fernn_dev`, aplicamos a migração aditiva 0016 e verificamos 17 registros no diário, três colunas e um índice único. O papel web pode enfileirar ações e segue sem leitura ou atualização direta dos casos. Com a fila vazia, substituímos a instância do bot e confirmamos novo sinal de atividade. O código do bot corresponde ao validado em `3b05fb4`.
2. O ZIP Linux `fernn-web` da CI tem 23.630.975 bytes e SHA-256 `4d1249aeda000c80635d83b38d7a8314539793efcc0421a655009cdb7fa42757`. Em diretórios temporários no Ubuntu executamos `a40c008 → dda2b06 → a40c008`. Cada inicialização serviu as páginas públicas e de login e respondeu 503 em saúde com banco de teste indisponível. A conferência de 49 scripts do cliente novo e 42 do anterior não encontrou os marcadores inspecionados de segredos, driver PostgreSQL ou Devtools. O ZIP de retorno e seu hash estão registrados acima.
3. Após verificar o hash novamente, publicamos apenas o site na Square Cloud. Comparamos byte a byte os scripts de layout e página da dashboard publicados com os do ZIP. Saúde respondeu 200 com banco e bot ativos. Uma instância do bot permaneceu em execução. As três páginas iniciais e as três entradas do painel responderam 200 em 183 a 429 ms na primeira amostra. A dashboard indicou `private, no-store` e `/api/identity` sem sessão retornou 401 com a mesma proteção. Não observamos 429 ou erro de início nos registros consultados.
4. Os sete testes públicos via HTTPS passaram em 27,7 s, incluindo idiomas, navegação, teclado, acessibilidade, catálogo, marca, limite de sessão e escopos do Discord. O login com troca de conta, as edições, o Blob e a moderação foram exercitados em ambiente isolado. Não houve novo consentimento OAuth humano nem punição real. A avaliação de leitor de tela usou árvore de acessibilidade e leitor virtual.
5. Nenhum critério de interrupção foi observado. A reversão foi ensaiada apenas em isolamento. Em caso de incidente, seguir a [ordem de recuperação do cliente e do bot](fernn-web.md#atualizar-e-recuperar-o-ambiente-de-desenvolvimento), preservando as operações incertas e a migração 0016.
