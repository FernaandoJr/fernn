# Fernn Web

O bot permanece na raiz do workspace Bun. O app Next.js está em `apps/web` e importa o contrato Zod de `packages/contract`. Ambos usam Node 24. O único banco remoto autorizado é `fernn_dev`.

## Revisão do plano

| Etapa            | Evidências                                                                                                          | O que ainda depende do ambiente                                                            |
| ---------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| 1. Estrutura     | Bun workspaces, contratos e builds separados no [CI](https://github.com/FernaandoJr/fernn/actions/runs/52430808093) | O bot segue na raiz e só inicia a ponte por opção                                          |
| 2. Interface     | 12 componentes shadcn/ui, Tailwind, Outfit local, Lucide, navegação por teclado e teste em 375 px                   | A verificação automática de acessibilidade não substitui testes com leitores de tela       |
| 3. Site público  | [Início](https://fernn.squareweb.app/pt-BR), guias, novidades, status e privacidade em três idiomas                 | O convite abre o Discord. O teste não instala o bot em outro servidor                      |
| 4. Identidade    | Better Auth, escopos identify e guilds, credenciais OAuth validadas e ciclo de sessão com provedor simulado         | Uma conta real exige o cadastro do retorno e o consentimento no Discord                    |
| 5. Servidores    | A lista vem do Discord e o bot busca o membro de novo em cada operação                                              | Conferir a seleção com a conta real                                                        |
| 6. Painel        | [Demonstração](https://fernn.squareweb.app/pt-BR/demo) com 18 seções e estado isolado                               | As telas com dados reais exigem sessão                                                     |
| 7. Integração    | LISTEN, revisões, cache, sinal de atividade e recusa de servidor desconhecido testada no ambiente remoto            | A gravação concorrente foi testada em banco isolado                                        |
| 8. Administração | Saudações, saídas, cargos, reações, voz, filtros, raids, registros, advertências, silenciamentos e níveis           | As demais ações de moderação continuam nos comandos                                        |
| 9. Estatísticas  | Totais diários de mensagens, entradas, saídas e conexões de voz separados do XP                                     | A coleta inicia na ativação. Uma queda inesperada pode perder o último intervalo de coleta |
| 10. Membros      | Perfil, XP, evolução, ranking, tema, cor, imagem e idioma                                                           | A prévia web é aproximada. A renderização final é feita pelo bot                           |
| 11. Comandos     | [Catálogo](https://fernn.squareweb.app/pt-BR/commands) com busca, gerado do registro dos 33 comandos                | O CI verifica diferenças com o código                                                      |
| 12. Qualidade    | Vitest, PostgreSQL, PGlite, Playwright, axe, auditoria de dependências, lint e tipos                                | O orçamento mede bytes transferidos na sessão do teste                                     |
| 13. Operação     | Site na Square Cloud com [saúde](https://fernn.squareweb.app/api/health) e reinício automático                      | A comunicação com o Discord depende do bot local                                           |

A interface usa TanStack Query para o estado remoto e Zod no cliente, servidor e bot. O formulário de moderação usa React Hook Form e uma etapa de revisão com Motion. A animação respeita a preferência por movimento reduzido.

## Versão publicada para testes

O [CI da versão 7ea0c6c](https://github.com/FernaandoJr/fernn/actions/runs/52430808093) executou 714 testes do bot com PostgreSQL e 9 testes da web. Sete testes de navegação, acessibilidade e interface foram repetidos via HTTPS após a implantação. O início do login pela página pública foi conferido até o redirecionamento ao Discord. O teste com provedor simulado cobre o retorno, a associação com a conta, a sessão, a criptografia do token OAuth e a saída.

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

### Diagnóstico

O processo da Square Cloud consulta a saúde a cada minuto e escreve um evento `web.health` no início e nas mudanças de estado. Esse monitor observa o serviço enquanto o processo estiver rodando. Confira a disponibilidade externa pelo endereço HTTPS e o estado do processo no painel da Square Cloud.

- Se o banco estiver indisponível, confira a configuração TLS e os privilégios do papel web.
- Se só o bot estiver indisponível, confira o processo do bot, o sinal em `bridge.heartbeat` e a opção `FERNN_WEB=true` no ambiente de inicialização. Evite iniciar duas cópias do bot para o mesmo token.
- Se o Discord recusar o retorno, confira a URL completa em Redirects. Para o site publicado, registre `https://fernn.squareweb.app/api/auth/callback/discord`. Uma instalação local e uma pública precisam de dois endereços cadastrados.
- Para validar o site publicado sem editar dados reais, defina `TEST_WEB_URL=https://fernn.squareweb.app` no ambiente e execute `bun run web:test navigation.spec.ts mobile.spec.ts`.
