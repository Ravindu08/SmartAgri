"""Helpers for the cookie-based refresh flow.

One TestClient keeps a single cookie jar, so tests that act as several devices
carry each device's refresh cookie around by hand and send it explicitly.
"""

COOKIE = "smartagri_rt"
CSRF = {"X-Requested-With": "smartagri"}


def with_cookie(login_response) -> dict:
    """The login JSON plus the refresh cookie the server set."""
    data = login_response.json()
    data["refresh_cookie"] = login_response.cookies.get(COOKIE)
    assert data["refresh_cookie"], "login did not set the refresh cookie"
    return data


def refresh(client, session_or_cookie, headers=None):
    """POST /auth/refresh as the device that holds this cookie."""
    cookie = (
        session_or_cookie["refresh_cookie"]
        if isinstance(session_or_cookie, dict)
        else session_or_cookie
    )
    client.cookies.clear()
    return client.post(
        "/auth/refresh", headers={**CSRF, "Cookie": f"{COOKIE}={cookie}", **(headers or {})}
    )
