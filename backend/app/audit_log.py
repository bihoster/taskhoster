"""Consulta da auditoria, no mesmo formato do BIHoster para as telas serem iguais.

Cada pessoa ve os registros das suas areas; o administrador ve todos, mas sem o conteudo das areas de que nao participa.
A redacao acontece antes da busca e dos graficos, para o texto escondido nao aparecer por nenhum caminho.

ponytail: os registros filtrados sao lidos inteiros e contados em Python. Com centenas de milhares de linhas, levar a
contagem e a paginacao para o SQL.
"""

import json
from datetime import date, datetime, time, timedelta, timezone
from types import SimpleNamespace
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import ValidationError
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import access, audit_query, revert, security
from app.audit_dashboard import GRID_COLUMNS, DashboardLayout, DashboardWidget, default_widgets
from app.appearance import zone_of
from app.db import get_db
from app.membership import areas_of, open_projects
from app.models import AuditDashboard, AuditLog, Membership, Project, Task, User, Workspace, now

router = APIRouter(prefix="/api/audit")

# codigo: (nome da acao, tipo de recurso)
ACTIONS = {
    "admin_criado": ("Criou o administrador", "user"), "entrou": ("Entrou", "session"), "saiu": ("Saiu", "session"),
    "entrada_recusada": ("Entrada recusada", "session"), "pessoa_criada": ("Criou usuário", "user"),
    "pessoa_desativada": ("Desativou usuário", "user"), "pessoa_reativada": ("Reativou usuário", "user"),
    "nome_alterado": ("Alterou o nome", "user"), "foto_alterada": ("Alterou a foto", "user"), "senha_alterada": ("Trocou a senha", "user"),
    "area_criada": ("Criou área", "area"), "area_alterada": ("Alterou a área", "area"),
    "area_arquivada": ("Arquivou a área", "area"), "area_restaurada": ("Restaurou a área", "area"), "pessoa_incluida_na_area": ("Incluiu na área", "area"),
    "pessoa_removida_da_area": ("Removeu da área", "area"), "projeto_criado": ("Criou projeto", "project"),
    "projeto_renomeado": ("Renomeou projeto", "project"), "projeto_descrito": ("Descreveu projeto", "project"), "projeto_arquivado": ("Arquivou projeto", "project"),
    "projeto_restaurado": ("Restaurou projeto", "project"), "projeto_excluido": ("Apagou projeto", "project"), "quadro_visibilidade": ("Mudou o acesso do quadro", "project"),
    "quadro_incluiu_se": ("Entrou num quadro restrito", "project"),
    "quadro_convertido": ("Converteu o quadro em projetos", "project"),
    "tempo_corrigido": ("Corrigiu o tempo", "task"), "coluna_contagem": ("Mudou a contagem de tempo", "column"),
    "quadro_assumido": ("Assumiu projeto", "project"), "quadro_liberado": ("Liberou projeto", "project"),
    "quadro_responsavel_incluido": ("Incluiu responsável", "project"), "quadro_situacao": ("Mudou a situação", "project"),
    "quadro_movido": ("Mudou o quadro de pasta", "project"), "pasta_criada": ("Criou pasta", "folder"),
    "pasta_renomeada": ("Renomeou pasta", "folder"), "pasta_excluida": ("Apagou pasta", "folder"),
    "pasta_visibilidade": ("Mudou o acesso da pasta", "folder"), "pasta_incluiu_se": ("Entrou numa pasta restrita", "folder"),
    "filtro_salvo": ("Salvou filtro de relatório", "filter"), "filtro_excluido": ("Excluiu filtro de relatório", "filter"),
    "relatorio_exportado": ("Exportou relat\u00f3rio", "report"),
    "automacao_salva": ("Salvou automa\u00e7\u00e3o", "automation"), "automacao_excluida": ("Excluiu automa\u00e7\u00e3o", "automation"),
    "sprint_criado": ("Criou sprint", "sprint"), "sprint_alterado": ("Alterou sprint", "sprint"),
    "sprint_excluido": ("Excluiu sprint", "sprint"), "sprint_encerrado": ("Encerrou sprint", "sprint"),
    "coluna_criada": ("Criou coluna", "column"), "raia_criada": ("Criou raia", "lane"),
    "coluna_renomeada": ("Renomeou coluna", "column"), "coluna_movida": ("Moveu coluna", "column"), "coluna_excluida": ("Excluiu coluna", "column"),
    "raia_renomeada": ("Renomeou raia", "lane"), "raia_excluida": ("Excluiu raia", "lane"),
    "etiqueta_criada": ("Criou etiqueta", "label"), "etiqueta_alterada": ("Alterou etiqueta", "label"),
    "etiqueta_excluida": ("Excluiu etiqueta", "label"),
    "tarefa_criada": ("Criou tarefa", "task"),
    "tarefa_alterada": ("Alterou tarefa", "task"), "comentario": ("Comentou", "comment"),
    "anexo_enviado": ("Enviou anexo", "attachment"), "painel_alterado": ("Alterou o painel", "user"),
    "configuracao_alterada": ("Alterou a configuração", "settings"), "conta_criada": ("Criou a própria conta", "user"), "email_teste": ("Enviou e-mail de teste", "settings"),
    "senha_pedida": ("Pediu redefinição de senha", "user"), "senha_redefinida": ("Redefiniu a senha", "user"),
    "permissoes_alteradas": ("Alterou permissões", "permission"), "grupo_criado": ("Criou grupo", "group"),
    "grupo_excluido": ("Excluiu grupo", "group"), "grupo_membro_incluido": ("Incluiu no grupo", "group"),
    "grupo_membro_removido": ("Removeu do grupo", "group"),
    "grupo_incluido_na_area": ("Deu ao grupo acesso à área", "group"), "grupo_removido_da_area": ("Tirou o grupo da área", "group"),
}
ENTITIES = {"user": "Usuário", "session": "Acesso", "area": "Área", "project": "Projeto", "column": "Coluna", "lane": "Raia", "label": "Etiqueta",
            "task": "Tarefa", "comment": "Comentário", "attachment": "Anexo", "group": "Grupo", "settings": "Configuração",
            "permission": "Permissão", "folder": "Pasta", "filter": "Filtro", "sprint": "Sprint", "automation": "Automa\u00e7\u00e3o", "report": "Relat\u00f3rio"}
# Acoes em que o alvo ou o texto revelam o que ha dentro da area
CONTENT = {"quadro_convertido", "tempo_corrigido", "coluna_contagem", "quadro_assumido", "quadro_liberado", "quadro_responsavel_incluido", "quadro_situacao", "quadro_movido", "pasta_criada", "pasta_renomeada", "pasta_excluida", "pasta_visibilidade", "pasta_incluiu_se", "quadro_visibilidade", "quadro_incluiu_se", "sprint_encerrado", "sprint_criado", "sprint_alterado", "sprint_excluido", "automacao_salva", "automacao_excluida", "projeto_criado", "projeto_renomeado", "projeto_descrito", "projeto_arquivado", "projeto_restaurado", "projeto_excluido", "coluna_criada", "raia_criada", "coluna_renomeada", "coluna_movida", "coluna_excluida", "raia_renomeada",
           "raia_excluida", "tarefa_criada", "etiqueta_criada", "etiqueta_alterada", "etiqueta_excluida", "tarefa_alterada", "comentario", "anexo_enviado"}


class Filters:
    def __init__(self, action: list[str] | None = Query(None), user_id: list[int] | None = Query(None),
                 workspace_id: list[int] | None = Query(None), report_id: list[int] | None = Query(None),
                 entity: list[str] | None = Query(None), date_from: date | None = None, date_to: date | None = None):
        self.action, self.user_id, self.workspace_id = action, user_id, workspace_id
        self.report_id, self.entity, self.date_from, self.date_to = report_id, entity, date_from, date_to


def _utc(day: date, zone: ZoneInfo) -> datetime:
    return datetime.combine(day, time(), zone).astimezone(timezone.utc).replace(tzinfo=None)


def _my_areas(db: Session, user: User) -> set[int]:
    return set(db.scalars(areas_of(user.id)))


def _audit_areas(db: Session, user: User) -> set[int]:
    return {wid for wid in _my_areas(db, user) if access.can(db, user, "auditoria.ver", wid)}


def _sees_all(db: Session, user: User) -> bool:
    return access.can(db, user, "auditoria.ver-tudo")


def _of_closed_board(log: AuditLog, closed: dict, board_of_task: dict) -> bool:
    """Se o registro fala de um quadro restrito que quem consulta nao ve."""
    if log.project_id in closed or log.task_id in board_of_task:
        return True
    # Registros anteriores ao quadro restrito nao guardavam o quadro: vale o nome que ficou no alvo
    if log.project_id is None and log.task_id is None and log.action in CONTENT:
        return any(log.workspace_id == p.workspace_id and (log.target == p.name or log.target.startswith(f"{p.name}: "))
                   for p in closed.values())
    return False


def _rows(db: Session, viewer: User, f: Filters) -> list[SimpleNamespace]:
    areas = _my_areas(db, viewer)
    zone = zone_of(db)[1]
    query = select(AuditLog, User.name, Workspace.name).outerjoin(User, User.id == AuditLog.actor_id) \
        .outerjoin(Workspace, Workspace.id == AuditLog.workspace_id)
    if not _sees_all(db, viewer):
        query = query.where(AuditLog.workspace_id.in_(_audit_areas(db, viewer)))
    if f.action:
        query = query.where(AuditLog.action.in_(f.action))
    if f.user_id:
        query = query.where(AuditLog.actor_id.in_(f.user_id))
    if f.workspace_id:
        query = query.where(AuditLog.workspace_id.in_(f.workspace_id))
    if f.report_id:
        # Filtrar por tarefa so vale dentro das areas da pessoa
        query = query.where(AuditLog.task_id.in_(f.report_id), AuditLog.workspace_id.in_(areas))
    if f.date_from:
        query = query.where(AuditLog.at >= _utc(f.date_from, zone))
    if f.date_to:
        query = query.where(AuditLog.at < _utc(f.date_to + timedelta(days=1), zone))
    closed_boards = {p.id: p for p in db.scalars(select(Project).where(Project.id.not_in(open_projects(viewer.id, with_deleted=True))))}
    board_of_task = dict(db.execute(select(Task.id, Task.project_id).where(Task.project_id.in_(closed_boards))).all())
    rows = []
    for log, name, area in db.execute(query.order_by(AuditLog.id.desc())):
        label, kind = ACTIONS.get(log.action, (log.action, "user"))
        if f.entity and kind not in f.entity:
            continue
        closed = _of_closed_board(log, closed_boards, board_of_task)
        # Filtrar por tarefa nao pode confirmar o que ha num quadro que a pessoa nao ve
        if closed and f.report_id:
            continue
        hidden = closed or (log.action in CONTENT and log.workspace_id not in areas)
        detail = ("(conteúdo restrito ao quadro)" if closed else "(conteúdo restrito à área)") if hidden else \
            f"{log.target}: {log.detail}" if log.detail else log.target or None
        at = log.at.replace(tzinfo=timezone.utc)
        rows.append(SimpleNamespace(
            id=log.id, user_id=log.actor_id, user_name=name, user_email=log.actor_email,
            workspace_id=log.workspace_id, workspace_name=area, action=log.action, action_label=label, entity=kind,
            entity_label=ENTITIES[kind], entity_id=None, details=detail, created_at=at, local=at.astimezone(zone),
            entity_task=None if hidden else log.task_id, log=log))
    return rows


@router.get("/search")
def search(q: str | None = Query(None, max_length=200), page: int = Query(1, ge=1),
           page_size: int = Query(25, ge=1, le=100), f: Filters = Depends(),
           user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    rows = _rows(db, user, f)
    if q and q.strip():
        term = q.strip().lower()
        rows = [r for r in rows if term in " ".join(filter(None, (
            r.user_name, r.user_email, r.action_label, r.entity_label, r.workspace_name, r.details))).lower()]
    keys = ("id", "user_id", "user_name", "user_email", "workspace_id", "workspace_name", "action", "action_label",
            "entity", "entity_label", "entity_id", "details", "created_at")
    start = (page - 1) * page_size
    reverted = {row.reverts_id: (row.at, name) for row, name in db.execute(
        select(AuditLog, User.name).outerjoin(User, User.id == AuditLog.actor_id).where(AuditLog.reverts_id.is_not(None)))}
    items = []
    for r in rows[start:start + page_size]:
        at, by = reverted.get(r.id, (None, None))
        can_revert = bool(r.log.undo) and at is None and revert.allowed(db, user, r.log)
        items.append({k: getattr(r, k) for k in keys} | {
            "revertible": can_revert,
            "revert_summary": revert.summary(json.loads(r.log.undo)) if can_revert else None,
            "reverted_at": at.replace(tzinfo=timezone.utc) if at else None, "reverted_by_name": by})
    return {"items": items, "total": len(rows), "page": page, "page_size": page_size}


@router.post("/{log_id}/revert")
def revert_action(log_id: int, user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    return {"status": "reverted", "summary": revert.revert(db, user, log_id)}


@router.get("/options")
def options(user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    rows = _rows(db, user, Filters(None, None, None, None, None, None, None))
    areas = select(Workspace).order_by(Workspace.name)
    if not _sees_all(db, user):
        areas = areas.where(Workspace.id.in_(_audit_areas(db, user)))
    details = access.can(db, user, "usuarios.gerenciar")
    ids = {r.user_id for r in rows if r.user_id is not None}
    logins = dict(db.execute(select(AuditLog.actor_id, func.max(AuditLog.at))
                             .where(AuditLog.action == "entrou").group_by(AuditLog.actor_id)).all())
    member_of: dict[int, list[str]] = {}
    for person_id, name in db.execute(select(Membership.user_id, Workspace.name)
                                      .join(Workspace, Workspace.id == Membership.workspace_id).order_by(Workspace.name)):
        member_of.setdefault(person_id, []).append(name)
    utc = lambda value: value.replace(tzinfo=timezone.utc) if value else None
    people = [{"id": p.id, "name": p.name, "email": p.email, "is_platform_admin": p.is_admin,
               # Os detalhes da conta sao so para o administrador
               "groups": member_of.get(p.id, []) if details else [],
               "created_at": utc(p.created_at) if details else None,
               "last_login_at": utc(logins.get(p.id)) if details else None,
               "login_provider": "password", "picture_url": None}
              for p in db.scalars(select(User).where(User.id.in_(ids)).order_by(User.name))]
    tasks = {r.entity_task: r.workspace_name for r in rows if r.entity_task is not None}
    return {"actions": sorted(({"action": a, "label": ACTIONS.get(a, (a, ""))[0]} for a in {r.action for r in rows}),
                              key=lambda o: o["label"]),
            "entities": sorted(({"entity": e, "label": ENTITIES[e]} for e in {r.entity for r in rows}),
                               key=lambda o: o["label"]),
            "users": people,
            "collections": [{"id": a.id, "name": a.name} for a in db.scalars(areas)],
            "reports": [{"id": t, "name": f"TH-{t}", "collection": area} for t, area in sorted(tasks.items())]}


@router.get("/summary")
def summary(f: Filters = Depends(), user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    rows, today = _rows(db, user, f), datetime.now(zone_of(db)[1])

    def top(by: str, limit: int) -> list[dict]:
        return audit_query.group(rows, "events", by, limit, f.date_from, f.date_to, today)

    count = lambda metric: audit_query.measure(audit_query.of_metric(rows, metric), metric)
    email = {str(r.user_id): r.user_email for r in rows}
    area_of = {str(r.entity_task): r.workspace_name for r in rows if r.entity_task is not None}
    return {
        "totals": {"events": len(rows), "active_users": count("people"), "logins_ok": count("logins"),
                   "logins_blocked": count("logins_blocked"), "tasks_created": count("tasks_created"),
                   "accounts_locked": 0},
        "by_day": [{"date": r["key"], "count": r["value"]} for r in top("day", 0)],
        "by_hour": [r["value"] for r in top("hour", 0)],
        "by_action": [{"action": r["key"], "label": r["label"], "count": r["value"]} for r in top("action", 8)],
        "top_users": [{"user_id": int(r["key"]), "name": r["label"], "email": email.get(r["key"]), "count": r["value"]}
                      for r in top("user", 5)],
        "top_collections": [{"workspace_id": int(r["key"]), "name": r["label"], "visits": r["value"]}
                            for r in top("collection", 5)],
        "top_reports": [{"report_id": r["key"], "name": r["label"], "collection": area_of.get(r["key"]),
                         "visits": r["value"]} for r in top("report", 5)],
        "login_methods": {"password": count("logins"), "google": 0},
        "timezone": zone_of(db)[0],
    }


@router.get("/query")
def query(metric: audit_query.Metric, group_by: audit_query.GroupBy, limit: int = Query(8, ge=1, le=50),
          f: Filters = Depends(), user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    rows = audit_query.of_metric(_rows(db, user, f), metric)
    total = audit_query.measure(rows, metric)
    label = audit_query.METRIC_LABELS[metric]
    grouped = [{"key": "total", "label": label, "value": total}] if group_by == "none" else \
        audit_query.group(rows, metric, group_by, limit, f.date_from, f.date_to, datetime.now(zone_of(db)[1]))
    return {"metric": metric, "metric_label": label, "group_by": group_by, "rows": grouped, "total": total,
            "timezone": zone_of(db)[0]}


def _dashboard(db: Session) -> dict:
    saved = db.get(AuditDashboard, 1)
    widgets = json.loads(saved.widgets) if saved else default_widgets()
    return {"widgets": [DashboardWidget(**w).model_dump() for w in widgets], "columns": GRID_COLUMNS,
            "is_default": saved is None, "updated_by": saved.updated_by if saved else None,
            "updated_at": saved.updated_at.replace(tzinfo=timezone.utc) if saved else None}


@router.get("/dashboard")
def get_dashboard(_: User = Depends(security.current_user), db: Session = Depends(get_db)):
    return _dashboard(db)


@router.put("/dashboard")
def save_dashboard(body: dict, admin: User = Depends(security.current_user), db: Session = Depends(get_db)):
    access.require(db, admin, "auditoria.painel")
    try:
        layout = DashboardLayout(**body)
    except (ValidationError, TypeError):
        raise HTTPException(422, "Painel inválido")
    saved = db.get(AuditDashboard, 1) or AuditDashboard(id=1)
    saved.widgets = json.dumps([w.model_dump() for w in layout.widgets])
    saved.updated_by, saved.updated_at = admin.name, now()
    db.add(saved)
    security.audit(db, admin, "painel_alterado")
    db.commit()
    return _dashboard(db)


@router.delete("/dashboard")
def reset_dashboard(admin: User = Depends(security.current_user), db: Session = Depends(get_db)):
    access.require(db, admin, "auditoria.painel")
    saved = db.get(AuditDashboard, 1)
    if saved:
        db.delete(saved)
        security.audit(db, admin, "painel_alterado")
        db.commit()
    return _dashboard(db)
