"""playwright/helpers/metrics.py — Page metric sampling helpers for all Playwright tests."""

from playwright.sync_api import Page
from typing import Optional


def sample_heap(page: Page) -> Optional[float]:
    """
    Return the used JavaScript heap size in megabytes.
    Requires Chromium launched with --enable-precise-memory-info.
    Returns None if the API is unavailable.
    """
    try:
        used_bytes = page.evaluate("window.performance.memory.usedJSHeapSize")
        return round(used_bytes / (1024 * 1024), 3)
    except Exception:
        # Fallback: use CDP-level JSHeapUsedSize from page.metrics()
        try:
            m = page.metrics()
            return round(m.get('JSHeapUsedSize', 0) / (1024 * 1024), 3)
        except Exception:
            return None


def sample_total_heap(page: Page) -> Optional[float]:
    """Return total JS heap size in MB."""
    try:
        total_bytes = page.evaluate("window.performance.memory.totalJSHeapSize")
        return round(total_bytes / (1024 * 1024), 3)
    except Exception:
        return None


def sample_dom_nodes(page: Page) -> int:
    """Return the current number of DOM nodes in the page."""
    try:
        return page.evaluate("document.querySelectorAll('*').length")
    except Exception:
        return -1


def sample_cpu_task_duration(page: Page) -> float:
    """
    Return the cumulative TaskDuration from Chrome DevTools Protocol.
    Useful for measuring total CPU time consumed by the page.
    Units: seconds.
    """
    try:
        m = page.metrics()
        return round(m.get('TaskDuration', 0.0), 4)
    except Exception:
        return 0.0


def sample_first_paint(page: Page) -> Optional[float]:
    """Return first-paint time in milliseconds (from navigation start)."""
    try:
        return page.evaluate(
            """() => {
                const entries = performance.getEntriesByType('paint');
                const fp = entries.find(e => e.name === 'first-paint');
                return fp ? fp.startTime : null;
            }"""
        )
    except Exception:
        return None


def inject_lcp_observer(page: Page) -> None:
    """
    Inject a PerformanceObserver that records the LCP value into
    window.__lcpValue so it can be read later via sample_lcp().
    Must be called BEFORE navigation.
    """
    page.evaluate(
        """() => {
            window.__lcpValue = null;
            if (!('PerformanceObserver' in window)) return;
            const observer = new PerformanceObserver((list) => {
                const entries = list.getEntries();
                if (entries.length > 0) {
                    window.__lcpValue = entries[entries.length - 1].startTime;
                }
            });
            try {
                observer.observe({ type: 'largest-contentful-paint', buffered: true });
            } catch (e) {
                // LCP not supported
            }
        }"""
    )


def sample_lcp(page: Page) -> Optional[float]:
    """
    Return the current LCP value in milliseconds as recorded by the injected observer.
    Call inject_lcp_observer() on the page before navigation.
    """
    try:
        return page.evaluate("window.__lcpValue")
    except Exception:
        return None


def inject_longtask_observer(page: Page) -> None:
    """
    Inject a PerformanceObserver that collects long tasks (> 50ms) into
    window.__longtasks so they can be read via sample_longtasks().
    """
    page.evaluate(
        """() => {
            window.__longtasks = [];
            if (!('PerformanceObserver' in window)) return;
            try {
                const observer = new PerformanceObserver((list) => {
                    for (const entry of list.getEntries()) {
                        window.__longtasks.push({
                            start: entry.startTime,
                            duration: entry.duration
                        });
                    }
                });
                observer.observe({ type: 'longtask', buffered: true });
            } catch (e) {
                // longtask not supported in this browser
            }
        }"""
    )


def sample_longtasks(page: Page) -> list:
    """Return all recorded long task entries from the injected observer."""
    try:
        return page.evaluate("window.__longtasks || []")
    except Exception:
        return []
