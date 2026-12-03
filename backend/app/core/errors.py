"""Единый формат ошибок: {"error": {"code", "message", "details"}}."""

import logging

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError
from starlette.exceptions import HTTPException

log = logging.getLogger("mycomine")

CODES = {400: "bad_request", 401: "unauthorized", 403: "forbidden", 404: "not_found",
         405: "method_not_allowed", 409: "conflict", 413: "too_large", 422: "validation_error",
         429: "too_many_requests", 500: "internal_error"}


class ApiError(Exception):
    def __init__(self, status: int, message: str, details: list | None = None, headers: dict | None = None):
        self.status, self.message, self.details, self.headers = status, message, details or [], headers


def error_response(status: int, message: str, details: list | None = None, headers=None) -> JSONResponse:
    return JSONResponse(
        {"error": {"code": CODES.get(status, "error"), "message": message, "details": details or []}},
        status_code=status,
        headers=headers,
    )


def validation_details(errors: list) -> list[dict]:
    return [
        {
            "field": ".".join(str(p) for p in e.get("loc", []) if p != "body"),
            "message": str(e.get("msg", "")).removeprefix("Value error, "),
        }
        for e in errors
    ]


def register_error_handlers(app: FastAPI) -> None:
    @app.exception_handler(ApiError)
    async def _api(_: Request, exc: ApiError):
        return error_response(exc.status, exc.message, exc.details, exc.headers)

    @app.exception_handler(RequestValidationError)
    async def _validation(_: Request, exc: RequestValidationError):
        return error_response(422, "Ошибка валидации входных данных", validation_details(exc.errors()))

    @app.exception_handler(HTTPException)
    async def _http(_: Request, exc: HTTPException):
        return error_response(exc.status_code, str(exc.detail), headers=exc.headers)

    @app.exception_handler(IntegrityError)
    async def _integrity(_: Request, exc: IntegrityError):
        log.warning("integrity error: %s", exc.orig)
        return error_response(409, "Нарушено ограничение целостности данных")

    @app.exception_handler(Exception)
    async def _unhandled(_: Request, exc: Exception):
        log.exception("unhandled error", exc_info=exc)
        return error_response(500, "Внутренняя ошибка сервера")
