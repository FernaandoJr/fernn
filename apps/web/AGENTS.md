# Interface do Fernn Web

- Use os componentes de `components/ui` do shadcn/ui para os controles. Confira as composições existentes antes de criar outra, especialmente `components/choice.tsx` para seletores.
- Use utilitários Tailwind no JSX para layout, espaçamento, responsividade, foco, hover e transições. Mantenha `app/style.css` apenas com os imports e a configuração do Tailwind. Não crie seletores CSS manuais para telas ou componentes.
- Para conteúdo dinâmico como a imagem enviada e a cor do perfil, passe apenas os valores que dependem do usuário em tempo de execução.
- Nos testes, prefira papéis e nomes acessíveis aos seletores que dependem de estilos.

## Estado, dados e testes

- Nas telas, use hooks do domínio. Centralize o transporte em `lib/http` e preserve o acesso direto a dependências nos componentes de servidor. Documente exceções de transporte para streaming, mídia ou monitoramento.
- Use opções tipadas do TanStack Query para leituras e mutations para escritas. Particione pelo usuário autenticado e servidor. Valide respostas antes do cache. Nunca repita automaticamente uma escrita.
- Mantenha os dados remotos no TanStack Query, a navegação na URL, a sessão no Better Auth e os campos no React Hook Form. Reserve Zustand para rascunhos entre telas e preferências explicitamente permitidas. Instancie stores dentro dos providers.
- Nunca grave credenciais, arquivos, conteúdo de moderação ou rascunhos em armazenamento persistente ou logs. Remova estado privado ao perder acesso ou encerrar sessão.
- Confira a lista de seções antes de adicionar rotas. Adicione chaves aos três JSONs e teste a navegação por teclado. Use um único anúncio de progresso por operação. Valide alterações de contratos nos dois sentidos durante a transição de versão.
- Atualize o diário e os guias de operação quando mudar a política de cache, sessão, revisão ou upload. Use apenas provedores simulados para testes que escrevem na ponte.
- Cubra novos contratos e hooks com `pnpm run web:unit` e fluxos críticos com Playwright. Registre evidências no [plano de implementação](../../docs/fernn-web-plano.md).
