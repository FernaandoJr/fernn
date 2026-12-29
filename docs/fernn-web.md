# Fernn Web

O bot permanece na raiz do workspace Bun. O app Next.js está em `apps/web` e importa o contrato Zod de `packages/contract`. Ambos usam Node 24. O único banco remoto autorizado é `fernn_dev`.

## Revisão do plano

| Etapa            | Entrega verificável                                                                    | Critério que ainda exige validação                          |
| ---------------- | -------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| 1. Estrutura     | Workspaces, contratos compartilhados, build do bot preservado                          | Executar a instalação limpa no CI                           |
| 2. Interface     | Tailwind, Outfit local, 12 componentes shadcn/ui New York, Lucide e animações CSS      | Testar teclado no menu e no seletor de idioma               |
| 3. Site público  | Início, recursos, convite, guias, novidades, privacidade e status em três idiomas      | Revisar o convite em servidor de teste                      |
| 4. Identidade    | Better Auth, Discord, sessões no schema web e escopos identify e guilds                | Completar consentimento com conta real                      |
| 5. Servidores    | Lista do Discord, instalação, verificação de membro a cada operação                    | Verificar a lista da conta no fluxo real                    |
| 6. Painel        | Visão geral, navegação, formulários, modo de demonstração isolado                      | Revisão de telas em sessão real                             |
| 7. Integração    | Solicitações via PostgreSQL e LISTEN, revisão otimista, invalidação de cache           | Verificar ida e volta com o bot em execução                 |
| 8. Administração | Saudações, saídas, cargos, reações, voz, filtros, raids, registros, histórico e níveis | Testar advertências e silenciamentos em ambiente controlado |
| 9. Estatísticas  | Mensagens, entradas, saídas e conexões de voz, separadas do XP                         | Verificar os primeiros eventos de teste após migração       |
| 10. Membros      | Perfil, nível, histórico, ranking, tema, cor, imagem e idioma                          | Conferir um cartão gerado no Discord                        |
| 11. Comandos     | Catálogo gerado dos 33 comandos, guias e busca sem acentos                             | Conferir divergências no CI                                 |
| 12. Qualidade    | Vitest, PGlite, Playwright, axe, orçamento de transferência, lint e tipos              | Validar o pacote Linux no CI                                |
| 13. Operação     | Empacotamento, configuração Square Cloud e /api/health                                 | Publicar, confirmar endereço e monitorar o serviço          |

A interface usa TanStack Query para o estado remoto e Zod no cliente, servidor e bot. O formulário de moderação usa React Hook Form e uma etapa de revisão com Motion. A animação respeita a preferência por movimento reduzido.

## Execução local

1. Execute `bun ci` na raiz. Use o arquivo de exemplo da web como referência para `apps/web/.env.local`. Nunca copie o token do bot para a web.
2. No banco de testes crie o papel de login `fernn_dev_web` sem privilégios administrativos, com acesso de conexão e uso e criação no schema `web`. Execute `apps/web/scripts/bridge.sql` com o proprietário do banco. A ponte é separada das tabelas do bot.
3. Rode `node --env-file=apps/web/.env.local apps/web/scripts/migrate.ts`. A migração do Better Auth verifica o schema. O endereço deve apontar para o usuário de web do banco de testes e a cadeia TLS é obrigatória. No CI a única exceção local é o PostgreSQL descartável em 127.0.0.1, banco e usuário fernn_test.
4. Cadastre o retorno `http://localhost:3000/api/auth/callback/discord` na aplicação Discord. Use o Client Secret do OAuth no servidor. Em produção registre o mesmo caminho no domínio HTTPS da implantação.
5. Ative `FERNN_WEB=true` no processo do bot depois das migrações. Rode `bun run web:dev`. Acesse [o site](http://localhost:3000/pt-BR) e [a demonstração](http://localhost:3000/pt-BR/demo).
6. Execute `bun run check`, `bun run web:check`, `bun run web:build` e, com o site no ar, `bun run web:test`. Atualize o catálogo com `bun run web:catalog` ao mudar comandos.

## Segurança e operação

O servidor resolve a conta Discord pela sessão. A ponte envia somente a identificação da conta, o servidor e a ação validada. O bot busca o membro novamente e exige Administrador para ações de configuração. Membros comuns podem alterar o próprio perfil. O bot remove as solicitações temporárias antigas e mantém um sinal de atividade. Quando uma revisão fica desatualizada, recarregue a configuração antes de editar. Se uma operação perder a resposta, confira o resultado no Discord antes de repetir.

O CI prepara `fernn-web.zip` no Linux. Publique o pacote verificado com a CLI da Square Cloud e defina as variáveis com `squarecloud app env set --app ID --from-file ARQUIVO` usando um arquivo protegido fora do Git. O serviço escuta na porta 80. O endpoint `/api/health` retorna 503 se a consulta falhar ou o último sinal do bot tiver mais de um minuto. O endpoint não informa nomes, IDs ou credenciais. Para reverter, restaure o pacote anterior. Desabilitar FERNN_WEB e reiniciar o bot interrompe a ponte e preserva os comandos do Discord.
