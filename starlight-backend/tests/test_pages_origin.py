"""Exercise the real app initialization with an isolated production database."""
import os
import subprocess
import sys
from pathlib import Path

import pytest


@pytest.mark.parametrize('override, expected', [
    (None, 'https://mangeshraut712.github.io'),
    ('https://other.example', None),
    ('', None),
])
def test_pages_feed_origin(tmp_path, override, expected):
    env = dict(os.environ, FLASK_ENV='production',
               SITE_URL='https://mangeshraut712.github.io/Starlight-Blogging-Website',
               DATABASE_URL=f"sqlite:///{tmp_path / 'production.db'}")
    if override is None:
        env.pop('ALLOWED_ORIGINS', None)
    else:
        env['ALLOWED_ORIGINS'] = override
    code = """
from app import app
import sys
client = app.test_client()
response = client.get('/api/posts?label=Art', headers={'Origin': 'https://mangeshraut712.github.io'})
assert response.status_code == 200
assert response.headers.get('Access-Control-Allow-Origin') == (sys.argv[1] or None)
"""
    subprocess.run([sys.executable, '-c', code, expected or ''],
                   env=env, cwd=Path(__file__).resolve().parents[1], check=True)
