# 0006. Observability: hosted services, off by default, no private data

Date: 2026-12-10. Status: accepted.

## Context
Nothing reported an outage or a crash, and logs could not be followed from nginx to a service. The server is a small
VM (4 GB), most of it used by the model.

## Decision
- Hosted free tiers do the storing: Sentry for errors, Grafana Cloud for metrics. Only a small sender
  (Grafana Alloy) runs on the server, in an opt-in Compose profile.
- Everything that talks to an outside service is off until its setting is filled in.
- nginx sets one request ID and passes it to both services; the backend does not call the ML service.
- The browser sends reports to our own `/api/error-report`, which forwards them. The content security policy stays
  `'self'` and Sentry does not see visitors' addresses. Ad blockers do not block it.
- Reports carry no request bodies, headers, query strings, local variables, breadcrumbs, user or Celery job
  arguments. Log lines and error text are scrubbed of e-mail addresses, phone numbers and tokens.
- Job timings are read from `job_runs` by the backend, so the worker serves no port.

## Consequences
- Scrubbing is by pattern: a name typed into a form could still appear in an unexpected error message.
- Reports lack breadcrumbs and variables, so some bugs take longer to understand.
- The outside uptime check and the Azure budget alert are accounts, set up by the owner.
