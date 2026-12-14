#!/usr/bin/env python3
"""Smoke-test a REAL Linux Tauri binary via WebKit WebDriver (no browser mocks).
Requires webkit2gtk-driver, Xvfb/display, and Pillow. Optional --models points at
verified model files to exercise runtime reload/backfill without network access.
All application data and indexed files are isolated under --output.
"""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import time
import urllib.request
import urllib.error


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("binary", type=Path)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--models", type=Path)
    parser.add_argument("--port", type=int, default=4455)
    parser.add_argument("--download-ocr", action="store_true", help="Also attempt the real native HTTPS OCR download before staging cached models")
    args = parser.parse_args()
    out = args.output.resolve()
    out.mkdir(parents=True, exist_ok=True)
    home = out / "isolated-home"
    home.mkdir(exist_ok=True)
    fixture = out / "fixture"
    fixture.mkdir(exist_ok=True)
    other = out / "other-shelf"
    other.mkdir(exist_ok=True)
    (fixture / "memory.md").write_text("# Native integration\nA saffron lighthouse remembers the invoice.\n")
    (other / "scope.md").write_text("# Scoped memory\nA saffron lighthouse on another shelf.\n")
    from PIL import Image, ImageDraw, ImageFont
    image = Image.new("RGB", (640, 840), "#faf8f0")
    draw = ImageDraw.Draw(image)
    font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", 30)
    for i, text in enumerate(["NORTH STAR CAFE", "2x espresso   7.50", "1x croissant  4.25", "TOTAL        11.75", "Thank you!"]):
        draw.text((48, 80 + i * 80), text, fill="#161616", font=font)
    image.save(fixture / "receipt.png")
    env = os.environ.copy()
    env.update(HOME=str(home), XDG_DATA_HOME=str(home / "data"), XDG_CONFIG_HOME=str(home / "config"), XDG_CACHE_HOME=str(home / "cache"), TAURI_WEBVIEW_AUTOMATION="true", WEBKIT_DISABLE_DMABUF_RENDERER="1", LIBGL_ALWAYS_SOFTWARE="1")
    log = (out / "webdriver.log").open("w")
    driver = subprocess.Popen(["WebKitWebDriver", f"--port={args.port}"], env=env, stdout=log, stderr=log)
    base = f"http://127.0.0.1:{args.port}"
    sid = None
    report = {"binary": str(args.binary.resolve()), "checks": {}}

    def request(method, endpoint, data=None):
        body = json.dumps(data).encode() if data is not None else None
        req = urllib.request.Request(base + endpoint, data=body, method=method, headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=240) as response:
                result = json.load(response)["value"]
        except urllib.error.HTTPError as error:
            raise RuntimeError(error.read().decode()) from error
        if isinstance(result, dict) and "error" in result and "ok" not in result:
            raise RuntimeError(result)
        return result

    def js(script, *arguments):
        return request("POST", f"/session/{sid}/execute/sync", {"script": script, "args": list(arguments)})

    def invoke(command, arguments=None, expect_error=False):
        result = request("POST", f"/session/{sid}/execute/async", {"script": "const done=arguments[arguments.length-1]; window.__TAURI_INTERNALS__.invoke(arguments[0],arguments[1]).then(value=>done({ok:true,value})).catch(error=>done({ok:false,error:String(error)}));", "args": [command, arguments or {}]})
        if expect_error:
            assert not result["ok"], result
            return result["error"]
        assert result["ok"], result
        return result.get("value")

    try:
        for _ in range(40):
            try:
                request("GET", "/status")
                break
            except Exception:
                time.sleep(0.25)
        sid = request("POST", "/session", {"capabilities": {"alwaysMatch": {"webkitgtk:browserOptions": {"binary": str(args.binary.resolve())}}}})["sessionId"]
        request("POST", f"/session/{sid}/timeouts", {"script": 240000})
        for _ in range(100):
            if js("return !!window.__TAURI_INTERNALS__ && document.body.innerText.length > 20"):
                break
            time.sleep(0.1)
        report["checks"]["desktop_body"] = js("return document.body.innerText.slice(0,4000)")
        clicked = js("const b=document.querySelector('button[aria-label=Workflows]'); if(b){b.click();return true}return false")
        assert clicked, "Workflows navigation button missing"
        time.sleep(0.5)
        report["checks"]["workflow_tab_body"] = js("return document.body.innerText.slice(0,5000)")
        assert "workflow" in report["checks"]["workflow_tab_body"].lower()
        report["checks"]["desktop_title"] = js("return document.title")
        assert report["checks"]["desktop_title"] == "Mnemoteca", report["checks"]["desktop_title"]
        initial = invoke("model_status")
        assert not initial["paddle"] and not initial["visual"], initial
        report["checks"]["initial_model_status"] = initial
        report["checks"]["failed_index"] = invoke("index_shelf", {"id": 999999}, True)
        shelves = invoke("add_shelf", {"name": "Native fixture", "path": str(fixture)})
        shelf = next(s for s in shelves if s["path"] == str(fixture))
        run = invoke("index_shelf", {"id": shelf["id"]})
        assert run["indexed"] == 2 and not run["errors"], run
        report["checks"]["index_after_failure"] = run
        shelves = invoke("add_shelf", {"name": "Other fixture", "path": str(other)})
        other_id = next(s["id"] for s in shelves if s["path"] == str(other))
        invoke("index_shelf", {"id": other_id})
        recent = invoke("recent_cards", {"limit": 1, "shelfId": shelf["id"]})
        assert len(recent) == 1 and recent[0]["shelf_id"] == shelf["id"], recent
        scoped = invoke("search", {"query": "saffron lighthouse", "limit": 1, "shelfId": other_id, "kind": "document"})["hits"]
        # The fixture's Markdown kind is sourced from the actual recent card.
        if not scoped:
            kind = invoke("recent_cards", {"limit": 1, "shelfId": other_id})[0]["kind"]
            scoped = invoke("search", {"query": "saffron lighthouse", "limit": 1, "shelfId": other_id, "kind": kind})["hits"]
        assert len(scoped) == 1 and scoped[0]["path"] == str(other / "scope.md"), scoped
        report["checks"]["scoped_search"] = scoped
        image_card = next(c for c in invoke("recent_cards", {"limit": 10, "shelfId": shelf["id"]}) if c["kind"] == "image")
        detail = invoke("get_card", {"id": image_card["id"]})
        report["checks"]["image_card_before_models"] = detail
        asset = js("return window.__TAURI_INTERNALS__.convertFileSrc(arguments[0], 'asset')", str(fixture / "receipt.png"))
        asset_result = request("POST", f"/session/{sid}/execute/async", {"script": "let done=arguments[arguments.length-1];let i=new Image();i.onload=()=>done({ok:true,width:i.naturalWidth});i.onerror=()=>done({ok:false});i.src=arguments[0];", "args": [asset]})
        assert asset_result.get("ok"), asset_result
        report["checks"]["shelf_asset_preview"] = asset_result
        outside = out / "unscoped.png"
        shutil.copy2(fixture / "receipt.png", outside)
        outside_asset = js("return window.__TAURI_INTERNALS__.convertFileSrc(arguments[0], 'asset')", str(outside))
        denied = request("POST", f"/session/{sid}/execute/async", {"script": "let done=arguments[arguments.length-1];let i=new Image();i.onload=()=>done(false);i.onerror=()=>done(true);i.src=arguments[0];", "args": [outside_asset]})
        assert denied, "asset protocol allowed an unregistered directory"
        report["checks"]["unregistered_asset_denied"] = denied
        if args.download_ocr:
            try:
                invoke("download_models", {"kind": "ocr"})
                report["checks"]["native_https_ocr_download"] = "passed"
                assert invoke("model_status")["paddle"]
            except Exception as error:
                report["checks"]["native_https_ocr_download"] = repr(error)
        if args.models:
            target = home / "data/com.mnemoteca.desktop/models"
            target.mkdir(parents=True, exist_ok=True)
            checked = {}
            for source in args.models.glob("*"):
                if source.name.startswith(("paddle-", "clip-")):
                    shutil.copy2(source, target / source.name)
                    checked[source.name] = hashlib.sha256(source.read_bytes()).hexdigest()
            report["checks"]["staged_model_sha256"] = checked
            invoke("download_models", {"kind": "ocr"})
            invoke("download_models", {"kind": "visual"})
            status = invoke("model_status")
            assert status["paddle"] and status["visual"], status
            report["checks"]["reload_status"] = status
            js("window.__ticks=0;window.__tickTimer=setInterval(()=>window.__ticks++,10)")
            unrelated = invoke("visual_index", {"shelfId": other_id})
            assert unrelated == 0, unrelated
            report["checks"]["unrelated_shelf_visual_backfill"] = unrelated
            embedded = invoke("visual_index", {"shelfId": shelf["id"]})
            ticks = js("clearInterval(window.__tickTimer);return window.__ticks")
            assert ticks > 0, "webview heartbeat stalled during ONNX inference"
            report["checks"]["ui_heartbeat_during_inference"] = ticks
            assert embedded == 1, embedded
            report["checks"]["visual_backfill"] = embedded
            assert invoke("model_status")["embedded_images"] == 1
            report["checks"]["visual_search"] = invoke("search", {"query": "a photo of a paper receipt", "kind": "image", "shelfId": shelf["id"], "limit": 1})
            assert report["checks"]["visual_search"]
            run = invoke("index_shelf", {"id": shelf["id"]})
            report["checks"]["reindex_with_models"] = run
            after = invoke("get_card", {"id": image_card["id"]})
            report["checks"]["image_card_after_models"] = after
            assert "espresso" in after["body"].lower(), after["body"]
            assert "paddleocr" in str(after).lower(), "OCR did not use Paddle"
            unchanged = invoke("index_shelf", {"id": shelf["id"]})
            assert unchanged["skipped"] == 2 and unchanged["updated"] == 0 and unchanged["embedded"] == 0, unchanged
            report["checks"]["unchanged_pipeline_fingerprint"] = unchanged
        report["checks"]["final_library"] = invoke("library_state")
        js("window.location.reload();return true")
        time.sleep(1)
        js("document.querySelector('button[aria-label=Workflows]').click();return true")
        time.sleep(0.3)
        js("[...document.querySelectorAll('.wf-recipe')].find(b=>b.textContent.includes('Find')).click();return true")
        time.sleep(0.2)
        js("const s=document.querySelector('#wf-shelf');s.value=String(arguments[0]);s.dispatchEvent(new Event('change',{bubbles:true}));return true", other_id)
        js("const i=document.querySelector('#wf-query');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(i,'saffron lighthouse');i.dispatchEvent(new Event('input',{bubbles:true}));return true")
        time.sleep(0.2)
        enabled = js("const b=document.querySelector('.wf-run-actions button[type=submit]');if(b&&!b.disabled){b.click();return true}return false")
        assert enabled, "scoped Find workflow submit remained disabled"
        for _ in range(200):
            if js("return !!document.querySelector('.wf-results')"):
                break
            time.sleep(0.05)
        workflow_result = js("return document.querySelector('.wf-results')?.innerText || document.querySelector('.wf-outcome')?.innerText || ''")
        assert "Scoped memory" in workflow_result and "1 results" in workflow_result, workflow_result
        report["checks"]["real_ui_scoped_find_workflow"] = workflow_result
        screenshot = request("GET", f"/session/{sid}/screenshot")
        (out / "native-desktop.png").write_bytes(base64.b64decode(screenshot))
        report["passed"] = True
    except Exception as error:
        report["passed"] = False
        report["error"] = repr(error)
        raise
    finally:
        (out / "native-smoke.json").write_text(json.dumps(report, indent=2))
        if sid:
            try:
                request("DELETE", f"/session/{sid}")
            except Exception:
                pass
        driver.terminate()
        try:
            driver.wait(timeout=10)
        except subprocess.TimeoutExpired:
            driver.kill()
            driver.wait()
        log.close()
    print(json.dumps({"passed": True, "report": str(out / "native-smoke.json")}))


if __name__ == "__main__":
    main()
