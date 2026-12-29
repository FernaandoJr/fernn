# Fernn em um workspace pnpm

A raiz coordena duas aplicações e três pacotes privados. Instale a versão do Node em `.node-version` e a do pnpm em `package.json`. Na raiz, execute `pnpm install --frozen-lockfile`. O Node executa o bot e o Next.js. Use apenas o lockfile do pnpm.

## Mapa de responsabilidades

| Diretório                                                                | Responsabilidade                                                  | Dependências internas de execução |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------- | --------------------------------- |
| [apps/bot](../apps/bot/package.json)                                     | Discord, autorização, operações na ponte, mídia e comandos        | contract, database                |
| [apps/web](../apps/web/package.json)                                     | Site, dashboard, autenticação e cliente da ponte                  | contract                          |
| [packages/contract](../packages/contract/package.json)                   | Validação Zod e tipos das configurações persistidas               | nenhuma                           |
| [packages/database](../packages/database/package.json)                   | Conexões do bot, repositório de preferências, Drizzle e migrações | contract                          |
| [packages/typescript-config](../packages/typescript-config/package.json) | Base estrita com variantes NodeNext e Next.js                     | nenhuma                           |

A web mantém o acesso mínimo à sessão e à fila. Ela não importa o cliente privilegiado. O bot continua responsável por autorizar cada operação. O [catálogo](../apps/bot/scripts/catalog.ts) é uma dependência de geração. Depois de alterar comandos ou rótulos, rode `pnpm web:catalog` e confira as diferenças. `pnpm catalog:check` compara os arquivos sem reescrever o repositório.

## Atualizar um clone existente

1. Antes de trocar o gerenciador, confira a branch e preserve os arquivos locais. Prefira uma worktree limpa para ensaiar a migração. Não misture árvores de dependências do Bun e do pnpm.
2. Transfira as configurações do bot da antiga raiz para `apps/bot/.env`, conferindo os caminhos absolutos dos perfis de banco. Mantenha `apps/web/.env.local` separado. Guarde segredos fora do Git. O único banco remoto autorizado é `fernn_dev`.
3. Instale as versões congeladas. Verifique `pnpm check` antes de trocar processos. As migrações existentes foram movidas sem alterações. Mudar a estrutura de diretórios por si só não exige DDL.
4. Para desenvolvimento, `pnpm dev` inicia as duas aplicações. Para uma só, use `pnpm bot:dev` ou `pnpm web:dev`. Inicie apenas uma instância por token. As instruções de [operação web](fernn-web.md) e [Blob](fernn-media.md) continuam valendo.

## Escolher uma validação

| Comando na raiz                                            | O que executa                                                                                                                         |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm lint` e `pnpm typecheck`                             | Análise estática dos pacotes e aplicações                                                                                             |
| `pnpm test:unit`                                           | Testes unitários do bot e do site                                                                                                     |
| `pnpm test`                                                | Testes unitários e integração do bot com dados isolados                                                                               |
| `pnpm check`                                               | Formatação, Knip, análise estática, cobertura, catálogos, Drizzle, builds e auditoria                                                 |
| `pnpm web:test`                                            | Playwright contra um servidor já iniciado. A CI fornece o banco descartável e provedores simulados para o cenário autenticado         |
| `pnpm db:generate`                                         | Geração local de SQL após mudança de schema. Confira o diff em `packages/database/drizzle/migrations`                                 |
| `pnpm exec turbo run lint typecheck --affected --dry=json` | Inspeção das tarefas afetadas com histórico Git suficiente. Em PRs encadeados, defina `TURBO_SCM_BASE` com a referência da base do PR |

A versão do catálogo de dependências compartilhadas fica em [pnpm-workspace.yaml](../pnpm-workspace.yaml). Use `catalog:` para versões comuns e `workspace:*` para os pacotes internos. Revise alterações de lockfile, idade mínima e scripts de instalação. O override do esbuild está restrito ao loader transitivo do Drizzle Kit. Reavalie-o ao atualizar o Kit. Knip trata os componentes shadcn instalados como entradas da biblioteca local, além do teste de tipos de tradução, inicializador do pacote e provedor simulado da CI.

## Cache e CI

O [grafo do Turbo](../turbo.json) propaga mudanças dos pacotes compartilhados às tarefas consumidoras. A tarefa transit registra essas dependências sem compilar bibliotecas TypeScript intermediárias. Os contratos e o banco exportam TypeScript diretamente e precisam estar presentes em tempo de execução. O cache local é compartilhado entre worktrees vinculadas. Não envie segredos para logs ou artefatos.

O build do bot, testes unitários, tipos, lint e verificações determinísticas podem reutilizar cache. O build standalone do Next depende do ambiente e gera arquivos específicos da plataforma. Ele é reconstruído. Integração, cobertura, Playwright, migrações e operações externas também rodam sem reutilização de resultados. O cache remoto não foi ativado.

A [CI](../.github/workflows/ci.yml) roda em PRs, na main e por disparo manual. O [seletor](../tools/ci/impact.mjs) distingue documentação, bot e site. Mudanças compartilhadas, base ausente ou desconhecida e caminhos novos fora dessas áreas conservam as duas suítes. A qualidade do workspace e o resultado agregado `Validar Fernn` continuam obrigatórios. Os bancos dos trabalhos de bot e web são descartáveis e independentes.

## Publicar e reverter

Para o bot, execute `pnpm bot:build` e `pnpm start` na raiz do checkout com as dependências e pacotes internos disponíveis. Verifique a fila, encerre a instância antiga e aguarde `client.ready` e um novo sinal da ponte. O diretório `dist` sozinho não contém os recursos, o contrato ou as migrações.

Para o site, escolha uma execução com o trabalho de pacote Linux aprovado no commit desejado. Uma alteração exclusiva de documentação não gera ZIP. Confira as variáveis fora do artefato e siga a [ordem de implantação](fernn-web.md#atualizar-e-recuperar-o-ambiente-de-desenvolvimento). Um merge não publica automaticamente.

Se necessário, restaure primeiro o ZIP anterior e depois o checkout compatível do bot, com seu próprio lockfile, gerenciador e configuração local. Preserve o histórico do banco e as operações pendentes, confirme a saúde e confira a entrada do painel antes de reabrir o fluxo.
