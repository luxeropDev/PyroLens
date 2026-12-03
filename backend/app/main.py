from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

from .api import admin, analytics, auth, reports, simulations, sites
from .api.deps import DB
from .core.config import get_settings
from .core.errors import register_error_handlers
from .scientific_engine import MODEL_VERSION


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(title="MycoMine KZ API", version="0.1.0",
                  description="Kazakhstan BioGeo Environmental Intelligence Platform",
                  docs_url="/api/docs", openapi_url="/api/openapi.json", redoc_url=None)
    app.add_middleware(CORSMiddleware, allow_origins=settings.origins, allow_credentials=True,
                       allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
                       allow_headers=["Authorization", "Content-Type"])

    @app.middleware("http")
    async def security_headers(request, call_next):
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "same-origin"
        if request.url.path.startswith("/api/") and "docs" not in request.url.path:
            response.headers["Cache-Control"] = "no-store"
        return response

    register_error_handlers(app)
    for module in (auth, sites, simulations, analytics, reports, admin):
        app.include_router(module.router, prefix="/api")

    @app.get("/api/health", tags=["system"])
    def health(db: DB):
        db.execute(text("SELECT 1"))
        return {"status": "ok", "model_version": MODEL_VERSION}

    return app


app = create_app()
