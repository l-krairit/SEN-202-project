"""playwright/helpers/game_api.py — Python requests-based GWR game helpers.

Used by T10 and T13 to fire game submits from a background thread while
Playwright observes the browser. Keeps HTTP logic out of test files.
"""

import requests
import random
import string
import time
from typing import Optional, Dict, Any


def _random_name() -> str:
    suffix = ''.join(random.choices(string.digits, k=4))
    names = ['Alpha', 'Beta', 'Gamma', 'Delta', 'Echo', 'Foxtrot', 'Golf', 'Hotel']
    return random.choice(names) + '_' + suffix


def _auth_headers(client_secret: str) -> Dict[str, str]:
    return {
        'X-Client-Secret': client_secret,
        'Content-Type': 'application/json',
    }


def run_game_cycle(
    base_url: str,
    client_secret: str,
    player_name: Optional[str] = None,
    locale: str = 'en',
    timeout: int = 15,
) -> Optional[Dict[str, Any]]:
    """
    Execute a complete GWR game cycle: create → start → submit.

    Returns the submit response dict on success, or None on failure.
    Designed to be called from a threading.Thread target.
    """
    headers = _auth_headers(client_secret)
    player_name = player_name or _random_name()

    # 1. Create session
    try:
        r1 = requests.post(
            f'{base_url}/v1/guess-who-read/session',
            json={'player_name': player_name, 'locale': locale},
            headers=headers,
            timeout=timeout,
        )
        r1.raise_for_status()
        session_id = r1.json()['session_id']
    except Exception as exc:
        print(f'[game_api] create session failed: {exc}')
        return None

    # 2. Start session
    try:
        r2 = requests.post(
            f'{base_url}/v1/guess-who-read/{session_id}/start',
            json={'locale': locale},
            headers=headers,
            timeout=timeout,
        )
        r2.raise_for_status()
        questions = r2.json()['questions']
    except Exception as exc:
        print(f'[game_api] start session failed: {exc}')
        return None

    # 3. Submit answers (random selections)
    answers = [
        {
            'qid': q['qid'],
            'selected_index': random.randint(0, 4),
            'answer_time_ms': random.randint(1000, 9000),
        }
        for q in questions
    ]

    try:
        r3 = requests.post(
            f'{base_url}/v1/guess-who-read/{session_id}/submit',
            json={'answers': answers},
            headers=headers,
            timeout=timeout,
        )
        r3.raise_for_status()
        result = r3.json()
        result['session_id'] = session_id
        result['player_name'] = player_name
        return result
    except Exception as exc:
        print(f'[game_api] submit failed: {exc}')
        return None


def run_game_cycles_at_rate(
    base_url: str,
    client_secret: str,
    total_cycles: int,
    interval_seconds: float,
    results_list: list,
) -> None:
    """
    Fire `total_cycles` game submits, one every `interval_seconds`.
    Appends each result dict to `results_list` (must be a list reference).
    Intended to run in a background threading.Thread.
    """
    for i in range(total_cycles):
        start = time.monotonic()
        result = run_game_cycle(base_url, client_secret)
        results_list.append({
            'cycle': i + 1,
            'timestamp': time.time(),
            'success': result is not None,
            'score': result.get('score') if result else None,
        })
        elapsed = time.monotonic() - start
        remaining = interval_seconds - elapsed
        if remaining > 0:
            time.sleep(remaining)


def create_and_start_sessions_batch(
    base_url: str,
    client_secret: str,
    count: int,
    locale: str = 'en',
) -> list:
    """
    Create and start `count` game sessions. Returns list of
    {'session_id': str, 'questions': list} dicts for use in spike tests.
    """
    headers = _auth_headers(client_secret)
    sessions = []

    for i in range(count):
        player_name = f'Spike_{i + 1:02d}'
        try:
            r1 = requests.post(
                f'{base_url}/v1/guess-who-read/session',
                json={'player_name': player_name, 'locale': locale},
                headers=headers,
                timeout=15,
            )
            r1.raise_for_status()
            session_id = r1.json()['session_id']

            r2 = requests.post(
                f'{base_url}/v1/guess-who-read/{session_id}/start',
                json={'locale': locale},
                headers=headers,
                timeout=15,
            )
            r2.raise_for_status()
            questions = r2.json()['questions']

            sessions.append({'session_id': session_id, 'questions': questions})
        except Exception as exc:
            print(f'[game_api] batch create/start {i + 1} failed: {exc}')

    return sessions


def submit_session(
    base_url: str,
    client_secret: str,
    session_id: str,
    questions: list,
    timeout: int = 15,
) -> Dict[str, Any]:
    """Submit answers for a pre-started session. Returns result dict or error dict."""
    headers = _auth_headers(client_secret)
    answers = [
        {
            'qid': q['qid'],
            'selected_index': random.randint(0, 4),
            'answer_time_ms': random.randint(1000, 9000),
        }
        for q in questions
    ]
    try:
        r = requests.post(
            f'{base_url}/v1/guess-who-read/{session_id}/submit',
            json={'answers': answers},
            headers=headers,
            timeout=timeout,
        )
        result = r.json()
        result['status_code'] = r.status_code
        result['session_id'] = session_id
        return result
    except Exception as exc:
        return {'error': str(exc), 'session_id': session_id, 'status_code': -1}
