"""Install the repository's pinned SQLite-compatible backend dependencies for local tests."""
import pathlib, subprocess, sys, tempfile
requirements=pathlib.Path(__file__).resolve().parents[2]/'starlight-backend/requirements.txt'
# PostgreSQL is not exercised; its old driver has no Python 3.13 wheel on this Mac.
lines=[line for line in requirements.read_text().splitlines() if not line.startswith('psycopg2-binary')]
with tempfile.TemporaryDirectory(prefix='starlight-test-requirements-') as directory:
 file=pathlib.Path(directory)/'requirements.txt';file.write_text('\n'.join(lines)+'\npytest==9.1.1\n')
 subprocess.run([sys.executable,'-m','pip','install','-r',str(file)],check=True)
