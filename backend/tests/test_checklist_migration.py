from sqlalchemy import create_engine

from app.db import init_db


def test_itens_antigos_ganham_um_checklist(tmp_path):
    engine = create_engine(f"sqlite:///{tmp_path / 'old.db'}")
    with engine.begin() as connection:
        connection.exec_driver_sql("CREATE TABLE checklist_items (id INTEGER PRIMARY KEY, task_id INTEGER, "
                                   "text VARCHAR(200), done BOOLEAN, removed BOOLEAN)")
        connection.exec_driver_sql("INSERT INTO checklist_items (task_id, text, done, removed) "
                                   "VALUES (1, 'um', 1, 0), (1, 'dois', 0, 0), (2, 'tres', 0, 0)")
    # duas vezes: subir de novo nao pode criar checklist repetido
    init_db(engine)
    init_db(engine)
    with engine.connect() as connection:
        lists = connection.exec_driver_sql("SELECT task_id, name FROM checklists ORDER BY task_id").all()
        items = connection.exec_driver_sql("SELECT i.task_id, c.task_id FROM checklist_items i "
                                           "JOIN checklists c ON c.id = i.checklist_id").all()
    assert [tuple(row) for row in lists] == [(1, "Checklist"), (2, "Checklist")]
    assert len(items) == 3 and all(a == b for a, b in items)
