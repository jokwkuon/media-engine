"""Normalize spoken workout lines and pull out exercise, sets, reps and weight.

"Bench press, three sets of eight at one eighty-five" and "Bench press, 3 sets of 8 at 185"
both parse to {"exercise": "bench press", "sets": 3, "reps": 8, "weight": 185}.
"""
import re

UNITS = {w: i for i, w in enumerate(
    "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen "
    "fifteen sixteen seventeen eighteen nineteen".split())}
TENS = {w: 10 * i for i, w in enumerate("_ _ twenty thirty forty fifty sixty seventy eighty ninety".split()) if w != "_"}
NUMBER_WORDS = set(UNITS) | set(TENS) | {"hundred", "and"}


def tokens(text):
    text = text.lower().replace("-", " ")
    return re.findall(r"[a-z]+|\d+", text)


def _two_digit(ws, i):
    """Read 0-99 starting at ws[i]; return (value, next index) or (None, i)."""
    if i < len(ws) and ws[i] in TENS:
        v = TENS[ws[i]]
        if i + 1 < len(ws) and ws[i + 1] in UNITS and 0 < UNITS[ws[i + 1]] < 10:
            return v + UNITS[ws[i + 1]], i + 2
        return v, i + 1
    if i < len(ws) and ws[i] in UNITS:
        return UNITS[ws[i]], i + 1
    return None, i


def numbers(ws):
    """Collapse number words to integers. Handles 'one eighty five' (=185) and 'one hundred (and) ten'."""
    out, i = [], 0
    while i < len(ws):
        w = ws[i]
        if w.isdigit():
            out.append(int(w)); i += 1; continue
        v, j = _two_digit(ws, i)
        if v is None:
            out.append(w); i += 1; continue
        if j < len(ws) and ws[j] == "hundred":
            j += 1
            if j < len(ws) and ws[j] == "and":
                j += 1
            rest, k = _two_digit(ws, j)
            out.append(v * 100 + (rest or 0)); i = k if rest is not None else j; continue
        # Gym idiom: "one eighty five" = 185 (a single digit followed by a tens word).
        if v < 10 and j < len(ws) and ws[j] in TENS:
            rest, k = _two_digit(ws, j)
            out.append(v * 100 + rest); i = k; continue
        out.append(v); i = j
    return out


def normalize(text):
    return " ".join(str(t) for t in numbers(tokens(text)))


def parse_set(text):
    ws = numbers(tokens(text))
    slot = {"exercise": None, "sets": None, "reps": None, "weight": None}
    for k, t in enumerate(ws):
        if isinstance(t, int):
            nxt = ws[k + 1] if k + 1 < len(ws) else None
            prv = ws[k - 1] if k else None
            if nxt in ("sets", "set") and slot["sets"] is None:
                slot["sets"] = t
                slot["exercise"] = " ".join(w for w in ws[:k] if isinstance(w, str)) or None
            elif prv in ("of", "x", "by") and slot["reps"] is None:
                slot["reps"] = t
            elif prv == "at" and slot["weight"] is None:
                slot["weight"] = t
    return slot


if __name__ == "__main__":
    for s in ["Bench press, three sets of eight at one eighty-five.", "Bench press, 3 sets of 8 at 185",
              "Cable row, three sets of twelve at one hundred ten.", "Incline dumbbell press, three sets of ten at sixty."]:
        print(s, "->", parse_set(s), "|", normalize(s))
