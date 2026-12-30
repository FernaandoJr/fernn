# Trabalho no repositório Fernn

Estas instruções valem para implementações, correções, refatorações e mudanças de documentação. Para perguntas, pesquisa e planejamento sem alteração no repositório, responda diretamente. Em `apps/web`, siga também [as instruções da interface](apps/web/AGENTS.md).

## Um PR por entrega

1. Antes de editar, confira o estado do Git, a `main` remota e os PRs abertos. Se a tarefa continuar uma entrega em curso, retome a branch e o PR correspondentes. Leia a descrição, os comentários, as pendências e os resultados da CI. Preserve arquivos e alterações locais de outras tarefas.
2. Para uma entrega nova, parta de `origin/main` atualizada em uma branch dedicada. Abra um **draft antes da implementação** com o [modelo](.github/pull_request_template.md). Use um commit vazio inicial se precisar criar a diferença entre branches. Compartilhe o link com o usuário.
3. Mantenha o plano do PR em português, com tarefas concretas e critérios verificáveis próprios da entrega. Use a descrição como registro de progresso. Em trabalhos extensos, vincule o documento detalhado e mantenha o resumo e o checklist no PR.
4. A cada etapa concluída, mudança de escopo ou bloqueio, releia a descrição remota e atualize o mesmo PR. Preserve o texto de colaboradores. Marque somente tarefas verificadas e registre testes, resultados, decisões e o que falta. Reabra o item se uma regressão aparecer. Não publique segredos, identificadores privados ou logs sensíveis.
5. Revise o diff completo, teste os fluxos afetados e mantenha os limites de qualidade. Use dados isolados nos testes. O único banco remoto autorizado é `fernn_dev`. Preserve os controles de acesso existentes.
6. Acompanhe a CI do último commit. Só marque **pronto para revisão** com o checklist completo, evidências registradas, branch atualizada, sem conflitos e `Validar Fernn` aprovado. Se uma alteração reabrir a implementação, volte a draft e repita a validação.
7. Entregue ao usuário o link, o resultado dos testes e os riscos ou limites restantes. **Aguarde pedido explícito do usuário para fazer merge desse PR.** Não habilite auto-merge. Antes de integrar, confira novamente o commit, a base e as verificações. Depois, confira o resultado de `Publicar Fernn Web` na `main` e verifique se o site responde.
8. Depois do merge confirmado, aplique a [limpeza pós-merge](CONTRIBUTING.md#5-limpe-somente-o-que-foi-integrado). Remova a worktree dedicada e a branch local e remota da entrega integrada. Preserve a `main`, PRs abertos, alterações inéditas, arquivos locais importantes e serviços em uso. Execute a limpeza a partir de outra pasta. Nunca force remoção.

Consulte o [guia de contribuição](CONTRIBUTING.md) para os comandos e exemplos. Se o acesso ao GitHub falhar, preserve o plano localmente em `.fernn/`, informe a limitação e sincronize assim que o acesso voltar.
