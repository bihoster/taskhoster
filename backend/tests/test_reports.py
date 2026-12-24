from datetime import date, timedelta

from tests.conftest import ADMIN
from tests.test_auth import BRUNO
from tests.test_projects import make_project


def test_conta_entregas_atrasos_e_carga(admin):
    base, project, columns = make_project(admin)
    me = admin.get("/api/auth/me").json()["id"]

    def task(title, column=0, **change):
        created = admin.post(f"{base}/projects/{project}/tasks", json={"title": title, "column_id": columns[column]}).json()["id"]
        if change:
            admin.patch(f"{base}/tasks/{created}", json=change)
        return created

    task("Atrasada", assignee_id=me, due=(date.today() - timedelta(days=3)).isoformat())
    task("Solta")
    task("Nasceu pronta", column=-1)
    done = task("Feita", assignee_id=me)
    admin.patch(f"{base}/tasks/{done}", json={"done": True})

    found = admin.get("/api/reports").json()
    assert (found["delivered"], found["open"], found["late"]) == (2, 2, 1)
    assert found["weeks"][-1]["done"] == 2 and len(found["weeks"]) == 8
    assert {p["name"]: (p["open"], p["late"]) for p in found["people"]} == {"Ana Exemplo": (1, 1), "Sem responsável": (1, 0)}

    # Reaberta deixa de contar como entregue
    admin.patch(f"{base}/tasks/{done}", json={"done": False})
    assert admin.get("/api/reports").json()["delivered"] == 1
    assert admin.get("/api/reports?workspace_id=999").json()["open"] == 0


def test_area_alheia_fica_de_fora(admin):
    other = admin.post("/api/workspaces", json={"name": "Financeiro"}).json()["id"]
    base, project, columns = make_project(admin, other)
    admin.post(f"{base}/projects/{project}/tasks", json={"title": "Segredo", "column_id": columns[0]})
    bruno = admin.post("/api/users", json=BRUNO).json()["id"]
    admin.post("/api/workspaces/1/members", json={"user_id": bruno})
    admin.post("/api/auth/logout")
    admin.post("/api/auth/login", json={"email": BRUNO["email"], "password": BRUNO["password"]})
    assert admin.get(f"/api/reports?workspace_id={other}").json()["open"] == 0
    assert admin.get("/api/reports").json()["open"] == 0


def test_sem_a_permissao_ve_so_os_proprios_numeros(admin):
    base, project, columns = make_project(admin)
    bruno = admin.post("/api/users", json=BRUNO).json()["id"]
    admin.post("/api/workspaces/1/members", json={"user_id": bruno})
    for assignee in (bruno, 1, None):
        task = admin.post(f"{base}/projects/{project}/tasks", json={"title": "T", "column_id": columns[0]}).json()["id"]
        admin.patch(f"{base}/tasks/{task}", json={"assignee_id": assignee})

    def as_bruno():
        admin.post("/api/auth/logout")
        admin.post("/api/auth/login", json={"email": BRUNO["email"], "password": BRUNO["password"]})
        return admin.get("/api/reports").json()

    found = as_bruno()
    assert (found["team"], found["open"], [p["name"] for p in found["people"]]) == (False, 1, [BRUNO["name"]])

    admin.post("/api/auth/logout")
    admin.post("/api/auth/login", json={"email": ADMIN["email"], "password": ADMIN["password"]})
    admin.put(f"/api/permissions/user/{bruno}", json={"keys": ["relatorios.equipe"]})
    found = as_bruno()
    assert (found["team"], found["open"], len(found["people"])) == (True, 3, 3)
