# Plano do taskhoster

Cada etapa termina com testes passando e só começa depois de aprovada.


## Primeira versão

| Etapa | Entrega | Pronto quando |
|---|---|---|
| 0 | Base: backend, frontend e testes | Os dois sobem e os testes passam |
| 1 (feita) | Login próprio, primeiro administrador, cadastro de pessoas e áreas de trabalho por equipe. Auditoria desde já | Entrar, sair, criar pessoa e mudar quem participa de uma área ficam registrados |
| 2 (feita) | Projetos (sempre dentro de uma área), quadros, colunas e tarefas que se arrastam, no visual do BIHoster | Criar um quadro e mover uma tarefa |
| 3 (feita) | Anexos (responsável, prazo, prioridade e histórico já vieram na etapa 2) | O histórico mostra cada mudança, com autor e hora |
| 4 (feita) | Comentários, menção com @ e notificações | A pessoa mencionada é avisada |
| 5 (feita) | Tela de auditoria geral, com filtros | Dá para responder quem fez o quê |
| 6 (feita, v0.1.0) | Imagens Docker, CI e instalação sozinho | `docker compose up -d` numa máquina limpa |
| 7 (feita) | Entrar pelo login do BIHoster (portão de serviços) | Sem segunda senha, e cabeçalho forjado é recusado |
| 8 (feita, BIHoster v1.65.0) | Botão Instalar no BIHoster | Com acesso ao Docker, instala; sem ele, mostra o comando |

## Cuidado da etapa 7

O portão informa a pessoa por cabeçalhos (`X-BH-User-Email`). Os serviços dividem uma rede do Docker, então outro serviço
poderia chamar o taskhoster direto, com o cabeçalho forjado. Antes de confiar no cabeçalho, o desenho precisa provar que o
pedido veio do portão (rede própria por serviço ou identidade assinada). Isso muda também o BIHoster.

## Depois da primeira versão

Chat, sprints, relatórios, automações e integrações.

## Projetos em pastas (aprovado em 2026-12-29, P1 a P5 feitas)

Estrutura: área > pasta > projeto. Cada projeto é um quadro, com tarefas e subtarefas. Um nível só de pasta.
O acesso desce em cascata (área, pasta, projeto) e cada nível pode ser restrito.

| Situação | Uso |
|---|---|
| Planejado | Ainda não começou |
| Em andamento | Sendo construído |
| Em manutenção | Entregue, continua recebendo tarefas |
| Pausado | Parado por enquanto |
| Encerrado | Não recebe tarefas; escondido no painel e pode ser reaberto |

Pessoas no projeto:
- Quem cria é o dono. Dono e responsáveis incluídos podem incluir outros; só o dono e o administrador tiram alguém.
- Pode haver vários responsáveis. Projeto sem nenhum está livre.
- Ações: Assumir, Liberar, Pausar, Entregar (vai para Em manutenção) e Encerrar. Tudo vai para a auditoria.
- Arrastar um projeto para Em andamento, ou uma tarefa para Fazendo, pergunta se a pessoa quer assumir. Cancelar devolve o cartão.
- Tarefa de outra pessoa não é tomada: só depois de liberada, ou por um administrador.
- Assumir uma tarefa num projeto livre torna a pessoa responsável pelo projeto; num projeto com responsável, não.

Regras fechadas na P3: quem só lê não assume; o gestor do quadro pode o mesmo que o administrador; projeto encerrado não
recebe tarefa nova.

Tempo: medido por tarefa, automático enquanto ela está em Fazendo, só em horário de expediente, com correção manual.
Em revisão não conta. O tempo do projeto é a soma das tarefas e continua guardado se o projeto trocar de mãos.

Etapas de construção, publicadas juntas na v0.4.0:

| Etapa | Entrega | Pronto quando |
|---|---|---|
| P1 (feita) | Pastas, com acesso em cascata | Quem tem acesso à pasta vê os projetos dela, e projeto restrito continua escondido |
| P2 (feita) | Painel de projetos em lista e em quadros, com busca, filtros e favoritos | Achar um projeto entre 50 sem abrir quadro por quadro |
| P3 (feita) | Situações, dono, responsáveis, Assumir e Liberar | O ciclo completo funciona pelos três pontinhos e arrastando |
| P4 (feita) | Assumir tarefa e tempo automático | O tempo por tarefa e por projeto aparece e pode ser corrigido |
| P5 (feita) | Converter em projetos (só administrador) | Mostra como vai ficar antes; quadros antigos ficam arquivados, não apagados |

Na conversão: quadro vira pasta, cartão vira projeto (quem criou o cartão é o dono, o responsável continua), checklist e
subtarefas viram tarefas. A fazer vira Planejado, Em andamento e Em revisão viram Em andamento, Concluído vira Em manutenção.

Fechado na P4: o expediente (dias, horários e almoço) e a regra para duas tarefas da mesma pessoa (dividir, contar só a
última ou contar inteiro) ficam em Administração > Geral. Padrão: segunda a sexta, 8h às 18h, almoço 12h às 13h,
dividindo o tempo. O tempo conta na coluna "Em andamento", e cada projeto pode marcar outra.

## Responsáveis nos cartões (decidido em 2026-12-30, ainda não começou)

Assumir, Liberar, Pausar e Responsáveis passam do projeto para o cartão e a subtarefa. Onde esta seção disser diferente de
"Projetos em pastas", vale esta. Item de checklist continua sendo só uma marcação.

- Cartão e subtarefa aceitam vários responsáveis, cada um com o seu tempo.
- Assumir coloca a pessoa junto, sem tirar ninguém; basta poder editar cartões no quadro. Tirar outra pessoa é só de quem
  criou o cartão e do administrador.
- Assumir leva o cartão para "Em andamento" e o tempo já começa a contar. Ao assumir uma subtarefa, o cartão principal
  também vai, sem ganhar responsável nem tempo.
- Liberar tira só a própria pessoa e para só o tempo dela; o cartão fica na mesma coluna.
- Pausar para só o tempo de quem clicou, e Retomar volta a contar. O cartão fica na mesma coluna; o selo "Pausado" aparece
  quando todos os responsáveis pausaram.
- Não existe botão Encerrar: o Concluir que já existe faz esse papel.
- O projeto passa a ser o agrupador, pode ser arquivado e tem a situação calculada pelos cartões: Planejado (nenhum
  começou), Em andamento (há trabalho aberto já iniciado) e Em manutenção (todos concluídos). Pausado e Encerrado deixam
  de existir no projeto.
- Dados atuais: o responsável de cada cartão vira o primeiro da lista e o tempo já contado é mantido. Os responsáveis de
  projeto saem da tela, mas continuam no banco.

| Etapa | Entrega | Pronto quando |
|---|---|---|
| R1 (feita) | Vários responsáveis no cartão e na subtarefa, cada um com o seu tempo | Duas pessoas no mesmo cartão têm tempos separados, e filtros, lista e relatórios mostram as duas |
| R2 (feita) | Assumir, Liberar e Pausar/Retomar no cartão e na subtarefa | Uma pessoa pausa e o tempo da outra continua contando |
| R3 (feita) | Ações saem do projeto e a situação passa a ser calculada | O projeto não tem mais as ações, e a situação acompanha os cartões |

Definido na construção de R2 e R3:

- Projeto que estava encerrado vai para os arquivados; no que estava pausado, o tempo de cada pessoa continua pausado.
- Mudar o cartão de coluna ou concluir desfaz as pausas.
- Na conversão de quadro, cartão com responsável é mantido como tarefa.

## Em aberto

- Licença: AGPL v3, a mesma do BIHoster (2026-12-28).
- Endereço, repositório, imagem e banco continuam com o nome taskhoster; só o nome na tela virou task.

## Feito fora das etapas
- Frontend no mesmo padrao do BIHoster (barra do topo, menu, icones, janelas, tema escuro, Minha conta e busca de tarefas). Os estilos copiados ficam em `frontend/src/bihoster.css`; o que e so do taskhoster fica em `index.css`.
- Logo em `frontend/public/icon.svg` (aprovada em 2026-12-28): quatro capsulas em volta de um ponto. Nome na tela: task.
- Auditoria igual a do BIHoster: abas Registros e Analiticos (painel editavel, componentes copiados em `frontend/src/components/audit`). O botao Reverter entrou junto com as permissoes.
- Permissoes por pessoa e por grupo, no sistema ou por area (`backend/app/access.py`), e reversao de acoes pela auditoria. Participar da area libera ver; a permissao libera fazer.
- Botao "Novo" no quadro (tarefa, projeto, coluna, raia). Raia e uma faixa horizontal por projeto.
- Renomear e excluir colunas (so vazias) e raias, pelo menu de tres pontos.
- Quadro no estilo Trello/Jira, com a identidade do BIHoster. Parte 1: visual dos cartoes, ordem e arraste de cartoes e colunas. Parte 2: etiquetas, checklist, tipo, concluir, copiar e arquivar. Parte 3: filtros, visoes em lista, calendario e timeline (com data de inicio), avisos de prazo no sino e edicao rapida no cartao. Parte 4: subtarefas, dependencias, descricao formatada e edicao de comentario. Parte 5: renomear e arquivar projeto e a tela Minhas tarefas. Parte 6: acoes em varias tarefas na lista. Parte 7: tarefas que se repetem (a proxima nasce ao concluir). Parte 8: relatorios de entregas, atrasos e carga por pessoa, com a permissao de ver a equipe; filtros por periodo, area, projeto e pessoas, com a lista das tarefas, filtros salvos com nome e exportacao para Excel. Visao Lista com situacao em cores, avatar, prazo e prioridade, editaveis na propria linha. Calendario com arraste para mudar o prazo e bandeja de tarefas sem prazo. Parte 9: automacoes por coluna (trocar responsavel, prioridade e prazo quando a tarefa entra). Parte 10: sprints, etapa 1 (criar e ativar sprint, pontos, tarefas no sprint e resumo no quadro). Etapa 2: encerrar o sprint, guardando os numeros e movendo o que sobrou. Etapa 3: planejado, entregue e burndown dos sprints nos Relatorios e no Excel.
- Administracao: nome, cores, logo e favicon (`backend/app/appearance.py`).
- Administracao > Geral igual a do BIHoster: URL do site, e-mail de suporte, fuso horario e HTTPS.
- Administracao > Marca igual a do BIHoster: tela de login (centralizada ou dividida) e textos das telas de aviso.
- Administracao > Autenticacao: criacao de conta (desligada por padrao) e login com Google. So o administrador mexe.
- Administracao > E-mail: servidor SMTP, teste, logo e textos; avisos de tarefa por e-mail e "Esqueci minha senha". So o administrador mexe.
- Seletor de areas no menu lateral, com "Criar area de trabalho" para quem tem a permissao.
- Areas de trabalho como no Trello e no Notion: criar com descricao, cor e pessoas; configuracoes com icones prontos ou imagem, participantes e arquivar/restaurar.
