# Fernn

Bot de Discord em TypeScript para Node.js 24. Os 33 comandos globais estão disponíveis nos servidores. Os comandos `/rank` e `/ranking` publicam o resultado no canal. O `/ping` responde com a latência do Gateway em milissegundos. A primeira medição do Gateway pode demorar alguns segundos.

Consulte o [guia do monorepo](docs/monorepo.md) para instalar e validar o workspace. Para iniciar ou acompanhar uma implementação, consulte o [fluxo de contribuição por PR](CONTRIBUTING.md).

## Fernn Web

Acesse o [site](https://fernn.squareweb.app/pt-BR), entre no [painel](https://fernn.squareweb.app/pt-BR/dashboard) pelo Discord ou consulte o [guia de instalação e operação](docs/fernn-web.md).

## Idiomas

As respostas usam a preferência pessoal salva, depois o idioma do Discord (incluindo variantes da mesma língua), o idioma configurado para o servidor e, por fim, inglês americano. A descrição no seletor de comandos segue o idioma do Discord. O nome `/ping` e a resposta curta, como `42 ms`, são iguais nos três idiomas.

| Idioma do Discord                        | Descrição no seletor de comandos | Antes da primeira medição          |
| ---------------------------------------- | -------------------------------- | ---------------------------------- |
| Português brasileiro                     | Mostra a latência do Fernn.      | Aguardando a primeira medição.     |
| Inglês americano ou britânico            | Shows Fernn’s latency.           | Waiting for the first measurement. |
| Espanhol da Espanha ou da América Latina | Muestra la latencia de Fernn.    | Esperando la primera medición.     |

Cada idioma tem um arquivo [common.json](apps/bot/src/i18n/locales/pt-BR/common.json) com chaves simples em camelCase. O namespace padrão do i18next é `common`. Por exemplo, `i18n.t("latencyInMilliseconds", { lng, ms: 42 })` usa a mensagem `{{ms, number}} ms`. O código passa o idioma em cada chamada para manter as respostas independentes. As mensagens de erro do terminal seguem o idioma do sistema.

Para adicionar um idioma, crie `apps/bot/src/i18n/locales/<idioma>/common.json` a partir do [inglês](apps/bot/src/i18n/locales/en-US/common.json) e registre o catálogo em [src/i18n/index.ts](apps/bot/src/i18n/index.ts). Preserve as variáveis e seus formatos nas traduções. Atualize também a lista `locales` em `packages/contract/index.ts`, que define o enum no banco, e gere uma migração.

- Execute `pnpm run i18n:generate` ao adicionar ou remover chaves ou alterar parâmetros. Inclua o arquivo de tipos gerado no commit.
- Execute `pnpm run i18n:check` para validar os catálogos, os usos das chaves e os tipos. O CI também roda essa verificação.
- Use `pnpm run check` para validar o projeto inteiro. Mudanças em nomes ou descrições exigem atualizar o registro no Discord. Mudanças nas respostas exigem reiniciar o processo com a nova compilação.

## Comandos disponíveis

| Português        | Inglês         | Uso                                                                            |
| ---------------- | -------------- | ------------------------------------------------------------------------------ |
| `/ajuda`         | `/help`        | Navegue por perfis, servidor e informações da Fernn.                           |
| `/idioma`        | `/language`    | Escolha um idioma para todos os servidores ou volte a seguir o Discord.        |
| `/configuracoes` | `/settings`    | Abra a central de configurações. Exige Gerenciar servidor.                     |
| `/avatar`        | `/avatar`      | Veja o avatar global e, se houver, o do servidor.                              |
| `/banner`        | `/banner`      | Consulte o banner global do perfil.                                            |
| `/usuario`       | `/userinfo`    | Veja as datas da conta e da entrada, as insígnias disponíveis e até 12 cargos. |
| `/servidor`      | `/serverinfo`  | Consulte proprietário, membros, cargos e impulsos.                             |
| `/sala`          | `/room`        | Gerencie a sala temporária em que você está.                                   |
| `/cargos`        | `/roles`       | Escolha um cargo disponível e confirme para recebê-lo ou removê-lo.            |
| `/cargo`         | `/roleinfo`    | Escolha um cargo para ver cor, posição e data de criação.                      |
| `/canal`         | `/channelinfo` | Consulte o canal atual ou outro canal visível para você e para a Fernn.        |
| `/bot`           | `/botinfo`     | Consulte versões, número de servidores e latência.                             |
| `/atividade`     | `/uptime`      | Veja o tempo da sessão atual em horas, minutos e segundos.                     |
| `/rank`          | `/rank`        | Consulte o nível, a posição e o XP de um membro.                               |
| `/ranking`       | `/ranking`     | Veja o pódio e a classificação de XP do servidor.                              |
| `/historico-xp`  | `/xp-history`  | Confira sua evolução em 7, 30 ou 90 dias.                                      |
| `/personalizar`  | `/customize`   | Personalize o cartão de nível e simule a evolução do visual.                   |
| `/ping`          | `/ping`        | Consulte a latência.                                                           |

Nos comandos de perfil, omitir o usuário mostra seu próprio perfil. Na ajuda, os nomes seguem o idioma do seletor do Discord e as descrições seguem sua preferência de resposta.

Nos painéis de idioma, escolha uma opção e clique em **Confirmar**. A alteração passa a valer depois que o PostgreSQL confirma a gravação. **Cancelar** preserva a escolha anterior. Se o banco estiver indisponível, as consultas continuam funcionando com a última preferência conhecida.

## Central de configurações

Abra `/configuracoes` sem argumentos e use o seletor abaixo de **Geral**. Cada servidor começa com as automações desativadas. A prévia é privada. Clique em **Confirmar** para salvar uma seção ou em **Desativar** e depois **Confirmar** para removê-la. Trocar de seção descarta o rascunho. Se outro administrador salvar uma automação primeiro, reabra o painel para carregar as mudanças.

- **Idioma do servidor** define o idioma padrão das mensagens automáticas e a alternativa para idiomas do Discord sem tradução. Mensagens personalizadas conservam o texto que foi salvo.
- **Boas-vindas** e **Despedida** têm canais e mensagens independentes. Clique em **Editar mensagem e banner** para usar `{user}`, `{server}` e `{memberCount}`. Por exemplo, `Olá, {user}! Agora somos {memberCount} em {server}.` A prévia usa o avatar da sua conta. O perfil destaca a primeira linha curta da mensagem, mostra o avatar à direita e o banner abaixo. O rodapé exibe o nome do servidor e o total de membros quando essas informações não aparecem nas variáveis do texto. A Fernn bloqueia notificações de menções.
- Em **Despedida**, marque **Saída voluntária** (padrão), **Expulsão** e/ou **Banimento**. Com as três marcadas, a mensagem é imediata. Para filtrar, a Fernn precisa de **Ver registro de auditoria**. Ela aguarda de 3 a 4 segundos e considera voluntária uma saída sem expulsão ou banimento recente no registro. Atrasos do Discord podem afetar a identificação. Em caso de erro, acesso negado ou registros ambíguos, a despedida é omitida.
- Em **Imagem do banner (opcional)**, anexe um PNG, JPG, GIF ou WebP de até 5 MB. Confira a prévia e clique em **Confirmar**. A Fernn precisa de **Anexar arquivos** no canal escolhido. Ela salva o arquivo privado no [Square Cloud Blob](docs/fernn-media.md) e mantém a imagem ao editar só o texto. Para excluí-la, use **Remover banner** e confirme. Desativar a saudação remove o vínculo. A coleta preserva imagens em uso em outras configurações. Links antigos continuam funcionando até você remover ou substituir a imagem.
- **Cargos automáticos** aceita até dez cargos para pessoas e dez para bots. Só afeta novas entradas. Se o membro precisar passar pela triagem do Discord, a atribuição aguarda a aprovação.
- **Cargos selecionáveis** oferece até dez cargos pelo comando privado `/cargos`. O membro escolhe pelo menu ou pelos botões e confirma em **Adicionar cargo** ou **Remover cargo**. Desativar a lista preserva os cargos já atribuídos.
- **Cargos por reação** permite configurar até 20 mensagens com até 10 cargos por mensagem. **Criar mensagem** publica a lista da Fernn no canal de texto escolhido. **Usar mensagem existente** recebe o link de um post do mesmo servidor e mantém o texto original. Escolha os cargos, clique em **Configurar mensagem e emojis** e digite um emoji por cargo, separados por espaços (por exemplo, 🎮 🎵 :jogos:). Confira a ordem na prévia e confirme. A Fernn precisa ver o canal, ler o histórico, adicionar reações e gerenciar os cargos. Para publicar, também precisa enviar mensagens.
- As novas reações dão cargos e desfazê-las retira apenas o que a Fernn concedeu por aquela mensagem. Não há varredura de reações anteriores. Para mudar os vínculos, use **Ver ou desativar uma mensagem**, desative e configure de novo. Desativar preserva os cargos recebidos. A Fernn apaga o post que criou ou retira suas próprias reações de um post existente.
- Em **Registros de eventos**, selecione uma ou mais categorias e um canal de texto privado. Confira a prévia e confirme. Repita para atribuir outros canais. **Desativar** afeta só as categorias selecionadas. Quem já usava um único destino mantém a configuração. Escolha **Moderação** na central para definir o canal da equipe. Todos os destinos precisam estar ocultos para @everyone. Revise também os cargos com acesso.

Para configurar cargos, é preciso também **Gerenciar cargos**. Escolha cargos abaixo do seu e do cargo da Fernn. Cargos de integrações ou com permissões administrativas e de moderação são recusados. Confira quais canais privados cada cargo libera antes de disponibilizá-lo a todos.

### Níveis e XP

Abra **/configuracoes → Níveis e XP**, escolha o formato e confira a prévia. Você precisa de **Gerenciar servidor** e **Gerenciar cargos**. A Fernn precisa de **Gerenciar cargos** e de uma função acima dos cargos de nível. Clique em **Ativar XP e cargos** e confirme. O recurso começa desligado por servidor. Desativar pausa os ganhos e preserva os saldos e os cargos.

- O XP começa em zero. O nível N exige `25 × N × (N + 3)` XP acumulados. Os níveis 1, 2 e 3 exigem 100, 250 e 450 XP, respectivamente. **/rank** mostra o nível real, o progresso e a posição entre os saldos salvos no servidor, inclusive os de membros que saíram.
- Em **Limites**, configure o XP por mensagem (0 a 100), por minuto em voz (0 a 30), intervalo do chat (15 a 600 segundos), teto diário conjunto (50 a 10.000 XP, UTC) e último cargo (1 a 240). Zero desativa a respectiva fonte.
- Por padrão, o chat concede 10 XP a cada 60 segundos. Edições, bots, webhooks e detecções do AutoMod em modo de exclusão ficam de fora. Com acesso ao conteúdo, a Fernn compara uma assinatura temporária da última mensagem pontuada por até cinco minutos. O texto não entra nas tabelas de XP.
- Cada minuto completo em canal de voz comum com ao menos duas pessoas elegíveis rende 2 XP. O canal AFK, bots e pessoas com a saída de áudio desativada ficam de fora. Apenas silenciar o microfone não impede o ganho. Reconexões reiniciam a contagem do minuto. O teto diário inicial é de 500 XP.

A Fernn cria cargos compartilhados sob demanda, sem permissões. Por padrão, usa `Lv 1`, `Lv 2` e assim por diante até `Lv 100+`. O XP continua crescendo acima desse limite. Há seis formatos e cores opcionais. O sistema reserva cinco vagas do [limite de cargos do Discord](https://docs.discord.com/developers/topics/opcodes-and-status-codes#json-json-error-codes).

**Como testar uma troca** — Reabra o painel, selecione o membro em **Ajustar XP de um membro**, defina 100 XP, revise e confirme. Aguarde o cargo e repita com 250 XP. Isso altera o saldo real do membro. Use o valor anterior para restaurá-lo ou confirme o mesmo valor para ressincronizar. Se houver canal de moderação configurado, consulte os ajustes em **/auditoria**.

A fila processa até 15 membros por rodada de 15 segundos. A Fernn atribui o novo cargo antes de retirar o anterior e registra as concessões por ID. Um cargo externo com o mesmo nome impede a criação. Cargos alterados manualmente, acima da Fernn, com permissões específicas ou usados por outras automações exigem revisão. Uma falha na troca preserva o XP e agenda outra tentativa após cinco minutos. Para excluir cargos vazios, use **Revisar cargos vazios**, confira a lista de até dez e confirme. A Fernn consulta novamente a ocupação antes de excluir.

### Ranking, avisos e histórico

- **/rank** publica o cartão diretamente no canal. Selecione outro membro para ver o cartão dele. A configuração de visual e as simulações ficam em privado.
- **/ranking** mostra a classificação para todos no canal, com até dez participantes por página. A primeira página destaca os três primeiros no pódio. A linha de quem usou o comando aparece em dourado. Só o autor controla a paginação. Após cinco minutos, os botões somem e a última página continua visível. Se a Fernn não puder anexar arquivos, a classificação aparece em texto. A lista inclui os saldos positivos de quem saiu. Empates recebem a mesma posição, com os IDs em ordem estável. **Pódio** volta à primeira página.
- **/historico-xp** mostra apenas a você os últimos 7, 30 ou 90 dias em UTC. O gráfico soma ganhos de chat e voz. O resumo separa ajustes manuais, destaca o melhor dia e mostra a evolução de nível. O registro começa com a atualização. O saldo anterior continua valendo.
- Em **/configuracoes → Níveis e XP → Avisos e exclusões**, selecione um canal de texto para comemorar novos níveis com um cartão. Os avisos começam desligados. Você e a Fernn precisam poder ver o canal, enviar mensagens e anexar arquivos. Apenas ganhos por atividade geram avisos, sem notificação de menção.
- No mesmo painel, escolha até 25 canais ou categorias e até 25 cargos sem XP. Os filtros abrangem tópicos e canais de voz. Quem tem um cargo ignorado fica fora da contagem mínima na voz. Os filtros preservam os saldos e os cargos de nível já concedidos. Para desativar um filtro ou os avisos, limpe a respectiva seleção e confirme.

### Cartão de nível

**/rank** responde no canal com um cartão de 1200 × 480 pixels. A barra mostra o avanço dentro do nível atual. O XP total fica ao lado da posição. A descrição da imagem inclui os mesmos dados. Se a Fernn não conseguir anexar a imagem, ela mostra o progresso em texto.

Abra **/personalizar** e use **Simular nível** para experimentar os níveis 1, 10, 25, 50, 75 e 100, mesmo com o XP desativado. A simulação usa XP e posição fictícios e preserva o saldo e os cargos.

- **Automático** começa em Luar violeta. Nos níveis 10, 25, 50, 75 e 100, o cartão muda para Lagoa boreal, Alpes azuis, Cerejeira, Pôr do sol e Hora dourada, respectivamente. Também dá para fixar uma das seis paisagens ou escolher Minimalista.
- Em **Cor e fundo**, escolha a cor de destaque no seletor do Discord ou deixe a seleção vazia para usar a cor do tema. Se quiser, anexe um PNG, JPG, WebP ou GIF de até 5 MB. O bot recorta a imagem pelo centro, usa o primeiro quadro e salva o fundo em WebP sem metadados. **Remover fundo** recupera a paisagem. **Restaurar padrão** também redefine a cor e o tema.
- Com o XP ativo, use **Confirmar** para salvar o visual neste servidor. O cartão salvo pode aparecer publicamente quando alguém consultar seu **/rank**. Cada pessoa só pode editar o próprio cartão.

![Exemplos de cartões com níveis e saldos fictícios](apps/bot/assets/rank/themes.png)

O cartão usa a fonte [Outfit](apps/bot/assets/fonts/OFL.txt).

### AutoMod

Abra **/configuracoes → AutoMod** com **Gerenciar servidor**. A proteção da Fernn começa desativada. Ela atua nas mensagens que chegam ao bot e não cria, altera ou remove regras do [AutoMod do Discord](https://docs.discord.com/developers/resources/auto-moderation).

1. Escolha os filtros, ajuste **Limites** e preencha **Palavras e domínios** se necessário. Cada lista aceita até 50 entradas de 80 caracteres, uma por linha e até 1.000 caracteres no total. Use domínios sem protocolo nem caminho. O filtro inclui subdomínios. Palavras e frases são comparadas por termos inteiros, ignorando acentos e diferenças entre maiúsculas e minúsculas.
2. Em **Exceções**, escolha até dez membros, dez cargos e dez canais ou categorias. A Fernn ignora bots, webhooks, o dono, quem gerencia o servidor ou mensagens no canal, o canal de moderação, mensagens fixadas e eventos sem dados suficientes.
3. Use **Testar exemplos** para simular uma sequência privada de até 20 mensagens, uma por linha. Os testes usam as regras do rascunho e não enviam alertas. Para testar menções, use o formato do Discord com o ID, como `<@123456789123456789>`.
4. Para observar tráfego real, configure um canal privado em **Moderação**. Selecione **Simular e registrar** no AutoMod e confirme. A Fernn mantém as mensagens e envia até um aviso por membro a cada dez segundos. Com destino válido, consulte todas as detecções em **/auditoria** filtrando por **AutoMod**. Os registros incluem identificadores, filtros e resultado, sem o texto da mensagem.
5. Se quiser remover mensagens, selecione **Excluir mensagens** e confirme. Você precisa de **Gerenciar mensagens** para habilitar esse modo. A Fernn precisa dessa permissão nos canais onde vai agir. A exclusão ocorre após o envio, é irreversível e funciona mesmo sem canal de alertas. Para interromper, selecione **Desativado** e confirme.

| Filtro     | Padrão quando selecionado                                                    |
| ---------- | ---------------------------------------------------------------------------- |
| Flood      | A partir da 6ª mensagem em 10 segundos                                       |
| Repetição  | A partir da 3ª mensagem igual em 30 segundos                                 |
| Menções    | Mais de 5 usuários ou cargos distintos                                       |
| Maiúsculas | Pelo menos 75% em textos com 12 ou mais letras                               |
| Emojis     | Mais de 10, incluindo emojis personalizados                                  |
| Links      | Todos os links, convites do Discord ou domínios da lista, conforme a seleção |
| Palavras   | Termos ou frases da lista                                                    |

A Fernn avalia novas mensagens e edições recentes. Editar não aumenta o contador de flood. O contador é temporário, separado por servidor e membro, e considera até 64 mensagens recentes. A detecção de repetição compara assinaturas em memória. As configurações ficam no PostgreSQL. Os contadores reiniciam quando a Fernn reinicia ou a revisão das configurações muda.

### Central de proteção e punições progressivas

1. Escolha um canal privado em **/configuracoes → Moderação**. Entre na **Central de proteção** e escolha um perfil. Os três perfis preparam o AutoMod e a progressão em **Simular e registrar**. As exceções e listas personalizadas ficam salvas. A proteção contra raids tem modo próprio e continua como estava.
2. Abra **Punições progressivas**. Selecione uma das seis posições e a ação desejada. Você pode escolher apenas registro, aviso privado, advertência, silenciamento (5, 10, 30, 60, 360 ou 1.440 minutos), expulsão ou banimento. **Validade em dias** aceita de 1 a 365. Volte à central, revise e confirme.
3. Consulte **Estatísticas** ao reabrir a central. O relatório mostra infrações vigentes reais e simuladas, membros distintos, registros de AutoMod, raids, contas novas e ações automáticas confirmadas. A janela dos registros e ações é de 30 dias ou o prazo de retenção configurado, se menor. Consulte **/auditoria → AutoMod** para ver os filtros, a etapa, o resultado e a validade de cada infração.
4. Para ativar, escolha **Aplicar proteção** e confirme. Isso também ativa a exclusão de mensagens. Você e a Fernn precisam de **Gerenciar mensagens** e das permissões correspondentes às etapas selecionadas, como **Moderar membros**, **Expulsar membros** e **Banir membros**. Para desligar os dois recursos, selecione **Desativado** na central. Mudar o modo dentro de **AutoMod** desativa a progressão.

| Perfil   | Filtros principais                      | Validade | Ações da 1ª à 6ª infração                             |
| -------- | --------------------------------------- | -------- | ----------------------------------------------------- |
| Leve     | Flood, repetição e menções              | 7 dias   | Aviso, aviso, advertência, advertência, 5 min, 10 min |
| Moderado | Leve mais convites, emojis e maiúsculas | 30 dias  | Aviso, advertência, 10 min, 1 h, 6 h, 24 h            |
| Rigoroso | Moderado mais todos os links            | 30 dias  | Aviso, advertência, 10 min, 1 h, expulsão, banimento  |

Sem acesso ao conteúdo das mensagens, os perfis usam somente flood e menções. A simulação mantém mensagens e registra as etapas sem punir ou enviar DMs. Cada servidor tem contagens separadas por membro e por modo. Vários filtros na mesma mensagem contam uma vez. Há um intervalo mínimo de 60 segundos entre infrações. A sexta etapa se repete. A validade definida no momento da infração continua valendo mesmo após alterações ou reinícios.

Em modo ativo, a progressão exige um canal de moderação privado acessível e a exclusão confirmada da mensagem. A Fernn isenta a equipe com permissões de gerenciamento ou moderação e verifica a hierarquia antes de agir. Uma ação que falhar aparece na auditoria e a infração continua contando. As advertências automáticas expiram em **/advertencias** e ficam em **/historico**. Revogá-las com **/limpar-advertencias** também desconta as infrações correspondentes. As advertências manuais seguem independentes. A expiração de uma infração não desfaz um banimento nem altera o prazo de um silenciamento.

### Proteção contra raids

Em **/configuracoes → Moderação**, escolha um canal privado para receber avisos. Depois, abra **Proteção contra raids** com **Gerenciar servidor**. Cada servidor começa com a proteção desligada, sem canais de emergência e sem exigência de idade. A detecção de entradas independe dos filtros de mensagens.

1. Selecione **Simular e registrar** para observar a atividade sem alterar permissões ou aplicar silenciamentos. Os alertas também aparecem em **/auditoria** como **Proteção contra raids** ou **Conta recém-criada**.
2. Em **Limites**, ajuste o número de membros distintos (3 a 100), a janela (5 a 120 segundos), a idade mínima da conta (0 a 720 horas) e a duração das restrições (1 a 60 minutos). Os valores iniciais são 8 entradas em 15 segundos, idade zero e duração de 5 minutos.
3. Escolha até cinco canais de texto. O canal de avisos fica de fora. Para bloquear canais, você e a Fernn precisam de **Gerenciar cargos** e de acesso aos canais selecionados. Sem canais selecionados, uma onda de entradas gera apenas um alerta.
4. Escolha **Aplicar proteção**, confira os limites e confirme. Ao atingir o limite de entradas, a Fernn nega temporariamente **Enviar mensagens** para @everyone nos canais selecionados. Permissões explícitas de cargos e membros ainda podem permitir o envio. A entrada de novos membros continua aberta.
5. Para agir manualmente, reabra o painel depois de salvar e confirme **Iniciar emergência**. **Encerrar emergência** antecipa a restauração dos canais. Enquanto a emergência estiver em andamento, encerre-a antes de alterar as regras.

**A idade mínima funciona mesmo fora de uma raid.** Em modo ativo, a Fernn silencia uma conta abaixo da idade mínima até ela atingir a idade definida ou acabar a duração configurada, o que ocorrer primeiro. Silenciamentos existentes são preservados e continuam até a própria expiração, inclusive se a emergência terminar antes. Para usar essa regra, você e a Fernn precisam de **Moderar membros**. Use zero para desativá-la.

Bots, o dono e membros com Gerenciar servidor, Gerenciar cargos ou Moderar membros são isentos. As entradas recentes são contadas em memória por servidor e por usuário. O contador reinicia com o processo ou quando muda a revisão das configurações. A Fernn limita alertas de contas novas a um por dez segundos e os alertas de onda ao maior dos dois prazos, janela e duração. A detecção exige um canal privado de moderação acessível.

Antes de bloquear, a Fernn registra no PostgreSQL a permissão de envio anterior. Ela preserva bloqueios preexistentes e não reverte um envio que a equipe já liberou. A recuperação consulta as emergências ao conectar e a cada 15 segundos. Se a Fernn estiver offline, o bloqueio dos canais pode durar até a reconexão. Em caso de falha, ela tenta restaurar novamente após um minuto. Evite alterar a mesma permissão durante uma emergência, pois uma nova negação manual idêntica à do bot não pode ser distinguida da anterior.

### Ícones do servidor

Abra **/configuracoes → Ícones do servidor** com **Gerenciar servidor**. A Fernn também precisa dessa permissão para trocar o ícone. A rotação começa desligada.

1. Use **Adicionar imagem**, dê um nome e anexe um PNG, JPG, WebP ou GIF de até 5 MiB. Confira o recorte quadrado central e confirme. A biblioteca continua aberta para os próximos envios e aceita até 12 imagens por servidor. Imagens animadas exigem suporte a ícones animados no servidor.
2. Selecione uma imagem para ver a prévia ou removê-la. Escolha a ordem de envio ou aleatória sem repetição e o intervalo de 1, 3, 6, 12, 24, 48 ou 168 horas. O padrão é a ordem de envio a cada 24 horas.
3. Com pelo menos duas imagens, use **Iniciar rotação**. A confirmação aplica imediatamente a imagem da prévia. **Próximo ícone** avança uma vez e mantém a rotação ligada ou desligada conforme a escolha anterior. Com a rotação ligada, o intervalo recomeça após cada troca.
4. **Pausar rotação** mantém o ícone atual. Remover imagens da biblioteca também preserva o ícone atual e pausa a rotação se sobrar menos de duas. **Restaurar original** encerra a rotação e recupera a imagem que estava no servidor antes da primeira troca, inclusive a ausência de ícone.

Os arquivos ficam no Square Cloud Blob, separados por servidor. A Fernn processa imagens de até 32 milhões de pixels somando os quadros, até 150 quadros e proporções de até 16 para 1. Antes da primeira troca, guarda uma cópia do ícone disponível no Discord. Se essa cópia não puder ser obtida, a troca é interrompida. A restauração bem-sucedida libera a cópia. A biblioteca permanece disponível.

O agendador consulta os horários ao conectar e a cada minuto. Ao voltar, executa uma única troca vencida e retoma o ciclo salvo. Em caso de falha, confira a permissão, a imagem e o estado no painel antes de reativar. Para acompanhar as trocas em **/auditoria**, configure a categoria de eventos do servidor.

### Auditoria

A Fernn registra entradas e saídas de membros, mudanças de perfil, cargos e boosts, mensagens editadas ou excluídas, alterações no servidor, canais, permissões, emojis e figurinhas. Em voz, registra movimentações, silêncio e áudio desativado pelo servidor, criação, exclusão e transferência de salas temporárias. Para mensagens, grava apenas o canal, o ID e o autor disponível ou a quantidade excluída em lote. O texto das mensagens fica de fora.

Para receber ações externas no canal de moderação, conceda **Ver registro de auditoria** à Fernn. Ela registra expulsões, banimentos e reversões, silenciamentos temporários e reversões, mudanças de apelido e exclusões em lote com responsável e motivo quando disponíveis. A identificação depende dos eventos e dos dados que o Discord entrega. Eventos atrasados ou agrupados podem limitar a atribuição.

Use **/auditoria** com os filtros opcionais de usuário (alvo ou responsável), ação, dias e página. A consulta privada exige **Gerenciar servidor** e **Ver registro de auditoria**. Ela mostra quatro resultados por página e abrange as categorias com destino válido no momento do evento. O PostgreSQL guarda os dados antes do envio, mesmo que a publicação falhe. A Fernn não importa o histórico anterior do Discord.

Em **Registros de eventos → Retenção do histórico**, escolha 7, 30 (padrão), 90, 180 ou 365 dias. Reduzir o prazo exclui registros antigos de todas as categorias da auditoria. Os vencidos ficam ocultos e a limpeza roda ao iniciar, a cada hora e ao reduzir o prazo. A retenção preserva as mensagens publicadas no Discord e as ocorrências de **/historico**.

### Salas de voz temporárias

Abra `/configuracoes` → **Salas de voz temporárias** e escolha um canal de voz permanente de entrada. Confirme a escolha. É preciso gerenciar o servidor e o canal. A Fernn precisa de **Ver canal**, **Conectar**, **Mover membros**, **Gerenciar canais** e **Gerenciar cargos**. O canal de AFK e as salas temporárias não podem servir de entrada.

Ao entrar, a pessoa ganha uma sala na mesma categoria com as permissões do canal de entrada. O dono pode usar `/sala` para alterar o nome, definir um limite de 0 a 99 pessoas (0 é ilimitado), fechar ou abrir a entrada e gerenciar um membro por vez.

- Fechar a entrada mantém os participantes conectados e restringe novas conexões. O canal continua visível para quem já podia vê-lo. Administradores mantêm o acesso. Permitir a entrada exige que a pessoa tenha acesso ao canal de entrada.
- **Desconectar** remove a pessoa da chamada. **Bloquear entrada** também impede que volte até o dono permitir. Os bloqueios individuais continuam ao reabrir a sala.
- O dono pode transferir o controle a outro participante. Se sair, a Fernn procura outro participante humano. Ao ficar vazia, a sala é apagada.
- Desativar interrompe a criação de novas salas. As atuais permanecem até esvaziarem. Ao reiniciar, a Fernn consulta os registros do PostgreSQL para recuperar as salas e remover as vazias.

## Moderação

Abra um novo `/ajuda` e clique em **Moderação**. O botão abre diretamente a lista de comandos permitidos no canal ou explica por que nenhum está disponível. Quando a Fernn consegue consultar os IDs dos comandos no Discord, os nomes na ajuda são atalhos clicáveis. Para executar uma ação, informe o motivo, confira o alvo e confirme em até 60 segundos. O motivo fica no histórico e pode chegar ao membro por mensagem privada. Não inclua dados sigilosos.

| Comandos em português     | Em inglês            | Permissão do moderador                         | Como usar                                                                                                                                                |
| ------------------------- | -------------------- | ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| /banir, /desbanir         | /ban, /unban         | Banir membros                                  | Selecione o membro para banir. Para desfazer, informe o ID do usuário.                                                                                   |
| /expulsar                 | /kick                | Expulsar membros                               | Remove o membro do servidor.                                                                                                                             |
| /silenciar, /dessilenciar | /timeout, /untimeout | Moderar membros                                | Selecione o membro e, ao silenciar, informe a duração em minutos, de 1 a 40320.                                                                          |
| /apelido                  | /nickname            | Gerenciar apelidos                             | Omita o nome para restaurar o apelido.                                                                                                                   |
| /advertir, /advertencias  | /warn, /warnings     | Moderar membros                                | Registre ou consulte as advertências ativas de um membro.                                                                                                |
| /limpar-advertencias      | /clearwarnings       | Moderar membros                                | Informe o ID da ocorrência ou omita para revogar todas as advertências anteriores à solicitação. A revogação conserva o histórico.                       |
| /limpar                   | /clear               | Gerenciar mensagens                            | Verifica de 1 a 100 mensagens anteriores ao comando. Pula as fixadas, as de 14 dias ou mais e as que a Fernn não pode apagar. A exclusão é definitiva.   |
| /bloquear, /desbloquear   | /lock, /unlock       | Gerenciar cargos                               | Nega o envio de mensagens para @everyone e restaura a permissão anterior. Permissões específicas de cargos e membros podem continuar permitindo o envio. |
| /modo-lento               | /slowmode            | Gerenciar canais                               | Informe de 0 a 21600 segundos. Zero desativa.                                                                                                            |
| /historico                | /history             | Ver registro de auditoria                      | Mostra quatro ocorrências por página. O filtro por usuário é opcional.                                                                                   |
| /auditoria                | /audit               | Gerenciar servidor e ver registro de auditoria | Filtre os eventos por membro, ação, período e página.                                                                                                    |

Use os comandos de canal no próprio canal de texto ou anúncios. A confirmação verifica novamente as permissões. Ações contra membros verificam também a hierarquia. A Fernn só desfaz um bloqueio que registrou e que ainda nega o envio para @everyone.

### Registros e avisos

Em **/configuracoes**, escolha a opção **registros** e selecione um canal de texto reservado à equipe. Quem puder vê-lo terá acesso aos motivos das ações. Confirme para ativar. Use **desativar-registros** para interromper os envios. Sem opções, o comando abre a central. Escolha **Moderação** para configurar o mesmo canal por lá.

O PostgreSQL guarda o ID da interação ou da mensagem do AutoMod como identificador da ocorrência, servidor, alvo, moderador, ação, data, motivo e duração quando aplicável. A Fernn cria a ocorrência antes de executar a ação. Se a confirmação do resultado falhar, confira o histórico e o registro de auditoria do Discord antes de repetir. Os avisos ao canal configurado e ao membro são enviados após a conclusão. A entrega de mensagens privadas pode falhar, inclusive após uma expulsão ou banimento.

## Comandos e interações

O [registro](apps/bot/src/commands/registry.ts) reúne a definição enviada ao Discord e a função que executa cada ação. O cliente e a ferramenta de publicação usam o mesmo registro. O `/ping` tem um intervalo de dois segundos por pessoa em cada servidor. O intervalo fica em memória e reinicia com o processo.

- Para um comando de barra simples, informe `data` e `execute`. Para subcomandos, use `subcommands` com uma entrada por caminho, como `recent` ou `by title`. Cada opção com autocomplete precisa de uma função em `autocomplete` com o mesmo nome da opção.
- Para menus de contexto, informe `kind` como `user` ou `message` e use um `ContextMenuCommandBuilder` do tipo correspondente. O registro verifica nomes e traduções por tipo.
- Registre botões, seletores, itens de menu e modais em [components](apps/bot/src/interactions/routes.ts). Em `confirm:123`, a chave `confirm` seleciona a ação e `123` chega como segundo argumento. Valide os dados e a autorização em `validate` antes de executar a ação. Use `validateAutocomplete` para restringir as sugestões separadamente.
- Cada ação pode definir `cooldownMs`. O [dispatcher](apps/bot/src/interactions/dispatcher.ts) aplica o intervalo após a validação, evita execução simultânea da mesma interação e trata erros no idioma da pessoa.
- Para novos eventos do cliente, use `events.listen` em [client.ts](apps/bot/src/discord/client.ts). A função devolvida remove o listener. O terceiro argumento ativa a execução única.

Os testes de [comandos](apps/bot/tests/unit/commands.test.ts) e [interações](apps/bot/tests/unit/interactions.test.ts) mostram exemplos que funcionam sem publicar comandos adicionais.

## Painel de teste

Com `FERNN_PREVIEW=true` e `DISCORD_GUILD_ID` definidos, o registro inclui `/painel` apenas nesse servidor. O nome exibido em inglês e espanhol é `/panel`. O comando abre uma mensagem privada com quatro exemplos. Use o seletor ou os botões para navegar entre os estilos simples, sucesso, aviso e erro. **Editar texto** abre um formulário. **Confirmar** mostra o resultado e **Cancelar** descarta a prévia. Os exemplos não criam canais nem gravam preferências.

Cada painel aceita ações do autor na mesma mensagem, canal e servidor. O painel expira após cinco minutos. O bot tenta substituir os controles pelo aviso de expiração. As sessões ficam na memória do processo e as interações antigas são recusadas após reiniciar. O texto digitado segue para o Discord como parte da interação privada. Evite incluir dados sigilosos.

- [Componentes](apps/bot/src/ui/components.ts) reúne cartões Components V2, cores, ícones, botões, paginação, seleção e modais com campos rotulados. O cartão usa `IsComponentsV2` e bloqueia menções. O `/ping` preserva o formato curto de texto.
- [Painéis](apps/bot/src/ui/panels.ts) controla sessões, versões dos controles, validade dos formulários e cliques simultâneos. Reserve a chave `panel` para essas rotas.
- [Prévia](apps/bot/src/commands/preview.ts) demonstra como compor uma interface com as mensagens dos três catálogos. O texto de exemplo é transitório.
- [Ícones](apps/bot/assets/emojis) contém os três PNGs de 128 × 128 para sucesso, aviso e erro. Os demais cartões mostram apenas o título da tela, quando houver, e o conteúdo. Os emojis pertencem à aplicação. O painel usa símbolos Unicode se os ícones estiverem indisponíveis.

Para verificar o que falta, rode `pnpm run emojis:sync` e `pnpm run commands:diff`. Depois de conferir a aplicação e o servidor, use os comandos abaixo. A sincronização dos emojis só cria os nomes ausentes e mantém os demais. Para desativar a prévia, remova `FERNN_PREVIEW`, reinicie o processo e revise `commands:diff` antes de aplicar `commands:sync`.

```sh
pnpm run emojis:sync --apply ID_DA_APLICACAO
pnpm run commands:deploy --apply ID_DA_APLICACAO
```

## Permissões

Declare `access` na ação que executa o comando, subcomando ou componente. O [controle de acesso](apps/bot/src/interactions/permissions.ts) verifica a interação antes da validação personalizada e do cooldown. O autocomplete da mesma ação passa pelas mesmas regras e devolve uma lista vazia se o acesso for recusado. Cada botão, seletor e modal precisa declarar suas próprias regras.

| Campo de `access`                     | Regra                                                                               |
| ------------------------------------- | ----------------------------------------------------------------------------------- |
| `guildOnly`                           | Exige uma interação em servidor.                                                    |
| `guildIds`, `channelIds`              | O servidor e o canal precisam constar nas respectivas listas, quando definidas.     |
| `roleIds`                             | A pessoa precisa de pelo menos um dos cargos indicados.                             |
| `memberPermissions`, `botPermissions` | Exigem todas as permissões indicadas para a pessoa e para o Fernn, respectivamente. |
| `developerOnly`                       | Exige um ID presente em `DISCORD_DEVELOPER_IDS`, mesmo para administradores.        |

Todas as condições declaradas precisam ser atendidas. Uma lista vazia bloqueia o acesso. Restrições por servidor, canal, cargo ou permissão exigem um servidor. As permissões consideram o canal da interação. Se a ação operar em outro canal, verifique também o destino em `validate`.

Para moderar um membro, declare `moderation` com `action` (`ban`, `kick`, `timeout` ou `nickname`), `targetId` e `execute`. A ação exige automaticamente a permissão correspondente do autor e do Fernn. O bot bloqueia ações contra o autor, o próprio Fernn e o dono do servidor. O maior cargo do autor e o do bot precisam superar o do alvo. O dono do servidor dispensa apenas a comparação do próprio cargo. Administradores são protegidos contra castigo.

O bot inicia uma resposta privada antes de consultar o membro e o próprio bot no Discord. A função `moderation.execute` recebe o membro verificado como terceiro argumento e deve concluir a resposta com `editReply`. Consulte os [testes de acesso](apps/bot/tests/unit/permissions.test.ts) e os [testes de moderação](apps/bot/tests/unit/moderation.test.ts) para exemplos.

## Preparação

Instale Node.js conforme `.node-version` e pnpm 12.31.0. Rode os comandos pela raiz. Ao atualizar um clone antigo, preserve o arquivo local de configuração do bot em `apps/bot/.env` e mantenha os caminhos dos perfis absolutos. O Node executa o bot e o Vitest. O pnpm instala as dependências e inicia os scripts.

```sh
pnpm install --frozen-lockfile
pnpm run check
```

Os testes funcionam sem token. Para conectar o bot, crie um arquivo local `apps/bot/.env` a partir de `apps/bot/.env.example` e configure as variáveis abaixo.

| Variável                | Conteúdo                                                                                                              |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_APP_FILE`     | Opcional. Caminho do perfil de conexão da aplicação. Sem ele, o bot funciona sem persistência.                        |
| `DISCORD_TOKEN`         | Token do bot no Developer Portal, sem o prefixo Bot                                                                   |
| `DISCORD_CLIENT_ID`     | ID da aplicação correspondente                                                                                        |
| `DISCORD_DEVELOPER_IDS` | Opcional. IDs de usuários separados por vírgula. Se ficar vazio, ninguém pode usar ações exclusivas de desenvolvedor. |
| `FERNN_MESSAGE_CONTENT` | Opcional. Defina como `true` somente com **Message Content Intent** autorizado em **Bot** no Developer Portal.        |
| `FERNN_PREVIEW`         | Opcional. Ativa o painel privado no servidor de teste quando definido como `true`.                                    |
| `DISCORD_GUILD_ID`      | Opcional. O inventário falha se o bot estiver fora deste servidor. Esse valor não limita o alcance da sincronização.  |

Use o [Developer Portal](https://discord.com/developers/applications) para instalar o bot com os escopos `bot` e `applications.commands`. Habilite **Server Members Intent** em **Bot** para receber entradas, saídas e mudanças de membros. A Fernn solicita `Guilds`, `GuildMembers`, `GuildModeration`, `GuildMessages`, `GuildMessageReactions`, `GuildExpressions` e `GuildVoiceStates`. A Fernn dispensa `GuildPresences`. Para flood e menções, pode operar sem `MessageContent`. Para os demais filtros ao vivo, ative a opção acima e reinicie. O [acesso ao conteúdo](https://docs.discord.com/developers/events/gateway#message-content-intent) vale para a conexão inteira. Cada servidor escolhe quais filtros executar. Mantenha o token fora do repositório e dos logs.

## PostgreSQL

Para atualizar uma instalação que já possui banners, ícones ou fundos, siga a [migração de mídia](docs/fernn-media.md) antes de aplicar todas as migrações. Configure `SQUARE_BLOB_KEY` somente no bot de desenvolvimento.

A persistência é opcional. Defina `DATABASE_APP_FILE` no `apps/bot/.env` com o caminho absoluto do perfil de aplicação. Guarde os perfis e o certificado fora do repositório, com acesso restrito. Cada perfil tem três variáveis.

| Variável            | Valor                                                                                                         |
| ------------------- | ------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`      | URL PostgreSQL com usuário, senha, host, porta e nome do banco, sem parâmetros de consulta.                   |
| `DATABASE_SSL_CERT` | Caminho do PEM combinado da Square Cloud com chave e certificado. A conexão valida o certificado do servidor. |
| `DATABASE_POOL_MAX` | Limite de conexões da aplicação, de 1 a 10. O padrão é 5.                                                     |

Em desenvolvimento, o bot usa `fernn_dev_app` em `fernn_dev`. A migração usa o perfil separado de `fernn_dev_migrate`. O bot nunca aplica migrações ao iniciar. A conexão de aplicação com `fernn_prod` exige `NODE_ENV=production` e a conta `fernn_prod_app`. Os comandos locais de migração e preferências aceitam apenas desenvolvimento.

### Migrações e preferências

Gere o SQL quando alterar [o esquema](packages/database/schema.ts), confira os arquivos em `packages/database/drizzle/migrations` e inclua o SQL e os metadados no Git. O Drizzle Kit lê apenas o esquema local. Para aplicar o SQL, use o comando de migração com o caminho do perfil. Exemplo em PowerShell para os perfis locais da Square Cloud.

```powershell
pnpm run db:generate
pnpm run db:check
pnpm run db:migrate "$env:LOCALAPPDATA\Fernn\postgres\fernn_dev_migrate.env"
```

O bot sincroniza a lista de servidores ao ficar pronto, ao entrar ou sair de um servidor e ao retomar a conexão. Cada banco corresponde a uma única instância do bot com a lista completa de servidores. A coluna `guilds.left_at` marca a saída e permite recuperar as preferências de `guild_settings` em uma nova entrada. O banco guarda o ID de usuário em `user_settings` apenas quando há uma preferência explícita.

Use IDs numéricos do Discord no lugar dos exemplos abaixo. As opções são `pt-BR`, `en-US`, `es-ES` e `reset`. Para o servidor, use um ID já sincronizado.

```sh
pnpm run db:language guild ID_DO_SERVIDOR pt-BR
pnpm run db:language user ID_DO_USUARIO es-ES
pnpm run db:language user ID_DO_USUARIO reset
```

As preferências são recarregadas a cada minuto. Se o servidor PostgreSQL ficar indisponível, o bot mantém a última leitura em memória e tenta novamente em intervalos de 1 a 60 segundos. O `/ping` independe da conexão. Um perfil inválido ou ilegível impede a inicialização para evitar conectar ao ambiente errado.

## Publicação de comandos

Desative qualquer instância antiga que registre comandos da mesma aplicação. Primeiro, confira os registros globais e de todos os servidores acessíveis ao bot.

```sh
pnpm run commands:list
pnpm run commands:diff
```

Sem argumentos, `commands:sync`, `commands:deploy` e `commands:clear` apenas mostram as ações previstas. Para aplicar uma delas, acrescente `--apply` seguido do ID numérico da aplicação. O exemplo abaixo sincroniza a aplicação inteira.

```sh
pnpm run commands:sync --apply ID_DA_APLICACAO
pnpm run commands:diff
```

- `sync` remove comandos obsoletos, inclusive cópias locais obsoletas, e atualiza o registro global e a prévia habilitada.
- `deploy` publica ou atualiza os comandos do projeto e preserva os demais.
- `clear` remove os comandos globais e locais da aplicação sem publicar substitutos. Os pontos de entrada de Activities são preservados em todas as operações.

A ferramenta valida a identidade da aplicação e lê todos os escopos antes da primeira escrita. Salva o inventário em `.fernn/` e confere o resultado ao final. O arquivo é uma referência para recuperação. O Discord processa as mudanças individualmente, então uma falha pode deixar alterações parciais. Nesse caso, confira `commands:diff` antes de repetir a sincronização.

## Execução

Use `pnpm dev` para iniciar os dois aplicativos. Para apenas um, use `pnpm bot:dev` ou `pnpm web:dev`. `pnpm build` compila ambos. O site exige o catálogo atualizado. Após editar os comandos, rode `pnpm web:catalog` e revise os dois JSONs gerados.

```sh
pnpm run bot:dev
```

Em produção, compile e inicie o processo com os comandos abaixo. O evento `client.ready` confirma a conexão. A inicialização nunca modifica o registro de comandos.

```sh
pnpm run bot:build
pnpm run start
```

Use Ctrl+C para encerrar. O processo local permanece online enquanto o computador e a conexão estiverem ativos.

## Validação

| Script com `pnpm run`           | Finalidade                                                            |
| ------------------------------- | --------------------------------------------------------------------- |
| `check`                         | Formatação, lint, tipos, cobertura, build e auditoria de dependências |
| `test`, `test:watch`, `test:ui` | Testes das aplicações, modo contínuo e interface Vitest do bot        |
| `test:unit`, `test:integration` | Unitários das duas aplicações e integração do bot                     |
| `test:coverage`                 | Relatório V8 do bot em `apps/bot/coverage/`                           |
| `lint`, `typecheck`             | Oxlint com tipos e TypeScript estrito                                 |
| `format`, `format:check`        | Formatar e conferir com Prettier                                      |

A [CI](.github/workflows/ci.yml) seleciona as verificações de cada PR e também pode ser executada manualmente. A cada push na `main`, [Publicar Fernn Web](.github/workflows/deploy-web.yml) compila apenas `@fernn/web` com o Turbo, envia o pacote para a Square Cloud e reinicia o site existente.

A cobertura mínima do bot é de 90% para linhas, funções e instruções e 85% para ramificações. A medição exclui os arquivos de entrada, cuja validação de ambiente é testada em subprocessos. A integração usa um cliente do discord.js sem login e um servidor HTTP local com dados fictícios, incluindo uma resposta 429.

A suíte local aplica as migrações em PostgreSQL em memória com PGlite. O CI executa os mesmos testes em um serviço PostgreSQL 18 temporário e verifica se o esquema está em dia com as migrações. Para repetir a segunda execução localmente, forneça `TEST_DATABASE_URL` apontando para um banco descartável vazio em `127.0.0.1`, com banco e usuário `fernn_test`. Os testes não usam os perfis da Square Cloud.

O Dependabot tem configuração semanal para pnpm e GitHub Actions. O GitHub lê essa configuração da branch padrão.

## Ícones do site

A interface usa Solar Line Duotone de `@icons-d2/react`. Importe cada componente pelo caminho `@icons-d2/react/icons/<nome>-line-duotone`. Mantenha o mesmo tamanho por grupo, o traço padrão de 1,5 e a cor herdada do texto. Na barra lateral, cada destino tem uma cor própria para os temas claro e escuro. As setas e os controles auxiliares continuam neutros. Após adicionar componentes shadcn, confira os imports gerados antes de integrar. Na página de status, os ícones de 20 px acompanham rótulos visíveis e dispensam título.

Solar icons by 480 Design (https://www.figma.com/community/file/1166831539721848736), CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Modified by icons-d2.
