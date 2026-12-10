import pytest

from app.analysis.pinterest import PinterestConfig, load_pinterest_config, pinterest_stage

CFG = PinterestConfig()


@pytest.mark.parametrize(
    "wow,mom,yoy,expected",
    [
        (0.1, 0.5, 20.0, "emerging"),  # barely existed a year ago
        (0.0, 0.5, 0.3, "rising"),
        (-0.1, 0.5, 0.3, "peak"),
        (0.2, -0.1, 0.3, "cooling"),
        (0.0, 0.1, 0.3, "stable"),
        (None, None, None, None),
        (None, 0.5, 0.3, "rising"),  # unknown week counts as not falling
    ],
)
def test_stage(wow, mom, yoy, expected):
    assert pinterest_stage(wow, mom, yoy, CFG) == expected


def test_config_file_loads():
    cfg = load_pinterest_config()
    assert cfg.enabled and cfg.presets == (1, 2, 3, 4)
    assert (cfg.emerging_yoy, cfg.rising_mom) == (10.0, 0.2)
