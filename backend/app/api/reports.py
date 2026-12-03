import uuid
from typing import Literal

from fastapi import APIRouter, Response
from sqlalchemy import select

from ..core.errors import ApiError
from ..models import ResearchReport, TailingsSite
from ..repositories.simulations import visible_reports
from ..schemas.simulation import PublishIn, ReportIn, ReportOut
from ..services import audit, reports as service
from ..services.sites import can_edit
from .deps import DB, CurrentUser, Editor

router = APIRouter(prefix="/reports", tags=["reports"])


@router.post("/generate", response_model=ReportOut, status_code=201)
def generate(data: ReportIn, db: DB, user: Editor):
    return service.out(service.create(db, user, data), user)


@router.get("", response_model=list[ReportOut])
def list_reports(db: DB, user: CurrentUser):
    rows = db.scalars(visible_reports(user).order_by(ResearchReport.created_at.desc()))
    return [service.out(r, user) for r in rows]


@router.get("/{report_id}")
def get_report(report_id: uuid.UUID, db: DB, user: CurrentUser):
    report = service.require(db, user, report_id)
    return {**service.out(report, user).model_dump(mode="json"), "snapshot": report.snapshot}


@router.get("/{report_id}/download")
def download(report_id: uuid.UUID, db: DB, user: CurrentUser, format: Literal["pdf", "csv"] = "pdf"):
    report = service.require(db, user, report_id)
    content = service.render_pdf(report) if format == "pdf" else service.render_csv(report)
    media = "application/pdf" if format == "pdf" else "text/csv; charset=utf-8"
    return Response(content, media_type=media,
                    headers={"Content-Disposition": f'attachment; filename="{report.number}.{format}"'})


@router.patch("/{report_id}/publish", response_model=ReportOut)
def publish(report_id: uuid.UUID, data: PublishIn, db: DB, user: Editor):
    report = service.require(db, user, report_id)
    if not can_edit(user, report.author_id):
        raise ApiError(403, "Недостаточно прав для публикации этого отчёта")
    if data.is_published and report.site_id and not db.get(TailingsSite, report.site_id).is_published:
        raise ApiError(409, "Сначала опубликуйте объект исследования")
    report.is_published = data.is_published
    audit.record(db, user, "report.publish", "report", report.id, {"published": data.is_published})
    db.commit()
    return service.out(report, user)
