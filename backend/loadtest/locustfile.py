"""Load test for the two busiest public requests: the crop prediction and the
marketplace list. Run it only against a test stack on this computer:

    cd backend
    uv run locust -f loadtest/locustfile.py --headless -u 20 -r 5 -t 1m --host http://localhost

It adds 50 listings for the run and removes them afterwards. E2E_ADMIN_EMAIL and
E2E_ADMIN_PASSWORD, when set, are used to delete the account that owned them.
The run ends with exit code 1 when a target below is missed.
"""

import os
import random
import secrets
from urllib.parse import urlsplit

import requests
from locust import HttpUser, between, events, task

LISTINGS = 50

# 95th percentile in milliseconds, and the share of requests that may fail.
P95_TARGETS = {"POST /predict/full": 800, "GET /api/marketplace/listings": 300}
MAX_FAILURE_RATIO = 0.01

_seeded: dict = {}


def _sign_in(host, email, password):
    res = requests.post(f"{host}/auth/login", json={"email": email, "password": password})
    res.raise_for_status()
    return res.json()


@events.test_start.add_listener
def seed(environment, **_):
    host = environment.host.rstrip("/")
    if urlsplit(host).hostname not in ("localhost", "127.0.0.1"):
        environment.runner.quit()
        raise SystemExit("The load test only runs against this computer.")
    email = f"load-{secrets.token_hex(4)}@example.com"
    password = f"Load-{secrets.token_urlsafe(12)}"
    requests.post(
        f"{host}/auth/register",
        json={
            "full_name": "Load Test",
            "email": email,
            "password": password,
            "roles": ["Land Owner"],
        },
    ).raise_for_status()
    account = _sign_in(host, email, password)
    headers = {"Authorization": f"Bearer {account['access_token']}"}
    _seeded.update(host=host, headers=headers, user_id=account["user"]["id"], listings=[])
    for n in range(LISTINGS):
        res = requests.post(
            f"{host}/api/marketplace/listings",
            headers=headers,
            json={
                "crop_name": f"Load test crop {n}",
                "crop_type": "Vegetable",
                "quantity": 100,
                "unit": "kg",
                "price_per_unit": 150 + n,
                "location": "Kandy",
            },
        )
        res.raise_for_status()
        _seeded["listings"].append(res.json()["id"])


@events.test_stop.add_listener
def clean_up(environment, **_):
    if not _seeded:
        return
    host = _seeded["host"]
    for listing in _seeded["listings"]:
        requests.delete(f"{host}/api/marketplace/listings/{listing}", headers=_seeded["headers"])
    email, password = os.getenv("E2E_ADMIN_EMAIL"), os.getenv("E2E_ADMIN_PASSWORD")
    if email and password:
        token = _sign_in(host, email, password)["access_token"]
        requests.delete(
            f"{host}/api/admin/users/{_seeded['user_id']}",
            headers={"Authorization": f"Bearer {token}"},
        )


@events.quitting.add_listener
def check_targets(environment, **_):
    missed = []
    total = environment.stats.total
    if total.num_requests == 0:
        missed.append("no requests were made")
    if total.fail_ratio > MAX_FAILURE_RATIO:
        missed.append(f"{total.fail_ratio:.1%} of requests failed")
    for name, limit in P95_TARGETS.items():
        method, path = name.split(" ")
        got = environment.stats.get(path, method).get_response_time_percentile(0.95)
        if not got or got > limit:
            missed.append(f"{name}: 95th percentile {got} ms, target {limit} ms")
    for line in missed:
        print(f"TARGET MISSED: {line}")
    environment.process_exit_code = 1 if missed else 0


class Visitor(HttpUser):
    wait_time = between(1, 3)

    @task(3)
    def marketplace(self):
        self.client.get("/api/marketplace/listings", name="/api/marketplace/listings")

    @task(1)
    def predict(self):
        # New numbers each time, so the model runs instead of the cache answering.
        self.client.post(
            "/predict/full",
            name="/predict/full",
            json={
                "Soil_Type": "Alluvial",
                "Agro_Zone": "Wet Zone",
                "Irrigation": random.choice(["Rainfed", "Irrigated", "Supplemental"]),
                "Season": random.choice(["Maha", "Yala"]),
                "N": round(random.uniform(40, 120), 1),
                "P": round(random.uniform(20, 70), 1),
                "K": round(random.uniform(25, 70), 1),
                "Temperature": round(random.uniform(24, 30), 1),
                "Rainfall": round(random.uniform(900, 1800), 1),
                "pH": round(random.uniform(5.5, 7), 2),
                "Humidity": round(random.uniform(65, 85), 1),
            },
        )
