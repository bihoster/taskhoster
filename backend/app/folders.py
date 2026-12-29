"""Pastas: agrupam os quadros de uma area e dao o acesso a todos de uma vez. O quadro sem acesso proprio segue a pasta."""

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import access, security
from app.boards import BoardAccess, read_access, write_access
from app.db import get_db
from app.membership import folder_level, open_folders, open_projects
from app.models import Folder, FolderAccess, Project, User, Workspace
from app.projects import folder_for, manages
from app.schemas import Named
from app.workspaces import member_workspace

router = APIRouter(prefix="/api/workspaces/{workspace_id}")


class Move(BaseModel):
    # Vazio tira o quadro da pasta
    folder_id: int | None = None


def manages_folder(db: Session, user: User, folder: Folder) -> bool:
    return access.can(db, user, "area.configurar", folder.workspace_id) or folder_level(db, folder, user.id) == 4


def _folder(db: Session, workspace: Workspace, folder_id: int) -> Folder:
    folder = db.get(Folder, folder_id)
    if not folder or folder.deleted or folder.workspace_id != workspace.id:
        raise HTTPException(404, "Pasta não encontrada")
    return folder


def _managed(db: Session, user: User, workspace: Workspace, folder_id: int) -> Folder:
    folder = _folder(db, workspace, folder_id)
    if not manages_folder(db, user, folder):
        raise HTTPException(403, "Só o gestor da pasta ou quem configura a área muda a pasta")
    return folder


def _free_name(db: Session, workspace: Workspace, name: str, own: int | None = None) -> None:
    query = select(Folder.id, Folder.name).where(Folder.workspace_id == workspace.id, Folder.deleted.is_not(True))
    if any(other.lower() == name.lower() for folder_id, other in db.execute(query) if folder_id != own):
        raise HTTPException(409, "Já existe uma pasta com este nome")


@router.get("/folders")
def list_folders(workspace: Workspace = Depends(member_workspace), user: User = Depends(security.current_user),
                 db: Session = Depends(get_db)):
    """As pastas que a pessoa abre, e as que guardam um quadro em que ela foi incluida."""
    holding = select(Project.folder_id).where(Project.id.in_(open_projects(user.id)), Project.folder_id.is_not(None))
    found = db.scalars(select(Folder).where(Folder.workspace_id == workspace.id, Folder.deleted.is_not(True),
                                            Folder.id.in_(open_folders(user.id)) | Folder.id.in_(holding))
                       .order_by(Folder.name))
    return [{"id": f.id, "name": f.name, "restricted": f.base_level == 0, "manage": manages_folder(db, user, f)}
            for f in found]


@router.post("/folders", status_code=201)
def new_folder(data: Named, workspace: Workspace = Depends(member_workspace),
               user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    access.require(db, user, "quadro.criar", workspace.id)
    _free_name(db, workspace, data.name)
    folder = Folder(workspace_id=workspace.id, name=data.name)
    db.add(folder)
    security.audit(db, user, "pasta_criada", folder.name, workspace_id=workspace.id)
    db.commit()
    return {"id": folder.id, "name": folder.name}


@router.patch("/folders/{folder_id}", status_code=204)
def rename_folder(folder_id: int, data: Named, workspace: Workspace = Depends(member_workspace),
                  user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    folder = _managed(db, user, workspace, folder_id)
    if data.name == folder.name:
        return
    _free_name(db, workspace, data.name, folder.id)
    security.audit(db, user, "pasta_renomeada", f'"{folder.name}" para "{data.name}"', workspace_id=workspace.id)
    folder.name = data.name
    db.commit()


@router.delete("/folders/{folder_id}", status_code=204)
def delete_folder(folder_id: int, workspace: Workspace = Depends(member_workspace),
                  user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    folder = _managed(db, user, workspace, folder_id)
    inside = select(func.count()).select_from(Project).where(Project.folder_id == folder.id, Project.deleted.is_not(True))
    if db.scalar(inside):
        raise HTTPException(409, "A pasta ainda tem projetos (contando os arquivados). Tire todos antes de apagar.")
    security.audit(db, user, "pasta_excluida", folder.name, workspace_id=workspace.id)
    folder.deleted = True
    db.commit()


@router.get("/folders/{folder_id}/access")
def folder_access(folder_id: int, workspace: Workspace = Depends(member_workspace),
                  user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    folder = _managed(db, user, workspace, folder_id)
    return read_access(db, workspace, FolderAccess, FolderAccess.folder_id, folder.id, folder.base_level)


@router.put("/folders/{folder_id}/access", status_code=204)
def set_folder_access(folder_id: int, data: BoardAccess, workspace: Workspace = Depends(member_workspace),
                      user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    folder = _managed(db, user, workspace, folder_id)
    detail = write_access(db, user, workspace, FolderAccess, "folder_id", folder, data,
                          "segue as permissões da área")
    if detail is None:
        return
    security.audit(db, user, "pasta_visibilidade", folder.name, workspace_id=workspace.id, detail=detail)
    db.commit()


@router.put("/projects/{project_id}/folder", status_code=204)
def move_project(project_id: int, data: Move, workspace: Workspace = Depends(member_workspace),
                 user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    project = db.get(Project, project_id)
    if not project or project.deleted or project.workspace_id != workspace.id:
        raise HTTPException(404, "Projeto não encontrado")
    if not manages(db, user, project):
        raise HTTPException(403, "Só o gestor do projeto ou quem configura a área muda o projeto de pasta")
    if data.folder_id == project.folder_id:
        return
    folder = folder_for(db, user, workspace, data.folder_id)
    project.folder_id = data.folder_id
    security.audit(db, user, "quadro_movido", project.name, workspace_id=workspace.id, project_id=project.id,
                   detail=f'moveu para a pasta "{folder.name}"' if folder else "tirou da pasta")
    db.commit()


@router.get("/restricted-folders")
def restricted_folders(workspace: Workspace = Depends(member_workspace), user: User = Depends(security.current_user),
                       db: Session = Depends(get_db)):
    """As pastas restritas que o administrador nao abre, so com o nome, para poder se incluir."""
    if not user.is_admin:
        raise HTTPException(403, "Só o administrador")
    found = db.scalars(select(Folder).where(Folder.workspace_id == workspace.id, Folder.deleted.is_not(True),
                                            Folder.id.not_in(open_folders(user.id))).order_by(Folder.name))
    return [{"id": f.id, "name": f.name} for f in found]


@router.post("/restricted-folders/{folder_id}/join", status_code=204)
def join_folder(folder_id: int, workspace: Workspace = Depends(member_workspace),
                user: User = Depends(security.current_user), db: Session = Depends(get_db)):
    if not user.is_admin:
        raise HTTPException(403, "Só o administrador")
    folder = _folder(db, workspace, folder_id)
    if db.scalar(open_folders(user.id).where(Folder.id == folder.id)) is not None:
        return
    db.add(FolderAccess(folder_id=folder.id, subject_type="user", subject_id=user.id, level=4))
    security.audit(db, user, "pasta_incluiu_se", folder.name, workspace_id=workspace.id)
    db.commit()
