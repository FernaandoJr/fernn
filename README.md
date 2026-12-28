# Fernn

Bot de Discord em TypeScript para Node.js 24. O único comando é `/ping`, disponível nos servidores. Ele responde em privado com a latência do Gateway em milissegundos. A primeira medição do Gateway pode demorar alguns segundos.

## Idiomas

O Fernn usa o idioma da pessoa que enviou a interação. A tradução segue a variante exata, depois outra variante da mesma língua e, por fim, inglês americano. O nome `/ping` e a resposta curta, como `42 ms`, são iguais nos três idiomas.

| Idioma do Discord                        | Descrição no seletor de comandos | Antes da primeira medição          |
| ---------------------------------------- | -------------------------------- | ---------------------------------- |
| Português brasileiro                     | Mostra a latência do Fernn.      | Aguardando medição.                |
| Inglês americano ou britânico            | Shows Fernn’s latency.           | Waiting for the first measurement. |
| Espanhol da Espanha ou da América Latina | Muestra la latencia de Fernn.    | Esperando la primera medición.     |

Os catálogos ficam em [src/i18n/locales](src/i18n/locales). Para adicionar uma língua, crie o catálogo a partir de `en-US.ts` e registre a variante em [src/i18n/index.ts](src/i18n/index.ts). Mantenha os parâmetros entre chaves, como `{ms}`. Use `localizedCommand` ao definir comandos e `translator(interaction.locale)` para respostas individuais. Em eventos automáticos, passe `guild.preferredLocale` ao tradutor. A função `plural` escolhe a forma de acordo com o idioma.

Execute `bun run check` para conferir traduções, variáveis, limites de texto, colisões de nomes e respostas simultâneas. Alterações em nomes ou descrições exigem atualizar o registro no Discord. Alterações nas mensagens exigem reiniciar o processo com a nova compilação.

## Preparação

Instale Node.js conforme `.node-version` e Bun 1.3.14. O Node executa o bot e o Vitest. O Bun instala as dependências e inicia os scripts.

```sh
bun ci
bun run check
```

Os testes funcionam sem token. Para conectar o bot, crie um arquivo local `.env` a partir de `.env.example` e configure as variáveis abaixo.

| Variável            | Conteúdo                                                                                                             |
| ------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `DISCORD_TOKEN`     | Token do bot no Developer Portal, sem o prefixo Bot                                                                  |
| `DISCORD_CLIENT_ID` | ID da aplicação correspondente                                                                                       |
| `DISCORD_GUILD_ID`  | Opcional. O inventário falha se o bot estiver fora deste servidor. Esse valor não limita o alcance da sincronização. |

Use o [Developer Portal](https://discord.com/developers/applications) para instalar o bot com os escopos `bot` e `applications.commands`. Somente a intent `Guilds` é solicitada. Mantenha o token fora do repositório e dos logs.

## Publicação de comandos

Desative qualquer instância antiga que registre comandos da mesma aplicação. Primeiro, confira os registros globais e de todos os servidores acessíveis ao bot.

```sh
bun run commands:list
bun run commands:diff
```

Sem argumentos, `commands:sync`, `commands:deploy` e `commands:clear` apenas mostram as ações previstas. Para aplicar uma delas, acrescente `--apply` seguido do ID numérico da aplicação. O exemplo abaixo sincroniza a aplicação inteira.

```sh
bun run commands:sync --apply ID_DA_APLICACAO
bun run commands:diff
```

- `sync` remove comandos obsoletos, inclusive cópias locais, e publica ou atualiza o `/ping` global.
- `deploy` publica ou atualiza os comandos do projeto e preserva os demais.
- `clear` remove os comandos globais e locais da aplicação sem publicar substitutos. Os pontos de entrada de Activities são preservados em todas as operações.

A ferramenta valida a identidade da aplicação e lê todos os escopos antes da primeira escrita. Salva o inventário em `.fernn/` e confere o resultado ao final. O arquivo é uma referência para recuperação. O Discord processa as mudanças individualmente, então uma falha pode deixar alterações parciais. Nesse caso, confira `commands:diff` antes de repetir a sincronização.

## Execução

```sh
bun run dev
```

Em produção, compile e inicie o processo com os comandos abaixo. O evento `client.ready` confirma a conexão. A inicialização nunca modifica o registro de comandos.

```sh
bun run build
bun run start
```

Use Ctrl+C para encerrar. O processo local permanece online enquanto o computador e a conexão estiverem ativos.

## Validação

| Script com `bun run`            | Finalidade                                                            |
| ------------------------------- | --------------------------------------------------------------------- |
| `check`                         | Formatação, lint, tipos, cobertura, build e auditoria de dependências |
| `test`, `test:watch`, `test:ui` | Suíte completa, modo contínuo e interface do Vitest                   |
| `test:unit`, `test:integration` | Suítes separadas                                                      |
| `test:coverage`                 | Relatório V8 em `coverage/`                                           |
| `lint`, `typecheck`             | Oxlint com tipos e TypeScript estrito                                 |
| `format`, `format:check`        | Formatar e conferir com Prettier                                      |

O GitHub Actions executa as verificações em pushes e pull requests. A cobertura mínima é de 90% para linhas, funções e instruções e 85% para ramificações. A medição exclui os dois arquivos de entrada, cuja validação de ambiente é testada em subprocessos. A integração usa um cliente do discord.js sem login e um servidor HTTP local com dados fictícios, incluindo uma resposta 429.

O Dependabot tem configuração semanal para Bun e GitHub Actions. O GitHub lê essa configuração da branch padrão.
