# Imagens privadas da Fernn

Este fluxo atende apenas o ambiente `fernn_dev`. O bot usa a [API do Square Cloud Blob](https://docs.squarecloud.app/pt-br/blob-reference/authentication). Configure no ambiente do bot uma chave de API exclusiva em `SQUARE_BLOB_KEY`, com os escopos `blob:read` e `blob:write`, sem restrição por aplicação. Credenciais S3 e tokens de upload têm outras finalidades. Mantenha a chave fora do Git, do painel Next e dos logs. Reserve os prefixos privados `fernn/dev/staging` e `fernn/dev/media` exclusivamente para a Fernn. Evite regras herdadas de expiração no destino definitivo. A conta precisa manter o [plano ativo e cotas disponíveis](https://docs.squarecloud.app/pt-br/services/blob).

## Conferência no painel

A seleção cria uma URL local e a troca ou saída da seção revoga essa URL. A autorização só começa ao salvar. O [fluxo de envio](../apps/web/features/media/upload.ts) informa autorização, envio e processamento. O [cliente do Blob](../apps/web/lib/http/blob.ts) aceita o destino fixo da Square Cloud, omite credenciais do navegador e referenciador e bloqueia redirecionamentos. O status é observado até 12 vezes com limite total de 60 s. Ao cancelar, descarte a intenção local e aguarde a coleta do arquivo temporário pelo serviço.

Uma edição sem `image` preserva o vínculo. Um UUID aponta para uma intenção processada. O valor `null` remove a imagem. Somente a confirmação do bot avança a revisão da prévia. O teste autenticado simula o desvio por 307 e verifica a ausência de envio ao destino alternativo. O teste de mídia isolado cobre expiração, reaproveitamento de vínculos e quadro inicial no fundo do rank.

## Operação

O PostgreSQL mantém as configurações, revisões e referências a `media_assets`. Um SHA-256 dos bytes finais identifica cópias iguais no mesmo servidor e escopo. O fundo de rank é restrito ao dono. Banners e biblioteca de ícones usam o escopo do servidor. O ID do objeto é opaco. O arquivo original do ícone continua vinculado até uma restauração bem-sucedida.

O navegador cria uma prévia local e só envia o arquivo ao salvar. O Next verifica origem e sessão. O bot consulta o membro no Discord, confere a revisão e autoriza até seis intenções por minuto por usuário ou servidor. A intenção dura cinco minutos. O [token de upload](https://docs.squarecloud.app/pt-br/blob-reference/endpoint/upload-tokens) permite um único envio por até 120 segundos em um prefixo exclusivo. As respostas com tokens e links assinados atravessam a ponte cifradas para uma chave efêmera do Next. As prévias passam por uma rota autenticada com validação de tamanho e hash e sem cache HTTP.

O bot valida o conteúdo recebido usando Sharp, limita a entrada a 5 MiB e a decodificação a 32 milhões de pixels somados em até 150 quadros. O Blob exige no mínimo 512 bytes. Os GIFs de saudação preservam a animação. O rank usa o primeiro quadro, com fundo final de até 1 MiB. Antes de vincular, o bot recupera e compara os bytes. O painel confirma com o UUID da intenção. Omitir a imagem mantém o vínculo, enviar `null` o remove. A revisão impede reutilização. Após expiração ou interrupção do processamento, recarregue o painel e reenvie o arquivo.

## Atualizar uma instalação com binários

Use o arquivo do papel de migração apenas para DDL e o da aplicação para os dados. Os comandos abaixo partem da raiz do repositório com `$appFile` e `$migrationFile` apontando para os respectivos arquivos protegidos. A CLI de mídia lê o `.env` da raiz. Não execute etapas de limpeza se houver falhas.

1. Rode `pnpm run db:media expand $migrationFile` para aplicar até 0014. Execute `pnpm run db:media plan $appFile` e confira quantidades, dimensões e quadros.
2. Suspenda edições do legado. Execute `pnpm run db:media copy $appFile` duas vezes. A segunda deve encontrar vínculos existentes e nenhum objeto novo. Rode `pnpm run db:media verify $appFile`. Cada vínculo precisa pertencer ao escopo correto e cada objeto deve ter hash, tipo e dimensões esperados. A verificação usa a cota de download.
3. Antes da limpeza, valide os dois anúncios, a prévia e a leitura após reinício com a versão nova. Teste substituição, remoção independente, edição e cancelamento em dados isolados. A versão nova só lê do Blob. Se houver conflito ou divergência, interrompa a troca e mantenha os originais. Não rode dois escritores em versões diferentes.
4. Sem escritas concorrentes, execute `pnpm run db:media clear $appFile`. Esse comando verifica novamente o conteúdo e anula os binários numa transação condicionada às revisões e hashes originais. Confira o inventário vazio com `plan`. Rode `pnpm run db:migrate $migrationFile` para aplicar 0015. A migração recusa dados binários remanescentes. Execute o script `apps/web/scripts/bridge.sql` como proprietário para limitar as ações a 64 KiB. Publique o bot e o painel compatíveis e repita `verify`.
5. Em uma instalação vazia, aplique todas as migrações diretamente, configure a ponte e valide com `verify`.

## Manutenção e recuperação

A coleta roda na inicialização e a cada hora. Intenções vencidas perdem a reserva. Arquivos registrados há mais de uma hora sem referências são conferidos novamente sob bloqueio e marcados para exclusão. Falhas permanecem em `deleting` para nova tentativa. A conciliação procura temporários com mais de 15 minutos e objetos finais sem registro com mais de 24 horas. A saída do bot de um servidor preserva os vínculos.

Acompanhe `media.usage` no bot para espaço total, limites diários, downloads, pendências e cache de 32 MiB com validade de 15 minutos. Investigue `media.read_failed`, `media.upload_failed`, `media.cleanup_failed` e `media.delete_failed`. Verifique plano, cotas, escopos e conectividade antes de repetir. Uma falha de leitura permite saudação sem anexo e rank sem fundo. Não limpe o vínculo para contornar indisponibilidade.

Antes de novas gravações e da limpeza, a versão anterior pode voltar a usar os binários intactos. Se a versão nova já gravou dados, mantenha uma versão compatível com os vínculos. Para restaurar um objeto perdido, recupere uma cópia íntegra, valide o SHA-256 registrado, envie como privado e atualize o ID opaco condicionando a troca ao registro anterior. Repita `verify` antes de retomar as edições. Não execute o bot legado após 0015 sem uma migração inversa verificada.
