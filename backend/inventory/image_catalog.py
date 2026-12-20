import json, re
from pathlib import Path

_CATALOG = json.loads(Path(__file__).with_name("image_catalog.json").read_text(encoding="utf-8-sig"))

def resolve_image(name, category):
    name = (name or "").lower()
    for keyword, photo in _CATALOG["keywords"].items():
        if keyword in name: return _url(photo)
    for pattern, photo in _CATALOG["categories"].items():
        if re.search(pattern, f"{category or ''} {name}", re.I): return _url(photo)
    return _url(_CATALOG["default"])

def _url(photo):
    return f"https://images.unsplash.com/{photo}?auto=format&fit=crop&w=900&q=85"
