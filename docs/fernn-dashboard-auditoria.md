# Auditoria visual do painel da Fernn

A verificação usa o site compilado, uma sessão Better Auth de teste, Discord simulado e PostgreSQL descartável. O teste funcional percorre a ponte de pedidos e respostas. A matriz visual controla as respostas da API no Playwright para manter a identidade, as permissões e a quantidade de dados constantes. A landing continua independente.

## Como ler os resultados

Na execução do GitHub Actions, baixe `fernn-dashboard-audit`. O índice `README.md` dá acesso às quatro imagens de cada estado. O relatório `report.json` guarda as diferenças de posição e dimensão em pixels e as frações de pixels divergentes. Por exemplo, 0,005 corresponde a 0,5%. O arquivo `direct.json` registra as aberturas diretas, com tema, idioma, largura e verificação de sobreposição.

O limite de 2 px vale para medidas fixas. A comparação por pixel usa pixelmatch com limiar 0,1 e admite até 0,5% por recorte comparável. O mapa completo inclui as áreas específicas de cada produto. A diferença da página inteira é descritiva. Os tamanhos, ícones, atalhos e interações têm verificações próprias.

| Região    | Comparação                                                                                     | Adaptação                                                                                                                                                                                    |
| --------- | ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cabeçalho | Tamanho, posição, botão da sidebar, sino, tema, divisor e caixa do avatar                      | A Fernn usa o espaço da paleta para o idioma. Em 320 px o avatar da demonstração começa fora da tela. Os controles da Fernn ficam dentro da tela e mantêm seu tamanho e altura.              |
| Navegação | Barra de 256 px, faixa compacta, servidor, busca, ícone, rótulo de grupo e primeira linha      | O menu apresenta as seções da Fernn. A largura do texto de um tooltip depende do nome. A seta e os segmentos da borda do card acima e abaixo do tooltip são comparados separadamente.        |
| Menus     | Posição e largura do perfil, seletor, avisos e submenu. Geometria da busca e da gaveta         | A altura acompanha a lista de contas, servidores e alertas. Os testes cobrem estados abertos, foco, Escape e restauração da preferência.                                                     |
| Conteúdo  | Posição e altura do título e das abas, medidas e contornos do primeiro card, margens do painel | O texto traduzido determina a largura dos títulos e das abas. O conteúdo real determina a altura do documento. Dados, ações e gráficos específicos da Fernn aparecem na comparação completa. |

## Referência congelada

As capturas da [demonstração pública](https://shadcnuikit.com/dashboard/project-management) ficam em `apps/web/tests/reference`. São evidências para testes. O site não as carrega. O manifesto registra a origem, a data de cada captura, Chromium, escala, dimensões, estilos e SHA-256. A captura usou Linux x64, altura de 900 px, escala 1, en-US e dois temas. As repetições em 1440 px reutilizam o mesmo arquivo após confirmar hashes idênticos. A CI confere os hashes sem acessar a demonstração.

Para reproduzir a matriz, use o ambiente isolado da etapa de Playwright em `.github/workflows/ci.yml`. Execute `pnpm run web:test` após preparar os serviços simulados e o artefato compilado. A execução normal aponta para o servidor de teste da CI em localhost. Nunca aponte a suíte autenticada para produção.

Para revisar uma mudança intencional, compare lado a lado, abra a sobreposição e confira o mapa. Verifique separadamente as alterações em rótulos e dados. Uma atualização da referência exige nova captura identificada, três medições e revisão da alteração no PR. O teste não regrava a referência.

## Ícones Solar Line Duotone

A comparação da página inteira, a sobreposição e o mapa de diferenças usam as imagens originais do Shadcn UI Kit. Para comparar controles, o teste aplica os desenhos da Fernn na posição esperada de cada ícone. Só muda o quadrado de 16 × 16 px de cada desenho. A geometria, as bordas, o fundo e as tolerâncias continuam sob as mesmas verificações.

A referência fixa `apps/web/tests/reference/solar-line-duotone.png` reúne recortes da [execução de captura](https://github.com/FernaandoJr/fernn/actions/runs/52652115492) no Chromium da CI. A primeira linha é clara e a segunda é escura. As colunas, da esquerda para a direita, correspondem ao botão da barra expandida (1440 px), recolhida (390 px), com o ponteiro sobre o botão (320 px), tema, sino, sino aberto e busca. Ao mudar os desenhos, confira os controles nas duas paletas antes de atualizar os recortes. Os testes de interação também verificam o nome acessível e o ícone dos controles.

## Como interpretar as medições

Na [primeira execução completa do Linux](https://github.com/FernaandoJr/fernn/actions/runs/52580108128), o desvio máximo em 2.168 medidas foi 1 px. O recorte com mais divergências entre os 386 avaliados atingiu 0,2552%. A diferença da página inteira em 1440 px ficou entre 5,28% e 5,95%, incluindo os elementos específicos da Fernn.

No mesmo cenário do [painel anterior](https://github.com/FernaandoJr/fernn/actions/runs/52558099263), a transferência subiu de 635.593 para 774.032 bytes (+21,8%). O teste aceita até 1,6 MB e verifica o deslocamento acumulado de layout (CLS), que ficou em zero. A navegação entre seções usou uma leitura. Os valores dependem da versão do navegador, do ambiente e do conteúdo. Consulte o [PR #12](https://github.com/FernaandoJr/fernn/pull/12) para os resultados da última revisão.

O artefato inclui as larguras de entrada em `direct.json`, visitas a cada seção em `sections-*.json` e a árvore acessível da gaveta em `interactions.json`. Os tempos de abertura incluem o envio do toque emulado e a espera do Playwright pela visibilidade. Servem para investigar regressões em execuções equivalentes. A varredura axe e a árvore acessível cobrem verificações automatizadas. A experiência com áudio em leitores de tela e em aparelhos físicos exige verificação manual.

## Transição da barra lateral

A comparação com a referência cobre os estados inicial e final. Em uma verificação separada, `apps/web/tests/sidebar-motion.ts` abre Painel e Recepção e controla o tempo das transições CSS do Chromium. A coleta registra a posição inicial e 16 amostras de cada sentido em passos de 1/60 s. Os seis arquivos `motion-*.json` cobrem três idiomas e dois temas. As medidas são de geometria em tempos determinados, sem estimar os quadros por segundo do dispositivo.

A borda do painel percorre de 256 a 72 px. Os ícones acompanham a mudança de altura dos grupos. A suíte verifica direção, deslocamento por amostra, tamanho do ícone do servidor, limites da busca e do convite, bloqueio de hover, foco, preservação dos grupos e inversão aos 100 ms. Com redução de movimento, a barra deve trocar de estado sem transição de largura. O teste também confere o retorno ao modo normal de interação.

## Alinhamento da conta

O cabeçalho tem 48 px de altura, com 1 px de borda inferior. O avatar de 32 px fica a 7,5 px do topo e 8 px da direita. O navegador arredonda o início do avatar para 8 px na captura em escala 1. A auditoria confere os recuos também em 320 px. O grupo de ações e os menus da conta e de avisos acompanham o deslocamento de 4 px em relação à referência externa. Os recortes do sino, tema e divisor usam as novas coordenadas e preservam a tolerância original.

## Seletor de servidor

O seletor ocupa a primeira linha da barra lateral. A conta conserva o link de volta ao site. A captura integral do Shadcn UI Kit continua mostrando o seletor na posição original para comparação. A chave histórica `brand` identifica a área superior da barra. Em `light-stores` e `dark-stores`, o menu de 256 px abre alinhado ao início do botão, 4 px abaixo da linha de 40 px. Na janela de 1440 px isso corresponde a x=16 e y=60.

O botão do seletor e os avatares de servidores e da conta usam a curva squircle. Imagens e iniciais compartilham o mesmo recorte. A auditoria verifica a curva no cabeçalho, no seletor e nos dois menus. Navegadores sem suporte a essa curva usam cantos arredondados de 12 px no botão e de 30% nos avatares.

A partir de 768 px de largura, a moldura do painel usa a curva squircle com raio de 24 px nos navegadores compatíveis. O cabeçalho fixo herda o contorno superior da moldura. A auditoria confere o canto acima da foto da conta nos dois temas e verifica o raio zero em telas menores.

O servidor ativo usa nome de 16 px e avatar de 32 px. O teste de movimento confere que o avatar mantém os 32 px durante o recolhimento. Na lista, os avatares têm 24 px. Com a barra compacta o botão tem 32 px e a lista abre à direita. Na gaveta móvel, Esc fecha a lista e devolve o foco ao seletor. Escolher um servidor fecha a gaveta. O cenário com oito servidores verifica o campo de pesquisa, o recorte dos cantos, os dois divisores e a rolagem. O cenário com dois servidores cobre a opção de convite e o servidor instalado.

## Alinhamento da busca na barra

A busca acompanha as bordas dos itens de navegação. Na barra aberta, a largura passa de 208 para 224 px. Na gaveta móvel, a busca também ganha 8 px de cada lado. Na barra compacta, o controle mantém 32 × 32 px. Como o menu de servidores cobre a busca, os recortes dela e da borda lateral nesses dois estados usam as capturas adicionais `light-stores-closed.png` e `dark-stores-closed.png`, feitas após Esc. A comparação integral usa o menu aberto. A auditoria usa a posição e a largura do item de navegação da referência como alvo. Para conferir as duas pontas da borda e a lupa, os recortes acompanham o deslocamento horizontal de cada extremidade. A imagem completa preserva a posição anterior para comparação.

## Busca por teclado

O modal usa o padrão `@reui/c-command-4`. Para reproduzir a referência, rode `pnpm dlx shadcn@latest add @reui/c-command-4` em uma cópia temporária do projeto com a configuração do shadcn. Monte o exemplo em uma rota isolada e clique em Open Command. No Chromium a 1440 × 900, o diálogo aberto mede 512 × 350 px, em x=464 e y=275. O campo ocupa 48 px e a lista admite até 300 px. O tamanho diminui ao filtrar. O exemplo original oferece 23 itens. Uma seta para baixo seleciona Inbox, a busca por Zoom encontra duas opções e Esc fecha o diálogo.

A Fernn usa um único controle cmdk dentro de CommandDialog. Navegação e Ações recebem atalhos Alt+1 a Alt+8 enquanto o campo tem foco. Só opções visíveis e permitidas respondem. Recentes fica em memória, respeita o servidor selecionado e permite limpar a lista. O filtro aceita termos sem acentos, títulos de grupos e nomes localizados de comandos.

Em `light-commands` e `dark-commands`, o teste usa as medidas do ReUI para o diálogo. A imagem de comparação da página inteira continua mostrando o Shadcn UI Kit para documentar a divergência intencional. Os limites de 2 px e 0,5% nos recortes permanecem. O Playwright verifica foco, seleção com a seta, Enter, Esc e a árvore acessível do modal com axe em três idiomas e dois temas. A suíte de unidade verifica os atalhos, a filtragem e a separação do histórico por servidor.
