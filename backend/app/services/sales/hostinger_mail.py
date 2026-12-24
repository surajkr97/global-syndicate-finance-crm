"""Hostinger mailboxes over IMAP and SMTP, signed in with a rep's own address and password.

Servers and ports are Hostinger's published settings (https://docs.hostinger.com/emails/setup-devices):
IMAP imap.hostinger.com:993 and SMTP smtp.hostinger.com:465, both SSL, username = full address.
Only messages that involve a known lead or client are downloaded; the rest are never read past
their address headers. Messages already in the CRM are not downloaded again.
"""
import email
import email.policy
import html
import imaplib
import logging
import re
import smtplib
import ssl
import time
from dataclasses import dataclass
from datetime import date, datetime, timezone
from email.message import EmailMessage
from email.utils import formatdate, getaddresses, make_msgid, parsedate_to_datetime
from typing import Callable, Iterator, Optional

IMAP_HOST = "imap.hostinger.com"
IMAP_PORT = 993
SMTP_HOST = "smtp.hostinger.com"
SMTP_PORT = 465
TIMEOUT_SECONDS = 20
MAX_PER_FOLDER = 300
MAX_BODY_CHARS = 50_000
SENT_FALLBACKS = ("Sent", "INBOX.Sent", "Sent Items", "Sent Messages")
MONTHS = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")
HEADER_FIELDS = "(BODY.PEEK[HEADER.FIELDS (FROM TO CC SUBJECT DATE MESSAGE-ID)])"
# Pictures placed inside the text below this size are signature logos, not documents.
INLINE_LOGO_BYTES = 50 * 1024

logger = logging.getLogger(__name__)


class MailboxAuthError(Exception):
    """Hostinger refused the address or password."""


class MailboxUnavailable(Exception):
    """Hostinger could not be reached; worth trying again later."""


@dataclass(frozen=True)
class FetchedMessage:
    message_id: str
    from_email: str
    to_emails: list[str]
    cc_emails: list[str]
    subject: str
    body: str
    sent_at: Optional[datetime]
    attachments: tuple = ()  # (filename, content_type, bytes)


def _context() -> ssl.SSLContext:
    return ssl.create_default_context()


def _imap(address: str, password: str) -> imaplib.IMAP4_SSL:
    try:
        conn = imaplib.IMAP4_SSL(IMAP_HOST, IMAP_PORT, ssl_context=_context(), timeout=TIMEOUT_SECONDS)
    except (OSError, imaplib.IMAP4.error) as exc:
        raise MailboxUnavailable("Hostinger email could not be reached") from exc
    try:
        conn.login(address, password)
    except imaplib.IMAP4.abort as exc:
        _logout(conn)
        raise MailboxUnavailable("Hostinger email could not be reached") from exc
    except imaplib.IMAP4.error as exc:
        _logout(conn)
        raise MailboxAuthError("Hostinger did not accept this email address or password") from exc
    except OSError as exc:
        _logout(conn)
        raise MailboxUnavailable("Hostinger email could not be reached") from exc
    return conn


def _logout(conn) -> None:
    try:
        conn.logout()
    except Exception:  # noqa: BLE001 — the connection is being dropped anyway
        pass


def _smtp(address: str, password: str) -> smtplib.SMTP_SSL:
    try:
        conn = smtplib.SMTP_SSL(SMTP_HOST, SMTP_PORT, timeout=TIMEOUT_SECONDS, context=_context())
    except OSError as exc:
        raise MailboxUnavailable("Hostinger email could not be reached") from exc
    try:
        conn.login(address, password)
    except smtplib.SMTPAuthenticationError as exc:
        _quit(conn)
        raise MailboxAuthError("Hostinger did not accept this email address or password") from exc
    except OSError as exc:
        _quit(conn)
        raise MailboxUnavailable("Hostinger email could not be reached") from exc
    return conn


def _quit(conn) -> None:
    try:
        conn.quit()
    except Exception:  # noqa: BLE001 — the connection is being dropped anyway
        pass


def verify_login(address: str, password: str) -> None:
    """Sign in to both servers once, so a wrong password is caught before it is saved."""
    _logout(_imap(address, password))
    _quit(_smtp(address, password))


def _html_to_text(markup: str) -> str:
    text = re.sub(r"(?is)<(script|style).*?</\1>", " ", markup or "")
    text = re.sub(r"(?i)<br\s*/?>|</p>|</div>|</li>|</tr>", "\n", text)
    text = re.sub(r"<[^>]+>", " ", text)
    text = html.unescape(text)
    text = re.sub(r"[ \t\r\f\v]+", " ", text)
    return re.sub(r"\n\s*\n+", "\n\n", text).strip()


def _quote(folder: str) -> str:
    return '"' + folder.replace("\\", "\\\\").replace('"', '\\"') + '"'


def _sent_folder(conn) -> Optional[str]:
    typ, rows = conn.list()
    if typ != "OK":
        return None
    names = []
    for raw in rows or []:
        line = raw.decode("utf-8", "replace") if isinstance(raw, bytes) else str(raw)
        match = re.match(r'\((?P<flags>[^)]*)\)\s+(?:"[^"]*"|NIL)\s+(?P<name>.+)$', line)
        if not match:
            continue
        name = match.group("name").strip()
        if name.startswith('"') and name.endswith('"'):
            name = name[1:-1].replace('\\"', '"').replace("\\\\", "\\")
        if "\\sent" in match.group("flags").lower():
            return name
        names.append(name)
    return next((name for name in SENT_FALLBACKS if name in names), None)


def send(address: str, password: str, *, to_email: str, subject: str, html_body: str, attachments=(), cc=()) -> str:
    """Send from the rep's own address and keep a copy in their Sent folder. Returns the Message-ID.

    attachments: (filename, content_type, bytes) triples.
    """
    msg = EmailMessage()
    msg["From"] = address
    msg["To"] = to_email
    if cc:
        msg["Cc"] = ", ".join(cc)
    msg["Subject"] = subject
    msg["Date"] = formatdate(usegmt=True)
    msg["Message-ID"] = make_msgid(domain=address.rsplit("@", 1)[-1])
    msg.set_content(_html_to_text(html_body) or " ")
    msg.add_alternative(html_body, subtype="html")
    for filename, content_type, data in attachments:
        maintype, _, subtype = (content_type or "application/octet-stream").partition("/")
        msg.add_attachment(data, maintype=maintype, subtype=subtype or "octet-stream", filename=filename)

    conn = _smtp(address, password)
    try:
        conn.send_message(msg)
    finally:
        _quit(conn)
    _keep_in_sent(address, password, msg)
    return msg["Message-ID"].strip().strip("<>")


def _keep_in_sent(address: str, password: str, msg: EmailMessage) -> None:
    """The email is already sent; a missing copy in Sent is only logged."""
    try:
        conn = _imap(address, password)
    except Exception:  # noqa: BLE001
        logger.warning("could not open the mailbox to keep a sent copy", exc_info=True)
        return
    try:
        folder = _sent_folder(conn)
        if folder:
            conn.append(_quote(folder), r"(\Seen)", imaplib.Time2Internaldate(time.time()), msg.as_bytes())
    except Exception:  # noqa: BLE001
        logger.warning("could not keep a sent copy", exc_info=True)
    finally:
        _logout(conn)


def _imap_date(day: date) -> str:
    return f"{day.day:02d}-{MONTHS[day.month - 1]}-{day.year}"


def _parts(data) -> list[tuple[bytes, bytes]]:
    """(uid, payload) pairs from a UID FETCH reply."""
    found = []
    for item in data or []:
        if not isinstance(item, tuple) or len(item) < 2:
            continue
        match = re.search(rb"UID (\d+)", item[0])
        if match:
            found.append((match.group(1), item[1]))
    return found


def _addresses(msg, *names: str) -> list[str]:
    values = []
    for name in names:
        values.extend(str(v) for v in msg.get_all(name, []))
    return [addr.strip().lower() for _, addr in getaddresses(values) if addr and "@" in addr]


def _sent_at(msg) -> Optional[datetime]:
    raw = msg.get("Date")
    if not raw:
        return None
    try:
        moment = parsedate_to_datetime(str(raw))
    except (TypeError, ValueError, IndexError):
        return None
    if moment is None:
        return None
    return moment if moment.tzinfo else moment.replace(tzinfo=timezone.utc)


def _body(msg) -> str:
    part = msg.get_body(preferencelist=("plain", "html"))
    if part is None:
        return ""
    try:
        content = part.get_content()
    except (LookupError, ValueError):
        return ""
    if part.get_content_type() == "text/html":
        content = _html_to_text(content)
    return content.strip()[:MAX_BODY_CHARS]


def _message_id(msg, folder: str, uid: bytes) -> str:
    return (str(msg.get("Message-ID") or "").strip().strip("<>")) or f"imap:{folder}:{uid.decode()}"


def _attachments(msg) -> tuple:
    """Files in the message. Small pictures shown inside the text, such as a signature logo, are left out."""
    found = []
    body = msg.get_body(preferencelist=("plain", "html"))
    for part in msg.walk():
        if part.is_multipart() or part is body:
            continue
        filename = part.get_filename()
        if not filename:
            continue
        try:
            data = part.get_payload(decode=True)
        except (LookupError, ValueError):
            continue
        if not data:
            continue
        inline = part.get("Content-ID") and part.get_content_disposition() != "attachment"
        if inline and part.get_content_maintype() == "image" and len(data) < INLINE_LOGO_BYTES:
            continue
        found.append((str(filename), part.get_content_type(), data))
    return tuple(found)


def fetch(
    address: str,
    password: str,
    *,
    since: date,
    wanted: Callable[[set[str]], bool],
    skip: Optional[Callable[[str], bool]] = None,
) -> Iterator[FetchedMessage]:
    """Recent messages from Inbox and Sent whose addresses pass `wanted`, one at a time.

    `skip` gets each Message-ID first; a message it returns True for is not downloaded.
    """
    conn = _imap(address, password)
    try:
        folders = ["INBOX"]
        sent = _sent_folder(conn)
        if sent and sent != "INBOX":
            folders.append(sent)
        for folder in folders:
            typ, _ = conn.select(_quote(folder), readonly=True)
            if typ != "OK":
                continue
            typ, data = conn.uid("SEARCH", None, "SINCE", _imap_date(since))
            uids = data[0].split()[-MAX_PER_FOLDER:] if typ == "OK" and data and data[0] else []
            if not uids:
                continue
            typ, data = conn.uid("FETCH", ",".join(u.decode() for u in uids), HEADER_FIELDS)
            if typ != "OK":
                continue
            for uid, raw in _parts(data):
                head = email.message_from_bytes(raw, policy=email.policy.default)
                if not wanted(set(_addresses(head, "from", "to", "cc"))):
                    continue
                if skip is not None and skip(_message_id(head, folder, uid)):
                    continue
                typ, full = conn.uid("FETCH", uid.decode(), "(BODY.PEEK[])")
                parts = _parts(full) if typ == "OK" else []
                if not parts:
                    continue
                msg = email.message_from_bytes(parts[0][1], policy=email.policy.default)
                senders = _addresses(msg, "from")
                yield FetchedMessage(
                    message_id=_message_id(msg, folder, uid),
                    from_email=senders[0] if senders else "",
                    to_emails=_addresses(msg, "to"),
                    cc_emails=_addresses(msg, "cc"),
                    subject=str(msg.get("Subject") or "")[:255],
                    body=_body(msg),
                    sent_at=_sent_at(msg),
                    attachments=_attachments(msg),
                )
    except (imaplib.IMAP4.abort, OSError) as exc:
        raise MailboxUnavailable("Hostinger email could not be reached") from exc
    finally:
        _logout(conn)
