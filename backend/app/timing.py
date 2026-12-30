"""Tempo por tarefa. Conta sozinho, para cada responsável, enquanto a tarefa está numa coluna que conta, só no expediente.

Toda mudança passa por um único ponto, antes de o banco gravar: assim arraste, lista, automação e reversão dão no mesmo."""

from datetime import datetime, time, timedelta, timezone
from itertools import pairwise

from sqlalchemy import event, or_, select
from sqlalchemy.orm import Session

from app.appearance import zone_of
from app.membership import sees_project, takes_part
from app.models import (BoardColumn, FolderAccess, GroupArea, GroupMember, Membership, Project, ProjectAccess, Task, TaskAssignee, TimeEntry,
                        User, WorkTime, Workspace, now)

STOPPED = ("pausado", "encerrado")
# Mudancas aqui podem tirar alguem de um projeto, e ai o tempo dessa pessoa precisa parar
ACCESS = (Membership, GroupMember, GroupArea, ProjectAccess, FolderAccess, User, Workspace)


def settings(db: Session) -> WorkTime:
    return db.get(WorkTime, 1) or WorkTime(id=1, days="0,1,2,3,4", start="08:00", end="18:00", lunch_start="12:00",
                                           lunch_end="13:00", overlap="split")


def work_seconds(start: datetime, end: datetime, rule: WorkTime, zone) -> float:
    """Quanto do intervalo (em UTC, sem fuso) cai no expediente."""
    days = {int(d) for d in rule.days.split(",") if d}
    local = lambda moment: moment.replace(tzinfo=timezone.utc).astimezone(zone)
    day, last, total = local(start).date(), local(end).date(), 0.0
    at = lambda text: datetime.combine(day, time.fromisoformat(text), zone).astimezone(timezone.utc).replace(tzinfo=None)
    while day <= last:
        if day.weekday() in days:
            overlap = lambda a, b: max(0.0, (min(end, b) - max(start, a)).total_seconds())
            total += overlap(at(rule.start), at(rule.end))
            # O almoco so desconta o que estiver dentro do expediente
            lunch_start, lunch_end = max(at(rule.lunch_start), at(rule.start)), min(at(rule.lunch_end), at(rule.end))
            if lunch_end > lunch_start:
                total -= overlap(lunch_start, lunch_end)
        day += timedelta(days=1)
    return total


def seconds_of(db: Session, entry: TimeEntry, moment: datetime) -> int:
    """O tempo de um período: o gravado, ou o que já correu até agora."""
    if entry.seconds is not None:
        return entry.seconds
    rule, zone = settings(db), zone_of(db)[1]
    start, end = entry.started_at, entry.ended_at or moment
    others = list(db.scalars(select(TimeEntry).where(
        TimeEntry.user_id == entry.user_id, TimeEntry.manual.is_(False), TimeEntry.id != entry.id, TimeEntry.started_at < end,
        or_(TimeEntry.ended_at.is_(None), TimeEntry.ended_at > start))))
    edges = {start, end}
    for other in others:
        edges |= {moment_ for moment_ in (other.started_at, other.ended_at) if moment_ and start < moment_ < end}
    total = 0.0
    for a, b in pairwise(sorted(edges)):
        active = [o for o in others if o.started_at <= a and (o.ended_at is None or o.ended_at >= b)]
        weight = 1.0
        if rule.overlap == "split":
            weight = 1 / (len(active) + 1)
        elif rule.overlap == "single" and any((o.started_at, o.id) > (entry.started_at, entry.id) for o in active):
            weight = 0.0
        total += work_seconds(a, b, rule, zone) * weight
    return round(total)


def timed_columns(db: Session, project_id: int) -> set[int]:
    columns = list(db.scalars(select(BoardColumn).where(BoardColumn.project_id == project_id, BoardColumn.removed.is_not(True))))
    if any(c.timed is not None for c in columns):
        return {c.id for c in columns if c.timed}
    return {c.id for c in columns if c.name.strip().lower() == "em andamento"}


def pin_columns(db: Session, project_id: int) -> None:
    """Fixa onde o tempo conta, para renomear uma coluna nao desligar a contagem."""
    counted = timed_columns(db, project_id)
    for column in db.scalars(select(BoardColumn).where(BoardColumn.project_id == project_id, BoardColumn.removed.is_not(True))):
        column.timed = column.id in counted


def restart(db: Session, change) -> None:
    """Fecha o que esta correndo com a regra atual, aplica a mudanca e reabre: o passado nao muda."""
    moment = now()
    running = list(db.scalars(select(TimeEntry).where(TimeEntry.ended_at.is_(None), TimeEntry.manual.is_(False))
                              .order_by(TimeEntry.started_at, TimeEntry.id)))
    spent = [seconds_of(db, entry, moment) for entry in running]
    for entry, seconds in zip(running, spent):
        entry.ended_at, entry.seconds = moment, seconds
    change()
    for entry in running:
        db.add(TimeEntry(task_id=entry.task_id, user_id=entry.user_id, started_at=moment))
        db.flush()


def _still_in(db: Session, project: Project, user_id: int) -> bool:
    person = db.get(User, user_id)
    return bool(person and person.active and takes_part(db, project.workspace_id, user_id) and sees_project(db, project.id, user_id))


def sync(db: Session, task: Task) -> None:
    """Abre ou fecha o período da tarefa conforme onde ela está e com quem."""
    project = db.get(Project, task.project_id)
    runs = (not task.done and not task.archived and not project.archived and not project.deleted
            and project.situation not in STOPPED and task.column_id in timed_columns(db, project.id))
    wanted = {person for person in task.assignee_ids if _still_in(db, project, person)} if runs else set()
    moment = now()
    for entry in db.scalars(select(TimeEntry).where(TimeEntry.task_id == task.id, TimeEntry.ended_at.is_(None),
                                                     TimeEntry.manual.is_(False))):
        if entry.user_id in wanted:
            wanted.discard(entry.user_id)
            continue
        entry.seconds = seconds_of(db, entry, moment)
        entry.ended_at = moment
    for person in sorted(wanted):
        db.add(TimeEntry(task_id=task.id, user_id=person, started_at=moment))


@event.listens_for(Session, "after_flush")
def _remember(db: Session, _context) -> None:
    if any(isinstance(item, ACCESS) for item in (*db.new, *db.dirty, *db.deleted)):
        db.info["timing_people"] = True
    # Incluir ou tirar um responsavel nem sempre marca a tarefa como alterada
    for item in (*db.new, *db.dirty, *db.deleted):
        for model, key, value in ((Task, "timing_tasks", "id"), (TaskAssignee, "timing_tasks", "task_id"), (Project, "timing_projects", "id"),
                                  (BoardColumn, "timing_projects", "project_id")):
            if isinstance(item, model):
                db.info.setdefault(key, set()).add(getattr(item, value))


@event.listens_for(Session, "do_orm_execute")
def _bulk(state) -> None:
    """Apagar ou mudar em lote nao passa pela lista de objetos da sessao."""
    if (state.is_delete or state.is_update) and state.bind_mapper and state.bind_mapper.class_ in ACCESS:
        state.session.info["timing_people"] = True


@event.listens_for(Session, "before_commit")
def _apply(db: Session) -> None:
    db.flush()
    tasks, projects = db.info.pop("timing_tasks", set()), db.info.pop("timing_projects", set())
    # So quem ja teve tempo contado: quem perdeu o acesso para, quem voltou retoma
    if db.info.pop("timing_people", False):
        tasks |= set(db.scalars(select(TimeEntry.task_id).distinct()))
    if projects:
        tasks |= set(db.scalars(select(Task.id).where(Task.project_id.in_(projects))))
    for task_id in sorted(tasks):
        task = db.get(Task, task_id)
        if task:
            sync(db, task)


def totals(db: Session, task_ids: list[int]) -> tuple[dict[int, int], set[int]]:
    """Por tarefa, o tempo somado, e quais estão contando agora."""
    moment, spent, running = now(), {}, set()
    for entry in db.scalars(select(TimeEntry).where(TimeEntry.task_id.in_(task_ids))):
        spent[entry.task_id] = spent.get(entry.task_id, 0) + seconds_of(db, entry, moment)
        if entry.ended_at is None and not entry.manual:
            running.add(entry.task_id)
    return spent, running
