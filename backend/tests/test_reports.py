import io
import zipfile
from datetime import date, timedelta
from xml.etree import ElementTree

from tests.conftest import ADMIN, today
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

    task("Atrasada", assignee_ids=[me], due=(today() - timedelta(days=3)).isoformat())
    task("Solta")
    task("Nasceu pronta", column=-1)
    done = task("Feita", assignee_ids=[me])
    admin.patch(f"{base}/tasks/{done}", json={"done": True})

    found = admin.get("/api/reports").json()
    totals = found["summary"]
    assert (totals["delivered"], totals["open"], totals["late"]) == (2, 2, 1)
    assert sum(b["delivered"] for b in found["series"]) == 2
    assert [(p["total"], p["done"]) for p in found["projects"]] == [(4, 2)]
    assert {p["name"]: (p["open"], p["late"]) for p in found["people"]} == {"Ana Exemplo": (1, 1), "Sem responsável": (1, 0)}

    # Reaberta deixa de contar como entregue
    admin.patch(f"{base}/tasks/{done}", json={"done": False})
    assert admin.get("/api/reports").json()["summary"]["delivered"] == 1
    assert admin.get("/api/reports?workspace_id=999").json()["summary"]["open"] == 0


def test_area_alheia_fica_de_fora(admin):
    other = admin.post("/api/workspaces", json={"name": "Financeiro"}).json()["id"]
    base, project, columns = make_project(admin, other)
    admin.post(f"{base}/projects/{project}/tasks", json={"title": "Segredo", "column_id": columns[0]})
    bruno = admin.post("/api/users", json=BRUNO).json()["id"]
    admin.post("/api/workspaces/1/members", json={"user_id": bruno})
    admin.post("/api/auth/logout")
    admin.post("/api/auth/login", json={"email": BRUNO["email"], "password": BRUNO["password"]})
    found = admin.get(f"/api/reports?workspace_id={other}").json()
    assert found["summary"]["open"] == 0 and found["tasks"] == []
    assert other not in [a["id"] for a in found["options"]["areas"]]
    assert admin.get(f"/api/reports?project_id={project}").json()["tasks"] == []


def test_sem_a_permissao_ve_so_os_proprios_numeros(admin):
    base, project, columns = make_project(admin)
    bruno = admin.post("/api/users", json=BRUNO).json()["id"]
    admin.post("/api/workspaces/1/members", json={"user_id": bruno})
    for assignee in (bruno, 1, None):
        task = admin.post(f"{base}/projects/{project}/tasks", json={"title": "T", "column_id": columns[0]}).json()["id"]
        admin.patch(f"{base}/tasks/{task}", json={"assignee_ids": [assignee] if assignee else []})

    def as_bruno():
        admin.post("/api/auth/logout")
        admin.post("/api/auth/login", json={"email": BRUNO["email"], "password": BRUNO["password"]})
        return admin.get("/api/reports").json()

    found = as_bruno()
    assert (found["team"], found["summary"]["open"], [p["name"] for p in found["people"]]) == (False, 1, [BRUNO["name"]])
    assert [p["id"] for p in found["options"]["people"]] == [bruno]
    assert admin.get("/api/reports?person_id=1").json()["tasks"] == []

    admin.post("/api/auth/logout")
    admin.post("/api/auth/login", json={"email": ADMIN["email"], "password": ADMIN["password"]})
    admin.put(f"/api/permissions/user/{bruno}", json={"keys": ["relatorios.equipe"]})
    found = as_bruno()
    assert (found["team"], found["summary"]["open"], len(found["people"])) == (True, 3, 3)


def test_filtra_por_periodo_projeto_e_pessoas(admin):
    base, project, columns = make_project(admin)
    bruno = admin.post("/api/users", json=BRUNO).json()["id"]
    admin.post("/api/workspaces/1/members", json={"user_id": bruno})
    yesterday = (today() - timedelta(days=1)).isoformat()

    for title, assignee, due in (("Em dia", 1, None), ("Fora do prazo", bruno, yesterday), ("Sem dono", None, None)):
        task = admin.post(f"{base}/projects/{project}/tasks", json={"title": title, "column_id": columns[0]}).json()["id"]
        admin.patch(f"{base}/tasks/{task}", json={"assignee_ids": [assignee] if assignee else [], "due": due})
        if assignee:
            admin.patch(f"{base}/tasks/{task}", json={"done": True})

    def get(query):
        return admin.get(f"/api/reports?{query}").json()

    found = get(f"person_id={bruno}")
    assert [(t["title"], t["status"]) for t in found["tasks"]] == [("Fora do prazo", "done_late")]
    assert found["summary"]["delivered_late"] == 1
    assert {t["title"] for t in get(f"person_id={bruno}&person_id=0")["tasks"]} == {"Fora do prazo", "Sem dono"}
    assert get(f"project_id={project + 100}")["tasks"] == []

    old = get("date_from=2020-01-01&date_to=2020-01-31")
    # Fora do periodo nao ha entrega, mas o que esta aberto continua aparecendo
    assert (old["summary"]["delivered"], old["summary"]["open"], old["bucket"]) == (0, 1, "day")
    assert get("date_from=0001-01-01&date_to=9999-12-31")["summary"]["delivered"] == 2


def test_filtro_salvo_e_so_de_quem_salvou(admin):
    chosen = {"period": "7d", "from": "", "to": "", "areas": ["1"], "projects": [], "people": ["0", "1"]}
    first = admin.post("/api/reports/filters", json={"name": "Equipe", "filters": chosen}).json()
    again = admin.post("/api/reports/filters", json={"name": " equipe ", "filters": {**chosen, "period": "30d"}}).json()
    assert again["id"] == first["id"]
    assert [(f["name"], f["filters"]["period"], f["filters"]["from"]) for f in admin.get("/api/reports/filters").json()] == [("equipe", "30d", "")]
    assert admin.post("/api/reports/filters", json={"name": "  ", "filters": chosen}).status_code == 422
    assert admin.post("/api/reports/filters", json={"name": "x", "filters": {**chosen, "period": "ontem"}}).status_code == 422

    admin.post("/api/users", json=BRUNO)
    admin.post("/api/auth/logout")
    admin.post("/api/auth/login", json={"email": BRUNO["email"], "password": BRUNO["password"]})
    assert admin.get("/api/reports/filters").json() == []
    assert admin.delete(f"/api/reports/filters/{first['id']}").status_code == 404

    admin.post("/api/auth/logout")
    admin.post("/api/auth/login", json={"email": ADMIN["email"], "password": ADMIN["password"]})
    assert admin.delete(f"/api/reports/filters/{first['id']}").status_code == 204
    assert admin.get("/api/reports/filters").json() == []
    actions = [row["action"] for row in admin.get("/api/audit/search").json()["items"]]
    assert actions.count("filtro_salvo") == 2 and "filtro_excluido" in actions


def test_exporta_planilha_so_com_o_que_a_pessoa_ve(admin):
    base, project, columns = make_project(admin)
    title = '=HYPERLINK("x") <b> & fim'
    task = admin.post(f"{base}/projects/{project}/tasks", json={"title": title, "column_id": columns[0]}).json()["id"]
    admin.patch(f"{base}/tasks/{task}", json={"due": "2020-03-01"})

    def sheets():
        response = admin.get("/api/reports/export?date_from=2020-01-01")
        assert response.status_code == 200 and ".xlsx" in response.headers["content-disposition"]
        book = zipfile.ZipFile(io.BytesIO(response.content))
        for name in book.namelist():
            ElementTree.fromstring(book.read(name))  # todo arquivo de dentro e XML valido
        return [book.read(f"xl/worksheets/sheet{n}.xml").decode() for n in range(1, 5)]

    tasks = sheets()[3]
    assert "&lt;b&gt; &amp; fim" in tasks and "<f>" not in tasks
    assert f'<v>{(date(2020, 3, 1) - date(1899, 12, 30)).days}</v>' in tasks

    admin.post("/api/users", json=BRUNO)
    admin.post("/api/auth/logout")
    admin.post("/api/auth/login", json={"email": BRUNO["email"], "password": BRUNO["password"]})
    assert "HYPERLINK" not in "".join(sheets())
