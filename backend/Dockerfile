FROM python:3.13.18-slim-trixie

WORKDIR /app

COPY --from=ghcr.io/astral-sh/uv:0.13.9 /uv /usr/local/bin/uv

# Exactly the versions in uv.lock, installed into the image's own Python.
COPY pyproject.toml uv.lock ./
RUN uv export --frozen --no-dev --no-emit-project -o /tmp/requirements.txt \
    && uv pip install --system --no-cache -r /tmp/requirements.txt \
    && rm /tmp/requirements.txt

COPY . .

# Not root. The app writes only uploaded photos and the scheduler's file; a new volume
# takes its owner from these folders. Volumes made while the containers ran as root need
# one chown (docs/runbook.md, section 4).
RUN useradd --system --uid 10001 --create-home app \
    && mkdir -p /app/uploads /beat \
    && chown app:app /app/uploads /beat
USER app

EXPOSE 8000
