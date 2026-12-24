"""Files sent or received with an email, kept as documents of the email's lead or client."""
import logging
import mimetypes
import os
import shutil
import uuid
from dataclasses import dataclass
from typing import Iterable, Optional

from sqlalchemy.orm import Session

from app.models.ops.document import Document
from app.models.sales.email_log import EmailLog

MAX_SEND_FILES = 5
# The company sender (Azure Communication Services) takes 10 MB per email after encoding,
# which adds about a third; 7 MB of files leaves room for the text.
MAX_SEND_BYTES = 7_000_000
MAX_RECEIVED_BYTES = 25 * 1024 * 1024
MIN_FREE_BYTES = 2 * 1024 ** 3

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class Attachment:
    filename: str
    content_type: str
    data: bytes


def clean_name(raw: Optional[str]) -> str:
    return os.path.basename((raw or "").replace("\\", "/")).strip()[:255]


def is_allowed(filename: str) -> bool:
    from app.routers.ops.documents import ALLOWED_DOCUMENT_EXTENSIONS

    return os.path.splitext(filename)[1].lower() in ALLOWED_DOCUMENT_EXTENSIONS


def content_type_for(filename: str) -> str:
    return mimetypes.guess_type(filename)[0] or "application/octet-stream"


def upload_dir() -> str:
    from app.routers.ops import documents as documents_router

    return documents_router.UPLOAD_DIR


def has_room(size: int) -> bool:
    folder = upload_dir()
    os.makedirs(folder, exist_ok=True)
    return shutil.disk_usage(folder).free - size >= MIN_FREE_BYTES


def store(db: Session, row: EmailLog, attachments: Iterable[Attachment], uploaded_by_id: Optional[int]) -> int:
    """Write each file and add its document; the caller commits. Returns how many were kept."""
    folder = upload_dir()
    os.makedirs(folder, exist_ok=True)
    kept = 0
    for item in attachments:
        name = clean_name(item.filename)
        if not name or not is_allowed(name) or not item.data or len(item.data) > MAX_RECEIVED_BYTES:
            continue
        if not has_room(len(item.data)):
            logger.warning("email %s: not keeping %s, the server is short of disk space", row.id, name)
            continue
        stored = f"{uuid.uuid4()}{os.path.splitext(name)[1].lower()}"
        path = os.path.join(folder, stored)
        with open(path, "wb") as handle:
            handle.write(item.data)
        db.add(Document(
            filename=name,
            stored_filename=stored,
            file_path=path,
            file_size=len(item.data),
            lead_id=row.lead_id,
            client_id=row.client_id,
            company_id=row.company_id,
            uploaded_by_id=uploaded_by_id,
            email_log_id=row.id,
        ))
        kept += 1
    return kept


def attachments_by_email(db: Session, email_ids: list[int]) -> dict[int, list[dict]]:
    if not email_ids:
        return {}
    rows = (
        db.query(Document.id, Document.email_log_id, Document.filename, Document.file_size)
        .join(EmailLog, EmailLog.id == Document.email_log_id)
        .filter(Document.email_log_id.in_(email_ids), Document.company_id == EmailLog.company_id)
        .order_by(Document.id)
        .all()
    )
    found: dict[int, list[dict]] = {}
    for doc_id, email_id, filename, size in rows:
        found.setdefault(email_id, []).append({"id": doc_id, "filename": filename, "file_size": int(size or 0)})
    return found
