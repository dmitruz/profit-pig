from decimal import Decimal

from profit_analytics.reconciliation import pre_weaning_balance, weaner_balance
from profit_analytics.scenarios import feed_price_change, mortality_improvement_survivors, piglet_price_change


def test_pre_weaning_balance_2025():
    issue = pre_weaning_balance(3635, 689, 2977)
    assert issue is not None and issue.details["difference"] == 31


def test_weaner_balance_2025_without_inventory():
    issue = weaner_balance(2977, 313, 2678)
    assert issue is not None and issue.details["difference"] == 14


def test_weaner_balance_with_inventory_balances():
    assert weaner_balance(100, 5, 90, opening_inventory=50, closing_inventory=55) is None


def test_feed_price_scenario():
    r = feed_price_change(Decimal(30000), Decimal(75000), Decimal(10))
    assert r.scenario_operating_surplus == Decimal("22500.00")
    assert r.delta == Decimal("-7500.00")


def test_piglet_price_scenario():
    r = piglet_price_change(Decimal(30000), 2678, Decimal(2))
    assert r.delta == Decimal("5356.00")


def test_mortality_survivors():
    assert mortality_improvement_survivors(3635, Decimal("18.95"), Decimal("14")) == Decimal("179.93")
