"""Ciclo de vida do projeto: quem cuida dele e em que situação está. Quem cria é o dono; dono, responsáveis e gestor
do quadro mudam a situação. Quem pode editar tarefas assume um projeto livre."""

from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app import access, security
from app.db import get_db
from app.membership import people_of, sees_project
from app.models import Project, ProjectResponsible, User, Workspace
from app.projects import manages
from app.workspaces import member_workspace

router = APIRouter(prefix="/api/workspaces/{workspace_id}/projects/{project_id}")

SITUATIONS = {"planejado": "Planejado", "andamento": "Em andamento", "manutencao": "Em manutenção",
              "pausado": "Pausado", "encerrado": "Encerrado"}


class NewSituation(BaseModel):
    situation: Literal["planejado", "andamento", "manutencao", "pausado", "encerrado"]


class Person(BaseModel):
    user_id: int


def responsibles_of(db: Session, workspace_id: int, project_ids: list[int]) -> dict[int, list[User]]:
    """Por projeto, os responsáveis que continuam ativos e na área. Quem saiu não segura o projeto."""
    found: dict[int, list[User]] = {}
    query = select(ProjectResponsible.project_id, User).join(User, User.id == ProjectResponsible.user_id) \
        .where(ProjectResponsible.project_id.in_(project_ids), User.active, people_of(db, workspace_id)) \
        .order_by(ProjectResponsible.since, User.name)
    for project_id, user in db.execute(query):
        found.setdefault(project_id, []).append(user)
    return found


def _project(db: Session, workspace: Workspace, project_id: int) -> Project:
    project = db.get(Project, project_id)
    if not project or project.workspace_id != workspace.id or project.archived:
        raise HTTPException(404, "Projeto não encontrado")
    return project


def _people(db: Session, project: Project) -> list[User]:
    return responsibles_of(db, project.workspace_id, [project.id]).get(project.id, [])


def _boss(db: Session, user: User, project: Project) -> bool:
    """O dono e o gestor do quadro (ou quem configura a área): podem tirar qualquer um."""
    return project.owner_id == user.id or manages(db, user, project)


def _in_charge(db: Session, user: User, project: Project) -> bool:
    return _boss(db, user, project) or user.id in {p.id for p in _people(db, project)}


def _record(db: Session, user: User, project: Project, action: str, detail: str) -> None:
    security.audit(db, user, action, project.name, workspace_id=project.workspace_id, project_id=project.id, detail=detail)


def _set(db: Session, user: User, project: Project, situation: str) -> None:
    before = project.situation or "planejado"
    if before == situation:
        return
    project.situation = situation
    _record(db, user, project, "quadro_situacao", f'mudou de "{SITUATIONS[before]}" para "{SITUATIONS[situation]}"')


@router.post("/assume", status_code=204)
def assume(project_id: int, workspace: Workspace = Depends(member_workspace),
           user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    project = _project(db, workspace, project_id)
    access.require(db, user, "tarefa.editar", workspace.id)
    taken = _people(db, project)
    if taken:
        if user.id in {p.id for p in taken}:
            return
        raise HTTPException(409, f"O projeto já está com {', '.join(p.name for p in taken)}")
    if project.situation == "encerrado":
        raise HTTPException(409, "O projeto está encerrado. Reabra antes de assumir.")
    db.merge(ProjectResponsible(project_id=project.id, user_id=user.id))
    _record(db, user, project, "quadro_assumido", "assumiu o projeto")
    _set(db, user, project, "andamento")
    db.commit()


@router.post("/responsibles", status_code=204)
def add_responsible(project_id: int, data: Person, workspace: Workspace = Depends(member_workspace),
                    user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    project = _project(db, workspace, project_id)
    if not _in_charge(db, user, project):
        raise HTTPException(403, "Só o dono, um responsável ou o gestor inclui responsáveis")
    person = db.scalar(select(User).where(User.id == data.user_id, User.active, people_of(db, workspace.id)))
    if not person or not sees_project(db, project.id, person.id):
        raise HTTPException(400, "Essa pessoa não tem acesso ao projeto")
    if person.id in {p.id for p in _people(db, project)}:
        return
    db.merge(ProjectResponsible(project_id=project.id, user_id=person.id))
    _record(db, user, project, "quadro_responsavel_incluido", f"incluiu {person.name} como responsável")
    db.commit()


@router.delete("/responsibles/{user_id}", status_code=204)
def remove_responsible(project_id: int, user_id: int, workspace: Workspace = Depends(member_workspace),
                       user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    """Sair é Liberar; tirar outra pessoa é só do dono e do gestor."""
    project = _project(db, workspace, project_id)
    if user_id != user.id and not _boss(db, user, project):
        raise HTTPException(403, "Só o dono do projeto ou o gestor tira outra pessoa")
    row = db.get(ProjectResponsible, (project.id, user_id))
    if not row:
        return
    name = db.get(User, user_id).name
    db.delete(row)
    db.flush()
    _record(db, user, project, "quadro_liberado", "liberou o projeto" if user_id == user.id else f"tirou {name} dos responsáveis")
    # Sem ninguém, o que estava sendo feito fica parado
    if not _people(db, project) and project.situation in ("andamento", "manutencao"):
        _set(db, user, project, "pausado")
    db.commit()


@router.put("/situation", status_code=204)
def change_situation(project_id: int, data: NewSituation, workspace: Workspace = Depends(member_workspace),
                     user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    project = _project(db, workspace, project_id)
    if not _in_charge(db, user, project):
        raise HTTPException(403, "Só o dono, um responsável ou o gestor muda a situação")
    _set(db, user, project, data.situation)
    db.commit()
