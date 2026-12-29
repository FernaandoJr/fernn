# Interface do Fernn Web

- Use os componentes de `components/ui` do shadcn/ui para os controles. Confira as composições existentes antes de criar outra, especialmente `components/choice.tsx` para seletores.
- Use utilitários Tailwind no JSX para layout, espaçamento, responsividade, foco, hover e transições. Mantenha `app/style.css` apenas com os imports e a configuração do Tailwind. Não crie seletores CSS manuais para telas ou componentes.
- Para conteúdo dinâmico como a imagem enviada e a cor do perfil, passe apenas os valores que dependem do usuário em tempo de execução.
- Nos testes, prefira papéis e nomes acessíveis aos seletores que dependem de estilos.
