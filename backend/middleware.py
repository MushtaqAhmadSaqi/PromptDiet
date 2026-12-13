from __future__ import annotations

from collections import defaultdict, deque
import re
import threading
import time
from typing import Callable, Deque, Dict, Optional
import uuid

from fastapi import Request
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

_RE_SAFE_REQ_ID = re.compile(r"^[A-Za-z0-9_-]{8,64}$")


class SlidingWindowRateLimiter:
    """Thread-safe in-memory sliding-window rate limiter keyed by (ip, bucket)."""

    def __init__(self) -> None:
        self._buckets: Dict[str, Deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def allow(self, key: str, limit: int, window_seconds: float = 60.0) -> tuple[bool, int]:
        if limit <= 0:
            return True, 0
        now = time.monotonic()
        cutoff = now - window_seconds
        with self._lock:
            q = self._buckets[key]
            while q and q[0] < cutoff:
                q.popleft()
            if len(q) >= limit:
                retry_after = max(1, int(window_seconds - (now - q[0])))
                return False, retry_after
            q.append(now)
            return True, 0

    def reset(self) -> None:
        with self._lock:
            self._buckets.clear()


rate_limiter = SlidingWindowRateLimiter()


class SecurityAndRequestMiddleware(BaseHTTPMiddleware):
    """Attach correlation IDs, security headers, payload size guard, and rate limits."""

    def __init__(
        self,
        app,
        *,
        max_payload_bytes: int = 512_000,
        compress_limit_per_min: int = 120,
        rewrite_limit_per_min: int = 15,
        environment: str = "local",
    ) -> None:
        super().__init__(app)
        self.max_payload_bytes = max_payload_bytes
        self.compress_limit_per_min = compress_limit_per_min
        self.rewrite_limit_per_min = rewrite_limit_per_min
        self.environment = environment

    async def dispatch(self, request: Request, call_next: Callable):
        incoming_id = request.headers.get("X-Request-ID", "")
        request_id = incoming_id if _RE_SAFE_REQ_ID.match(incoming_id) else str(uuid.uuid4())
        request.state.request_id = request_id

        # 1. Payload size guard on write endpoints
        if request.method in ("POST", "PUT", "PATCH"):
            content_length = request.headers.get("content-length")
            if content_length is not None:
                try:
                    if int(content_length) > self.max_payload_bytes:
                        return self._error_response(
                            413,
                            "payload_too_large",
                            f"Request payload exceeds maximum limit of {self.max_payload_bytes:,} bytes.",
                            request_id,
                        )
                except ValueError:
                    return self._error_response(
                        400, "invalid_content_length", "Invalid Content-Length header.", request_id
                    )

            body = await request.body()
            if len(body) > self.max_payload_bytes:
                return self._error_response(
                    413,
                    "payload_too_large",
                    f"Request payload exceeds maximum limit of {self.max_payload_bytes:,} bytes.",
                    request_id,
                )

        # 2. Sliding-window rate limit (skipped in test environment unless limit overridden)
        if self.environment != "test":
            client_ip = request.client.host if request.client else "unknown"
            path = request.url.path
            limit: Optional[int] = None
            bucket = ""
            if path == "/api/compress" and request.method == "POST":
                limit = self.compress_limit_per_min
                bucket = "compress"
            elif path == "/api/rewrite" and request.method == "POST":
                limit = self.rewrite_limit_per_min
                bucket = "rewrite"

            if limit is not None:
                allowed, retry_after = rate_limiter.allow(f"{client_ip}:{bucket}", limit)
                if not allowed:
                    resp = self._error_response(
                        429,
                        "rate_limited",
                        f"Rate limit exceeded for {bucket}. Retry in {retry_after}s.",
                        request_id,
                    )
                    resp.headers["Retry-After"] = str(retry_after)
                    return resp

        response = await call_next(request)
        response.headers["X-Request-ID"] = request_id
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        return response

    @staticmethod
    def _error_response(
        status_code: int, error_code: str, detail: str, request_id: str
    ) -> JSONResponse:
        resp = JSONResponse(
            status_code=status_code,
            content={
                "error_code": error_code,
                "detail": detail,
                "request_id": request_id,
            },
        )
        resp.headers["X-Request-ID"] = request_id
        resp.headers["X-Content-Type-Options"] = "nosniff"
        resp.headers["X-Frame-Options"] = "DENY"
        return resp
