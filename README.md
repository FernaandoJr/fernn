# Fernn

Bot de Discord em TypeScript com discord.js 14.29.0. A primeira versão tem apenas o comando `/ping`, que responde em privado com a latência do Gateway. O bot usa somente a intent `Guilds`.

## Desenvolvimento

Testado com Bun 1.3.14 e Node.js 24.18.1. O Bun gerencia o arquivo de dependências `bun.lock`.

```powershell
bun install --frozen-lockfile
bun run typecheck
bun test
node --test tests/bot.test.ts
```

Os testes rodam sem token e sem conexão com o Discord.

## Servidor de teste

Use uma aplicação de desenvolvimento para manter a instalação antiga isolada. Instale a aplicação no servidor de teste com os escopos `bot` e `applications.commands`. O comando dispensa intents privilegiadas.

Copie `.env.example` para `.env` e preencha o token do bot, o ID da aplicação e o ID do servidor. Mantenha o token em segredo.

```powershell
bun run deploy:guild
bun run dev
```

O registro cria ou atualiza apenas o comando `/ping` nesse servidor. Repita o registro quando mudar a definição do comando. Para iniciar sem recarregamento automático, use `bun run start`.

## Executar com Node

Depois de instalar as dependências, também é possível executar os mesmos arquivos diretamente com Node 24.

```powershell
node --env-file=.env src/deploy.ts
node --env-file=.env src/index.ts
```

Mantenha os imports locais com a extensão `.ts` e use sintaxe TypeScript que o Node consegue remover sem transformar o JavaScript. A checagem de tipos continua sendo uma etapa separada.
