import json
import shutil
import sys
from pathlib import Path

import pytest

REPO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO))

from harness import pipeline, settings  # noqa: E402


@pytest.fixture
def repo(tmp_path, monkeypatch):
    """A throwaway repo root holding only the demo project, with no settings and no keys in the environment."""
    shutil.copytree(REPO / 'projects' / 'demo', tmp_path / 'projects' / 'demo', ignore=shutil.ignore_patterns('__pycache__'))
    project = tmp_path / 'projects' / 'demo' / 'project.json'
    project.write_text(json.dumps({**json.loads(project.read_text()), 'locked': False}))
    (tmp_path / 'out').mkdir()
    monkeypatch.setattr(pipeline, 'ROOT', tmp_path)
    monkeypatch.setattr(pipeline, 'OUT', tmp_path / 'out')
    monkeypatch.setattr(settings, 'HOME', tmp_path / '.studio')
    for key in settings.KEYS:
        monkeypatch.delenv(key, raising=False)
    return tmp_path
