"""E-mail goes through the worker when REDIS_URL is set, and in-process otherwise."""

import smtplib
import time

import pytest
from kombu import Connection

from app.core.celery_app import celery_app
from app.services import email, email_queue
from app.tasks import email as email_task


@pytest.fixture
def sent():
    calls = []

    def send_password_reset_email(*args):
        calls.append(args)

    return calls, send_password_reset_email


def test_without_redis_the_mail_is_sent_in_process(monkeypatch, sent):
    calls, send = sent
    monkeypatch.delenv("REDIS_URL", raising=False)
    monkeypatch.setattr(celery_app, "send_task", lambda *a, **k: pytest.fail("published"))
    email_queue.dispatch_email(send, "a@b.lk", "Name", "token")
    assert calls == [("a@b.lk", "Name", "token")]


def test_with_redis_the_mail_is_queued_with_hidden_arguments(monkeypatch, sent):
    calls, send = sent
    published = []
    monkeypatch.setenv("REDIS_URL", "redis://127.0.0.1:6381/0")
    monkeypatch.setattr(celery_app, "send_task", lambda *a, **k: published.append((a, k)))
    email_queue.dispatch_email(send, "a@b.lk", "Name", "SECRET-TOKEN")
    assert calls == []
    (name,), options = published[0]
    assert name == "email.send"
    assert options["args"] == ["send_password_reset_email", ["a@b.lk", "Name", "SECRET-TOKEN"]]
    assert options["argsrepr"] == "(hidden)"
    assert options["expires"] == 3600


def test_when_redis_is_down_the_mail_is_sent_directly_and_quickly(monkeypatch, sent):
    calls, send = sent
    monkeypatch.setenv("REDIS_URL", "redis://127.0.0.1:1/0")
    # A real publish to a closed port, not a stub, so the timeouts are tested too.
    conf = celery_app.conf
    with Connection(
        "redis://127.0.0.1:1/0",
        transport_options=conf.broker_transport_options,
        connect_timeout=conf.broker_connection_timeout,
    ) as dead:
        real_send_task = celery_app.send_task
        monkeypatch.setattr(
            celery_app,
            "send_task",
            lambda *a, **k: real_send_task(*a, connection=dead, **k),
        )
        started = time.monotonic()
        email_queue.dispatch_email(send, "a@b.lk", "Name", "token")
    assert calls == [("a@b.lk", "Name", "token")]
    assert time.monotonic() - started < 6


def test_every_queued_sender_is_known_to_the_worker():
    assert set(email_task.SENDERS) == {
        name for name in dir(email) if name.startswith("send_") and name.endswith("_email")
    }


def test_the_task_retries_and_then_gives_up(monkeypatch):
    attempts = []

    def failing(*args):
        attempts.append(args)
        raise smtplib.SMTPServerDisconnected("gone")

    monkeypatch.setitem(email_task.SENDERS, "failing", failing)
    result = email_task.send_email.apply(args=["failing", ["x"]])
    assert result.failed()
    assert len(attempts) == 4


@pytest.mark.parametrize("address", ["a@example.com", "a@mail.example.org", "a@smart.test"])
def test_test_and_demo_domains_are_never_mailed(monkeypatch, address):
    monkeypatch.setenv("EMAIL_ENABLED", "true")
    monkeypatch.setattr(smtplib, "SMTP", lambda *a, **k: pytest.fail("connected"))
    email.send_password_reset_email(address, "Name", "token")


def test_real_domains_are_still_mailed(monkeypatch):
    class Reached(Exception):
        pass

    def smtp(*args, **kwargs):
        raise Reached

    monkeypatch.setenv("EMAIL_ENABLED", "true")
    monkeypatch.setattr(smtplib, "SMTP", smtp)
    with pytest.raises(Reached):
        email.send_password_reset_email("a@gmail.com", "Name", "token")
