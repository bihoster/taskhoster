"""Enche o banco local com equipes fictícias, para ver o sistema em uso.

Uso, dentro de backend/:  python seed_demo.py
Faz uma cópia do banco antes. Para voltar atrás, pare o servidor e restaure a cópia.
Nada aqui é real: nomes, e-mails (example.com) e tarefas são inventados.
"""

import random
import secrets
import shutil
import sys
import uuid
from datetime import datetime, time, timedelta

from sqlalchemy import select

from app import security
from app.db import DATA_DIR, SessionLocal, init_db
from app.models import (Attachment, AuditLog, BoardColumn, ChecklistItem, Comment, Grant, Label, Lane, Membership,
                        Notification, Project, Task, TaskLabel, TaskLink, User, Workspace, now)
from app.projects import DEFAULT_COLUMNS

random.seed(7)
NOW = now()
TODAY = NOW.date()

PEOPLE = """Marina Duarte,Rafael Siqueira,Camila Nogueira,Diego Fontes,Larissa Prado,Thiago Amaral,Beatriz Lemos,
Gustavo Ferraz,Juliana Reis,Pedro Valadares,Aline Coutinho,Bruno Sampaio,Fernanda Queiroz,Lucas Andrade,
Patrícia Moura,Renato Salles,Sofia Bittencourt,André Vilela,Carolina Peixoto,Felipe Arantes,Isabela Rocha,
Marcelo Tavares,Natália Guerra,Otávio Brandão,Priscila Antunes,Rodrigo Teles,Vanessa Caldas,Vinícius Paiva""".replace("\n", "").split(",")

# Etiquetas usadas em todos os projetos
LABELS = [("Urgente", "#c0392b"), ("Cliente", "#0b6bcb"), ("Melhoria", "#2e7d32"), ("Interno", "#6b3fa0")]

# nome, descrição, ícone, cor, quantas pessoas, projetos {nome: (raias, tarefas)}
AREAS = [
    ("Marketing", "Campanhas, redes sociais e eventos", "campaign", "#ad1457", 9, {
        "Campanha de verão": (["Redes sociais", "Mídia paga"], [
            "Definir o público da campanha", "Criar o conceito visual", "Escrever os textos dos anúncios",
            "Gravar vídeo de 30 segundos", "Montar calendário de postagens", "Configurar anúncios pagos",
            "Revisar orçamento com o financeiro", "Publicar a página da campanha", "Acompanhar os primeiros resultados",
            "Fechar parceria com influenciadores", "Aprovar as peças impressas", "Preparar relatório final"]),
        "Evento anual": ([], [
            "Reservar o local", "Contratar o buffet", "Convidar os palestrantes", "Abrir as inscrições",
            "Criar os crachás", "Organizar a recepção", "Enviar lembrete aos inscritos", "Coletar avaliações"])}),
    ("Desenvolvimento", "Site, aplicativo e integrações", "code", "#0b6bcb", 11, {
        "Aplicativo": (["Android", "iPhone"], [
            "Tela de entrada com biometria", "App fecha ao anexar foto", "Notificação chega duas vezes",
            "Modo escuro no perfil", "Atualizar bibliotecas", "Busca não acha nomes com acento",
            "Publicar versão 2.4 na loja", "Medir tempo de abertura", "Salvar rascunho sem internet",
            "Botão voltar fecha o app", "Exportar comprovante em PDF", "Testar em telas pequenas"]),
        "Site institucional": ([], [
            "Redesenhar a página inicial", "Formulário de contato não envia", "Melhorar a velocidade no celular",
            "Página de perguntas frequentes", "Renovar o certificado", "Mapa do site para os buscadores",
            "Revisar a política de privacidade", "Trocar as fotos da equipe"])}),
    ("Atendimento", "Chamados e experiência do cliente", "support_agent", "#0f7b6c", 8, {
        "Melhorias do suporte": (["Telefone", "Chat"], [
            "Reduzir o tempo de espera", "Criar respostas prontas", "Treinar a equipe nova",
            "Pesquisa de satisfação", "Revisar o roteiro de ligação", "Fila prioritária para casos graves",
            "Guia de dúvidas sobre cobrança", "Relatório semanal de chamados", "Cliente sem retorno há 5 dias",
            "Ajustar o horário de plantão"])}),
    ("Operações", "Compras, instalações e processos", "build", "#b45309", 7, {
        "Mudança de escritório": ([], [
            "Levantar o que vai ser levado", "Pedir três orçamentos de mudança", "Instalar a rede no novo andar",
            "Comprar cadeiras", "Avisar os fornecedores", "Atualizar o endereço nos contratos",
            "Vistoria do imóvel", "Plano do primeiro dia"]),
        "Compras do trimestre": ([], [
            "Renovar licenças", "Cotar notebooks", "Repor material de limpeza", "Revisar contrato da internet",
            "Conferir notas pendentes", "Inventário dos equipamentos"])}),
    # Muitos projetos numa area so, para ver como a tela se comporta
    ("Dados e BI", "Painéis, cargas e pedidos de dados", "monitoring", "#6b3fa0", 6, {name: ([], titles.split(";")) for name, titles in {
        "Painel de vendas": "Levantar indicadores com o comercial;Modelar a tabela de vendas;Meta por região;Total não bate com o relatório;Filtro de período;Publicar para a equipe;Revisar visual no celular",
        "Painel financeiro": "Fluxo de caixa mensal;Comparar previsto e realizado;Detalhe por centro de custo;Atualização falha na segunda;Permissão por diretoria;Exportar para planilha;Documentar as medidas",
        "Painel de atendimento": "Tempo médio de resposta;Chamados por canal;Meta de satisfação;Gráfico não atualiza;Página de detalhe;Treinar a supervisão",
        "Painel de operações": "Prazo de entrega;Estoque parado;Alerta de atraso;Cadastro duplicado;Mapa por cidade;Validar com o gerente",
        "Painel de pessoas": "Quadro de funcionários;Rotatividade;Férias a vencer;Ocultar dados pessoais;Horas extras;Revisar acessos",
        "Cargas de dados": "Carga diária das vendas;Aviso quando a carga falhar;Limpar tabelas antigas;Reduzir o tempo da carga;Nova fonte do sistema de chamados;Documentar o fluxo",
        "Pedidos avulsos": "Lista de clientes inativos;Relatório para a diretoria;Conferir número da apresentação;Planilha de comissões;Base para pesquisa;Comparativo com o ano passado",
    }.items()}),
]

# Um projeto so, com uma raia por frente: as mesmas pessoas trabalham em todas
FRONTS = {
    "BI": ["Criar o painel de Vendas", "Painel Financeiro não atualiza", "Meta por região no painel de Vendas",
           "Página de detalhe do Atendimento", "Revisar acessos do painel de Pessoas", "Mapa por cidade em Operações"],
    "Engenharia de dados": ["Carga diária das vendas", "Preparar a base para o modelo", "Aviso quando a carga falhar",
                            "Nova fonte do sistema de chamados", "Reduzir o tempo da carga", "Limpar tabelas antigas"],
    "Analytics": ["Entender a queda nas vendas", "Comparativo com o ano passado", "Lista de clientes inativos",
                  "Conferir número da apresentação", "Análise de cancelamentos", "Base para a pesquisa"],
    "IA": ["Definir o que o modelo vai prever", "Testar o primeiro modelo", "Assistente para dúvidas internas",
           "Classificar chamados automaticamente", "Medir a qualidade das respostas", "Documentar os riscos"],
}
PANELS = [("Vendas", "#0b6bcb"), ("Financeiro", "#2e7d32"), ("Atendimento", "#0f7b6c"), ("Operações", "#b45309"),
          ("Pessoas", "#ad1457"), ("Urgente", "#c0392b")]
AREAS.append(("Dados", "Um projeto só, com uma raia por frente", "database", "#0f7b6c", 6, {
    # raias, tarefas, etiquetas próprias e dependências extras (quem espera, quem vem antes)
    "Dados": (list(FRONTS), [title for row in zip(*FRONTS.values()) for title in row], PANELS, [(0, 1)])}))

SUBTASKS = ["Levantar informações", "Fazer a primeira versão", "Revisar com a equipe", "Ajustar o que voltar", "Aprovar e publicar"]
CHECKS = ["Alinhar o objetivo", "Separar os materiais", "Pedir aprovação", "Testar antes de entregar", "Avisar quem pediu"]
COMMENTS = ["@{} consegue olhar isso hoje?", "Fiz a primeira parte, falta revisar.", "Ficou **ótimo**, pode seguir.",
            "Travou esperando resposta do fornecedor.", "@{} o que você acha dessa opção?",
            "Combinamos na reunião:\n- entregar em partes\n- revisar na sexta", "Referência aqui: https://example.com/guia",
            "Vou precisar de mais *dois dias*.", "Resolvido, pode testar.", "Subi o arquivo com os detalhes."]
REQUESTERS = ["Diretoria", "Equipe comercial", "Cliente Mercado Azul", "Recursos humanos", None, None, None]

events: list[AuditLog] = []


def moment(days_ago: float) -> datetime:
    """Um horário de trabalho no passado, nunca no futuro."""
    day = (NOW - timedelta(days=int(days_ago))).date()
    return min(datetime.combine(day, time(random.randint(11, 20), random.randint(0, 59))), NOW - timedelta(minutes=5))


def later(start: datetime) -> datetime:
    return start + (NOW - timedelta(minutes=1) - start) * random.random()


def log(at, actor, action, target, area, task=None, detail=None):
    events.append(AuditLog(at=at, actor_id=actor.id, actor_email=actor.email, action=action, target=target,
                           workspace_id=area.id, task_id=task.id if task else None, detail=detail))


def make_people(db, password_hash):
    people = []
    for name in PEOPLE:
        first, last = name.lower().split(" ", 1)
        plain = f"{first}.{last}".translate(str.maketrans("áàâãéêíóôõúç", "aaaaeeiooouc"))
        person = User(email=f"{plain}@example.com", name=name, password_hash=password_hash, created_at=moment(120))
        db.add(person)
        people.append(person)
    # Uma pessoa que saiu da empresa
    people[-1].active = False
    db.flush()
    return people


def make_task(db, area, project, column, lane, title, position, team, owner, parent=None):
    created = moment(random.randint(3, 45))
    creator = random.choice(team)
    task = Task(project_id=project.id, column_id=column.id, lane_id=lane.id if lane else None, title=title, position=position,
                assignee_id=owner.id if owner else None, parent_id=parent.id if parent else None, created_at=created,
                priority=random.choice(["Alta", "Média", "Média", "Baixa"]))
    db.add(task)
    db.flush()
    where = f"como subtarefa de TH-{parent.id}" if parent else f'em "{column.name}"'
    log(created, creator, "tarefa_criada", f"TH-{task.id}", area, task, f"criou a tarefa {where}")
    if owner:
        log(later(created), creator, "tarefa_alterada", f"TH-{task.id}", area, task, f"definiu {owner.name} como responsável")
    return task, created, creator


def fill_task(db, area, task, created, creator, team, column_index, columns):
    """Datas, descrição, checklist, conversa e anexo."""
    if column_index == len(columns) - 1:
        task.done = True
        task.due = TODAY - timedelta(days=random.randint(1, 14))
    elif random.random() < 0.8:
        task.due = TODAY + timedelta(days=random.choice([-6, -2, -1, 0, 1, 2, 4, 7, 9, 14, 21, 30]))
    if task.due and random.random() < 0.7:
        task.start = task.due - timedelta(days=random.randint(3, 18))
    if column_index:
        log(later(created), random.choice(team), "tarefa_alterada", f"TH-{task.id}", area, task,
            f'moveu de "{columns[0].name}" para "{columns[column_index].name}"')
    task.requester = random.choice(REQUESTERS)
    if random.random() < 0.6:
        task.description = (f"Objetivo: **{task.title.lower()}**.\n\n- levantar o que já existe\n- combinar o prazo com quem pediu\n"
                            "- registrar o resultado aqui")
        log(later(created), creator, "tarefa_alterada", f"TH-{task.id}", area, task, 'mudou a descrição. Antes: ""')
    if random.random() < 0.45:
        for i, text in enumerate(random.sample(CHECKS, random.randint(2, 5))):
            done = task.done or i < random.randint(0, 3)
            db.add(ChecklistItem(task_id=task.id, text=text, done=done))
            log(later(created), creator, "tarefa_alterada", f"TH-{task.id}", area, task, f'adicionou o item "{text}" ao checklist')
    for at in sorted(later(created) for _ in range(random.choice([0, 0, 1, 2, 3, 5]))):
        author, other = random.sample(team, 2)
        body = random.choice(COMMENTS).format(other.name)
        db.add(Comment(task_id=task.id, author_id=author.id, body=body, created_at=at))
        log(at, author, "comentario", f"TH-{task.id}", area, task, "comentou")
    if random.random() < 0.12:
        content = f"Anotações da tarefa {task.title}.\nArquivo de exemplo, sem dado real.\n".encode()
        stored = uuid.uuid4().hex
        (DATA_DIR / "attachments").mkdir(exist_ok=True)
        (DATA_DIR / "attachments" / stored).write_bytes(content)
        db.add(Attachment(task_id=task.id, name="anotacoes.txt", size=len(content), stored_as=stored, created_at=later(created)))
        log(later(created), creator, "tarefa_alterada", f"TH-{task.id}", area, task, "anexou anotacoes.txt")


def seed(db, areas) -> str | None:
    admins = list(db.scalars(select(User).where(User.is_admin, User.active)))
    password = None
    people = list(db.scalars(select(User).where(User.name.in_(PEOPLE), User.email.like("%@example.com")).order_by(User.id)))
    if not people:
        password = secrets.token_urlsafe(12)
        people = make_people(db, security.hash_password(password))
    active = [p for p in people if p.active]
    offset = 0
    for name, description, symbol, color, size, projects in areas:
        # Algumas pessoas participam de mais de uma área
        team = [active[(offset + i) % len(active)] for i in range(size)]
        offset += size - 2
        lead = team[0]
        area = Workspace(name=name, description=description, symbol=symbol, color=color, created_at=moment(90))
        db.add(area)
        db.flush()
        log(area.created_at, lead, "area_criada", name, area)
        for person in team + admins:
            db.add(Membership(workspace_id=area.id, user_id=person.id))
            log(moment(random.randint(60, 89)), lead, "pessoa_incluida_na_area", person.email, area)
        db.add_all(Grant(subject_type="user", subject_id=lead.id, workspace_id=area.id, key=key)
                   for key in ("area.configurar", "area.participantes", "auditoria.reverter"))
        for project_name, (lane_names, titles, *extra) in projects.items():
            make_project(db, area, project_name, lane_names, titles, team, lead, admins, *extra)
    return password


def make_project(db, area, name, lane_names, titles, team, lead, admins, own_labels=None, links=()):
    project = Project(workspace_id=area.id, name=name, created_at=moment(random.randint(50, 58)))
    db.add(project)
    db.flush()
    log(project.created_at, lead, "projeto_criado", name, area)
    columns = [BoardColumn(project_id=project.id, name=c, position=i) for i, c in enumerate(DEFAULT_COLUMNS)]
    lanes = [Lane(project_id=project.id, name=n, position=i) for i, n in enumerate(lane_names)]
    labels = [Label(project_id=project.id, name=n, color=c) for n, c in own_labels or LABELS]
    db.add_all(columns + lanes + labels)
    db.flush()
    position = db.scalar(select(Task.position).order_by(Task.position.desc()).limit(1)) or 0
    tasks = []
    for number, title in enumerate(titles):
        index = random.choices(range(4), weights=[35, 30, 15, 20])[0]
        lane = lanes[number % len(lanes)] if lanes else None
        owner = random.choice(team) if random.random() < 0.85 else None
        # Quem administra ganha algumas tarefas, para o sino e os filtros terem o que mostrar
        if admins and number in (1, 4):
            owner, index = admins[0], 1
        position += 1
        task, created, creator = make_task(db, area, project, columns[index], lane, title, position, team, owner)
        fill_task(db, area, task, created, creator, team, index, columns)
        if admins and number == 1:
            task.due, task.start = TODAY + timedelta(days=1), TODAY - timedelta(days=4)
        if admins and number == 4:
            task.due, task.start = TODAY - timedelta(days=2), TODAY - timedelta(days=9)
        task.kind = "Bug" if any(w in title for w in ("não", "fecha", "duas vezes")) else "História" if number % 5 == 0 else "Tarefa"
        # Com etiquetas próprias, a etiqueta é a que aparece no título
        chosen = ([x for x in labels if x.name in title] if own_labels
                  else random.sample(labels, random.choice([0, 0, 1, 1, 2])))
        for label in chosen:
            db.add(TaskLabel(task_id=task.id, label_id=label.id))
        tasks.append(task)

    # Subtarefas em três tarefas de cada projeto
    for parent in random.sample(tasks, 3):
        for title in random.sample(SUBTASKS, random.randint(2, 4)):
            index = 3 if parent.done else random.randrange(4)
            position += 1
            lane = next((x for x in lanes if x.id == parent.lane_id), None)
            child, created, creator = make_task(db, area, project, columns[index], lane, title, position, team,
                                                random.choice(team), parent)
            child.done = index == 3
            log(created, creator, "tarefa_alterada", f"TH-{parent.id}", area, parent,
                f'adicionou a subtarefa TH-{child.id} "{title}"')

    # Uma tarefa depende da anterior
    for i, j in [(2, 0), (5, 3), *links]:
        task, other = tasks[i], tasks[j]
        db.add(TaskLink(task_id=task.id, other_id=other.id))
        log(later(task.created_at), lead, "tarefa_alterada", f"TH-{task.id}", area, task,
            f'adicionou a dependência de TH-{other.id} "{other.title}"')

    for admin in admins[:1]:
        task = tasks[1]
        author = random.choice(team)
        body = f"@{admin.name} pode conferir antes de publicar?"
        db.add(Comment(task_id=task.id, author_id=author.id, body=body, created_at=moment(0)))
        log(moment(0), author, "comentario", f"TH-{task.id}", area, task, "comentou")
        db.add(Notification(user_id=admin.id, task_id=task.id, created_at=moment(0),
                            text=f'{author.name} mencionou você em TH-{task.id} "{task.title}"'[:300]))


def main():
    init_db()
    with SessionLocal() as db:
        existing = set(db.scalars(select(Workspace.name)))
        areas = [a for a in AREAS if a[0] not in existing]
        if not areas:
            sys.exit("As áreas da demonstração já existem. Nada foi mudado.")
        source = DATA_DIR / "taskhoster.db"
        backup = DATA_DIR / f"antes-da-demo-{NOW:%Y%m%d-%H%M%S}.db"
        shutil.copy2(source, backup)
        password = seed(db, areas)
        # O histórico é lido na ordem de gravação, então entra do mais antigo ao mais novo
        db.add_all(sorted(events, key=lambda e: e.at))
        db.commit()
    if password:
        (DATA_DIR / "demo-senha.txt").write_text(f"Senha de todas as contas @example.com: {password}\n", encoding="utf-8")
    print(f"{len(areas)} áreas novas, {len(events)} registros no histórico. Cópia anterior: {backup.name}")


if __name__ == "__main__":
    main()
