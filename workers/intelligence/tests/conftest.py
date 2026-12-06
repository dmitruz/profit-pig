import csv
from pathlib import Path

import pytest

FIXTURES = Path(__file__).parent / "fixtures"


@pytest.fixture
def production_xlsx() -> Path:
    return FIXTURES / "2025_sow_piglet_production.xlsx"


@pytest.fixture
def expenses_xlsx() -> Path:
    return FIXTURES / "2025_expenditures.xlsx"


@pytest.fixture
def dead_piglets_by_week() -> dict[int, int]:
    with open(FIXTURES / "2025_dead_piglets_0_8.csv", newline="") as f:
        return {int(r["iso_week"]): int(r["dead_piglets_0_8"]) for r in csv.DictReader(f)}
