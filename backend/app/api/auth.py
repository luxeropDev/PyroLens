from fastapi import APIRouter, Request, Response

from ..core.config import get_settings
from ..core.errors import ApiError, error_response
from ..core.security import create_access_token
from ..models import User
from ..schemas.auth import ChangePasswordIn, LoginIn, RegisterIn, ResetPasswordIn, TokenOut, UserOut
from ..services import auth as service
from .deps import DB, CurrentUser, client_ip

router = APIRouter(prefix="/auth", tags=["auth"])
COOKIE = "mm_refresh"
COOKIE_PATH = "/api/auth"


def _check_origin(request: Request) -> None:
    """Дополнительная защита от CSRF для операций, использующих cookie."""
    origin = request.headers.get("origin")
    if origin and origin.rstrip("/") not in get_settings().origins:
        raise ApiError(403, "Недопустимый Origin запроса")


def _set_cookie(response: Response, value: str) -> None:
    settings = get_settings()
    response.set_cookie(COOKIE, value, max_age=settings.refresh_token_days * 86400, path=COOKIE_PATH,
                        httponly=True, secure=settings.secure_cookies, samesite=settings.cookie_samesite)


def _clear_cookie(response: Response) -> None:
    settings = get_settings()
    response.delete_cookie(COOKIE, path=COOKIE_PATH, httponly=True, secure=settings.secure_cookies,
                           samesite=settings.cookie_samesite)


def _tokens(user: User) -> TokenOut:
    access, expires = create_access_token(user.id, user.token_version)
    return TokenOut(access_token=access, expires_in=expires, user=UserOut.model_validate(user))


@router.post("/register", response_model=TokenOut, status_code=201)
def register(data: RegisterIn, request: Request, response: Response, db: DB):
    _check_origin(request)
    user = service.register(db, data, client_ip(request))
    raw = service.issue_refresh(db, user, request.headers.get("user-agent"))
    db.commit()
    _set_cookie(response, raw)
    return _tokens(user)


@router.post("/login", response_model=TokenOut)
def login(data: LoginIn, request: Request, response: Response, db: DB):
    _check_origin(request)
    user = service.authenticate(db, data.email, data.password, client_ip(request))
    raw = service.issue_refresh(db, user, request.headers.get("user-agent"))
    db.commit()
    _set_cookie(response, raw)
    return _tokens(user)


@router.post("/refresh", response_model=TokenOut)
def refresh(request: Request, response: Response, db: DB):
    _check_origin(request)
    try:
        user, raw = service.rotate_refresh(db, request.cookies.get(COOKIE),
                                           request.headers.get("user-agent"), client_ip(request))
    except ApiError as exc:
        failure = error_response(exc.status, exc.message)
        _clear_cookie(failure)
        return failure
    _set_cookie(response, raw)
    return _tokens(user)


@router.post("/logout", status_code=204)
def logout(request: Request, db: DB):
    _check_origin(request)
    service.logout(db, request.cookies.get(COOKIE), client_ip(request))
    response = Response(status_code=204)
    _clear_cookie(response)
    return response


@router.get("/me", response_model=UserOut)
def me(user: CurrentUser):
    return user


@router.post("/change-password", status_code=204)
def change_password(data: ChangePasswordIn, request: Request, user: CurrentUser, db: DB):
    service.change_password(db, user, data.current_password, data.new_password, client_ip(request))
    response = Response(status_code=204)
    _clear_cookie(response)
    return response


@router.post("/reset-password", status_code=204)
def reset_password(data: ResetPasswordIn, request: Request, db: DB):
    _check_origin(request)
    service.reset_password(db, data.code, data.new_password, client_ip(request))
    return Response(status_code=204)
