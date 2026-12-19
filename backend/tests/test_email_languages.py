"""E-mails in the user's language, and the saved language itself."""

import email as mime
import io
import re
import sys
from string import Formatter

import pytest

from app.services import email
from app.services.email_texts import MONTHS, TEXTS, long_date

SENDERS = [
    (email.send_verification_email, ("Name", "123456"), "verify_subject"),
    (email.send_email_change_email, ("Name", "123456"), "change_subject"),
    (email.send_password_reset_email, ("Name", "tok"), "reset_subject"),
    *[
        (email.send_order_event_email, ("Name", event, "Rice", "/x"), event)
        for event in (*email._ORDER_EVENTS, "something_new")
    ],
    (email.send_account_deletion_email, ("Name", "2026-12-17"), "deletion_subject"),
    (email.send_feedback_reply_email, ("Name", "Subject", "Reply"), "feedback_subject"),
]


def _fields(text: str) -> set[str]:
    return {name for _, name, _, _ in Formatter().parse(text) if name}


@pytest.mark.parametrize("lang", ["si", "ta"])
def test_every_language_has_the_same_keys_and_placeholders(lang):
    assert TEXTS[lang].keys() == TEXTS["en"].keys()
    for key, english in TEXTS["en"].items():
        assert _fields(TEXTS[lang][key]) == _fields(english), key
        assert TEXTS[lang][key] != english or key == "order_subject", key
    assert len(MONTHS[lang]) == 12


@pytest.mark.parametrize("lang", ["en", "si", "ta"])
@pytest.mark.parametrize("send,args,key", SENDERS)
def test_every_mail_is_written_in_the_asked_language(monkeypatch, send, args, key, lang):
    sent = []
    monkeypatch.setattr(email, "_send", lambda to, subject, html, **k: sent.append((subject, html)))
    send("a@b.lk", *args, lang)
    subject, html = sent[0]
    assert TEXTS[lang]["hi"].format(name="Name") in html
    if key.startswith("something"):
        key = "order_update"
    assert TEXTS[lang][key].split("{")[0] in subject
    assert not re.search(r"\{[a-z_]+\}", subject + html)


def test_an_unknown_language_falls_back_to_english(monkeypatch):
    sent = []
    monkeypatch.setattr(email, "_send", lambda to, subject, html, **k: sent.append(subject))
    email.send_password_reset_email("a@b.lk", "Name", "tok", "fr")
    assert sent == [TEXTS["en"]["reset_subject"]]


def test_dates_are_written_in_the_language():
    assert long_date("2026-12-17", "en") == "17 December 2026"
    assert long_date("2026-12-17", "si") == "17 දෙසැම්බර් 2026"
    assert long_date("17 December 2026", "ta") == "17 December 2026"


def test_a_sinhala_mail_survives_smtp(monkeypatch):
    """smtplib encodes a str message as ASCII, so the headers and body must already be."""
    messages = []

    class FakeSMTP:
        def __init__(self, *a, **k):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *a):
            return False

        def ehlo(self):
            pass

        def starttls(self, context=None):
            pass

        def login(self, *a):
            pass

        def sendmail(self, from_email, to_email, message):
            message.encode("ascii")
            messages.append(message)

    monkeypatch.setenv("EMAIL_ENABLED", "true")
    monkeypatch.setattr(email.smtplib, "SMTP", FakeSMTP)
    email.send_password_reset_email("a@gmail.com", "නම", "tok", "si")
    parsed = mime.message_from_string(messages[0])
    subject = str(mime.header.make_header(mime.header.decode_header(parsed["Subject"])))
    assert subject == TEXTS["si"]["reset_subject"]


def test_the_console_fallback_prints_the_code_on_a_non_utf8_pipe(monkeypatch):
    raw = io.BytesIO()
    monkeypatch.setenv("EMAIL_ENABLED", "false")
    monkeypatch.setattr(sys, "stdout", io.TextIOWrapper(raw, encoding="cp1252"))
    email.send_verification_email("a@b.lk", "Name", "424242", "ta")
    sys.stdout.flush()
    assert b"Code:    424242" in raw.getvalue()


def test_the_console_fallback_works_when_stdout_has_no_encoding(monkeypatch):
    """The Celery worker replaces stdout with a logging proxy."""
    lines = []

    class Proxy:
        def write(self, text):
            lines.append(text)

        def flush(self):
            pass

    monkeypatch.setenv("EMAIL_ENABLED", "false")
    monkeypatch.setattr(sys, "stdout", Proxy())
    email.send_verification_email("a@b.lk", "Name", "424242", "si")
    assert "Code:    424242" in "".join(lines)
