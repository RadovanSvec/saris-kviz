import argparse
import json
import re
from pathlib import Path
import pymupdf

# Regional and stylistic qualifiers to strip from the start of meaning
REGION_TAGS = {
    "DŠ", "HŠ", "SŠ", "ZŠ", "VŠ", "JŠ",
    "STRŠ", "SZŠ", "SVŠ", "JZŠ", "JVŠ",
    "miest.", "zried.", "zast.", "star.", "expr.", "žart.", "hypok.",
    "iron.", "hanl.", "pejor.", "vulg.", "det.", "kniž.", "odb.",
    "mur.", "tes.", "poľnohosp.", "ban.", "kuch.", "bot.", "zool.",
    "anat.", "náb.", "práv.", "voj.", "hud.", "pren.", "obyč.",
}

# Parts of speech excluded from the quiz dictionary
EXCLUDED_POS = {"spoj.", "predl."}

# Mapping from raw POS tokens (including occasional OCR/font variants) to normalized POS
POS_MAP = {
    "m": "m",
    "ž": "ž",
    "s": "s",
    "nd": "nd",
    "dk": "dk",
    "dk i nd": "dk",
    "nd i dk": "nd",
    "príd.": "príd.",
    "prid.": "príd.",
    "prísl.": "prísl.",
    "prisl.": "prísl.",
    "čast.": "čast.",
    "spoj.": "spoj.",
    "cit.": "cit.",
    "zám.": "zám.",
    "zam.": "zám.",
    "predl.": "predl.",
    "čísl.": "čísl.",
    "čisl.": "čísl.",
    "pomn.": "pomn.",
    "neskl.": "neskl.",
}

POS_REGEX = re.compile(
    r"\b("
    r"dk\s+i\s+nd|nd\s+i\s+dk|"
    r"pr[íi]d\.|pr[íi]sl\.|čast\.|spoj\.|cit\.|z[áa]m\.|predl\.|č[íi]sl\.|pomn\.|neskl\.|"
    r"nd|dk|m|ž|s"
    r")(?=\s|$)"
)


def is_bold(span: dict) -> bool:
    font = span["font"]
    if "Ital" in font:
        return False
    return "Bold" in font or bool(span["flags"] & 16)


def is_italic(span: dict) -> bool:
    return "Ital" in span["font"] or bool(span["flags"] & 2)


def extract_columns_lines(page: pymupdf.Page) -> list[list[dict]]:
    """Return lines from a PDF page ordered by left column then right column, excluding headers."""
    raw_items = []

    for block in page.get_text("dict")["blocks"]:
        if "lines" not in block:
            continue
        for line in block["lines"]:
            x0, y0, x1, y1 = line["bbox"]
            # Skip running headers and page numbers at the top of the page
            if y0 < 45:
                continue
            # Skip large section letter headings (e.g. 'A', 'B')
            if any(s["size"] > 12 for s in line["spans"]):
                continue
            raw_items.append((round(y0, 1), round(x0, 1), line["spans"]))

    if not raw_items:
        return [[], []]

    # Left column starts near min_x (~32-58); right column starts ~175pt to the right (~207-232)
    min_page_x = min(item[1] for item in raw_items)
    col_split = min_page_x + 150.0

    raw_lines = [
        (0 if x0 < col_split else 1, y0, x0, spans)
        for y0, x0, spans in raw_items
    ]

    raw_lines.sort(key=lambda item: (item[0], item[1], item[2]))

    # Merge lines that sit on the exact same visual baseline in the same column
    merged_lines = []
    for col, y0, x0, spans in raw_lines:
        if merged_lines and merged_lines[-1]["col"] == col and abs(merged_lines[-1]["y0"] - y0) <= 2.0:
            # Add a space separator if there's a horizontal gap
            prev_spans = merged_lines[-1]["spans"]
            if prev_spans and spans:
                gap = spans[0]["bbox"][0] - prev_spans[-1]["bbox"][2]
                if gap > 1.5:
                    prev_spans.append({"text": " ", "font": prev_spans[-1]["font"], "flags": prev_spans[-1]["flags"], "size": prev_spans[-1]["size"], "bbox": prev_spans[-1]["bbox"]})
            merged_lines[-1]["spans"].extend(spans)
        else:
            merged_lines.append({"col": col, "y0": y0, "x0": x0, "spans": list(spans)})

    # Group into columns to compute each column's base left margin
    col_lines = {0: [], 1: []}
    for ln in merged_lines:
        col_lines[ln["col"]].append(ln)

    return [col_lines[0], col_lines[1]]


def group_entries(doc: pymupdf.Document, start_page: int, end_page: int) -> list[list[dict]]:
    """Group PDF lines into raw dictionary entries across pages [start_page, end_page] (1-indexed)."""
    entries: list[list[dict]] = []
    current_entry: list[dict] | None = None

    for pno in range(start_page - 1, end_page):
        page = doc[pno]
        for col_lines in extract_columns_lines(page):
            if not col_lines:
                continue
            # Base left margin of this column is near the minimum x0 (non-indented headword lines)
            min_x0 = min(ln["x0"] for ln in col_lines)

            for ln in col_lines:
                spans = ln["spans"]
                first_non_empty = next((s for s in spans if s["text"].strip()), None)
                if not first_non_empty:
                    continue

                is_at_margin = (ln["x0"] - min_x0) <= 3.5
                starts_bold = is_bold(first_non_empty) and first_non_empty["size"] >= 6.0
                first_text = first_non_empty["text"].strip()
                # Roman numerals like 'II.' or 'III.' are never new headwords
                is_roman_sub = bool(re.match(r"^(I|II|III|IV|V)\.?$", first_text))

                if is_at_margin and starts_bold and not is_roman_sub:
                    if current_entry is not None:
                        entries.append(current_entry)
                    current_entry = [ln]
                else:
                    if current_entry is not None:
                        current_entry.append(ln)

    if current_entry is not None:
        entries.append(current_entry)

    return entries


def join_spans_dehyphenated(lines: list[dict]) -> list[tuple[str, str]]:
    """Flatten entry lines into tagged tokens ('B'|'I'|'R', text), joining hyphenated line breaks."""
    tokens: list[tuple[str, str]] = []

    for line_idx, ln in enumerate(lines):
        line_tokens: list[tuple[str, str]] = []
        for s in ln["spans"]:
            txt = s["text"]
            if not txt:
                continue
            # Skip tiny superscript homonym numbers (e.g. size 4.7)
            if s["size"] < 5.5 and txt.strip().isdigit():
                continue
            tag = "B" if is_bold(s) else ("I" if is_italic(s) else "R")
            if line_tokens and line_tokens[-1][0] == tag:
                line_tokens[-1] = (tag, line_tokens[-1][1] + txt)
            else:
                line_tokens.append((tag, txt))

        if not line_tokens:
            continue

        if tokens and line_tokens:
            prev_tag, prev_txt = tokens[-1]
            next_tag, next_txt = line_tokens[0]
            prev_stripped = prev_txt.rstrip()
            next_stripped = next_txt.lstrip()

            # Check if previous line ended with a word-break hyphen (letter + '-')
            if (
                prev_stripped.endswith("-")
                and len(prev_stripped) >= 2
                and prev_stripped[-2].isalpha()
                and next_stripped
                and next_stripped[0].islower()
            ):
                # Remove trailing '-' and any trailing spaces after it, and join without space
                idx = prev_txt.rfind("-")
                tokens[-1] = (prev_tag, prev_txt[:idx])
                line_tokens[0] = (next_tag, next_stripped)
            else:
                # Ensure a space between lines if not already present
                if not prev_txt.endswith(" ") and not next_txt.startswith(" "):
                    tokens[-1] = (prev_tag, prev_txt + " ")

        for tag, txt in line_tokens:
            if tokens and tokens[-1][0] == tag:
                tokens[-1] = (tag, tokens[-1][1] + txt)
            else:
                tokens.append((tag, txt))

    return tokens


def clean_headword(raw_word: str) -> str:
    w = raw_word.strip()
    # Remove trailing Roman/Arabic sense numbers like ' I.', ' 1.'
    w = re.sub(r"\s+(I|II|III|IV|V|\d+)\.?$", "", w).strip()
    w = w.strip(",;:")
    return re.sub(r"\s+", " ", w)


def parse_entry(lines: list[dict]) -> dict | None:
    tokens = join_spans_dehyphenated(lines)
    if not tokens:
        return None

    # Extract headword from leading bold tokens (and optional variant bold tokens like 'apa SVŠ, apo DŠ')
    headwords = []
    rest_start = 0
    for idx, (tag, txt) in enumerate(tokens):
        if tag == "B":
            cleaned = clean_headword(txt)
            if cleaned and not re.match(r"^(I|II|III|IV|V|\d+)\.?$", cleaned):
                headwords.append(cleaned)
            rest_start = idx + 1
        elif tag == "R" and idx == 1 and re.match(r"^\s*(?:[A-ZŠČŽŤĽ]+,\s*)+$", txt.strip()):
            # Variant regional label between two bold headwords: e.g. 'apa SVŠ, apo'
            continue
        else:
            break

    if not headwords:
        return None

    word = ", ".join(headwords)
    # Build full remainder text with markers for italics
    rest_tokens = tokens[rest_start:]
    full_rest = "".join(t for _, t in rest_tokens).strip()
    full_rest = re.sub(r"\s+", " ", full_rest)

    # Skip pure cross-references like 'p. obľigacija'
    if re.match(r"^p\.\s+", full_rest):
        return None

    # Extract POS from the regular text before the first colon/bullet/italic
    pos = ""
    pre_example_text = re.split(r"[:•]", full_rest, maxsplit=1)[0]
    pos_match = POS_REGEX.search(pre_example_text)
    if pos_match:
        raw_pos = re.sub(r"\s+", " ", pos_match.group(1).strip())
        pos = POS_MAP.get(raw_pos, raw_pos)

    # Extract example sentence after ':' (up to '•' or next Roman numeral sense ' II.' / ' III.')
    example = ""
    if ":" in full_rest:
        after_colon = full_rest.split(":", 1)[1].strip()
        # Cut off at bullet '•' or Roman numeral sense ' II.' / ' III.'
        after_colon = re.split(r"\s*•|\s+(?:II|III|IV)\.\s+", after_colon, maxsplit=1)[0].strip()
        # If there are multiple examples separated by ';', keep the first clean one (or up to 140 chars)
        first_ex = after_colon.split(";")[0].strip()
        # Strip trailing standard-Slovak gloss in parentheses or after ' - '
        first_ex = re.split(r"\s+-\s+", first_ex, maxsplit=1)[0].strip()
        example = first_ex

    # Extract meaning (text before ':', '•', or Roman numeral ' II.')
    meaning_raw = pre_example_text
    if pos_match:
        # Take text after POS marker (or before if meaning precedes, though usually POS precedes)
        before_pos = meaning_raw[:pos_match.start()].strip()
        after_pos = meaning_raw[pos_match.end():].strip()
        meaning_raw = after_pos if after_pos else before_pos

    # Remove regional tags and leading sense numbers like '1.' or 'I.'
    meaning_parts = []
    skip_leading_tags = True
    for tok in meaning_raw.split():
        clean_tok = tok.strip(",")
        if skip_leading_tags and (clean_tok in REGION_TAGS or re.match(r"^(1\.|I\.)$", clean_tok)):
            continue
        skip_leading_tags = False
        meaning_parts.append(tok)

    meaning = " ".join(meaning_parts).strip(" ,;:-")
    # Remove trailing 'v spoj.' or 'v spoj' if an idiom follows
    meaning = re.sub(r"\s*v\s+spoj\.?$", "", meaning).strip(" ,;:-")

    # Handle 'v spoj. <dialect phrase> - <meaning>' or skip untranslated 'v spoj.' jokes
    if meaning.startswith("v spoj."):
        if " - " in meaning:
            meaning = meaning.split(" - ", 1)[1].split(";")[0].strip(" ,;:-")
        else:
            meaning = ""

    # Fallback: if meaning is empty because the entry only has '• idiom - meaning', extract after '-'
    if not meaning and "•" in full_rest:
        idiom_part = full_rest.split("•", 1)[1]
        if "-" in idiom_part:
            meaning = idiom_part.split("-", 1)[1].split("•")[0].strip(" ,;:-")

    if not word or word in REGION_TAGS or not pos or pos in EXCLUDED_POS or not meaning:
        return None

    return {
        "word": word,
        "pos": pos,
        "meaning": meaning,
        "example": example,
    }


def main():
    ap = argparse.ArgumentParser(description="Parse Šariš dialect dictionary PDF into JSON.")
    ap.add_argument("--pdf", default="parser/slovnik.pdf", help="Path to slovnik.pdf")
    ap.add_argument("--out", default="web/public/dictionary.json", help="Output JSON path")
    ap.add_argument("--start-page", type=int, default=10, help="1-indexed start PDF page")
    ap.add_argument("--end-page", type=int, default=335, help="1-indexed end PDF page")
    ap.add_argument("--preview", type=int, default=0, help="Print first N parsed records")
    args = ap.parse_args()

    doc = pymupdf.open(args.pdf)
    end_page = args.end_page if args.end_page is not None else len(doc)

    raw_entries = group_entries(doc, args.start_page, end_page)
    parsed = []
    for entry_lines in raw_entries:
        rec = parse_entry(entry_lines)
        if rec:
            parsed.append(rec)

    print(f"Pages {args.start_page}-{end_page}: raw_entries={len(raw_entries)}, parsed={len(parsed)}")

    if args.preview > 0:
        print(json.dumps(parsed[:args.preview], ensure_ascii=False, indent=2))

    if args.out:
        out_path = Path(args.out)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(json.dumps(parsed, ensure_ascii=False, indent=2), encoding="utf-8")
        print(f"Saved {len(parsed)} entries to {out_path}")


if __name__ == "__main__":
    main()
