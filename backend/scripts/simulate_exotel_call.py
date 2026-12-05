"""Replay the Passthru requests Exotel sends for one inbound IVR call, against a local backend.

    ./venv/bin/python scripts/simulate_exotel_call.py --token TOKEN --from 09811122233 \
        --press 1 --outcome answered --agent 09876500001

Only localhost / 127.0.0.1 targets are allowed.
"""
from __future__ import annotations

import argparse
import sys
import time
import uuid
from urllib.parse import urlparse

import httpx

DEPT = {"1": "sales", "2": "support"}
EXO_PHONE = "08040000000"


def _check_base(base: str) -> str:
    host = urlparse(base).hostname
    if host not in ("localhost", "127.0.0.1"):
        sys.exit(f"Refusing to send to {host!r}: only localhost or 127.0.0.1 is allowed.")
    return base.rstrip("/")


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--base", default="http://127.0.0.1:8000")
    p.add_argument("--token", required=True)
    p.add_argument("--from", dest="caller", default="09811122233", help="caller number")
    p.add_argument("--press", choices=["1", "2"], default="1")
    p.add_argument("--outcome", choices=["answered", "missed", "abandoned"], default="answered")
    p.add_argument("--agent", default="09876500001", help="agent number that picks up (answered only)")
    p.add_argument("--duration", type=int, default=95)
    p.add_argument("--pause", type=float, default=3.0, help="seconds between stages")
    p.add_argument("--call-sid", default=f"sim{uuid.uuid4().hex[:20]}")
    args = p.parse_args()

    root = f"{_check_base(args.base)}/api/telephony/exotel/ivr/{args.token}"
    dept = DEPT[args.press]
    common = {"CallSid": args.call_sid, "From": args.caller, "To": EXO_PHONE, "CallFrom": args.caller,
              "CallTo": EXO_PHONE, "Direction": "incoming"}
    steps = [("start", {**common, "CallType": "call-attempt"})]
    if args.outcome != "abandoned":
        steps.append(("menu", {**common, "dept": dept, "digits": f'"{args.press}"'}))
        end = {**common, "dept": dept, "CallType": "completed"}
        if args.outcome == "answered":
            end.update({
                "DialCallStatus": "completed",
                "DialWhomNumber": args.agent,
                "DialCallDuration": str(args.duration),
                "Legs[0][Number]": args.agent,
                "Legs[0][OnCallDuration]": str(args.duration),
            })
        else:
            end.update({"DialCallStatus": "no-answer", "DialWhomNumber": args.agent, "DialCallDuration": "0"})
        steps.append(("end", end))

    with httpx.Client(timeout=10) as client:
        for i, (stage, params) in enumerate(steps):
            if i:
                time.sleep(args.pause)
            r = client.get(f"{root}/{stage}", params=params)
            print(f"{stage:5} -> {r.status_code}")
            r.raise_for_status()
    print(f"call {args.call_sid} ({args.outcome}, {dept})")


if __name__ == "__main__":
    main()
