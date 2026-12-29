"""Build the standalone offline HTML. Only verified package members are read."""
import base64
import gzip
import hashlib
import html
import io
import json
from pathlib import Path
import re
import sys
import tarfile
import urllib.request
import time

ROOT = Path(__file__).resolve().parent
SRC = ROOT / "src"
OUT = ROOT / "build"
CACHE = OUT / "cache"
LOCK = json.loads((ROOT / "dependencies.json").read_text("utf8"))
FILES = "rules files slip consensus scan app travel desk intake extra settings".split()


def fetch(key):
    url, digest = LOCK[key]
    path = CACHE / digest
    if path.is_file():
        data = path.read_bytes()
    else:
        if "--offline" in sys.argv:
            raise RuntimeError("Missing cached dependency: " + key)
        for attempt in range(3):
            try:
                with urllib.request.urlopen(url, timeout=90) as response:
                    data = response.read(40_000_000)
                break
            except OSError:
                if attempt == 2:
                    raise
                time.sleep(attempt + 1)
    if hashlib.sha256(data).hexdigest() != digest:
        raise ValueError("Checksum mismatch: " + key)
    if not path.exists():
        path.write_bytes(data)
    return data


def package(key, keep):
    result = {}
    with tarfile.open(fileobj=io.BytesIO(fetch(key)), mode="r:gz") as archive:
        for entry in archive:
            if not entry.isfile() or not entry.name.startswith("package/"):
                continue
            name = entry.name[8:]
            if keep(name):
                if name in result or entry.size > 24_000_000:
                    raise ValueError("Unexpected package entry")
                result[name] = archive.extractfile(entry).read()
    return result


def b64(data):
    return base64.b64encode(data).decode("ascii")


def js(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).replace("</", r"<\/")


def build():
    CACHE.mkdir(parents=True, exist_ok=True)
    modules = ["legacy/build/pdf.worker.min.mjs", "legacy/build/pdf.min.mjs"]
    pdf = package("pdf", lambda n: n in modules or n == "LICENSE" or
                  re.fullmatch(r"(?:cmaps|wasm|standard_fonts)/(?:LICENSE[^/]*|[^/]+\.(?:bcmap|ttf|pfb|wasm))", n))
    ocr = package("ocr", lambda n: n in {"LICENSE", "tesseract-core-lstm.js", "tesseract-core-lstm.wasm"})
    assets = {Path(n).name: b64(pdf[n]) for n in sorted(pdf)
              if "/" in n and not Path(n).name.startswith("LICENSE") and n not in modules}
    notices = [(ROOT / "NOTICE").read_text("utf8"), (ROOT / "LICENSE").read_text("utf8")]
    for name, data in [("pdfjs-dist", pdf), ("tesseract.js-core", ocr)]:
        notices.append(name + "\n" + data["LICENSE"].decode())
        for part in sorted(data):
            if "/LICENSE" in part:
                notices.append(part + "\n" + data[part].decode())
    for name in ["core-js", "leptonica", "libpng", "zlib"]:
        notices.append(name + "\n" + (ROOT / "licenses" / (name + ".txt")).read_text("utf8"))
    engine = {"core": ocr["tesseract-core-lstm.js"], "wasm": ocr["tesseract-core-lstm.wasm"],
              "lang": fetch("lang"), "eng": fetch("eng")}
    engine = {k: b64(gzip.compress(v, compresslevel=9, mtime=0)) for k, v in engine.items()}
    rules = json.loads((SRC / "rules.json").read_text("utf8"))
    slip = json.loads((SRC / "slip.json").read_text("utf8"))
    if not (10 <= slip["marginMm"] <= 20 and len(slip["signatures"]) == 2
            and re.fullmatch(r"#[a-fA-F0-9]{6}", slip["accent"])):
        raise ValueError("Check slip.json")
    rules["slip"] = slip
    app = "\n".join(["const rules=" + js(rules) + ";", "const resources=" + js(assets) + ";",
                     "const ocrAssets=" + js(engine) + ";"] +
                    [(SRC / (name + ".js")).read_text("utf8") for name in FILES])
    scripts = [pdf[n].decode() for n in modules] + [app]
    if any("</script" in code.lower() for code in scripts):
        raise ValueError("Unexpected inline script boundary")
    bundle = "\n".join('<script type="module">\n' + code + '\n</script>' for code in scripts)
    style = "\n".join((SRC / n).read_text("utf8") for n in ("style.css", "sidebar.css"))
    output = (SRC / "shell.html").read_text("utf8").replace("/*STYLE*/", style)
    output = output.replace("@@NOTICE@@", html.escape("\n\n".join(notices))).replace("<!--BUNDLE-->", bundle)
    (OUT / "index.html").write_bytes(output.encode())
    print("Built build/index.html", hashlib.sha256(output.encode()).hexdigest())


if __name__ == "__main__":
    build()
