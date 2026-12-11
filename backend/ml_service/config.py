"""Environment, logging and paths. Imported first by ml_service.app."""

import ssl
from pathlib import Path

from dotenv import load_dotenv

from app.core.observability import init_error_tracking, setup_logging

load_dotenv(Path(__file__).parent.parent / ".env")

# Python 3.10+ raises on unexpected TLS EOF; this flag restores the lenient behaviour.
_SSL_CTX = ssl.create_default_context()
_SSL_CTX.options |= getattr(ssl, "OP_IGNORE_UNEXPECTED_EOF", 0)

setup_logging()
init_error_tracking("ml")

MODELS_DIR = Path(__file__).parent.parent / "ai_models" / "training" / "models"
