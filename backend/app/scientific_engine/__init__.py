"""Научное ядро MycoMine KZ. Не зависит от веб-фреймворка и базы данных."""

from .engine import run_simulation
from .types import SimulationInput
from .version import MODEL_VERSION

__all__ = ["run_simulation", "SimulationInput", "MODEL_VERSION"]
