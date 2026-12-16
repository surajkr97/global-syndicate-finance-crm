"""The request gate never lets more HTTP requests run at once than it has slots, and leaves websockets alone."""
import asyncio

from app.middleware.request_slots import RequestSlots


def _peak(kind: str, limit: int, requests: int) -> int:
    running = peak = 0

    async def app(scope, receive, send):
        nonlocal running, peak
        running += 1
        peak = max(peak, running)
        await asyncio.sleep(0.01)
        running -= 1

    gate = RequestSlots(app, limit=limit)

    async def main():
        await asyncio.gather(*(gate({"type": kind}, None, None) for _ in range(requests)))

    asyncio.run(main())
    return peak


def test_http_requests_wait_for_a_free_slot():
    assert _peak("http", limit=3, requests=20) == 3


def test_websockets_are_not_gated():
    assert _peak("websocket", limit=3, requests=8) == 8
