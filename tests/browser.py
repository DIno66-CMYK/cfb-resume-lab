"""Smoke-test desktop and iPhone-size layouts against the private 2026 preview."""
import csv
import os
from pathlib import Path

from playwright.sync_api import expect, sync_playwright

URL = os.environ.get("CFB_PREVIEW_URL", "http://127.0.0.1:3000/")
ENGINE = os.environ.get("CFB_ENGINE", "chromium")

def exercise(page):
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(URL)
    expect(page.locator("#snapshot")).to_contain_text("138 FBS teams · 901 finals")
    national = page.get_by_role("table", name="National rankings")
    expect(national.locator("tbody tr")).to_have_count(138)
    expect(national.locator("tbody tr").first).to_contain_text("Utah")
    for control in ("results", "opponents", "margin"):
        previous = national.locator("tbody tr").first.inner_text()
        slider = page.locator(f"#weight-{control}")
        slider.focus()
        slider.press("Home")
        expect(slider).to_have_value("0")
        assert national.locator("tbody tr").first.inner_text() != previous
        page.get_by_role("button", name="Reset weights").click()
        expect(national.locator("tbody tr").first).to_contain_text("54.91")
    page.locator("#filter").select_option("Pac-12")
    expect(national.locator("tbody tr")).to_have_count(8)
    page.locator("#query").fill("Boise")
    expect(national.locator("tbody tr")).to_have_count(1)
    page.locator("#query").fill("no match")
    expect(page.get_by_text("No teams match those filters.")).to_be_visible()
    with page.expect_download() as download:
        page.get_by_role("button", name="Download rankings CSV").click()
    with Path(download.value.path()).open(encoding="utf-8") as source:
        rows = list(csv.DictReader(source))
    assert len(rows) == 138 and rows[0]["team"] == "Utah"
    page.locator("#query").fill("Boise")
    national.get_by_role("button", name="Boise State").click()
    expect(page.get_by_role("table", name="Boise State schedule")).to_be_visible()
    page.locator("#team-b").select_option(label="San Diego State")
    expect(page.get_by_role("table", name="San Diego State schedule")).to_be_visible()
    expect(page.get_by_role("table", name="Common opponents")).to_be_visible()
    page.get_by_role("button", name="Conferences", exact=True).click()
    expect(page.get_by_role("table", name="Conference strength").locator("tbody tr")).to_have_count(11)
    page.locator("#conference-filter").select_option("SEC")
    expect(page.get_by_role("table", name="SEC head-to-head records")).to_be_visible()
    expect(page.get_by_text("across 89 games", exact=False)).to_be_visible()
    page.get_by_role("button", name="CFP", exact=True).click()
    seeds = page.get_by_role("table", name="Playoff seeds")
    expect(seeds.locator("tbody tr").last).to_contain_text("Boise State")
    expect(page.get_by_role("table", name="Official CFP comparison").locator("tbody tr")).to_have_count(25)
    for game in "abcdefghijk":
        page.locator(f'[data-pick^="{game}-"]').first.click()
    expect(page.get_by_text("Simulated champion:", exact=False)).to_be_visible()
    page.get_by_role("button", name="Reset picks").click()
    expect(page.get_by_text("Simulated champion:", exact=False)).to_have_count(0)
    page.locator("#field").select_option("lab")
    expect(seeds.locator("tbody tr").first).to_contain_text("Utah")
    expect(seeds.get_by_text("New Mexico")).to_be_visible()
    page.get_by_role("button", name="Methodology", exact=True).click()
    expect(page.get_by_role("link", name="CFP Selection Day rankings")).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth")
    assert not errors, errors

with sync_playwright() as playwright:
    browser = (playwright.chromium.launch(executable_path=os.environ.get("CFB_CHROMIUM", "/usr/bin/chromium"),
                                          args=["--no-sandbox"])
               if ENGINE == "chromium" else playwright.webkit.launch())
    for profile, setup in [("desktop", {"viewport": {"width": 1440, "height": 900}}),
                           ("iPhone 13", playwright.devices["iPhone 13"])]:
        exercise(browser.new_page(**setup))
        print(f"{ENGINE} {profile}: passed")
    browser.close()
