# Como contribuir com a Fernn

Cada entrega começa com um PR em **draft**. A descrição reúne o objetivo, o plano, o checklist e as evidências. Ao terminar, marque o PR como **pronto para revisão**. O responsável pelo projeto decide quando integrar.

## 1. Identifique a entrega

Confira a conta do GitHub e procure trabalho já aberto. Os exemplos usam PowerShell e a GitHub CLI na raiz do repositório.

```powershell
gh auth status
git status -sb
git fetch origin main
gh pr list --base main --state open
```

Para continuar uma tarefa, abra o PR existente com `gh pr view NUMERO --comments` e use a branch correspondente. Confira também as revisões no GitHub. Se houver alterações locais de outra tarefa, preserve-as com uma worktree separada.

## 2. Abra o draft antes do código

Numa árvore de trabalho limpa, escolha uma branch curta e específica. Quando não houver diferença inicial, use um commit vazio para abrir o PR. O arquivo de trabalho fica fora do Git.

```powershell
$branch = 'feat/filtro-ranking'
git switch -c $branch origin/main --no-track
git commit --allow-empty -m "Planejar filtro do ranking"
git push -u origin $branch
New-Item -ItemType Directory -Force .fernn | Out-Null
$arquivo = '.fernn/plano-ranking.md'
Copy-Item -LiteralPath .github/pull_request_template.md -Destination $arquivo
```

Edite `$arquivo` antes de abrir o draft. Substitua os exemplos do [modelo](.github/pull_request_template.md) por tarefas verificáveis. Por exemplo, num filtro de ranking, o trecho central poderia ser assim.

> **Objetivo**
>
> Localizar um membro no ranking do servidor atual sem perder a página ao limpar a busca.
>
> **Plano de implementação**
>
> - [ ] Conferir quais membros a consulta atual permite visualizar.
> - [ ] Implementar busca por nome e estado vazio nos três idiomas.
> - [ ] Testar paginação, teclado e troca de servidor.
>
> **Critérios de aceite**
>
> - [ ] Limpar a busca restaura a página selecionada.
> - [ ] Trocar de servidor limpa o filtro e os resultados anteriores.

```powershell
gh pr create --base main --head $branch --draft --title "Filtra o ranking por nome" --body-file $arquivo
$pr = gh pr view $branch --json number --jq '.number'
gh pr view $pr --json url,isDraft,baseRefName,headRefName
```

Compartilhe o link. O GitHub oferece o modelo no navegador depois que ele entra na branch padrão. A CLI recebe a descrição preenchida com `--body-file`. O modelo orienta quem edita o PR. Cabe ao autor ou ao Codex manter o progresso atualizado.

## 3. Atualize o mesmo PR

Ao concluir uma etapa, encontrar um bloqueio ou mudar o plano, leia a versão remota. Para retomar em outra sessão, defina `$pr` com o número existente e escolha um arquivo local em `.fernn/`.

```powershell
$anterior = gh pr view $pr --json body,headRefName --jq '.' | ConvertFrom-Json
if ($anterior.headRefName -ne (git branch --show-current)) { throw 'Confira a branch' }
$anterior.body | Set-Content -LiteralPath $arquivo -Encoding utf8
```

Edite a cópia, preserve contribuições de outras pessoas e marque `[x]` apenas com evidência. Registre o cenário, o resultado observado e o próximo passo. Anote falhas e limites do teste. Mantenha arquivos de ambiente, credenciais e dados pessoais fora da descrição. Antes de salvar, confira se alguém atualizou o texto.

```powershell
$atual = gh pr view $pr --json body | ConvertFrom-Json
if ($atual.body -cne $anterior.body) { throw 'Releia o PR e reconcilie as edições' }
gh pr edit $pr --body-file $arquivo
gh pr view $pr --json body --jq '.body'
```

Se o PR já estiver em revisão e precisar de nova implementação, use `gh pr ready $pr --undo`, reabra as tarefas pertinentes e repita os testes.

## 4. Entregue para revisão

Rode as [validações aplicáveis](README.md#validação), confira o diff e envie os commits à branch do PR. A [CI](.github/workflows/ci.yml) também executa no GitHub. Se a base avançar, integre a `origin/main` atualizada na branch, revise a resolução e aguarde as verificações do novo commit.

```powershell
git fetch origin main
git diff --check origin/main...HEAD
git diff --stat origin/main...HEAD
git status -sb
gh pr checks $pr --required --watch
gh pr view $pr --json isDraft,baseRefName,headRefOid,mergeable,statusCheckRollup
```

Confira se `headRefOid` coincide com `git rev-parse HEAD` e se `Validar Fernn` passou para essa revisão. Se a CI ainda não começou, aguarde o registro das verificações. Resolva falhas e conflitos antes de prosseguir. Atualize a descrição com o link da execução, o que foi testado e qualquer limitação. Confira as caixas de implementação e aceite.

Com a entrega validada, execute `gh pr ready $pr`. Compartilhe o link e aguarde o pedido explícito de merge para esse PR. Ao receber o pedido, confira novamente o SHA, a base, os comentários e a CI. Depois do merge, acompanhe o workflow [Publicar Fernn Web](.github/workflows/deploy-web.yml) na `main` e confirme que o conteúdo integrado corresponde ao revisado.

## 5. Limpe somente o que foi integrado

O GitHub está configurado para excluir a branch de origem após o merge. A limpeza local fica com quem conduz a entrega. Enquanto o PR estiver em draft ou aguardando revisão, mantenha a branch e a worktree.

1. Confira o PR pelo número, o estado `MERGED`, a base `main` e o SHA integrado. Atualize as referências e confirme que o deploy terminou e que o site responde. Se houver outro PR aberto usando a branch, preserve-a.
2. Compare a ponta local e a remota com o último commit do PR. Verifique que o histórico foi integrado à `origin/main`. Se houver commits extras ou a integração por squash ou rebase impedir essa confirmação, preserve o trabalho até reconciliar a diferença.
3. Consulte `git worktree list` e examine a pasta correta com `git status --ignored --short`. Confira também arquivos ignorados, como configurações locais e evidências. Mova o que precisa manter, valide as cópias e libere os processos que dependem da pasta. Se houver um serviço em uso, valide a substituição antes da remoção.
4. Execute a limpeza a partir da pasta principal, fora da worktree a remover. Se a branch tiver sido criada na pasta principal, volte à `main` com a árvore limpa e pule a remoção de worktree. Nunca remova a pasta principal, use força ou limpe várias branches por padrão.

Exemplo de conferência no clone principal, com `$pr` e `$branch` da entrega.

```powershell
git fetch origin --prune
gh pr view $pr --json state,baseRefName,headRefName,headRefOid,mergeCommit
gh pr list --state open --head $branch
gh pr list --state open --base $branch
git worktree list
git branch --merged origin/main
git ls-remote --heads origin "refs/heads/$branch"
```

Depois das conferências, atualize a principal com `git merge --ff-only origin/main`. Para uma worktree dedicada, use `git worktree remove CAMINHO_VERIFICADO`. Se a branch remota ainda existir na ponta integrada, use `git push origin --delete $branch`. Remova a referência local integrada com `git branch -d $branch`. Se o Git recusar a operação, investigue o motivo e preserve o conteúdo.

Por fim, rode `git fetch origin --prune`, `git worktree list` e `git branch -avv`. Informe o que foi removido e o que precisou ficar. Em caso de intervenção manual necessária, registre o motivo.
