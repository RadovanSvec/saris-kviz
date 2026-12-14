import pymupdf

doc = pymupdf.open("parser/slovnik.pdf")

for pno in [9, 10]:
    print(f"=== PAGE {pno + 1} ===")
    p = doc[pno]
    lines = []
    for b in p.get_text("dict")["blocks"]:
        if "lines" not in b:
            continue
        for l in b["lines"]:
            if l["bbox"][1] < 45:
                continue
            col = 0 if l["bbox"][0] < 210 else 1
            lines.append((col, round(l["bbox"][1], 1), round(l["bbox"][0], 1), l["spans"]))
    lines.sort(key=lambda x: (x[0], x[1]))
    for col, y, x, spans in lines[:50]:
        parts = []
        for s in spans:
            tag = "B" if "Bold" in s["font"] else ("I" if "Italic" in s["font"] else "R")
            if s["size"] < 5.5:
                tag += "s"
            parts.append(f"[{tag}:{s['text']}]")
        print(f"c{col} x={x:5.1f} y={y:5.1f} | " + "".join(parts))
