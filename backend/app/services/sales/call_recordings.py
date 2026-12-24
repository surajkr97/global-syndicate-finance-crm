"""Call recordings kept on our own server, so they outlive the phone provider's account.

Each recording is saved as uploads/recordings/<company_id>/<call_id>-<recording_sid>.mp3, and
call_logs.recording_path holds the part after uploads/recordings. The nightly backup copies the
uploads volume to Azure with the database.

recording_path is None until the recordings job (app.jobs, every 10 minutes) has copied the
file, and "" once Twilio has answered that it no longer has the recording.
"""
from __future__ import annotations

import logging
import os
import shutil
import uuid
from datetime import timedelta
from typing import Optional

from sqlalchemy.orm import Session

from app.models.core.company_settings import CompanySettings
from app.models.sales.call_log import CallLog
from app.services.sales import twilio_voice
from app.services.sales.activity_parents import naive_utc_now

logger = logging.getLogger("app.recordings")

RECORDINGS_DIR = "uploads/recordings"
MIN_FREE_BYTES = 2 * 1024 ** 3
BATCH = 50
GONE = ""
# Right after a call Twilio may still be finishing the file, so a missing recording counts as
# gone only once the call is this old.
GONE_AFTER = timedelta(hours=1)


def stored_file(call: CallLog) -> Optional[str]:
    """Full path of the saved MP3, or None when there is no copy on disk."""
    if not call.recording_path:
        return None
    root = os.path.realpath(RECORDINGS_DIR)
    path = os.path.realpath(os.path.join(root, call.recording_path))
    if not path.startswith(root + os.sep) or not os.path.isfile(path):
        return None
    return path


def is_gone(call: CallLog) -> bool:
    return call.recording_path == GONE


def save(call: CallLog, audio: bytes) -> bool:
    """Write the MP3 and point the call at it. The caller commits."""
    if not audio or not twilio_voice.RECORDING_SID.match(call.recording_sid or ""):
        return False
    folder = os.path.join(RECORDINGS_DIR, str(int(call.company_id)))
    os.makedirs(folder, exist_ok=True)
    if shutil.disk_usage(folder).free - len(audio) < MIN_FREE_BYTES:
        logger.warning("call %s: recording not saved, the server is short of disk space", call.id)
        return False
    name = f"{int(call.id)}-{call.recording_sid}.mp3"
    final = os.path.join(folder, name)
    partial = f"{final}.{uuid.uuid4().hex}.part"
    try:
        with open(partial, "wb") as handle:
            handle.write(audio)
            handle.flush()
            os.fsync(handle.fileno())
        os.replace(partial, final)
    finally:
        if os.path.exists(partial):
            os.remove(partial)
    call.recording_path = f"{int(call.company_id)}/{name}"
    return True


def copy_missing(db: Session, company_id: int, limit: int = BATCH) -> dict:
    """Copy recordings we only have at Twilio, newest first. Run with the company bound as tenant."""
    row = db.query(CompanySettings).filter(CompanySettings.company_id == company_id).first()
    if not twilio_voice.twilio_configured(row):
        return {"copied": 0, "skipped": "twilio not connected"}
    calls = (
        db.query(CallLog)
        .filter(
            CallLog.company_id == company_id,
            CallLog.provider == "twilio",
            CallLog.recording_sid.isnot(None),
            CallLog.recording_path.is_(None),
        )
        .order_by(CallLog.id.desc())
        .limit(limit)
        .all()
    )
    copied = failed = gone = 0
    for call in calls:
        try:
            audio = twilio_voice.fetch_recording(row, call.recording_sid)
        except twilio_voice.RecordingUnavailable as exc:
            if exc.status_code in (401, 403):
                logger.warning("company %s: Twilio refused the recording keys; stopping this run", company_id)
                failed += 1
                break
            if call.created_at is not None and naive_utc_now() - call.created_at < GONE_AFTER:
                failed += 1
                continue
            call.recording_path = GONE
            db.commit()
            gone += 1
            continue
        except Exception:
            logger.exception("call %s: could not download the recording from Twilio", call.id)
            failed += 1
            continue
        if not save(call, audio):
            failed += 1
            break
        db.commit()
        copied += 1
    return {"copied": copied, "failed": failed, "gone": gone}
