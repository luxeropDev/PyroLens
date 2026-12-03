"""Материальный баланс: M_initial = M_residual + M_dissolved + M_recovered + M_unaccounted."""

from dataclasses import asdict, dataclass

REL_TOL = 1e-9


class MassBalanceError(ValueError):
    pass


@dataclass(frozen=True)
class MetalBalance:
    initial_kg: float
    residual_kg: float
    dissolved_kg: float
    recovered_kg: float
    unaccounted_kg: float

    def to_dict(self) -> dict:
        return asdict(self)

    @property
    def mobilized_kg(self) -> float:
        """Всё, что покинуло твёрдую фазу (раствор + извлечено + неучтено)."""
        return self.dissolved_kg + self.recovered_kg + self.unaccounted_kg


def check_balance(balance: MetalBalance) -> None:
    parts = (balance.residual_kg, balance.dissolved_kg, balance.recovered_kg, balance.unaccounted_kg)
    tol = max(balance.initial_kg, 1.0) * REL_TOL
    if balance.initial_kg < 0 or any(p < -tol for p in parts):
        raise MassBalanceError("Отрицательная масса в материальном балансе")
    if abs(sum(parts) - balance.initial_kg) > tol:
        raise MassBalanceError("Нарушено сохранение массы")
    if balance.recovered_kg > balance.initial_kg + tol:
        raise MassBalanceError("Извлечение превышает 100 %")


def build_balance(
    initial_kg: float,
    mobilized_fraction: float,
    unaccounted_fraction: float = 0.0,
    recovery_efficiency: float = 0.0,
) -> MetalBalance:
    """
    mobilized_fraction   — доля исходной массы, перешедшая из твёрдой фазы;
    unaccounted_fraction — доля мобилизованного, не прослеженная (переосаждение, потери);
    recovery_efficiency  — доля остатка мобилизованного, выделенная из раствора.
    Растворённый металл не считается извлечённым без заданной эффективности выделения.
    """
    for name, value in (
        ("mobilized_fraction", mobilized_fraction),
        ("unaccounted_fraction", unaccounted_fraction),
        ("recovery_efficiency", recovery_efficiency),
    ):
        if not 0.0 <= value <= 1.0:
            raise MassBalanceError(f"{name} должна быть в диапазоне [0, 1]")
    if initial_kg < 0:
        raise MassBalanceError("Исходная масса не может быть отрицательной")

    mobilized = initial_kg * mobilized_fraction
    unaccounted = mobilized * unaccounted_fraction
    recovered = (mobilized - unaccounted) * recovery_efficiency
    dissolved = max(mobilized - unaccounted - recovered, 0.0)
    balance = MetalBalance(
        initial_kg=initial_kg,
        residual_kg=max(initial_kg - mobilized, 0.0),
        dissolved_kg=dissolved,
        recovered_kg=recovered,
        unaccounted_kg=unaccounted,
    )
    check_balance(balance)
    return balance
