import os

from app import config_files


def test_load_yaml_rereads_when_mtime_changes(tmp_path, monkeypatch):
    monkeypatch.setattr(config_files, "CONFIG_DIR", tmp_path)
    f = tmp_path / "x.yaml"
    f.write_text("a: 1\n")
    assert config_files.load_yaml("x.yaml") == {"a": 1}
    f.write_text("a: 2\n")
    os.utime(f, (f.stat().st_atime, f.stat().st_mtime + 5))
    assert config_files.load_yaml("x.yaml") == {"a": 2}


def test_load_yaml_missing_file_is_empty_and_warns(tmp_path, monkeypatch, caplog):
    monkeypatch.setattr(config_files, "CONFIG_DIR", tmp_path)
    assert config_files.load_yaml("nope.yaml") == {}
    assert "nope.yaml" in caplog.text


def test_load_dataclass_coerces_by_field_type(caplog):
    from dataclasses import dataclass

    @dataclass(frozen=True)
    class Cfg:
        on: bool = True
        n: int = 3
        x: float = 1.5
        name: str = "a"
        items: tuple[str, ...] = ()

    cfg = config_files.load_dataclass(
        Cfg, {"on": "false", "n": "7", "x": 2, "name": 5, "unknown": 1, "items": "ignored"}, items=("p",)
    )
    assert cfg == Cfg(on=False, n=7, x=2.0, name="5", items=("p",))
    assert config_files.load_dataclass(Cfg, None) == Cfg()
    # a bad value or a bool where a number belongs keeps the default and logs
    assert config_files.load_dataclass(Cfg, {"n": "lots", "x": True}, "t.yaml") == Cfg()
    assert "t.yaml: n='lots'" in caplog.text
