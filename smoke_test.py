"""Simulate local midnight without changing the device clock."""
from datetime import datetime
from pathlib import Path
import sys
from playwright.sync_api import sync_playwright

url = sys.argv[1] if len(sys.argv) > 1 else Path(__file__).with_name("index.html").resolve().as_uri()

with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome")
    page = browser.new_page(has_touch=True, viewport={"width": 1366, "height": 768})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("response", lambda r: errors.append(r.url) if r.status >= 400 else None)
    page.clock.install(time=datetime.fromisoformat("2026-12-31T09:59:55+00:00"))
    page.goto(url)
    page.wait_for_selector("#city:not(:empty)", timeout=5000)

    def set_time(utc):
        page.clock.set_fixed_time(datetime.fromisoformat(utc + "+00:00"))
        page.wait_for_function("time => document.getElementById('clock').textContent === time",
                               arg=utc[11:19], timeout=3000)

    # The daylight texture is centered on solar noon, with north at the top.
    set_time("2027-03-20T12:00:00")
    assert page.evaluate("Math.abs(sunPosition(now).lon) < 3")
    assert page.evaluate("""() => {
        const alpha = x => tint.getImageData(x, light.height / 2, 1, 1).data[3];
        return alpha(0) === 0 && alpha(light.width / 2) > 0;
    }""")
    for utc, north in [("2027-06-21T00:00:00", True), ("2027-12-21T00:00:01", False)]:
        set_time(utc)
        assert page.evaluate("Math.abs(sunPosition(now).lon) > 177")
        assert page.evaluate("tint.getImageData(0, 0, 1, 1).data[3] > 0") == north
        assert page.evaluate("tint.getImageData(0, light.height - 1, 1, 1).data[3] > 0") != north

    for utc, city in [
        ("2026-12-31T09:59:58", "Kiritimati"),
        ("2026-12-31T10:14:58", "Waitangi"),
        ("2026-12-31T13:59:58", "Brisbane"),
        ("2026-12-31T18:14:58", "Kathmandu"),
        ("2026-12-31T23:59:58", "London"),
        ("2027-01-01T10:59:58", "Pago Pago"),
    ]:
        set_time(utc)
        assert page.inner_text("#city") == city, utc
        assert page.inner_text("#countdown") == "00:00:02", utc

    # Tonga and Fiji must both be labelled when Suva is next in line.
    page.evaluate("""() => {
        window.drawn = new Set();
        const text = ctx.fillText.bind(ctx);
        ctx.fillText = (label, ...args) => { drawn.add(label); text(label, ...args); };
    }""")
    set_time("2026-12-31T11:00:00.920")
    assert page.evaluate("drawn.has('Tonga') && drawn.has('Suva')")
    assert page.evaluate("celebrating.some(c => c.zone.name === 'Pacific/Tongatapu')")
    page.evaluate("location.hash = 'tonga'")
    page.wait_for_function("""drawn.has("Nuku'alofa, Tonga")""", timeout=2500)
    assert page.evaluate("Math.abs(center + 175.22) < 0.01 && Math.abs(latitude + 21.14) < 0.01")
    assert page.evaluate("sparks.getImageData(w/2-35,h/2-50,70,50).data.some(x => x > 100)")
    page.click("#reset")

    set_time("2026-12-31T23:00:00.780")
    assert page.evaluate("celebrating.some(c => c.name === 'Amsterdam')")
    assert page.evaluate("sparks.getImageData(0,0,w,h).data.some(x => x > 100)")
    for utc in ["2026-12-31T23:05:01", "2027-04-04T00:00:01"]:
        set_time(utc)
        assert page.evaluate("celebrating.length === 0")

    # Scrolls over both canvas and overlay must stay inside the app.
    page.evaluate("""() => {
        window.captured = [];
        window.addEventListener("wheel", e => captured.push(e.defaultPrevented));
    }""")
    page.mouse.move(400, 350)
    page.mouse.wheel(0, -180)
    page.wait_for_function("zoom > 1.3 && !wheelZoom", timeout=2500)
    before = page.evaluate("center")
    page.mouse.wheel(100, 0)
    page.wait_for_function("start => center !== start", arg=before, timeout=2500)
    page.hover("#plus")
    page.mouse.wheel(0, 100)
    page.wait_for_function("captured.length === 3", timeout=2500)
    assert page.evaluate("captured.every(Boolean) && !scrollX && !scrollY")
    page.click("#reset")
    page.set_viewport_size({"width": 390, "height": 844})
    # A final scrollY of zero can hide a pull-to-refresh bounce. Check
    # cancellation and the viewport while a real touch drag is in flight.
    page.evaluate("""() => {
        window.moves = [];
        const top = document.querySelector("header").getBoundingClientRect().top;
        for (const type of ["touchstart", "touchmove"]) {
            document.addEventListener(type, e => moves.push(e.defaultPrevented &&
                !scrollY && !visualViewport.offsetTop &&
                document.querySelector("header").getBoundingClientRect().top === top));
        }
    }""")
    touch = page.context.new_cdp_session(page)
    for kind, y in [("Start", 520), ("Move", 400), ("Move", 260), ("Move", 460), ("End", None)]:
        touch.send("Input.dispatchTouchEvent", {
            "type": "touch" + kind,
            "touchPoints": [] if y is None else [{"x": 180, "y": y}],
        })
    assert page.evaluate("moves.length >= 3 && moves.every(Boolean) && !following")
    page.click("#play")
    page.click("#pause")
    page.locator("#seek").press("Home")
    page.locator("#seek").press("ArrowRight")
    page.click("#pause")
    page.locator("#seek").press("End")
    page.wait_for_selector("#play:visible", timeout=3000)
    assert page.evaluate("replay === null && following")
    assert not errors, errors
    browser.close()
    print("Daylight, midnight, fireworks, scrolling, and replay checks passed.")
