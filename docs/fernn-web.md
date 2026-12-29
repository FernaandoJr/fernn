# Fernn Web

O bot permanece na raiz do workspace Bun. O app Next.js está em `apps/web` e importa o contrato Zod de `packages/contract`. Ambos usam Node 24. O único banco remoto autorizado é `fernn_dev`.

Consulte o [plano de implementação da dashboard](fernn-web-plano.md) para acompanhar a migração de consultas, formulários, rascunhos, mídia e moderação. O [diário técnico](fernn-web-execucao.md) registra medições e validações por versão.

## Revisão do plano

| Etapa            | Evidências                                                                                                          | O que ainda depende do ambiente                                                            |
| ---------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| 1. Estrutura     | Bun workspaces, contratos e builds separados no [CI](https://github.com/FernaandoJr/fernn/actions/runs/52432796676) | O bot segue na raiz e só inicia a ponte por opção                                          |
| 2. Interface     | 65 componentes shadcn/ui instalados, Tailwind, Outfit local, Lucide, navegação por teclado e teste em 375 px        | A verificação automática de acessibilidade não substitui testes com leitores de tela       |
| 3. Site público  | [Início](https://fernn.squareweb.app/pt-BR), guias, novidades, status e privacidade em três idiomas                 | O convite abre o Discord. O teste não instala o bot em outro servidor                      |
| 4. Identidade    | Better Auth, escopos identify e guilds, retorno HTTPS cadastrado e sessão real confirmada no ambiente de testes     | O endereço local só precisa ser cadastrado para testar o login em localhost                |
| 5. Servidores    | A lista vem do Discord e o bot busca o membro de novo em cada operação                                              | O servidor aparece para membros da comunidade ou para quem pode instalar a Fernn           |
| 6. Painel        | [Painel](https://fernn.squareweb.app/pt-BR/dashboard) com acesso pelo Discord                                       | A visualização administrativa exige permissão de Administrador                             |
| 7. Integração    | LISTEN, revisões, cache, sinal de atividade e recusa de servidor desconhecido testada no ambiente remoto            | A gravação concorrente foi testada em banco isolado                                        |
| 8. Administração | Saudações, saídas, cargos, reações, voz, filtros, raids, registros, advertências, silenciamentos e níveis           | As demais ações de moderação continuam nos comandos                                        |
| 9. Estatísticas  | Totais diários de mensagens, entradas, saídas e conexões de voz separados do XP                                     | A coleta inicia na ativação. Uma queda inesperada pode perder o último intervalo de coleta |
| 10. Membros      | Perfil, XP, evolução, ranking, tema, cor, imagem e idioma                                                           | A prévia web é aproximada. A renderização final é feita pelo bot                           |
| 11. Comandos     | [Catálogo](https://fernn.squareweb.app/pt-BR/commands) com busca, gerado do registro dos 33 comandos                | O CI verifica diferenças com o código                                                      |
| 12. Qualidade    | Vitest, PostgreSQL, PGlite, Playwright, axe, auditoria de dependências, lint e tipos                                | O orçamento mede bytes transferidos na sessão do teste                                     |
| 13. Operação     | Site na Square Cloud com [saúde](https://fernn.squareweb.app/api/health) e reinício automático                      | A comunicação com o Discord depende do bot local                                           |

O [inventário de interface](shadcn-auditoria.md) lista os pontos anteriores à migração por arquivo e linha. As telas usam os componentes de `apps/web/components/ui` e classes utilitárias do Tailwind. O arquivo `app/style.css` concentra imports e configuração do tema. O site carrega a fonte local com Next Font.

A interface usa TanStack Query para o estado remoto e Zod no cliente, servidor e bot. O formulário de moderação usa React Hook Form e uma etapa de revisão com Motion. A animação respeita a preferência por movimento reduzido.

## Histórico de validação

O [CI da versão d48db52](https://github.com/FernaandoJr/fernn/actions/runs/52432796676) executou 714 testes do bot com PostgreSQL e 11 testes da web. Naquele teste o site publicado usava `b2d8a3f`, com o mesmo código de execução. Oito testes de navegação, acessibilidade e interface também passaram via HTTPS após a implantação.

O teste do [painel autenticado](../apps/web/tests/dashboard.spec.ts) usa o pacote Linux, um PostgreSQL descartável e respostas simuladas do Discord e do bot. Ele cobre o retorno do OAuth, a associação da conta, a seleção de servidores, a perda de privilégios administrativos com a tela aberta e o encerramento da sessão. O provedor simulado é carregado apenas no CI e fica fora do pacote distribuído.

Para conferir a integração publicada, entre no [painel](https://fernn.squareweb.app/pt-BR/dashboard) pelo Discord e selecione um servidor que já tenha a Fernn. Confira os dados do perfil e a disponibilidade das abas de administração de acordo com suas permissões. Se o servidor ainda não tiver o bot, o painel oferece o convite a quem puder instalá-lo. Use **Sair** para encerrar a sessão.

## Execução local

1. Execute `bun ci` na raiz. Use o arquivo de exemplo da web como referência para `apps/web/.env.local`. Nunca copie o token do bot para a web.
2. No banco de testes crie o papel de login `fernn_dev_web` sem privilégios administrativos, com acesso de conexão e uso e criação no schema `web`. Execute `apps/web/scripts/bridge.sql` com o proprietário do banco. A ponte é separada das tabelas do bot.
3. Rode `node --env-file=apps/web/.env.local apps/web/scripts/migrate.ts`. A migração do Better Auth verifica o schema. O endereço deve apontar para o usuário de web do banco de testes e a cadeia TLS é obrigatória. No CI a única exceção local é o PostgreSQL descartável em 127.0.0.1, banco e usuário fernn_test.
4. Cadastre o retorno `http://localhost:3000/api/auth/callback/discord` na aplicação Discord. Use o Client Secret do OAuth no servidor. Em produção registre o mesmo caminho no domínio HTTPS da implantação.
5. Ative `FERNN_WEB=true` no processo do bot depois das migrações. Rode `bun run web:dev`. Acesse [o site](http://localhost:3000/pt-BR) e [o painel](http://localhost:3000/pt-BR/dashboard).
6. Execute `bun run check`, `bun run web:check`, `bun run web:build` e, com o site no ar, `bun run web:test`. Atualize o catálogo com `bun run web:catalog` ao mudar comandos.

## Segurança e operação

Para anexos, consulte [configuração do Blob e migração](fernn-media.md). O painel usa tokens temporários e envia o arquivo diretamente ao Blob. Somente o bot precisa da chave da Square Cloud.

O servidor resolve a conta Discord pela sessão. A ponte envia somente a identificação da conta, o servidor e a ação validada. O bot busca o membro novamente e exige Administrador para ações de configuração. Membros comuns podem alterar o próprio perfil. O bot remove as solicitações temporárias antigas e mantém um sinal de atividade. Quando uma revisão fica desatualizada, recarregue a configuração antes de editar. Se uma operação perder a resposta, confira o resultado no Discord antes de repetir.

O CI prepara `fernn-web.zip` no Linux. Publique o pacote verificado com a CLI da Square Cloud e defina as variáveis com `squarecloud app env set --app ID --from-file ARQUIVO` usando um arquivo protegido fora do Git. O serviço escuta na porta 80. O endpoint `/api/health` retorna 503 se a consulta falhar ou o último sinal do bot tiver mais de um minuto. O endpoint não informa nomes, IDs ou credenciais. Para reverter, restaure o pacote anterior. Desabilitar FERNN_WEB e reiniciar o bot interrompe a ponte e preserva os comandos do Discord.

### Diagnóstico

O processo da Square Cloud consulta a saúde a cada minuto e escreve um evento `web.health` no início e nas mudanças de estado. Esse monitor observa o serviço enquanto o processo estiver rodando. Confira a disponibilidade externa pelo endereço HTTPS e o estado do processo no painel da Square Cloud.

- Se o banco estiver indisponível, confira a configuração TLS e os privilégios do papel web.
- Se só o bot estiver indisponível, confira o processo do bot, o sinal em `bridge.heartbeat` e a opção `FERNN_WEB=true` no ambiente de inicialização. Evite iniciar duas cópias do bot para o mesmo token.
- Se o Discord recusar o retorno, confira a URL completa em Redirects. Para o site publicado, registre `https://fernn.squareweb.app/api/auth/callback/discord`. Uma instalação local e uma pública precisam de dois endereços cadastrados.
- Para validar o site publicado sem editar dados reais, defina `TEST_WEB_URL=https://fernn.squareweb.app` no ambiente e execute `bun run web:test navigation.spec.ts mobile.spec.ts`.
