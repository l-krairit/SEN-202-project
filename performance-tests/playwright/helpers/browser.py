"""playwright/helpers/browser.py — Centralised Chromium launch helper."""

from playwright.sync_api import Playwright
from playwright.sync_api import Browser

import sys
import os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..'))

from config import CHROMIUM_ARGS


def launch_browser(playwright: Playwright, headless: bool = True) -> Browser:
    """
    Launch a Chromium instance with all required flags.
    All Playwright tests should call this instead of playwright.chromium.launch() directly.
    """
    return playwright.chromium.launch(
        headless=headless,
        args=CHROMIUM_ARGS,
    )
