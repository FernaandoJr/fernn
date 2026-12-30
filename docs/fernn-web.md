# Fernn Web

O bot fica em `apps/bot` no workspace pnpm. O app Next.js está em `apps/web` e importa o contrato Zod de `packages/contract`. Ambos usam Node 24. O único banco remoto autorizado é `fernn_dev`.

Consulte o [plano de implementação da dashboard](fernn-web-plano.md) para consultar as 20 etapas da migração de consultas, formulários, rascunhos, mídia e moderação. O [diário técnico](fernn-web-execucao.md) registra medições e validações por versão.

## Versão em desenvolvimento

Em 29/12/2026, publicamos o pacote Linux de [a40c008](https://github.com/FernaandoJr/fernn/actions/runs/52462696865) na Square Cloud. A migração 0016 está aplicada em `fernn_dev`. A CI passou com 722 testes do bot, 96 da web e nove do Playwright. Os sete testes públicos via HTTPS passaram após a publicação. O [diário técnico](fernn-web-execucao.md) registra o hash do pacote, o ensaio de reversão e a comparação com a base.

## Recursos do site

| Etapa            | Evidências                                                                                                               | O que ainda depende do ambiente                                                            |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| 1. Estrutura     | pnpm workspaces, contratos e builds separados no [CI](https://github.com/FernaandoJr/fernn/actions/runs/52432796676)     | O bot fica em `apps/bot` e só inicia a ponte por opção                                     |
| 2. Interface     | 65 componentes shadcn/ui instalados, Tailwind, Outfit local, Solar Line Duotone, navegação por teclado e teste em 375 px | A verificação automática de acessibilidade não substitui testes com leitores de tela       |
| 3. Site público  | [Início](https://fernn.squareweb.app/pt-BR), guias, novidades, status e privacidade em três idiomas                      | O convite abre o Discord. O teste não instala o bot em outro servidor                      |
| 4. Identidade    | Better Auth, escopos identify e guilds, retorno HTTPS cadastrado e sessão real confirmada no ambiente de testes          | O endereço local só precisa ser cadastrado para testar o login em localhost                |
| 5. Servidores    | A lista vem do Discord e o bot busca o membro de novo em cada operação                                                   | O servidor aparece para membros da comunidade ou para quem pode instalar a Fernn           |
| 6. Painel        | [Painel](https://fernn.squareweb.app/pt-BR/dashboard) com acesso pelo Discord                                            | A visualização administrativa exige permissão de Administrador                             |
| 7. Integração    | LISTEN, revisões, cache, sinal de atividade e recusa de servidor desconhecido testada no ambiente remoto                 | A gravação concorrente foi testada em banco isolado                                        |
| 8. Administração | Saudações, saídas, cargos, reações, voz, filtros, raids, registros, advertências, silenciamentos e níveis                | As demais ações de moderação continuam nos comandos                                        |
| 9. Estatísticas  | Totais diários de mensagens, entradas, saídas e conexões de voz separados do XP                                          | A coleta inicia na ativação. Uma queda inesperada pode perder o último intervalo de coleta |
| 10. Membros      | Perfil, XP, evolução, ranking, tema, cor, imagem e idioma                                                                | A prévia web é aproximada. A renderização final é feita pelo bot                           |
| 11. Comandos     | [Catálogo](https://fernn.squareweb.app/pt-BR/commands) com busca, gerado do registro dos 33 comandos                     | O CI verifica diferenças com o código                                                      |
| 12. Qualidade    | Vitest, PostgreSQL, PGlite, Playwright, axe, auditoria de dependências, lint e tipos                                     | O orçamento mede bytes transferidos na sessão do teste                                     |
| 13. Operação     | Site na Square Cloud com [saúde](https://fernn.squareweb.app/api/health) e reinício automático                           | A comunicação com o Discord depende do bot local                                           |

O [inventário de interface](shadcn-auditoria.md) lista os pontos anteriores à migração por arquivo e linha. As telas usam os componentes de `apps/web/components/ui` e classes utilitárias do Tailwind. O arquivo `app/style.css` concentra imports e configuração do tema. O site carrega a fonte local com Next Font.

A interface usa TanStack Query para o estado remoto e Zod no cliente, servidor e bot. O formulário de moderação usa React Hook Form e uma etapa de revisão com Motion. A animação respeita a preferência por movimento reduzido.

## Como trabalhar no painel

A página pública, o login e o painel têm layouts próprios. O servidor valida a sessão Better Auth e filtra a lista de guildas. O navegador recebe o ID da conta Discord, o nome, o avatar e as opções permitidas. A URL interna segue `/{locale}/dashboard/{guildId}/{section}`. O [registro de seções](../apps/web/features/dashboard/sections.ts) delimita as rotas. A mudança de idioma preserva o caminho e os parâmetros. O idioma do bot é uma preferência independente.

- O [cliente interno](../apps/web/lib/http/client.ts) aceita apenas os destinos da aplicação. A lista de guildas usa [Discord no servidor](../apps/web/lib/http/discord.server.ts) com 6,5 s e sem redirecionamento. A consulta à ponte aguarda 14,5 s com sondagens a cada 300 ms. O cliente tem limite de 20 s. O processo e o proxy de mídia usam transporte nativo.
- Cada conta e servidor compartilham uma [consulta de dashboard](../apps/web/features/dashboard/queries.ts). A tela antecipa a leitura no navegador. A resposta validada permanece fresca por 30 s e em memória por até cinco minutos após perder o último observador. Somente o observador principal atualiza a cada 60 s. As seções selecionam recortes. O polling pausa em segundo plano e durante envios. Um 429 adia novas tentativas conforme `Retry-After`.
- O [hook de edição](../apps/web/features/settings/use-settings-form.ts) mantém campos no React Hook Form e diferenças em memória no Zustand. A revisão permanece fixa enquanto há alterações. O diálogo de conflito compara os valores, permite reaplicar a edição ou descartar o rascunho. Arquivos exigem nova seleção ao sair da tela. A única preferência persistida pelo Zustand é a densidade do ranking. A sidebar usa seu próprio cookie.
- A escrita bloqueia outra gravação da mesma conta e guilda, cancela leituras anteriores e valida o snapshot devolvido. Uma operação sem resposta exige conferência. Nunca reenvie automaticamente. O histórico de moderação associa a linha provisória ao caso pelo identificador da operação. Use **Consultar caso** para conferir o resultado. Se continuar indefinido, confira no Discord antes de qualquer nova ação.
- A mudança de aba revalida a conta por `GET /api/identity` sem expor tokens. Um 401 revalida a sessão, um 403 descarta acesso e uma perda parcial de administração preserva o perfil pessoal. Revogar acesso também deve remover rascunhos e prévias privadas.

### Validação e suporte

Na raiz, rode `pnpm run web:coverage` e `pnpm run web:check`. Para o navegador use `pnpm run web:build`, inicie o site e execute `pnpm run web:test`. O [workflow](../.github/workflows/ci.yml) prepara uma instalação nova, PostgreSQL descartável, Discord e Blob simulados e executa o cenário autenticado no pacote Linux. Não configure os provedores simulados no site da Square Cloud. As condições de teste ficam explícitas em [dashboard.spec.ts](../apps/web/tests/dashboard.spec.ts).

Para investigar lentidão, confira `requestMetrics()` em [metrics.ts](../apps/web/lib/http/metrics.ts) no contexto da aplicação em desenvolvimento e compare os trabalhos da ponte no relatório do Playwright. São totais em memória por operação, reiniciados junto com a página ou o processo. Não exporte corpos de pedidos, capturas da sessão ou URLs assinadas.

### Atualizar e recuperar o ambiente de desenvolvimento

1. Confira que as conexões do site, da aplicação e de migração apontam para `fernn_dev`. Verifique o SHA e os artefatos da CI. Mantenha o último ZIP validado fora do Git.
2. A extensão 0016 adiciona colunas opcionais e índice único aos casos existentes. Rode `pnpm run db:migrate "$env:LOCALAPPDATA\Fernn\postgres\fernn_dev_migrate.env"`. Verifique o diário do Drizzle e os privilégios do papel web. Nunca remova as operações incertas.
3. Se o contrato do bot mudou, compile o bot, encerre a instância local anterior e inicie uma única instância com `FERNN_WEB=true`. Confirme um novo sinal da ponte antes de trocar o site. Clientes antigos continuam aceitos. O painel novo só libera moderação quando o bot declara a capacidade `moderationTracking`.
4. Envie o ZIP Linux verificado ao serviço web de desenvolvimento. Verifique `/api/health`, as páginas e o login. Para o teste público use `$env:TEST_WEB_URL="https://fernn.squareweb.app"` e `pnpm run web:test navigation.spec.ts mobile.spec.ts session.spec.ts`. Remova a variável da sessão de testes ao voltar ao ambiente local.
5. Em caso de vazamento, duplicação, indisponibilidade, perda de edição ou falha de login, interrompa a entrega. Restaure primeiro o ZIP anterior no mesmo serviço. Se for necessário restaurar o bot, faça isso depois da troca do cliente. Preserve o schema aditivo. Repita as verificações de saúde e acesso antes de reabrir.

## Histórico de validação

O [CI da versão d48db52](https://github.com/FernaandoJr/fernn/actions/runs/52432796676) executou 714 testes do bot com PostgreSQL e 11 testes da web. Naquele teste o site publicado usava `b2d8a3f`, com o mesmo código de execução. Oito testes de navegação, acessibilidade e interface também passaram via HTTPS após a implantação.

O teste do [painel autenticado](../apps/web/tests/dashboard.spec.ts) usa o pacote Linux, um PostgreSQL descartável e respostas simuladas do Discord e do bot. Ele cobre o retorno do OAuth, a associação da conta, a seleção de servidores, a perda de privilégios administrativos com a tela aberta e o encerramento da sessão. O provedor simulado é carregado apenas no CI e fica fora do pacote distribuído.

Para conferir a integração publicada, entre no [painel](https://fernn.squareweb.app/pt-BR/dashboard) pelo Discord e selecione um servidor que já tenha a Fernn. Confira os dados do perfil e a disponibilidade das abas de administração de acordo com suas permissões. Se o servidor ainda não tiver o bot, o painel oferece o convite a quem puder instalá-lo. Use **Sair** para encerrar a sessão.

## Execução local

1. Execute `pnpm install --frozen-lockfile` na raiz. Use o arquivo de exemplo da web como referência para `apps/web/.env.local`. Nunca copie o token do bot para a web.
2. No banco de testes crie o papel de login `fernn_dev_web` sem privilégios administrativos, com acesso de conexão e uso e criação no schema `web`. Execute `apps/web/scripts/bridge.sql` com o proprietário do banco. A ponte é separada das tabelas do bot.
3. Rode `node --env-file=apps/web/.env.local apps/web/scripts/migrate.ts`. A migração do Better Auth verifica o schema. O endereço deve apontar para o usuário de web do banco de testes e a cadeia TLS é obrigatória. No CI a única exceção local é o PostgreSQL descartável em 127.0.0.1, banco e usuário fernn_test.
4. Cadastre o retorno `http://localhost:3000/api/auth/callback/discord` na aplicação Discord. Use o Client Secret do OAuth no servidor. Em produção registre o mesmo caminho no domínio HTTPS da implantação.
5. Ative `FERNN_WEB=true` no processo do bot depois das migrações. Rode `pnpm run web:dev`. Acesse [o site](http://localhost:3000/pt-BR) e [o painel](http://localhost:3000/pt-BR/dashboard).
6. Execute `pnpm check` e, com o site de teste no ar, `pnpm web:test`. O primeiro comando inclui a validação e o build das duas aplicações. Atualize o catálogo com `pnpm run web:catalog` ao mudar comandos.

## Segurança e operação

Para anexos, consulte [configuração do Blob e migração](fernn-media.md). O painel usa tokens temporários e envia o arquivo diretamente ao Blob. Somente o bot precisa da chave da Square Cloud.

O servidor resolve a conta Discord pela sessão. A ponte envia somente a identificação da conta, o servidor e a ação validada. O bot busca o membro novamente e exige Administrador para ações de configuração. Membros comuns podem alterar o próprio perfil. O bot remove as solicitações temporárias antigas e mantém um sinal de atividade. Quando uma revisão ficar desatualizada, compare as diferenças e escolha reaplicar ou descartar o rascunho. Se perder a resposta de moderação, consulte a operação pelo identificador. Confira o histórico e o Discord antes de decidir sobre qualquer nova ação.

O CI prepara `fernn-web.zip` no Linux. Publique o pacote verificado com a CLI da Square Cloud e defina as variáveis com `squarecloud app env set --app ID --from-file ARQUIVO` usando um arquivo protegido fora do Git. O serviço escuta na porta 80. O endpoint `/api/health` retorna 503 se a consulta falhar ou o último sinal do bot tiver mais de um minuto. O endpoint não informa nomes, IDs ou credenciais. Para reverter, restaure o pacote anterior. Desabilitar FERNN_WEB e reiniciar o bot interrompe a ponte e preserva os comandos do Discord.

### Diagnóstico

O processo da Square Cloud consulta a saúde a cada minuto e escreve um evento `web.health` no início e nas mudanças de estado. Esse monitor observa o serviço enquanto o processo estiver rodando. Confira a disponibilidade externa pelo endereço HTTPS e o estado do processo no painel da Square Cloud.

- Se o banco estiver indisponível, confira a configuração TLS e os privilégios do papel web.
- Se só o bot estiver indisponível, confira o processo do bot, o sinal em `bridge.heartbeat` e a opção `FERNN_WEB=true` no ambiente de inicialização. Evite iniciar duas cópias do bot para o mesmo token.
- Se o Discord recusar o retorno, confira a URL completa em Redirects. Para o site publicado, registre `https://fernn.squareweb.app/api/auth/callback/discord`. Uma instalação local e uma pública precisam de dois endereços cadastrados.
- Para validar o site publicado sem editar dados reais, defina `TEST_WEB_URL=https://fernn.squareweb.app` no ambiente e execute `pnpm run web:test navigation.spec.ts mobile.spec.ts session.spec.ts`.
