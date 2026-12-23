"""Os e-mails que o sistema envia: texto padrao, troca de variaveis e o HTML com a marca.

O texto digitado pelo administrador e so texto: o HTML e montado aqui, com tudo escapado.
Um paragrafo que usa uma variavel vazia some do e-mail.
"""

import html
import re

SUBJECT_MAX, BODY_MAX, BUTTON_MAX = 150, 3000, 40
_VARIABLE = re.compile(r"\{([a-z_]+)\}")

_GREETING = ("saudacao", 'Saudação ("Olá, Nome.")', "Olá, Maria da Silva.")
_COMPANY = ("empresa", "Nome da empresa", "taskhoster")
_AUTHOR = ("autor", "Quem fez a ação", "João Pedro")
_TASK = ("tarefa", "Código e título da tarefa", "TH-12 Fechar o relatório")

CATALOG = {
    "assigned": {
        "label": "Tarefa atribuída",
        "description": "Enviado quando alguém coloca a pessoa como responsável por uma tarefa.",
        "variables": (_GREETING, _COMPANY, _AUTHOR, _TASK),
        "subject": "{autor} colocou você como responsável - {empresa}",
        "body": "{saudacao}\n\n{autor} colocou você como responsável por {tarefa}.",
        "button": "Abrir o {empresa}",
    },
    "mentioned": {
        "label": "Menção em comentário",
        "description": "Enviado quando alguém escreve @nome da pessoa em um comentário.",
        "variables": (_GREETING, _COMPANY, _AUTHOR, _TASK),
        "subject": "{autor} mencionou você - {empresa}",
        "body": "{saudacao}\n\n{autor} mencionou você em {tarefa}.",
        "button": "Abrir o {empresa}",
    },
    "reset": {
        "label": "Redefinição de senha",
        "description": "Enviado quando a pessoa usa o \"Esqueci minha senha\". O botão leva para criar a senha.",
        "variables": (_GREETING, _COMPANY, ("minutos", "Quantos minutos o link vale", "60")),
        "subject": "Redefinição de senha - {empresa}",
        "body": ("{saudacao}\n\nFoi pedido um link para você criar uma senha nova no {empresa}. Use o botão abaixo.\n\n"
                 "O link vale por {minutos} minutos e só pode ser usado uma vez.\n\n"
                 "Se você não esperava este e-mail, pode ignorá-lo: a sua senha atual continua valendo."),
        "button": "Criar senha nova",
    },
    "test": {
        "label": "E-mail de teste",
        "description": "Enviado pelo botão de teste do servidor de e-mail. Não leva botão.",
        "variables": (_COMPANY,),
        "subject": "Teste de e-mail - {empresa}",
        "body": "Este é um e-mail de teste do {empresa}.\n\nSe você o recebeu, o servidor de e-mail está configurado.",
        "button": None,
    },
}


def validate(key: str, subject: str | None, body: str | None, button: str | None) -> None:
    for text, limit, name in ((subject, SUBJECT_MAX, "O assunto"), (body, BODY_MAX, "A mensagem"),
                              (button, BUTTON_MAX, "O texto do botão")):
        if text and len(text) > limit:
            raise ValueError(f"{name} pode ter até {limit} caracteres.")
    allowed = {v[0] for v in CATALOG[key]["variables"]}
    unknown = {name for text in (subject, body, button) if text for name in _VARIABLE.findall(text)} - allowed
    if unknown:
        listed = ", ".join("{%s}" % name for name in sorted(unknown))
        raise ValueError(f"Variável que este e-mail não tem: {listed}.")


def _fill(text: str, values: dict[str, str]) -> str:
    return _VARIABLE.sub(lambda m: values.get(m.group(1), m.group(0)), text)


def render(texts: dict, values: dict[str, str], company: str, color: str, link: str | None,
           logo_src: str | None) -> tuple[str, str, str]:
    """Devolve assunto, texto puro e HTML."""
    paragraphs = [_fill(part.strip(), values) for part in re.split(r"\n\s*\n", texts["body"])
                  if part.strip() and all(values.get(name, "x") for name in _VARIABLE.findall(part))]
    subject = " ".join(_fill(texts["subject"], values).split())
    button = _fill(texts["button"], values) if link and texts.get("button") else None
    plain = "\n\n".join(paragraphs + ([f"{button}: {link}"] if button else []))
    body = "".join(f'<p style="margin:0 0 14px">{html.escape(p).replace(chr(10), "<br>")}</p>' for p in paragraphs)
    if button:
        body += (f'<p style="margin:22px 0 6px"><a href="{html.escape(link)}" style="background:{color};color:#fff;'
                 f'padding:11px 20px;border-radius:6px;text-decoration:none;font-weight:bold">{html.escape(button)}</a></p>')
    top = (f'<img src="{html.escape(logo_src)}" alt="{html.escape(company)}" style="max-height:44px;max-width:220px">'
           if logo_src else f'<strong style="font-size:20px;color:{color}">{html.escape(company)}</strong>')
    page = ('<!doctype html><html><body style="margin:0;background:#f3f4f6;font-family:Arial,sans-serif;color:#1f2937">'
            '<div style="max-width:560px;margin:0 auto;padding:24px 12px">'
            f'<div style="background:#fff;border:1px solid #e5e7eb;border-top:4px solid {color};border-radius:8px;padding:28px">'
            f'<div style="margin-bottom:22px">{top}</div>{body}</div></div></body></html>')
    return subject, plain, page
