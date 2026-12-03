"""Научно-аналитический отчёт: снимок данных на момент формирования → PDF / CSV."""

import io
import uuid
from datetime import datetime
from pathlib import Path
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..core.errors import ApiError
from ..core.security import utcnow
from ..models import ResearchReport, User
from ..repositories import simulations as repo
from ..schemas.simulation import ReportIn, ReportOut
from . import audit
from .csv_io import to_csv
from .sites import analysis_out, can_edit, site_out
from .simulations import require as require_simulation

FONT_DIR = Path(__file__).resolve().parents[1] / "assets" / "fonts"
FONT, BOLD = "DejaVu", "DejaVu-Bold"
MINERALS = {"pyrite": "пирит", "pyrrhotite": "пирротин", "chalcopyrite": "халькопирит", "chalcocite": "халькозин",
            "covellite": "ковеллин", "sphalerite": "сфалерит", "galena": "галенит", "arsenopyrite": "арсенопирит",
            "iron_oxides": "оксиды железа", "carbonates": "карбонаты", "silicates": "силикаты"}
SOURCE_TYPES = {"laboratory": "лаборатория", "literature": "литература", "field": "полевое измерение",
                "demo": "DEMO DATA", "other": "другое"}
STATUSES = {"unverified": "не верифицирован", "verified": "верифицирован", "rejected": "отклонён"}


def create(db: Session, user: User, data: ReportIn) -> ResearchReport:
    simulation = require_simulation(db, user, data.simulation_id)
    site = simulation.site
    info = site_out(site, user).model_dump(mode="json", exclude={"latest_analysis", "can_edit"})
    analysis = next((a for a in site.analyses if a.id == simulation.analysis_id), None)
    year = utcnow().year
    sequence = db.scalar(select(func.count()).select_from(ResearchReport)) + 1
    number = f"MM-{year}-{sequence:04d}-{uuid.uuid4().hex[:4].upper()}"
    snapshot = {
        "site": info,
        "analysis": analysis_out(analysis).model_dump(mode="json") if analysis else None,
        "simulation": {"id": str(simulation.id), "title": simulation.title,
                       "created_at": simulation.created_at.isoformat(), "author": simulation.author.username,
                       "input": simulation.input, "output": simulation.output},
    }
    report = ResearchReport(
        number=number, title=data.title or f"Предварительная скрининговая оценка: {site.name}",
        site_id=site.id, simulation_id=simulation.id, author_id=user.id,
        model_version=simulation.model_version, snapshot=snapshot,
        is_demo=simulation.is_synthetic or site.is_synthetic,
    )
    db.add(report)
    db.flush()
    audit.record(db, user, "report.generate", "report", report.id, {"number": number})
    db.commit()
    return require(db, user, report.id)


def require(db: Session, user: User, report_id: uuid.UUID) -> ResearchReport:
    report = db.scalars(repo.visible_reports(user).where(ResearchReport.id == report_id)).first()
    if report is None:
        raise ApiError(404, "Отчёт не найден")
    return report


def out(report: ResearchReport, user: User) -> ReportOut:
    return ReportOut(
        id=report.id, number=report.number, title=report.title, site_id=report.site_id,
        simulation_id=report.simulation_id, site_name=report.snapshot["site"]["name"],
        author=report.author.username, model_version=report.model_version, is_demo=report.is_demo,
        is_published=report.is_published, created_at=report.created_at,
        can_edit=can_edit(user, report.author_id),
    )


# ---------- Общая структура документа ----------

def _num(value, digits: int = 3) -> str:
    if value is None:
        return "—"
    if value == 0:
        return "0"
    if abs(value) >= 1000:
        return f"{value:,.0f}".replace(",", " ")
    return f"{value:.{digits}g}"


def _pct(value) -> str:
    return "—" if value is None else f"{value * 100:.0f} %"


def _range(low, high) -> str:
    if low is None or high is None:
        return "не определено"
    return _num(low) if abs(high - low) < 1e-9 else f"{_num(low)} – {_num(high)}"


def build_sections(report: ResearchReport) -> list[tuple[str, list]]:
    """Разделы отчёта: элементы — ('p', текст) или ('table', строки)."""
    snap = report.snapshot
    site, analysis, sim = snap["site"], snap["analysis"], snap["simulation"]
    out_, inp = sim["output"], sim["input"]
    chem = inp["chemistry"]

    coords = (f"{site['latitude']:.3f}, {site['longitude']:.3f} ({site['coordinate_source']})"
              if site["latitude"] is not None else "не указаны")
    chemistry = [["Показатель", "Значение", "Единица"], ["pH", _num(chem["ph"]), "—"]]
    chemistry += [[m, _num(chem[m], 6), "mg/kg"] for m in ("Fe", "Cu", "Zn", "Pb", "Cd", "As")]
    chemistry += [["Сульфидная сера", _num(chem["sulfide_sulfur_pct"]), "%"],
                  ["Влажность", _num(chem["moisture_pct"]), "%"],
                  ["As в растворе (отдельная величина)", _num(inp["arsenic"]["dissolved_mg_l"]), "mg/L"]]

    sources = [("p", f"Источник, указанный в расчёте: {inp.get('lab_source') or 'не указан'}. "
                     f"Дата измерения: {inp.get('measurement_date') or 'не указана'}.")]
    if analysis:
        sources.append(("p", f"Анализ из базы: {analysis['source_name']} (тип: {SOURCE_TYPES[analysis['source_type']]}), "
                             f"дата {analysis['measured_at']}, статус: {STATUSES[analysis['verification_status']]}"
                             + (f", ссылка: {analysis['source_reference']}" if analysis["source_reference"] else "") + "."))
    if report.is_demo:
        sources.append(("p", "DEMO / SYNTHETIC DATA: значения синтетические и не являются результатами "
                             "лабораторных исследований реального объекта."))

    kinetics = out_["kinetics"]
    models = [
        ("p", "Содержащаяся масса металла: M = C · m_dry / 1000, где C — mg/kg, m_dry — т, M — кг."),
        ("p", "Материальный баланс: M_initial = M_residual + M_dissolved + M_recovered + M_unaccounted."),
        ("p", "Кинетика первого порядка: X(t) = 1 − exp(−k_eff · t); доля мобилизации = доступная доля × X(t)."),
        ("p", f"k_eff: {_num(kinetics['k_low'])} – {_num(kinetics['k_high'])} 1/сут, t = {_num(kinetics['duration_days'])} сут. "
              f"{kinetics['source']} {kinetics['label']}."),
    ]

    results = [("p", f"Пригодность для биовыщелачивания: {out_['suitability']['label']}.")]
    results += [("p", line) for line in out_["explanation"]]
    results.append(("table", [["Фактор", "Комментарий"]] +
                    [[f["factor"], f["comment"]] for f in out_["suitability"]["factors"]]))

    balance = []
    for scenario in out_["scenarios"].values():
        rows = [["Эл.", "Исходно", "Остаток", "Растворено", "Извлечено", "Неучтено"]]
        for metal, data in scenario["metals"].items():
            low, high = data["cases"]["low"], data["cases"]["high"]
            row = [metal, _num(data["initial_kg"])]
            for key in ("residual_kg", "dissolved_kg", "recovered_kg", "unaccounted_kg"):
                row.append(f"{_num(low[key])} / {_num(high[key])}")
            rows.append(row)
        note = "" if scenario["recovery_defined"] else " Эффективность выделения не задана: извлечение принято 0 (не оценено)."
        balance.append(("p", f"{scenario['name']}, кг (нижняя / верхняя граница мобилизации).{note}"))
        balance.append(("table", rows))
        immob = scenario["totals"]
        if scenario["immobilization_defined"]:
            balance.append(("p", "Условно иммобилизовано в остатке (не удалено из системы): "
                                 f"{_range(immob['low']['immobilized_in_residual_kg'], immob['high']['immobilized_in_residual_kg'])} кг."))
        balance.append(("p", f"Риск вторичного загрязнения: {scenario['secondary_risk']['label']}. "
                             + " ".join(scenario["secondary_risk"]["reasons"])))

    unc = out_["uncertainty"]
    uncertainty = [("p", f"Уровень уверенности: {unc['label']} ({unc['criteria_met']} из {unc['criteria_total']}). {unc['note']}")]
    uncertainty += [("p", "Ограничение уровня: " + c) for c in unc["caps"]]
    uncertainty.append(("table", [["Источник", "Статус / комментарий"]] +
                        [[s["source"], s["comment"]] for s in unc["sources"]]))
    mc = out_.get("monte_carlo")
    if mc:
        uncertainty.append(("p", f"Monte Carlo (n={mc['samples']}). {mc['assumption']}"))
        uncertainty.append(("table", [["Эл.", "P5, кг", "P50, кг", "P95, кг"]] + [
            [m, _num(v["p5_kg"]), _num(v["p50_kg"]), _num(v["p95_kg"])] for m, v in mc["initial_mass"].items()]))
    else:
        uncertainty.append(("p", "Monte Carlo не выполнялся: обоснованные распределения входных параметров не заданы."))

    risk = out_["environmental_risk"]
    risk_rows = [["Эл.", "C, mg/kg", "Фон, mg/kg", "C/B", "Igeo", "Категория"]] + [
        [m["metal"], _num(m["concentration_mg_kg"], 6), _num(m["reference_mg_kg"]), _num(m["ratio"]),
         _num(m["igeo"]), m["category_label"]] for m in risk["metals"]]
    risks = [("table", risk_rows), ("p", risk["methodology"]),
             ("p", f"Референс: {risk['metals'][0]['reference_source']}.")]
    norms = [[m["metal"], n["name"], _num(n["value_mg_kg"]), _num(n["ratio"]), f"{n['source']} ({n['effective_date']})"]
             for m in risk["metals"] for n in m["regulatory"]]
    if norms:
        risks.append(("table", [["Эл.", "Норматив", "mg/kg", "C/Н", "Источник, дата"]] + norms))
    else:
        risks.append(("p", "Официальные нормативы в базу платформы не загружены."))
    arsenic = out_["arsenic"]
    risks.append(("p", f"Мышьяк — риск мобилизации: {arsenic['label']}. " + " ".join(arsenic["factors"])))
    risks.append(("p", risk["disclaimer"]))

    needed = list(dict.fromkeys(n for s in out_["scenarios"].values() for n in s["data_needed"]))
    return [
        ("1. Объект исследования", [("table", [
            ["Параметр", "Значение"], ["Название", site["name"]], ["Тип отходов", site["waste_type"]],
            ["Масса в расчёте", f"{_num(inp['material_mass_t'], 6)} т ({'влажная' if inp['mass_basis'] == 'wet' else 'сухая'})"],
            ["Сухая масса", f"{_num(out_['dry_mass_t'], 6)} т"],
            ["Минералогия", ", ".join(MINERALS[m] for m in inp["mineralogy"]) or "не задана"]])]),
        ("2. Географическое положение", [("p", f"Регион: {site['region']}. Населённый пункт: {site['city'] or '—'}. Координаты: {coords}.")]),
        ("3. Исходные химические показатели", [("table", chemistry)]),
        ("4. Источники данных", sources),
        ("5. Методология расчётов", [
            ("p", "Предварительный скрининг: проверка входных данных, материальный баланс, сценарное моделирование "
                  "мобилизации из доступной фазы, качественная оценка рисков и полноты данных."),
            ("p", "Предположения модели:")] + [("p", "• " + a) for a in out_["assumptions"]]),
        ("6. Математические модели", models),
        ("7. Результаты моделирования (расчётные оценки)", results),
        ("8. Материальный баланс", balance),
        ("9. Оценка неопределённости", uncertainty),
        ("10. Экологические риски", risks),
        ("11. Ограничения модели", [("p", "• " + t) for t in out_["limitations"] + arsenic["limitations"]]),
        ("12. Рекомендации по дополнительным исследованиям", [("p", "• " + t) for t in needed]),
        ("Литература", [("p", f"{r['citation']} DOI: {r['doi']}") for r in out_["literature"]]),
    ]


def _header_rows(report: ResearchReport) -> list[tuple[str, str]]:
    created: datetime = report.created_at
    return [
        ("Номер отчёта", report.number),
        ("Дата создания", created.strftime("%d.%m.%Y %H:%M UTC")),
        ("Версия научной модели", report.model_version),
        ("Автор", report.author.username),
        ("Статус данных", "DEMO / SYNTHETIC DATA" if report.is_demo else "Пользовательские данные"),
    ]


def render_csv(report: ResearchReport) -> bytes:
    rows: list[list] = [["Раздел", "Содержимое"], ["Отчёт", report.title]]
    rows += [["Реквизиты", k, v] for k, v in _header_rows(report)]
    for title, blocks in build_sections(report):
        for kind, value in blocks:
            if kind == "p":
                rows.append([title, value])
            else:
                rows += [[title, *row] for row in value]
    return to_csv(rows)


def _register_fonts() -> None:
    if FONT not in pdfmetrics.getRegisteredFontNames():
        pdfmetrics.registerFont(TTFont(FONT, str(FONT_DIR / "DejaVuSans.ttf")))
        pdfmetrics.registerFont(TTFont(BOLD, str(FONT_DIR / "DejaVuSans-Bold.ttf")))


def render_pdf(report: ResearchReport) -> bytes:
    _register_fonts()
    body = ParagraphStyle("body", fontName=FONT, fontSize=9, leading=13, spaceAfter=4)
    cell = ParagraphStyle("cell", parent=body, fontSize=7.5, leading=10, spaceAfter=0)
    head = ParagraphStyle("cellh", parent=cell, fontName=BOLD)
    h1 = ParagraphStyle("h1", fontName=BOLD, fontSize=15, leading=20, spaceAfter=6)
    h2 = ParagraphStyle("h2", fontName=BOLD, fontSize=11, leading=15, spaceBefore=10, spaceAfter=6,
                        textColor=colors.HexColor("#12324a"), keepWithNext=True)
    width = A4[0] - 36 * mm

    def table(rows):
        columns = len(rows[0])
        if columns == 2:
            widths = [width * 0.3, width * 0.7]
        else:
            first = width * (0.07 if columns >= 4 and rows[0][0] == "Эл." else 0.34 if columns == 3 else 0.2)
            widths = [first] + [(width - first) / (columns - 1)] * (columns - 1)
        data = [[Paragraph(escape(str(v)), head if i == 0 else cell) for v in row] for i, row in enumerate(rows)]
        t = Table(data, colWidths=widths, repeatRows=1)
        t.setStyle(TableStyle([
            ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#b8c2cc")),
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#e9eef3")),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ]))
        return t

    story = [
        Paragraph("MycoMine KZ · Kazakhstan BioGeo Environmental Intelligence Platform", cell),
        Spacer(1, 4 * mm),
        Paragraph("НАУЧНО-АНАЛИТИЧЕСКИЙ ОТЧЁТ", h1),
        Paragraph(escape(report.title), body),
        Spacer(1, 2 * mm),
        table([["Реквизит", "Значение"], *map(list, _header_rows(report))]),
        Spacer(1, 3 * mm),
        Paragraph("Расчётные оценки предварительного скрининга. Документ не является результатом лабораторных "
                  "испытаний, лабораторным протоколом, санитарным или юридическим заключением.", body),
    ]
    for title, blocks in build_sections(report):
        story.append(Paragraph(escape(title), h2))
        for kind, value in blocks:
            story += [Paragraph(escape(value), body)] if kind == "p" else [table(value), Spacer(1, 3 * mm)]

    def decorate(canvas, doc):
        canvas.saveState()
        canvas.setFont(FONT, 7)
        canvas.setFillColor(colors.HexColor("#5b6b7a"))
        canvas.drawString(18 * mm, 10 * mm, f"{report.number} · модель {report.model_version}")
        canvas.drawRightString(A4[0] - 18 * mm, 10 * mm, f"стр. {doc.page}")
        if report.is_demo:
            canvas.setFont(BOLD, 8)
            canvas.setFillColor(colors.HexColor("#b45309"))
            canvas.drawRightString(A4[0] - 18 * mm, A4[1] - 10 * mm, "DEMO / SYNTHETIC DATA")
        canvas.restoreState()

    buffer = io.BytesIO()
    document = SimpleDocTemplate(buffer, pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm,
                                 topMargin=16 * mm, bottomMargin=18 * mm, title=report.number,
                                 author=report.author.username)
    document.build(story, onFirstPage=decorate, onLaterPages=decorate)
    return buffer.getvalue()
