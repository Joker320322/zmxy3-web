#!/usr/bin/env python3
# 构建脚本：在 GitHub Actions 里把 造梦西游3 离线版的全部资源准备好，输出到 dist/
import os, sys, json, shutil, urllib.request, concurrent.futures as cf

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(ROOT, "dist")
BASE = "http://sda.4399.com/4399swf/upload_swf/ftp7/hanbao/20120107/6/"
H4399 = {"User-Agent": "Mozilla/5.0", "Referer": "https://www.4399.com/flash/zmhj.htm?g=3"}
SPECIAL = {"zmxy3.swf": "v261029.swf"}
RUFFLE = [
    ("ruffle/ruffle.js", "https://unpkg.com/@ruffle-rs/ruffle@0.8.0/ruffle.js"),
    ("ruffle/ruffle_web_bg.QDRSAAAZ.wasm", "https://unpkg.com/@ruffle-rs/ruffle@0.8.0/ruffle_web_bg.QDRSAAAZ.wasm"),
    ("ruffle/ruffle_web-wasm_mvp_bg.UMWKJ7EM.wasm", "https://unpkg.com/@ruffle-rs/ruffle@0.8.0/ruffle_web-wasm_mvp_bg.UMWKJ7EM.wasm"),
]
CTRL = [
    ("ctrl/ctrl_mo_v5.swf", "https://cdn.comment.4399pk.com/control/ctrl_mo_v5.swf"),
    ("ctrl/A4399dv_base.swf", "https://cdn.comment.4399pk.com/control/A4399dv_base.swf"),
    ("ctrl/zwsf2-3.gif", "https://cdn.comment.4399pk.com/control/zwsf2-3.gif"),
    ("ctrl/flash_ctrl_version.xml", "http://stat.api.4399.com/flash_ctrl_version.xml"),
]

def fetch(url, headers=None, tries=4, timeout=120):
    last = None
    for _ in range(tries):
        try:
            req = urllib.request.Request(url, headers=headers or {"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except Exception as e:
            last = e
    raise RuntimeError(f"fetch failed {url}: {last}")

def main():
    os.makedirs(DIST, exist_ok=True)
    for name in ["index.html", "sw.js", "manifest.webmanifest", "precache.json"]:
        shutil.copy2(os.path.join(ROOT, name), os.path.join(DIST, name))
    swfs = json.load(open(os.path.join(ROOT, "assets_list.json")))
    tasks = []
    for local, size in swfs:
        up = SPECIAL.get(local, local)
        tasks.append((local, BASE + up, size))
    tasks += [(rel, url, None) for rel, url in RUFFLE + CTRL]
    def dl(t):
        rel, url, size = t
        hdr = H4399 if "sda.4399.com" in url else {"User-Agent": "Mozilla/5.0"}
        data = fetch(url, hdr)
        if size is not None and len(data) != size:
            raise RuntimeError(f"size mismatch {rel}: got {len(data)} expect {size}")
        out = os.path.join(DIST, rel)
        os.makedirs(os.path.dirname(out), exist_ok=True)
        with open(out, "wb") as f:
            f.write(data)
        return rel, len(data)
    ok = 0
    with cf.ThreadPoolExecutor(8) as ex:
        futs = [ex.submit(dl, t) for t in tasks]
        for fu in cf.as_completed(futs):
            rel, n = fu.result()
            ok += 1
            if ok % 20 == 0 or ok == len(tasks):
                print(f"[{ok}/{len(tasks)}] {rel} {n}", flush=True)
    from PIL import Image, ImageDraw, ImageFont, ImageFilter
    os.makedirs(os.path.join(DIST, "icons"), exist_ok=True)
    def make_icon(size, path):
        S = size * 4
        img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
        d = ImageDraw.Draw(img)
        for r in range(S, 0, -4):
            t = r / S
            d.ellipse([S/2-r, S/2-r, S/2+r, S/2+r], fill=(int(52*(1-t)+18), int(20*(1-t)+8), int(95*(1-t)+40), 255))
        d.ellipse([S*0.08, S*0.08, S*0.92, S*0.92], outline=(255, 196, 60, 255), width=int(S*0.025))
        d.ellipse([S*0.12, S*0.12, S*0.88, S*0.88], outline=(255, 120, 40, 180), width=int(S*0.012))
        font = None
        fp = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
        if os.path.exists(fp):
            font = ImageFont.truetype(fp, int(S*0.42))
        txt = "ZM3" if font else "Z"
        bb = d.textbbox((0, 0), txt, font=font)
        w, h = bb[2]-bb[0], bb[3]-bb[1]
        gl = Image.new("RGBA", (S, S), (0, 0, 0, 0)); gd = ImageDraw.Draw(gl)
        gd.text(((S-w)/2-bb[0], (S-h)/2-bb[1]), txt, font=font, fill=(255, 220, 120, 255))
        gl = gl.filter(ImageFilter.GaussianBlur(S*0.025))
        img = Image.alpha_composite(img, gl)
        d = ImageDraw.Draw(img)
        d.text(((S-w)/2-bb[0], (S-h)/2-bb[1]), txt, font=font, fill=(255, 214, 64, 255), stroke_width=int(S*0.012), stroke_fill=(120, 30, 10, 255))
        img.resize((size, size), Image.LANCZOS).save(path)
    for sz in (180, 192, 512):
        make_icon(sz, os.path.join(DIST, "icons", f"icon-{sz}.png"))
    shutil.copy2(os.path.join(DIST, "icons", "icon-512.png"), os.path.join(DIST, "icons", "icon-512-maskable.png"))
    print("BUILD OK")

if __name__ == "__main__":
    main()
