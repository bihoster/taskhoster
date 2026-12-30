"""Entregas, atrasos e carga, com filtro por periodo, area, projeto e pessoas.

So entram as areas de que a pessoa participa. Sem a permissao de ver a equipe numa area, so entram
as tarefas da propria pessoa naquela area.

O periodo vale para o que foi criado e entregue. Abertas e atrasadas sao a situacao de agora."""

import json
from datetime import date, datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import access, security, sprints, xlsx
from app.appearance import zone_of
from app.db import get_db
from app.membership import areas_of, open_projects, people_of
from app.models import BoardColumn, Project, SavedFilter, Sprint, Task, User, Workspace

router = APIRouter(prefix="/api/reports")
NOBODY = "Sem respons\u00e1vel"


def _bucket_start(day: date, size: str) -> date:
    if size == "month":
        return day.replace(day=1)
    return day - timedelta(days=day.weekday()) if size == "week" else day


def _next(day: date, size: str) -> date:
    if size == "month":
        return (day.replace(day=28) + timedelta(days=4)).replace(day=1)
    return day + timedelta(days=7 if size == "week" else 1)


@router.get("")
def report(date_from: date | None = None, date_to: date | None = None,
           workspace_id: list[int] = Query(default=[]), project_id: list[int] = Query(default=[]),
           person_id: list[int] = Query(default=[]),  # 0 e "sem responsavel"
           user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    zone = zone_of(db)[1]
    today = datetime.now(zone).date()

    def local(moment: datetime) -> date:
        return moment.replace(tzinfo=timezone.utc).astimezone(zone).date()

    areas = dict(db.execute(select(Workspace.id, Workspace.name)
                            .where(Workspace.id.in_(areas_of(user.id)), Workspace.archived.is_not(True))).all())
    team = {a for a in areas if access.can(db, user, "relatorios.equipe", a)}
    projects = {p.id: p for p in db.scalars(select(Project).where(Project.workspace_id.in_(areas),
                                                                  Project.id.in_(open_projects(user.id)),
                                                                  Project.archived.is_not(True)).order_by(Project.name))}
    columns = {c.id: c for c in db.scalars(select(BoardColumn).where(BoardColumn.project_id.in_(projects),
                                                                     BoardColumn.removed.is_not(True))
                                           .order_by(BoardColumn.position))}
    # Quem esta na ultima coluna do projeto ja terminou
    last = {c.project_id: c.id for c in columns.values()}
    names = dict(db.execute(select(User.id, User.name)).all())

    visible = [task for task in db.scalars(select(Task).where(Task.project_id.in_(projects)).order_by(Task.id))
               if projects[task.project_id].workspace_id in team or user.id in task.assignee_ids]
    # As opcoes de pessoa nao encolhem quando um filtro e aplicado
    everyone = {person for task in visible for person in task.assignee_ids or [0]}
    for area in team:
        everyone.update(db.scalars(select(User.id).where(people_of(db, area))))
    if not team:
        everyone = {user.id}

    areas_wanted, projects_wanted, people_wanted = set(workspace_id), set(project_id), set(person_id)
    tasks = [t for t in visible
             if (not areas_wanted or projects[t.project_id].workspace_id in areas_wanted)
             and (not projects_wanted or t.project_id in projects_wanted)
             and (not people_wanted or people_wanted.intersection(t.assignee_ids or [0]))]

    def within(day: date) -> bool:
        return (not date_from or day >= date_from) and (not date_to or day <= date_to)

    # Periodo anterior do mesmo tamanho, para comparar
    before = None
    if date_from:
        span = ((date_to or today) - date_from).days + 1
        if 0 < span <= (date_from - date.min).days:
            before = (date_from - timedelta(days=span), date_from - timedelta(days=1))

    summary = dict.fromkeys(("delivered", "on_time", "delivered_late", "created", "open", "late", "soon", "later", "no_due"), 0)
    summary["delivered_before"] = 0 if before else None
    per_person: dict[int, dict] = {}
    per_project: dict[int, dict] = {}
    open_by_column: dict[str, int] = {}
    delivered_days, created_days, rows = [], [], []

    for task in tasks:
        project = projects[task.project_id]
        finished = task.done or task.column_id == last.get(task.project_id)
        if not finished and task.archived:
            continue
        # A tarefa conta uma vez no total e uma vez para cada responsavel
        owners = [per_person.setdefault(i, {"id": i, "name": names.get(i, NOBODY), "open": 0, "late": 0,
                                            "delivered": 0, "on_time": 0, "delivered_late": 0})
                  for i in task.assignee_ids or [0]]
        # O andamento do projeto conta tudo, independente do periodo
        progress = per_project.setdefault(task.project_id, {
            "id": project.id, "name": project.name, "area": areas[project.workspace_id],
            "total": 0, "done": 0, "open": 0, "late": 0, "delivered": 0})
        progress["total"] += 1
        created = local(task.created_at)
        if within(created):
            summary["created"] += 1
            created_days.append(created)

        done_day, status = None, None
        if finished:
            progress["done"] += 1
            done_day = local(task.done_at) if task.done_at else None
            if done_day and before and before[0] <= done_day <= before[1]:
                summary["delivered_before"] += 1
            if done_day and within(done_day):
                status = "done"
                summary["delivered"] += 1
                for person in owners:
                    person["delivered"] += 1
                progress["delivered"] += 1
                delivered_days.append(done_day)
                if task.due:
                    on_time = done_day <= task.due
                    status = "done" if on_time else "done_late"
                    summary["on_time" if on_time else "delivered_late"] += 1
                    for person in owners:
                        person["on_time" if on_time else "delivered_late"] += 1
        else:
            when = "no_due" if not task.due else "late" if task.due < today else "soon" if task.due <= today + timedelta(days=7) else "later"
            status = when
            summary["open"] += 1
            summary[when] += 1
            for person in owners:
                person["open"] += 1
            progress["open"] += 1
            if when == "late":
                for person in owners:
                    person["late"] += 1
                progress["late"] += 1
            if task.column_id in columns:
                name = columns[task.column_id].name
                open_by_column[name] = open_by_column.get(name, 0) + 1
        if status:
            rows.append({"task_id": task.id, "title": task.title, "priority": task.priority, "status": status,
                         "workspace_id": project.workspace_id, "project_id": project.id,
                         "area": areas[project.workspace_id], "project": project.name,
                         "column": columns[task.column_id].name if task.column_id in columns else "",
                         "assignee": ", ".join(names[i] for i in task.assignee_ids) or NOBODY, "due": task.due, "done_day": done_day})

    # O grafico vai do primeiro dia com dado (ou do inicio pedido) ate hoje
    known = delivered_days + created_days
    end = min(date_to or today, today)
    start = max(date_from or date.max, min(known, default=end)) if date_from else min(known, default=end)
    if date_from and (end - date_from).days <= 92:
        start = date_from
    start = min(start, end)
    length = (end - start).days + 1
    size = "day" if length <= 31 else "week" if length <= 182 else "month"
    buckets = {}
    point = _bucket_start(start, size)
    while point <= end:
        buckets[point] = {"start": point, "delivered": 0, "created": 0}
        point = _next(point, size)
    for key, days in (("delivered", delivered_days), ("created", created_days)):
        for day in days:
            found = buckets.get(_bucket_start(day, size))
            if found:
                found[key] += 1

    # O que pede atencao vem primeiro; dentro de cada situacao, o prazo mais antigo
    rank = ("late", "soon", "later", "no_due", "done_late", "done")
    rows.sort(key=lambda r: (rank.index(r["status"]), r["due"] or date.max, r["task_id"]))

    order = {c.name: c.position for c in columns.values()}
    return {
        "team": bool(team), "partial": bool(team) and team != set(areas), "today": today,
        "options": {
            "areas": [{"id": i, "name": n} for i, n in sorted(areas.items(), key=lambda a: a[1])],
            "projects": [{"id": p.id, "name": p.name, "area_id": p.workspace_id, "area": areas[p.workspace_id]}
                         for p in projects.values()],
            "people": sorted(({"id": i, "name": names.get(i, NOBODY)} for i in everyone), key=lambda p: p["name"]),
        },
        "summary": summary, "bucket": size, "series": list(buckets.values()),
        "columns": [{"name": n, "open": v} for n, v in sorted(open_by_column.items(), key=lambda c: order[c[0]])],
        "projects": sorted(per_project.values(), key=lambda p: (-p["late"], -p["open"], p["name"])),
        "people": sorted((p for p in per_person.values() if p["open"] or p["delivered"]),
                         key=lambda p: (-p["open"], -p["delivered"], p["name"])),
        "tasks": rows,
    }


def _burndown(sprint: Sprint, items: list[dict], today: date, closed: date | None) -> list[dict]:
    """Pontos que faltavam em cada dia, ao lado de um ritmo constante ate o fim."""
    total = sum(i["points"] for i in items)
    until = closed or today
    # Concluida sem data conhecida so e descontada no ultimo dia
    finished = [(date.fromisoformat(i["done_day"]) if i["done_day"] else until, i["points"]) for i in items if i["done"]]
    length = (sprint.end - sprint.start).days
    last = max(sprint.end, closed) if closed else sprint.end
    days = []
    for step in range((last - sprint.start).days + 1):
        day = sprint.start + timedelta(days=step)
        ideal = total * max(0, length - step) / length if length else 0
        left = total - sum(points for at, points in finished if at <= day) if day <= until else None
        days.append({"day": day, "ideal": round(ideal, 1), "left": left})
    return days


@router.get("/sprints")
def sprint_report(date_from: date | None = None, date_to: date | None = None,
                  workspace_id: list[int] = Query(default=[]), project_id: list[int] = Query(default=[]),
                  person_id: list[int] = Query(default=[]),
                  user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    """Planejado e entregue dos sprints ativos e encerrados que cruzam o periodo."""
    zone = zone_of(db)[1]
    today = datetime.now(zone).date()
    areas = dict(db.execute(select(Workspace.id, Workspace.name)
                            .where(Workspace.id.in_(areas_of(user.id)), Workspace.archived.is_not(True))).all())
    team = {a for a in areas if access.can(db, user, "relatorios.equipe", a)}
    found = db.execute(select(Sprint, Project).join(Project, Project.id == Sprint.project_id)
                       .where(Project.workspace_id.in_(areas), Project.archived.is_not(True),
                              Project.id.in_(open_projects(user.id)))
                       .order_by(Sprint.start.desc(), Sprint.id.desc())).all()
    out = []
    for sprint, project in found:
        if workspace_id and project.workspace_id not in workspace_id or project_id and project.id not in project_id:
            continue
        if not (sprint.active or sprint.closed_at):
            continue
        if date_from and sprint.end < date_from or date_to and sprint.start > date_to:
            continue
        items = json.loads(sprint.result)["tasks"] if sprint.result else sprints.snapshot(db, sprint, zone)[0]
        # A pessoa de cada tarefa e a responsavel atual
        owners = {t.id: t.assignee_ids for t in db.scalars(select(Task).where(Task.id.in_([i["task_id"] for i in items])))}
        if project.workspace_id not in team:
            items = [i for i in items if user.id in owners.get(i["task_id"], [])]
        if person_id:
            items = [i for i in items if set(person_id).intersection(owners.get(i["task_id"]) or [0])]
        if not items:
            continue
        closed = sprint.closed_at.replace(tzinfo=timezone.utc).astimezone(zone).date() if sprint.closed_at else None
        done = [i for i in items if i["done"]]
        out.append({"id": sprint.id, "name": sprint.name, "goal": sprint.goal, "start": sprint.start, "end": sprint.end,
                    "closed": closed, "project": project.name, "area": areas[project.workspace_id],
                    "planned_tasks": len(items), "done_tasks": len(done),
                    "planned_points": sum(i["points"] for i in items), "done_points": sum(i["points"] for i in done),
                    "unsized": sum(1 for i in items if not i["points"]),
                    "days": _burndown(sprint, items, today, closed)})
    return out


Ids = list[str]


class Chosen(BaseModel):
    period: Literal["today", "7d", "30d", "90d", "all", "custom"]
    start: str = Field("", alias="from", max_length=10)
    end: str = Field("", alias="to", max_length=10)
    areas: Ids = Field([], max_length=200)
    projects: Ids = Field([], max_length=500)
    people: Ids = Field([], max_length=500)


class NewFilter(BaseModel):
    name: str = Field(min_length=1, max_length=40)
    filters: Chosen


def _out(saved: SavedFilter) -> dict:
    return {"id": saved.id, "name": saved.name, "filters": json.loads(saved.filters)}


@router.get("/filters")
def saved_filters(user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    found = db.scalars(select(SavedFilter).where(SavedFilter.user_id == user.id))
    return [_out(s) for s in sorted(found, key=lambda s: s.name.lower())]


@router.post("/filters", status_code=201)
def save_filter(data: NewFilter, user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    """Salvar de novo com o mesmo nome troca o que estava guardado."""
    name = data.name.strip()
    if not name:
        raise HTTPException(422, "D\u00ea um nome ao filtro")
    mine = list(db.scalars(select(SavedFilter).where(SavedFilter.user_id == user.id)))
    saved = next((s for s in mine if s.name.lower() == name.lower()), None)
    if not saved:
        if len(mine) >= 30:
            raise HTTPException(409, "Limite de 30 filtros salvos; exclua algum antes")
        saved = SavedFilter(user_id=user.id)
        db.add(saved)
    saved.name, saved.filters = name, data.filters.model_dump_json(by_alias=True)
    security.audit(db, user, "filtro_salvo", name)
    db.commit()
    return _out(saved)


@router.delete("/filters/{filter_id}", status_code=204)
def delete_filter(filter_id: int, user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    saved = db.get(SavedFilter, filter_id)
    if not saved or saved.user_id != user.id:
        raise HTTPException(404, "Filtro n\u00e3o encontrado")
    security.audit(db, user, "filtro_excluido", saved.name)
    db.delete(saved)
    db.commit()


STATUS = {"done": "Entregue", "done_late": "Entregue com atraso", "late": "Atrasada", "soon": "Vence em 7 dias",
          "later": "No prazo", "no_due": "Sem prazo"}


@router.get("/export")
def export(date_from: date | None = None, date_to: date | None = None,
           workspace_id: list[int] = Query(default=[]), project_id: list[int] = Query(default=[]),
           person_id: list[int] = Query(default=[]),
           user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    """A mesma consulta da tela em planilha; so sai o que a pessoa ja pode ver."""
    found = report(date_from=date_from, date_to=date_to, workspace_id=workspace_id, project_id=project_id,
                   person_id=person_id, user=user, db=db)
    totals, options = found["summary"], found["options"]

    def chosen(kind: str, ids: list[int]) -> str:
        return ", ".join(o["name"] for o in options[kind] if o["id"] in ids) if ids else ("Todos" if kind == "projects" else "Todas")

    def percent(on_time: int, late: int) -> str:
        return f"{round(on_time / (on_time + late) * 100)}%" if on_time + late else "-"

    period = f"{date_from:%d/%m/%Y}" if date_from else "in\u00edcio"
    period += f" a {date_to or found['today']:%d/%m/%Y}"
    cycles = sprint_report(date_from=date_from, date_to=date_to, workspace_id=workspace_id, project_id=project_id,
                           person_id=person_id, user=user, db=db)
    content = xlsx.workbook([
        ("Resumo", [
            ["Item", "Valor"],
            ["Gerado em", found["today"]], ["Gerado por", user.name], ["Per\u00edodo", period],
            ["\u00c1reas", chosen("areas", workspace_id)], ["Projetos", chosen("projects", project_id)],
            ["Pessoas", chosen("people", person_id)],
            ["Entregues", totals["delivered"]], ["Entregues com atraso", totals["delivered_late"]],
            ["Entregues no prazo", percent(totals["on_time"], totals["delivered_late"])],
            ["Criadas", totals["created"]], ["Abertas hoje", totals["open"]], ["Atrasadas hoje", totals["late"]],
        ]),
        ("Projetos", [["Projeto", "\u00c1rea", "Tarefas", "Conclu\u00eddas", "Abertas", "Atrasadas", "Entregues no per\u00edodo"]]
            + [[p["name"], p["area"], p["total"], p["done"], p["open"], p["late"], p["delivered"]] for p in found["projects"]]),
        ("Pessoas", [["Pessoa", "Abertas", "Atrasadas", "Entregues", "Com atraso", "No prazo"]]
            + [[p["name"], p["open"], p["late"], p["delivered"], p["delivered_late"], percent(p["on_time"], p["delivered_late"])]
               for p in found["people"]]),
        ("Tarefas", [["N\u00famero", "Tarefa", "\u00c1rea", "Projeto", "Coluna", "Respons\u00e1vel", "Prioridade", "Situa\u00e7\u00e3o",
                      "Prazo", "Entregue em"]]
            + [[f"TH-{t['task_id']}", t["title"], t["area"], t["project"], t["column"], t["assignee"], t["priority"],
                STATUS[t["status"]], t["due"], t["done_day"]] for t in found["tasks"]]),
        ("Sprints", [["Sprint", "Projeto", "\u00c1rea", "In\u00edcio", "Fim", "Encerrado em", "Pontos planejados",
                      "Pontos entregues", "Tarefas planejadas", "Tarefas entregues"]]
            + [[c["name"], c["project"], c["area"], c["start"], c["end"], c["closed"], c["planned_points"],
                c["done_points"], c["planned_tasks"], c["done_tasks"]] for c in cycles]),
    ])
    security.audit(db, user, "relatorio_exportado", f"{period}, {len(found['tasks'])} tarefas")
    db.commit()
    return Response(content, media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={"Content-Disposition": f'attachment; filename="relatorio-{found["today"]}.xlsx"'})
