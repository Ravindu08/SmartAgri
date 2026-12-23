"""
Email sending service.
When EMAIL_ENABLED=false (or SMTP vars not set), emails are printed to the console
so the feature works in local dev without a real SMTP account.
"""

import logging
import os
import smtplib
import ssl
import sys
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from html import escape

from app.services.email_texts import long_date, texts_for
from app.utils.names import crop_name, district_name

logger = logging.getLogger(__name__)

SMTP_TIMEOUT_SECONDS = 15

# Reserved for tests and demos: nothing is ever really sent to these.
_BLOCKED_DOMAINS = (
    "example.com",
    "example.org",
    "example.net",
    "example",
    "test",
    "invalid",
    "localhost",
)


def _is_blocked(to_email: str) -> bool:
    domain = to_email.rsplit("@", 1)[-1].strip().lower().rstrip(".")
    return any(domain == d or domain.endswith(f".{d}") for d in _BLOCKED_DOMAINS)


def is_enabled() -> bool:
    return os.getenv("EMAIL_ENABLED", "true").lower() == "true"


def _console(line: str) -> None:
    """A Windows pipe is not UTF-8: Sinhala or Tamil there must not stop the code printing."""
    # Inside the Celery worker stdout is a logging proxy with no encoding at all.
    encoding = getattr(sys.stdout, "encoding", None) or "utf-8"
    print(line.encode(encoding, "replace").decode(encoding))


def _send(
    to_email: str,
    subject: str,
    html_body: str,
    otp_code: str | None = None,
    reply_to: str | None = None,
) -> None:
    if not is_enabled():
        _console(f"\n{'=' * 60}")
        _console("[EMAIL — console fallback]")
        _console(f"To:      {to_email}")
        _console(f"Subject: {subject}")
        if otp_code:
            _console(f"Code:    {otp_code}")
        _console("=" * 60 + "\n")
        return

    if _is_blocked(to_email):
        logger.warning("e-mail to a test or demo domain was not sent")
        return

    host = os.getenv("SMTP_HOST", "smtp.gmail.com")
    port = int(os.getenv("SMTP_PORT", "587"))
    user = os.getenv("SMTP_USER", "")
    password = os.getenv("SMTP_PASSWORD", "")
    from_name = os.getenv("EMAILS_FROM_NAME", "SmartAgri")
    from_email = os.getenv("EMAILS_FROM_EMAIL", user)

    msg = MIMEMultipart("alternative")
    msg["Subject"] = " ".join(subject.split())  # user text (crop names) must not add header lines
    msg["From"] = f"{from_name} <{from_email}>"
    msg["To"] = to_email
    if reply_to:
        msg["Reply-To"] = reply_to
    msg.attach(MIMEText(html_body, "html"))

    context = ssl.create_default_context()
    with smtplib.SMTP(host, port, timeout=SMTP_TIMEOUT_SECONDS) as server:
        server.ehlo()
        server.starttls(context=context)
        server.login(user, password)
        server.sendmail(from_email, to_email, msg.as_string())


def _frontend_url() -> str:
    return os.getenv("FRONTEND_URL", "http://localhost:5173").rstrip("/")


def send_quietly(send_func, *args) -> None:
    """Background-task wrapper: a mail failure is logged, never raised."""
    try:
        send_func(*args)
    except Exception:
        logger.warning("%s failed", getattr(send_func, "__name__", "email send"), exc_info=True)


def _send_code(to_email: str, full_name: str, code: str, lang: str, kind: str) -> None:
    t = texts_for(lang)
    html = f"""
    <div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:32px 24px;background:#f9f9f9">
      <div style="background:#fff;border-radius:10px;padding:32px;border:1px solid #e0e0e0">
        <div style="text-align:center;margin-bottom:24px">
          <span style="font-size:32px">🌿</span>
          <h2 style="color:#1a7a4a;margin:8px 0 0">SmartAgri</h2>
        </div>
        <h3 style="color:#111;margin-bottom:8px">{t["hi"].format(name=escape(full_name))}</h3>
        <p style="color:#555;line-height:1.6">
          {t[f"{kind}_intro"]}
        </p>
        <div style="text-align:center;margin:32px 0">
          <div style="display:inline-block;background:#f0faf5;border:2px solid #1a7a4a;
                      border-radius:10px;padding:18px 40px">
            <span style="font-size:38px;font-weight:700;letter-spacing:10px;
                         color:#1a7a4a;font-family:monospace">{code}</span>
          </div>
        </div>
        <p style="color:#888;font-size:13px;text-align:center">
          {t["verify_expires"]}
        </p>
        <hr style="border:none;border-top:1px solid #eee;margin:24px 0">
        <p style="color:#aaa;font-size:12px;text-align:center">
          {t[f"{kind}_ignore"]}
        </p>
      </div>
    </div>
    """
    _send(to_email, t[f"{kind}_subject"], html, otp_code=code)


def send_verification_email(to_email: str, full_name: str, code: str, lang: str = "en") -> None:
    _send_code(to_email, full_name, code, lang, "verify")


def send_email_change_email(to_email: str, full_name: str, code: str, lang: str = "en") -> None:
    """To the address an account is moving to. It moves only once this code is entered."""
    _send_code(to_email, full_name, code, lang, "change")


_ORDER_EVENTS = (
    "order_created",
    "order_confirmed",
    "order_rejected",
    "order_delivered",
    "order_completed",
    "counter_accepted",
    "counter_offer",
    "new_offer",
    "order_cancelled",
    "order_expired",
    "payment_received",
)


def send_order_event_email(
    to_email: str,
    full_name: str,
    event: str,
    crop_name: str,
    order_link: str,
    lang: str = "en",
) -> None:
    t = texts_for(lang)
    key = event if event in _ORDER_EVENTS else "order_update"
    subject = t["order_subject"].format(label=t[key], item=crop_name)
    url = f"{_frontend_url()}{order_link}"
    html = f"""
    <div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:32px 24px;background:#f9f9f9">
      <div style="background:#fff;border-radius:10px;padding:32px;border:1px solid #e0e0e0">
        <div style="text-align:center;margin-bottom:24px">
          <span style="font-size:32px">🌿</span>
          <h2 style="color:#1a7a4a;margin:8px 0 0">SmartAgri</h2>
        </div>
        <h3 style="color:#111;margin-bottom:8px">{t["hi"].format(name=escape(full_name))}</h3>
        <p style="color:#555;line-height:1.6">{t[key + "_body"]}</p>
        <p style="color:#555;line-height:1.6"><strong>{t["order_item"]}</strong> {escape(crop_name)}</p>
        <div style="text-align:center;margin:28px 0">
          <a href="{url}"
             style="background:#1a7a4a;color:#fff;padding:13px 32px;border-radius:7px;
                    text-decoration:none;font-weight:600;font-size:15px;display:inline-block">
            {t["order_view"]}
          </a>
        </div>
        <hr style="border:none;border-top:1px solid #eee;margin:24px 0">
        <p style="color:#aaa;font-size:12px;text-align:center">{t["footer"]}</p>
      </div>
    </div>
    """
    _send(to_email, subject, html)


def send_account_deletion_email(
    to_email: str, full_name: str, delete_on: str, lang: str = "en"
) -> None:
    t = texts_for(lang)
    url = f"{_frontend_url()}/login"
    requested = t["deletion_requested"].format(date=escape(long_date(delete_on, lang)))
    change = t["deletion_change"].format(
        sign_in=f'<a href="{url}">{t["deletion_sign_in"]}</a>', keep=t["deletion_keep"]
    )
    html = f"""
    <div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:32px 24px">
      <h2 style="color:#1a7a4a">SmartAgri</h2>
      <p>{t["hi"].format(name=escape(full_name))}</p>
      <p>{requested}</p>
      <p>{change}</p>
    </div>
    """
    _send(to_email, t["deletion_subject"], html)


def send_alert_email(
    to_email: str, full_name: str, kind: str, params: dict, lang: str = "en"
) -> None:
    """The e-mails the app sends on its own: kind is rain, expiring, reminder or digest."""
    t = texts_for(lang)
    values, rows, link = {}, [], "/marketplace"
    if kind == "rain":
        values = {"district": district_name(params["district"], lang), "mm": params["mm"]}
        link = "/wx"
    elif kind == "expiring":
        values = {"item": params["item"]}
        link = params["link"]
    elif kind == "reminder":
        values = {"date": long_date(params["date"], lang)}
        rows = [f"{crop_name(crop, lang)}: {count}" for crop, count in params["tasks"]]
        link = "/landowner/cultivations"
    elif kind == "digest":
        values = {"count": params["count"]}
        rows = [f"{name} — {place}" if place else name for name, place in params["items"]]
    # Crop names and places are typed by users: escaped in the page, plain in the subject.
    subject = t[f"{kind}_subject"].format(**values)
    body = t[f"{kind}_body"].format(**{k: escape(str(v)) for k, v in values.items()})
    listed = "".join(f"<li>{escape(row)}</li>" for row in rows)
    html = f"""
    <div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:32px 24px">
      <h2 style="color:#1a7a4a">SmartAgri</h2>
      <p>{t["hi"].format(name=escape(full_name))}</p>
      <p style="line-height:1.6">{body}</p>
      {f'<ul style="line-height:1.8">{listed}</ul>' if listed else ""}
      <p><a href="{_frontend_url()}{link}" style="color:#1a7a4a;font-weight:600">{t[kind + "_button"]}</a></p>
      <hr style="border:none;border-top:1px solid #eee;margin:24px 0">
      <p style="color:#888;font-size:12px">{t["alerts_off"]}<br>{t["footer"]}</p>
    </div>
    """
    _send(to_email, subject, html)


def send_password_reset_email(to_email: str, full_name: str, token: str, lang: str = "en") -> None:
    t = texts_for(lang)
    url = f"{_frontend_url()}/reset-password?token={token}"
    html = f"""
    <div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:32px 24px;background:#f9f9f9">
      <div style="background:#fff;border-radius:10px;padding:32px;border:1px solid #e0e0e0">
        <div style="text-align:center;margin-bottom:24px">
          <span style="font-size:32px">🌿</span>
          <h2 style="color:#1a7a4a;margin:8px 0 0">SmartAgri</h2>
        </div>
        <h3 style="color:#111;margin-bottom:8px">{t["hi"].format(name=escape(full_name))}</h3>
        <p style="color:#555;line-height:1.6">
          {t["reset_intro"]}
        </p>
        <div style="text-align:center;margin:28px 0">
          <a href="{url}"
             style="background:#1a7a4a;color:#fff;padding:13px 32px;border-radius:7px;
                    text-decoration:none;font-weight:600;font-size:15px;display:inline-block">
            {t["reset_button"]}
          </a>
        </div>
        <p style="color:#888;font-size:13px">
          {t["reset_copy"]}<br>
          <span style="color:#1a7a4a;word-break:break-all">{url}</span>
        </p>
        <hr style="border:none;border-top:1px solid #eee;margin:24px 0">
        <p style="color:#aaa;font-size:12px;text-align:center">
          {t["reset_ignore"]}
        </p>
      </div>
    </div>
    """
    _send(to_email, t["reset_subject"], html)


def send_contact_message_email(name: str, from_email: str, subject: str, message: str) -> None:
    admin_email = os.getenv("EMAILS_FROM_EMAIL") or os.getenv("SMTP_USER", "")
    safe_subject = " ".join(subject.split())  # strip newlines so it can't inject mail headers
    html = f"""
    <div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:32px 24px;background:#f9f9f9">
      <div style="background:#fff;border-radius:10px;padding:32px;border:1px solid #e0e0e0">
        <div style="text-align:center;margin-bottom:24px">
          <span style="font-size:32px">📧</span>
          <h2 style="color:#1a7a4a;margin:8px 0 0">New Contact Message</h2>
        </div>
        <p style="color:#555;line-height:1.6"><strong>From:</strong> {escape(name)} ({escape(from_email)})</p>
        <p style="color:#555;line-height:1.6"><strong>Subject:</strong> {escape(safe_subject)}</p>
        <hr style="border:none;border-top:1px solid #eee;margin:16px 0">
        <p style="color:#333;line-height:1.6;white-space:pre-wrap">{escape(message)}</p>
      </div>
    </div>
    """
    _send(admin_email, f"SmartAgri Contact: {safe_subject}", html, reply_to=from_email)


def send_feedback_reply_email(
    to_email: str, full_name: str, original_subject: str, reply: str, lang: str = "en"
) -> None:
    t = texts_for(lang)
    subject = t["feedback_subject"].format(subject=original_subject)
    html = f"""
    <div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:32px 24px;background:#f9f9f9">
      <div style="background:#fff;border-radius:10px;padding:32px;border:1px solid #e0e0e0">
        <div style="text-align:center;margin-bottom:24px">
          <span style="font-size:32px">🌿</span>
          <h2 style="color:#1a7a4a;margin:8px 0 0">SmartAgri</h2>
        </div>
        <h3 style="color:#111;margin-bottom:8px">{t["hi"].format(name=escape(full_name))}</h3>
        <p style="color:#555;line-height:1.6">
          {t["feedback_intro"].format(subject=escape(original_subject))}
        </p>
        <div style="background:#f0faf5;border-left:3px solid #1a7a4a;border-radius:6px;padding:14px 16px;margin:20px 0;color:#333;white-space:pre-wrap">
          {escape(reply)}
        </div>
        <hr style="border:none;border-top:1px solid #eee;margin:24px 0">
        <p style="color:#aaa;font-size:12px;text-align:center">{t["footer"]}</p>
      </div>
    </div>
    """
    _send(to_email, subject, html)
