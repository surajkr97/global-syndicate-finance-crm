"""Call recordings kept on our own server, so they outlive the phone provider's account.

Each recording is saved as uploads/recordings/<company_id>/<call_id>-<recording_sid>.mp3, and
call_logs.recording_path holds the part after uploads/recordings. The nightly backup copies the
uploads volume to Azure with the database.

recording_path is None until the recordings job (app.jobs, every 10 minutes) has copied the
file, and "" once the provider has answered that it no longer has the recording (or, for
Exotel, never made one). Exotel calls get recording_sid = their CallSid once the file is saved.
"""
from __future__ import annotations

import logging
import os
import re
import shutil
import uuid
from datetime import timedelta
from typing import Optional

from sqlalchemy.orm import Session

from app.models.core.company_settings import CompanySettings
from app.models.sales.call_log import CallLog
from app.services.sales import telephony as exotel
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
# Exotel answered calls older than this are not looked up any more.
EXOTEL_LOOKBACK = timedelta(days=7)
EXOTEL_CALL_SID = re.compile(r"[A-Za-z0-9]{16,64}")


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


def _valid_file_id(call: CallLog, file_id: str) -> bool:
    if call.provider == "exotel":
        return EXOTEL_CALL_SID.fullmatch(file_id) is not None
    return twilio_voice.RECORDING_SID.match(file_id) is not None


def save(call: CallLog, audio: bytes, file_id: Optional[str] = None) -> bool:
    """Write the MP3 and point the call at it. The caller commits."""
    file_id = file_id or call.recording_sid or ""
    if not audio or not _valid_file_id(call, file_id):
        return False
    folder = os.path.join(RECORDINGS_DIR, str(int(call.company_id)))
    os.makedirs(folder, exist_ok=True)
    if shutil.disk_usage(folder).free - len(audio) < MIN_FREE_BYTES:
        logger.warning("call %s: recording not saved, the server is short of disk space", call.id)
        return False
    name = f"{int(call.id)}-{file_id}.mp3"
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
    call.recording_sid = file_id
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


def copy_exotel_missing(db: Session, company_id: int, limit: int = BATCH) -> dict:
    """Copy recordings of answered Exotel calls from the last week. Run with the company bound as tenant."""
    row = db.query(CompanySettings).filter(CompanySettings.company_id == company_id).first()
    if not exotel.telephony_configured(row):
        return {"copied": 0, "skipped": "exotel not connected"}
    now = naive_utc_now()
    calls = (
        db.query(CallLog)
        .filter(
            CallLog.company_id == company_id,
            CallLog.provider == "exotel",
            CallLog.provider_call_id.isnot(None),
            CallLog.recording_sid.is_(None),
            CallLog.recording_path.is_(None),
            CallLog.duration_seconds > 0,
            CallLog.created_at >= now - EXOTEL_LOOKBACK,
        )
        .order_by(CallLog.id.desc())
        .limit(limit)
        .all()
    )
    copied = failed = gone = 0
    for call in calls:
        sid = (call.provider_call_id or "").strip()
        if not EXOTEL_CALL_SID.fullmatch(sid):
            call.recording_path = GONE
            db.commit()
            gone += 1
            continue
        try:
            url = exotel.exotel_recording_url(row, sid)
        except exotel.ExotelRecordingError as exc:
            failed += 1
            if exc.status_code in (401, 403):
                logger.warning("company %s: Exotel refused the API keys; stopping this run", company_id)
                break
            continue
        except Exception:
            logger.exception("call %s: could not ask Exotel for the recording", call.id)
            failed += 1
            continue
        audio = None
        if url:
            try:
                audio = exotel.fetch_exotel_recording(row, url)
            except exotel.ExotelRecordingError as exc:
                if exc.status_code >= 500:
                    failed += 1
                    continue
                if exc.status_code in (400, 413):
                    logger.warning("call %s: Exotel recording not downloaded (%s)", call.id, exc.status_code)
            except Exception:
                logger.exception("call %s: could not download the recording from Exotel", call.id)
                failed += 1
                continue
        if not audio:
            # Exotel may still be finishing the file; give up only once the call is old.
            if call.created_at is not None and now - call.created_at < GONE_AFTER:
                continue
            call.recording_path = GONE
            db.commit()
            gone += 1
            continue
        if not save(call, audio, file_id=sid):
            failed += 1
            break
        if call.recording_duration_seconds is None:
            call.recording_duration_seconds = call.duration_seconds
        db.commit()
        copied += 1
    return {"copied": copied, "failed": failed, "gone": gone}
