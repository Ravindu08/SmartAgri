"""
Email sending service.
When EMAIL_ENABLED=false (or SMTP vars not set), emails are printed to the console
so the feature works in local dev without a real SMTP account.
"""

import logging
import os
import smtplib
import ssl
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from html import escape

logger = logging.getLogger(__name__)

SMTP_TIMEOUT_SECONDS = 15


def _is_enabled() -> bool:
    return os.getenv("EMAIL_ENABLED", "true").lower() == "true"


def _send(
    to_email: str,
    subject: str,
    html_body: str,
    otp_code: str | None = None,
    reply_to: str | None = None,
) -> None:
    if not _is_enabled():
        print(f"\n{'=' * 60}")
        print("[EMAIL — console fallback]")
        print(f"To:      {to_email}")
        print(f"Subject: {subject}")
        if otp_code:
            print(f"Code:    {otp_code}")
        print("=" * 60 + "\n")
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


def send_verification_email(to_email: str, full_name: str, code: str) -> None:
    subject = "Your SmartAgri verification code"
    html = f"""
    <div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:32px 24px;background:#f9f9f9">
      <div style="background:#fff;border-radius:10px;padding:32px;border:1px solid #e0e0e0">
        <div style="text-align:center;margin-bottom:24px">
          <span style="font-size:32px">🌿</span>
          <h2 style="color:#1a7a4a;margin:8px 0 0">SmartAgri</h2>
        </div>
        <h3 style="color:#111;margin-bottom:8px">Hi {escape(full_name)},</h3>
        <p style="color:#555;line-height:1.6">
          Welcome to SmartAgri! Use the code below to verify your email address.
        </p>
        <div style="text-align:center;margin:32px 0">
          <div style="display:inline-block;background:#f0faf5;border:2px solid #1a7a4a;
                      border-radius:10px;padding:18px 40px">
            <span style="font-size:38px;font-weight:700;letter-spacing:10px;
                         color:#1a7a4a;font-family:monospace">{code}</span>
          </div>
        </div>
        <p style="color:#888;font-size:13px;text-align:center">
          This code expires in <strong>10 minutes</strong>. Do not share it with anyone.
        </p>
        <hr style="border:none;border-top:1px solid #eee;margin:24px 0">
        <p style="color:#aaa;font-size:12px;text-align:center">
          If you did not create a SmartAgri account, you can safely ignore this email.
        </p>
      </div>
    </div>
    """
    _send(to_email, subject, html, otp_code=code)


def send_order_event_email_quietly(
    to_email: str, full_name: str, event: str, crop_name: str, order_link: str
) -> None:
    """Background-task wrapper: an email failure must never affect the order action that triggered it."""
    send_quietly(send_order_event_email, to_email, full_name, event, crop_name, order_link)


def send_order_event_email(
    to_email: str, full_name: str, event: str, crop_name: str, order_link: str
) -> None:
    event_labels = {
        "order_created": (
            "New Purchase Request",
            "A trader has placed a purchase request for your listing.",
        ),
        "order_confirmed": ("Order Confirmed", "The seller has confirmed your order."),
        "order_rejected": ("Order Rejected", "The seller has declined your order request."),
        "order_delivered": (
            "Order Marked Delivered",
            "The seller has marked your order as delivered.",
        ),
        "order_completed": (
            "Order Completed",
            "The buyer has confirmed receipt. The order is now complete.",
        ),
        "counter_accepted": (
            "Counter-Offer Accepted",
            "The buyer accepted your counter-offer, so the order is confirmed.",
        ),
        "counter_offer": (
            "Counter-Offer Received",
            "You have received a counter-offer on your order.",
        ),
        "payment_received": ("Payment Received", "The buyer has completed payment for this order."),
    }
    label, body_text = event_labels.get(
        event, ("Order Update", "Your order status has been updated.")
    )
    subject = f"SmartAgri — {label}: {crop_name}"
    url = f"{_frontend_url()}{order_link}"
    html = f"""
    <div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:32px 24px;background:#f9f9f9">
      <div style="background:#fff;border-radius:10px;padding:32px;border:1px solid #e0e0e0">
        <div style="text-align:center;margin-bottom:24px">
          <span style="font-size:32px">🌿</span>
          <h2 style="color:#1a7a4a;margin:8px 0 0">SmartAgri</h2>
        </div>
        <h3 style="color:#111;margin-bottom:8px">Hi {escape(full_name)},</h3>
        <p style="color:#555;line-height:1.6">{body_text}</p>
        <p style="color:#555;line-height:1.6"><strong>Item:</strong> {escape(crop_name)}</p>
        <div style="text-align:center;margin:28px 0">
          <a href="{url}"
             style="background:#1a7a4a;color:#fff;padding:13px 32px;border-radius:7px;
                    text-decoration:none;font-weight:600;font-size:15px;display:inline-block">
            View Order
          </a>
        </div>
        <hr style="border:none;border-top:1px solid #eee;margin:24px 0">
        <p style="color:#aaa;font-size:12px;text-align:center">SmartAgri — Agribusiness Platform for Sri Lanka</p>
      </div>
    </div>
    """
    _send(to_email, subject, html)


def send_password_reset_email(to_email: str, full_name: str, token: str) -> None:
    url = f"{_frontend_url()}/reset-password?token={token}"
    subject = "Reset your SmartAgri password"
    html = f"""
    <div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:32px 24px;background:#f9f9f9">
      <div style="background:#fff;border-radius:10px;padding:32px;border:1px solid #e0e0e0">
        <div style="text-align:center;margin-bottom:24px">
          <span style="font-size:32px">🌿</span>
          <h2 style="color:#1a7a4a;margin:8px 0 0">SmartAgri</h2>
        </div>
        <h3 style="color:#111;margin-bottom:8px">Hi {escape(full_name)},</h3>
        <p style="color:#555;line-height:1.6">
          We received a request to reset your SmartAgri password. Click the button below to choose a new password.
          This link expires in <strong>1 hour</strong>.
        </p>
        <div style="text-align:center;margin:28px 0">
          <a href="{url}"
             style="background:#1a7a4a;color:#fff;padding:13px 32px;border-radius:7px;
                    text-decoration:none;font-weight:600;font-size:15px;display:inline-block">
            Reset Password
          </a>
        </div>
        <p style="color:#888;font-size:13px">
          Or copy this link into your browser:<br>
          <span style="color:#1a7a4a;word-break:break-all">{url}</span>
        </p>
        <hr style="border:none;border-top:1px solid #eee;margin:24px 0">
        <p style="color:#aaa;font-size:12px;text-align:center">
          If you did not request a password reset, you can safely ignore this email.
          Your password will not change.
        </p>
      </div>
    </div>
    """
    _send(to_email, subject, html)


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
    to_email: str, full_name: str, original_subject: str, reply: str
) -> None:
    subject = f"SmartAgri — Reply to your feedback: {original_subject}"
    html = f"""
    <div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:32px 24px;background:#f9f9f9">
      <div style="background:#fff;border-radius:10px;padding:32px;border:1px solid #e0e0e0">
        <div style="text-align:center;margin-bottom:24px">
          <span style="font-size:32px">🌿</span>
          <h2 style="color:#1a7a4a;margin:8px 0 0">SmartAgri</h2>
        </div>
        <h3 style="color:#111;margin-bottom:8px">Hi {escape(full_name)},</h3>
        <p style="color:#555;line-height:1.6">
          An admin replied to your feedback "<strong>{escape(original_subject)}</strong>":
        </p>
        <div style="background:#f0faf5;border-left:3px solid #1a7a4a;border-radius:6px;padding:14px 16px;margin:20px 0;color:#333;white-space:pre-wrap">
          {escape(reply)}
        </div>
        <hr style="border:none;border-top:1px solid #eee;margin:24px 0">
        <p style="color:#aaa;font-size:12px;text-align:center">SmartAgri — Agribusiness Platform for Sri Lanka</p>
      </div>
    </div>
    """
    _send(to_email, subject, html)
