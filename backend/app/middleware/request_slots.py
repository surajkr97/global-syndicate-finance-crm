"""Admit no more HTTP requests at once than the database pool has connections.

Each request takes its connection on a thread-pool thread and then needs further threads for the
endpoint and the session cleanup. With more requests in flight than connections, every thread can
end up waiting for a connection that is held by a request waiting for a thread, until the pool
times out. Requests above the limit wait here on the event loop, holding neither.
"""
import asyncio

from sqlalchemy.pool import QueuePool


def slots_for(engine) -> int:
    pool = engine.pool
    if not isinstance(pool, QueuePool):
        return 0
    return pool.size() + max(pool._max_overflow, 0)


class RequestSlots:
    def __init__(self, app, limit: int):
        self.app = app
        self.slots = asyncio.Semaphore(limit) if limit > 0 else None

    async def __call__(self, scope, receive, send):
        if self.slots is None or scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        async with self.slots:
            await self.app(scope, receive, send)
