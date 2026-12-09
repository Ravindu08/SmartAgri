"""Environment, logging and paths. Imported first by ml_service.app."""

import logging
import ssl
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).parent.parent / ".env")

# Python 3.10+ raises on unexpected TLS EOF; this flag restores the lenient behaviour.
_SSL_CTX = ssl.create_default_context()
_SSL_CTX.options |= getattr(ssl, "OP_IGNORE_UNEXPECTED_EOF", 0)

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")

MODELS_DIR = Path(__file__).parent.parent / "ai_models" / "training" / "models"
