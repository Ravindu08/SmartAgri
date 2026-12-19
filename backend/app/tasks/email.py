"""The worker's e-mail task."""

from app.core.celery_app import celery_app
from app.services import email

# Only these may be named in a queued message.
SENDERS = {
    func.__name__: func
    for func in (
        email.send_verification_email,
        email.send_email_change_email,
        email.send_password_reset_email,
        email.send_order_event_email,
        email.send_contact_message_email,
        email.send_feedback_reply_email,
        email.send_account_deletion_email,
        email.send_alert_email,
    )
}


# SMTP errors are OSErrors too. Waits 30 s, 60 s and 120 s before giving up.
@celery_app.task(
    name="email.send",
    autoretry_for=(OSError,),
    retry_backoff=30,
    retry_jitter=False,
    max_retries=3,
)
def send_email(sender: str, args: list) -> None:
    SENDERS[sender](*args)
