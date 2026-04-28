"""playwright/config.py — Single source of truth for all Playwright frontend tests."""

import os

# Load .env from performance-tests root if python-dotenv is available, otherwise
# fall back to environment variables set by the shell / run scripts.
try:
    from dotenv import load_dotenv
    load_dotenv(os.path.join(os.path.dirname(__file__), '..', '.env'))
except ImportError:
    pass

FRONTEND_URL = os.environ.get('FRONTEND_URL', 'http://localhost:8081')
API_BASE_URL = os.environ.get('BASE_URL', 'http://localhost:8080')
CLIENT_SECRET = os.environ.get('CLIENT_SECRET', 'demo-client-secret-2024')

# Angular uses HashLocationStrategy, so routes are /#/<path>
def angular_route(path: str) -> str:
    """Return the full URL for an Angular route (handles hash routing)."""
    return f"{FRONTEND_URL}/#{path}"

# Routes under test
ROUTES = {
    'directory':   angular_route('/directory'),   # TTT browse
    'info':        angular_route('/info/'),        # TTT detail (append item id)
    'landing':     angular_route('/landing'),      # GWR landing
    'game':        angular_route('/game'),         # GWR game screen
    'leaderboard': angular_route('/leaderboard'),  # Leaderboard + SSE
}

# Chromium launch flags
CHROMIUM_ARGS = [
    '--enable-precise-memory-info',      # makes window.performance.memory accurate
    '--no-sandbox',
    '--disable-dev-shm-usage',
]

# Results output directory (relative to performance-tests root)
RESULTS_DIR = os.path.join(os.path.dirname(__file__), '..', 'results', 'summaries')
