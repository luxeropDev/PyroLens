"""Импорт и экспорт каталога в CSV. Концентрации — только mg/kg."""

import csv
import io

from pydantic import ValidationError
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..core.errors import ApiError, validation_details
from ..models import TailingsSite, User
from ..schemas.site import AnalysisIn, SiteCreate
from . import audit, sites as sites_service

SITE_COLUMNS = ["name", "region", "city", "latitude", "longitude", "coordinate_source", "waste_type",
                "mass_t", "sulfides_present", "mineralogy", "is_synthetic"]
ANALYSIS_COLUMNS = ["measured_at", "source_name", "source_type", "source_reference", "ph", "fe_mg_kg",
                    "cu_mg_kg", "zn_mg_kg", "pb_mg_kg", "cd_mg_kg", "as_mg_kg", "sulfide_sulfur_pct",
                    "moisture_pct", "data_confidence"]
COLUMNS = SITE_COLUMNS + ANALYSIS_COLUMNS
REQUIRED = {"name", "region", "waste_type", "mass_t"}
MAX_BYTES = 1_000_000
MAX_ROWS = 1000


def safe_cell(value):
    """Защита от CSV/формульных инъекций при открытии в табличном редакторе."""
    if isinstance(value, str) and value[:1] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + value
    return "" if value is None else value


def to_csv(rows: list[list]) -> bytes:
    buffer = io.StringIO()
    writer = csv.writer(buffer, lineterminator="\r\n")
    for row in rows:
        writer.writerow([safe_cell(v) for v in row])
    return buffer.getvalue().encode("utf-8-sig")


def export_sites(sites: list[TailingsSite]) -> bytes:
    rows: list[list] = [COLUMNS]
    for site in sites:
        a = sites_service.latest_analysis(site)
        row = [getattr(site, c) for c in SITE_COLUMNS]
        row[SITE_COLUMNS.index("mineralogy")] = ";".join(site.mineralogy)
        row[SITE_COLUMNS.index("is_synthetic")] = "true" if site.is_synthetic else "false"
        if a:
            extra = {"source_name": a.data_source.name, "source_type": a.data_source.source_type,
                     "source_reference": a.data_source.reference, "measured_at": a.measured_at.isoformat()}
            row += [extra[c] if c in extra else getattr(a, c) for c in ANALYSIS_COLUMNS]
        else:
            row += [None] * len(ANALYSIS_COLUMNS)
        rows.append(row)
    return to_csv(rows)


def _parse(content: bytes) -> list[dict]:
    if len(content) > MAX_BYTES:
        raise ApiError(413, "Файл больше 1 МБ")
    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError:
        raise ApiError(422, "Файл должен быть в кодировке UTF-8") from None
    if not text.strip():
        raise ApiError(422, "Файл пуст")
    header = text.splitlines()[0]
    delimiter = ";" if header.count(";") > header.count(",") else ","
    reader = csv.DictReader(io.StringIO(text), delimiter=delimiter)
    names = [(n or "").strip().lower() for n in reader.fieldnames or []]
    if any("mg_l" in n or "mg/l" in n for n in names):
        raise ApiError(422, "Обнаружены столбцы в mg/L. Для твёрдого материала допустимы только mg/kg.")
    unknown = [n for n in names if n not in COLUMNS]
    missing = sorted(REQUIRED - set(names))
    if unknown or missing:
        problems = ([f"неизвестные столбцы: {', '.join(unknown)}"] if unknown else []) + (
            [f"отсутствуют обязательные: {', '.join(missing)}"] if missing else [])
        raise ApiError(422, "Неверный заголовок CSV — " + "; ".join(problems))
    reader.fieldnames = names
    try:
        rows = list(reader)
    except csv.Error as exc:
        raise ApiError(422, f"Ошибка разбора CSV: {exc}") from None
    if not rows:
        raise ApiError(422, "В файле нет строк данных")
    if len(rows) > MAX_ROWS:
        raise ApiError(413, f"Не более {MAX_ROWS} строк за один импорт")
    return rows


def _to_payload(row: dict) -> SiteCreate:
    if None in row:
        raise ValueError("Лишние значения в строке")
    clean = {k: v.strip().lstrip("'") for k, v in row.items() if v is not None and v.strip() != ""}
    site = {k: clean[k] for k in SITE_COLUMNS if k in clean}
    if "mineralogy" in site:
        site["mineralogy"] = [m.strip() for m in site["mineralogy"].split(";") if m.strip()]
    analysis = {k: clean[k] for k in ANALYSIS_COLUMNS if k in clean}
    if analysis:
        site["analysis"] = AnalysisIn.model_validate(analysis)
    return SiteCreate.model_validate(site)


def import_sites(db: Session, user: User, content: bytes, dry_run: bool) -> dict:
    """Всё или ничего. Строки с существующим объектом (название + регион) добавляют анализ."""
    rows = _parse(content)
    parsed: list[SiteCreate] = []
    errors: list[dict] = []
    for number, row in enumerate(rows, start=2):
        try:
            parsed.append(_to_payload(row))
        except ValidationError as exc:
            errors += [{"field": f"строка {number}: {d['field']}", "message": d["message"]}
                       for d in validation_details(exc.errors())]
        except ValueError as exc:
            errors.append({"field": f"строка {number}", "message": str(exc)})
    if errors:
        raise ApiError(422, "Импорт отклонён: исправьте ошибки в файле", errors[:100])

    created_sites = created_analyses = 0
    for payload in parsed:
        existing = db.scalars(select(TailingsSite).where(
            func.lower(TailingsSite.name) == payload.name.lower(), TailingsSite.region == payload.region
        )).first()
        if existing:
            if not sites_service.can_edit(user, existing.created_by):
                raise ApiError(403, f"Нет прав на изменение объекта «{existing.name}»")
            if payload.analysis:
                sites_service.build_analysis(db, user, existing, payload.analysis)
                created_analyses += 1
        else:
            sites_service.create_site(db, user, payload, commit=False)
            created_sites += 1
            created_analyses += 1 if payload.analysis else 0
    result = {"rows": len(rows), "sites_created": created_sites, "analyses_created": created_analyses,
              "dry_run": dry_run}
    if dry_run:
        db.rollback()
    else:
        audit.record(db, user, "site.import", "site", None, result)
        db.commit()
    return result
