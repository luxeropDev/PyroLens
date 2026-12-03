import math

import pytest
from pydantic import ValidationError

from app.scientific_engine import SimulationInput, run_simulation
from app.scientific_engine.kinetics import ILLUSTRATIVE_LABEL, first_order_conversion
from app.scientific_engine.mass_balance import MassBalanceError, build_balance
from app.scientific_engine.risk import assess_environmental_risk, geoaccumulation_index
from app.scientific_engine.units import contained_mass_kg, dry_mass_t

from .conftest import sim_input

SRC = "тестовое предположение"


def run(**over):
    return run_simulation(SimulationInput(**sim_input(**over)))


def all_cases(result):
    for scenario in result["scenarios"].values():
        for metal, data in scenario["metals"].items():
            for case in data["cases"].values():
                yield scenario["key"], metal, data["initial_kg"], case


def test_units_mg_per_kg_times_tonnes():
    assert contained_mass_kg(1000, 1) == pytest.approx(1.0)  # 1000 mg/kg в 1 т = 1 кг
    assert dry_mass_t(100, "wet", 20)[0] == pytest.approx(80)
    assert dry_mass_t(100, "dry", 20)[0] == 100
    assert dry_mass_t(100, "wet", None)[1]


def test_negative_mass_and_concentration_rejected():
    with pytest.raises(ValueError):
        contained_mass_kg(-1, 10)
    with pytest.raises(ValueError):
        contained_mass_kg(10, -1)
    with pytest.raises(MassBalanceError):
        build_balance(-5, 0.5)
    with pytest.raises(ValidationError):
        SimulationInput(**sim_input(material_mass_t=-1))
    with pytest.raises(ValidationError):
        SimulationInput(**sim_input(chemistry={"Cu": -3}))


def test_fraction_cannot_exceed_100_percent():
    with pytest.raises(MassBalanceError):
        build_balance(10, 1.01)
    with pytest.raises(MassBalanceError):
        build_balance(10, 0.5, recovery_efficiency=1.2)
    with pytest.raises(ValidationError):
        SimulationInput(**sim_input(recovery_efficiency={"low": 0.5, "high": 1.5, "source": SRC}))
    assert first_order_conversion(10, 3650) <= 1


def test_first_order_formula():
    assert first_order_conversion(0.01, 100) == pytest.approx(1 - math.exp(-1))
    assert first_order_conversion(0.01, 0) == 0


@pytest.mark.parametrize("extra", [
    {},
    {"recovery_efficiency": {"low": 0.3, "high": 0.9, "source": SRC},
     "unaccounted_fraction": {"low": 0.05, "high": 0.2, "source": SRC},
     "myco": {"labile_fraction": {"low": 0.1, "high": 0.3, "source": SRC},
              "immobilized_fraction": {"low": 0.2, "high": 0.5, "source": SRC}}},
    {"kinetics": {"mode": "calibrated", "k_low": 0.002, "k_mid": 0.004, "k_high": 0.008, "source": "опыт №1"},
     "recovery_efficiency": {"low": 1, "high": 1, "source": SRC}},
])
def test_mass_balance_is_conserved_in_every_case(extra):
    for _, _, initial, c in all_cases(run(**extra)):
        parts = c["residual_kg"] + c["dissolved_kg"] + c["recovered_kg"] + c["unaccounted_kg"]
        assert parts == pytest.approx(initial, rel=1e-9)
        assert min(c["residual_kg"], c["dissolved_kg"], c["recovered_kg"], c["unaccounted_kg"]) >= 0
        assert c["recovered_kg"] <= initial * (1 + 1e-9)


def test_dissolved_is_not_recovered_without_efficiency():
    bio = run()["scenarios"]["bioleaching"]
    assert not bio["recovery_defined"]
    assert bio["totals"]["high"]["recovered_kg"] == 0
    assert bio["totals"]["high"]["dissolved_kg"] > 0


def test_illustrative_results_are_a_rounded_range_without_point_estimate():
    result = run()
    assert result["kinetics"]["label"] == ILLUSTRATIVE_LABEL
    copper = result["mobilization"]["Cu"]["fraction"]
    assert set(copper) == {"low", "high"}
    for value in copper.values():
        assert value / 0.05 == pytest.approx(round(value / 0.05))


def test_calibrated_requires_source_and_ordering():
    with pytest.raises(ValidationError):
        SimulationInput(**sim_input(kinetics={"mode": "calibrated", "k_low": 0.1, "k_mid": 0.2, "k_high": 0.3}))
    with pytest.raises(ValidationError):
        SimulationInput(**sim_input(kinetics={"mode": "calibrated", "k_low": 0.3, "k_mid": 0.2, "k_high": 0.1,
                                              "source": "опыт"}))


def test_k_does_not_depend_on_ph_or_concentration():
    a = run()["kinetics"]
    b = run(chemistry={"ph": 3.9, "Cu": 5})["kinetics"]
    assert (a["k_low"], a["k_high"]) == (b["k_low"], b["k_high"])


def test_pb_fe_and_as_are_not_modelled_like_copper():
    m = run()["mobilization"]
    assert m["Cu"]["modelled"] and m["Zn"]["modelled"]
    assert not any(m[x]["modelled"] for x in ("Pb", "Fe", "As"))


def test_missing_mineralogy_limits_conclusions():
    result = run(mineralogy=[], sulfides_present="unknown",
                 chemistry={"ph": 2.5, "Cu": 2000, "Zn": 100})
    assert result["mobilization"]["Cu"]["fraction"]["low"] == 0
    assert result["suitability"]["category"] == "insufficient_data"
    assert result["uncertainty"]["level"] == "very_low"
    assert any("минералог" in n.lower() for n in result["scenarios"]["bioleaching"]["data_needed"])


def test_no_sulfides_means_no_sulfide_bioleaching():
    result = run(mineralogy=["silicates"], sulfides_present="no", chemistry={"ph": 7, "Cu": 500})
    assert result["suitability"]["category"] == "not_applicable"
    assert result["scenarios"]["bioleaching"]["totals"]["high"]["mobilized_kg"] == 0


def test_missing_values_are_not_treated_as_zero():
    result = run(chemistry={"ph": 3})
    assert result["scenarios"]["baseline"]["metals"] == {}
    assert result["arsenic"]["level"] == "not_assessable"
    assert result["environmental_risk"]["overall_category"] == "insufficient"
    assert result["monte_carlo"] is None


def test_mycoremediation_does_not_destroy_metals():
    myco = {"labile_fraction": {"low": 0.5, "high": 0.5, "source": SRC},
            "immobilized_fraction": {"low": 0.5, "high": 0.5, "source": SRC}}
    scenario = run(myco=myco)["scenarios"]["mycoremediation"]
    for data in scenario["metals"].values():
        case = data["cases"]["high"]
        assert case["residual_kg"] == pytest.approx(data["initial_kg"])
        assert case["immobilized_in_residual_kg"] == pytest.approx(data["initial_kg"] * 0.25)
    assert run()["scenarios"]["mycoremediation"]["totals"]["high"]["immobilized_in_residual_kg"] is None


def test_synthetic_data_caps_confidence():
    assert run(is_synthetic=True)["uncertainty"]["level"] == "very_low"


def test_monte_carlo_only_with_declared_distribution():
    assert run()["monte_carlo"] is None
    mc = run(concentration_rsd_pct=10)["monte_carlo"]["initial_mass"]["Cu"]
    assert mc["p5_kg"] < mc["p50_kg"] < mc["p95_kg"]
    assert mc["p50_kg"] == pytest.approx(2000 * 900 / 1000, rel=0.02)
    assert run(concentration_rsd_pct=10) == run(concentration_rsd_pct=10)


def test_risk_screening_per_metal():
    assert geoaccumulation_index(28 * 1.5, 28) == pytest.approx(0)
    result = assess_environmental_risk({"Cu": 28, "Zn": 67, "Pb": 17, "Cd": 0.09, "As": 4.8})
    assert result["overall_category"] == "low"
    assert all(m["regulatory"] == [] and m["reference_source"] for m in result["metals"])
    partial = assess_environmental_risk({"Cu": 28})
    assert partial["overall_category"] == "insufficient"


def test_arsenic_speciation_limitation():
    arsenic = run()["arsenic"]
    assert any("спецификация" in t for t in arsenic["limitations"])
    assert arsenic["dissolved_mg_l"] is None
