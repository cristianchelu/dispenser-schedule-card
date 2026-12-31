"""Puts the captured cards on the timeline of docs/screenshot.svg.

Run by homeassistant.readme-animation in https://github.com/cristianchelu/oddware, last with 904b875
"""

import json
import re

from animate import Scene, color, ease, is_card, num

CARD, WIDE, GAP = 352, 534, 12
TOP_HEIGHT, BOTTOM_HEIGHT = 388, 440
MIDDLE_X, RIGHT_X = CARD + GAP, 2 * (CARD + GAP)
BOTTOM_Y, DIALOG_X = TOP_HEIGHT + GAP, WIDE + GAP
WIDTH, HEIGHT = 2 * WIDE + GAP, BOTTOM_Y + BOTTOM_HEIGHT
ROW = 48
RESET = 0.4  # Before a loop ends, back to how it started.


def anchor(text, piece):
    if len(text) == 1 and text in "MTWFS":
        return "m"
    if piece["weight"] >= 500 and text not in ("Schedule", "Horario", "Edit entry"):
        return "m"
    label = text == "portions" and piece["size"] < 14
    amount = re.search(r"(^portions|(portions?|porción|porciones) · \d+ g)$", text) and not re.match(r"\d+:", text)
    return "e" if amount and not label else ""


def menu(d, name, dx, dy):
    """An open menu, aligned with its button: (its button's highlight, itself, the button's center, its corner and width)."""
    pairs = d.pairs(name)
    popup = next(l for l, _ in pairs if l["k"] == "box" and l["w"] > 80 and l["h"] > 60)
    icon = next(l for l, _ in pairs if l["k"] == "icon")
    x, y = icon["x"] + 12, icon["y"] + 12
    shift = x + 24 - (popup["x"] + popup["w"])

    def inside(piece):
        return piece.get("y", piece.get("top")) >= popup["y"] - 1

    halo = "".join(d.piece(l, k, dx, dy) for l, k in pairs if not inside(l) and l["k"] == "box")
    items = "".join(d.piece(l, k, dx + shift, dy, extra=' filter="url(#s)"' if l is popup else "") for l, k in pairs if inside(l))
    return halo + items, (x + dx, y + dy), (popup["x"] + shift + dx, popup["y"] + dy, popup["w"])


def item(popup, index):
    x, y, width = popup
    return x + width / 2, y + 24 + 40 * index


def switch(d, name, label):
    """Where to tap the switch that is on the same row as this label."""
    _, y = d.text_center(name, label)
    track = max((p for p in d.light[name]["out"] if p["k"] == "box" and abs(p["y"] + p["h"] / 2 - y) < 4), key=lambda p: p["w"])
    return track["x"] + track["w"] / 2, y


def at(point, dx, dy):
    return point[0] + dx, point[1] + dy


def scrolling(d):
    """A long schedule in a card of fixed height. Rows fade at the edges, and the line there turns dashed."""
    data, pairs = d.load("scroll"), d.pairs("long")
    steps, start, bottom = data["steps"], data["start"], data["max"]
    scene = Scene(d, 12)
    keys = [(0, start), (1, start), (3, bottom), (4.6, bottom), (7.4, 0), (9, 0), (10.7, start), (12, start)]
    path = []
    for (t0, y0), (t1, y1) in zip(keys, keys[1:]):
        n = 60 if y0 != y1 else 1
        path += [(t0 + (t1 - t0) * i / n, y0 + (y1 - y0) * ease(i / n)) for i in range(n)]
    path.append(keys[-1])

    def measured(y, row, value):
        i = max(1, next((i for i, step in enumerate(steps) if step["y"] >= y), len(steps) - 1))
        a, b = steps[i - 1], steps[i]
        q = min(1, max(0, (y - a["y"]) / (b["y"] - a["y"])))
        return value(a["rows"][row]) * (1 - q) + value(b["rows"][row]) * q

    def opacity(row):
        return row[0]

    def solid(row):
        return row[1] * row[2]

    def dashed(row):
        return (row[1] - row[1] * row[2]) / (1 - row[1] * row[2])

    def is_line(piece):
        return piece.get("tag", "").endswith("::before")

    rows = []
    for row in range(len(steps[0]["rows"])):
        pieces = [(l, k) for l, k in pairs if l.get("row") == row]
        svg = "".join(d.piece(l, k, MIDDLE_X) for l, k in pieces if not is_line(l))
        rows.append(scene.fade(svg, [(t, measured(y, row, opacity)) for t, y in path], measured(start, row, opacity)))
        for l, k in pieces:
            if not is_line(l):
                continue
            css = d.css_class("stroke", (color(l["bg"])[0], 1), (color(k["bg"])[0], 1))
            for value, dash in ((solid, ""), (dashed, ' stroke-dasharray="3.5 2.5"')):
                points = [(t, measured(y, row, value)) for t, y in path]
                if max(v for _, v in points) > 0.004:
                    line = f'<path d="M{num(l["x"] + l["w"] / 2 + MIDDLE_X)} {num(l["y"])}v{num(l["h"])}" class="{css}" stroke-width="{num(l["w"])}"{dash}/>'
                    rows.append(scene.fade(line, points, measured(start, row, value)))
    card = d.background("long", MIDDLE_X, 0, TOP_HEIGHT)
    header = "".join(d.piece(l, k, MIDDLE_X) for l, k in pairs if l.get("row") is None and not is_card(l))
    scene.add(card, f'<g clip-path="url(#k)">{scene.slide("".join(rows), [(t, -y) for t, y in path], -start)}</g>', header)
    clip = f'<clipPath id="k"><rect x="{MIDDLE_X}" y="{num(data["top"])}" width="{CARD}" height="{num(data["bottom"] - data["top"])}"/></clipPath>'
    return scene, clip


def dialog(d):
    """Open the menu, edit in a dialog, turn off the weekend, save."""
    scene = Scene(d, 9.5, -6)
    opened, edited, saturday, sunday, saved = 1, 2.1, 3.5, 4.1, 5.4
    done, reset = saved + 0.35, scene.seconds - RESET
    card, (before, after) = d.split(["dialog", "dialog-saved"], DIALOG_X, BOTTOM_Y, BOTTOM_HEIGHT)
    menu_svg, button, popup = menu(d, "dialog-menu", DIALOG_X, BOTTOM_Y)
    width, height = d.size("dialog-open")
    x, y = DIALOG_X + round((WIDE - width) / 2), BOTTOM_Y + round((BOTTOM_HEIGHT - height) / 2)
    form, (all_days, no_saturday, no_weekend) = d.split(["dialog-open", "dialog-no-saturday", "dialog-no-weekend"], x, y)
    form = form.replace("/>", ' filter="url(#d)"/>', 1)
    shade = f'<rect x="{DIALOG_X}" y="{BOTTOM_Y}" width="{WIDE}" height="{BOTTOM_HEIGHT}" rx="12" fill-opacity=".32"/>'
    days = (
        scene.show(all_days, (0, saturday), (reset, scene.seconds), fade=0.1)
        + scene.show(no_saturday, (saturday, sunday), fade=0.1)
        + scene.show(no_weekend, (sunday, reset), still=True, fade=0.1)
    )
    scene.tap(opened, button)
    scene.tap(edited, item(popup, 0))
    scene.tap(saturday, at(d.text_center("dialog-no-weekend", "S", -2), x, y))
    scene.tap(sunday, at(d.text_center("dialog-no-weekend", "S", -1), x, y))
    scene.tap(saved, at(d.text_center("dialog-no-weekend", "Save"), x, y))
    scene.add(
        '<g clip-path="url(#p)">',
        card,
        scene.show(before, (0, done), (reset, scene.seconds), still=True, fade=0.1),
        scene.show(after, (done, reset), fade=0.1),
        scene.show(menu_svg, (opened, edited)),
        scene.show(shade, (edited + 0.05, done), still=True, fade=0.25),
        scene.show(form + days, (edited + 0.05, done), still=True, fade=0.25),
        scene.fingers(),
        "</g>",
    )
    return scene


def check_rows(d, name, source, rows):
    """`source` with only these rows, moved together, has to be what the real card draws."""

    def place(piece, dy, row):
        rest = {k: v for k, v in piece.items() if k not in ("row", "y", "top")}
        return json.dumps({**rest, "Y": round(piece.get("y", piece.get("top")) + dy, 1), "r": row}, sort_keys=True)

    for captures in (d.light, d.dark):
        real = sorted(place(p, 0, p["row"]) for p in captures[name]["out"] if "row" in p)
        moved = sorted(place(p, ROW * (i - row), i) for i, row in enumerate(rows) for p in captures[source]["out"] if p.get("row") == row)
        assert real == moved, f"{name} isn't {source} with rows {rows}"


def day(d):
    """A day of meals, one after the other. Each row only has three looks."""
    scene = Scene(d, 16)
    first, every = 1, 1.9
    reset, end = scene.seconds - RESET, scene.seconds
    states = [d.pairs(f"day-{name}") for name in ("pending", "dispensing", "done", "over")]
    # Not on the schedule but fed by hand, so the list only grows when they happen.
    by_hand = {row: first + row * every for row in (3, 5)}
    check_rows(d, "day-3", "day-pending", [0, 1, 2, 4, 6])
    check_rows(d, "day-4", "day-done", [0, 1, 2, 3, 4, 6])

    def key(pair):
        return json.dumps(pair, sort_keys=True)

    def draw(pairs):
        return "".join(d.piece(l, k, RIGHT_X) for l, k in pairs)

    scene.add(d.background("day-pending", RIGHT_X, 0, TOP_HEIGHT))
    for row in range(7):
        looks = [[pair for pair in state if pair[0].get("row") == row] for state in (states if row == 6 else states[:3])]
        now = first + row * every
        if row in by_hand:
            scene.add(scene.show(draw(looks[2]), (now + 0.2, reset), still=row == 3))
            continue
        shared = set.intersection(*[{key(pair) for pair in look} for look in looks])
        svg = draw(pair for pair in looks[0] if key(pair) in shared)
        skipped = row in (1, 6)
        done = now if skipped else now + 1.1
        when = [[(0, now), (reset, end)], None if skipped else [(now, done)], [(done, reset)]]
        if row == 6:  # To be skipped, then skipped once its time has passed.
            when[2:] = [[(now, now + 1.5)], [(now + 1.5, reset)]]
        still = 2 if row < 4 else 1 if row == 4 else 0
        for i, (look, intervals) in enumerate(zip(looks, when)):
            if intervals:
                svg += scene.show(draw(pair for pair in look if key(pair) not in shared), *intervals, still=i == still)
        above = [second for extra, second in by_hand.items() if extra < row]
        if above:
            y = -ROW * len(above)
            points = [(0, y)]
            for second in above:
                points += [(second + 0.3 * i / 8, y + ROW * ease(i / 8)) for i in range(9)]
                y += ROW
            points += [(reset + 0.15, 0), (end - 0.02, -ROW * len(above)), (end, -ROW * len(above))]
            svg = scene.slide(svg, points, still=-ROW if row > 5 else 0)
        scene.add(svg)
    return scene


def skipping(d):
    """Two hoppers: edit, skip a meal for today, done."""
    scene = Scene(d, 8, -4.5)
    edit, opened, skip, done = 1.2, 2.1, 3.1, 4.2
    reset, end = scene.seconds - RESET, scene.seconds
    background = d.background("hoppers-edit", 0, BOTTOM_Y, BOTTOM_HEIGHT)
    editing, (edit_before, edit_after) = d.split(["hoppers-edit", "hoppers-edit-skipped"], 0, BOTTOM_Y, BOTTOM_HEIGHT)
    viewing, (view_before, view_after) = d.split(["hoppers", "hoppers-skipped"], 0, BOTTOM_Y, BOTTOM_HEIGHT)
    menu_svg, button, popup = menu(d, "hoppers-menu", 0, BOTTOM_Y)
    view = (
        viewing.replace(background, "", 1)
        + scene.show(view_before, (0, edit + 0.5), (reset, end))
        + scene.show(view_after, (edit + 0.5, reset), still=True)
    )
    rows = editing.replace(background, "", 1) + scene.show(edit_before, (0, skip + 0.05), (reset, end)) + scene.show(edit_after, (skip + 0.05, reset))
    scene.tap(edit, at(d.text_center("hoppers", "Edit"), 0, BOTTOM_Y))
    scene.tap(opened, button)
    scene.tap(skip, item(popup, 2))
    scene.tap(done, at(d.text_center("hoppers-edit", "Done"), 0, BOTTOM_Y))
    scene.add(
        background,
        scene.show(view, (0, edit + 0.05), (done + 0.05, end), still=True),
        scene.show(rows, (edit + 0.05, done + 0.05)),
        scene.show(menu_svg, (opened, skip)),
        scene.fingers(),
    )
    return scene


def editing(d):
    """Edit a meal inside the card."""
    scene = Scene(d, 9.8)
    opened, edit, typed, sound, saved = 1.2, 2.1, 3.3, 4.5, 5.9
    reset, end = scene.seconds - RESET, scene.seconds
    background = d.background("edit", 0, 0, TOP_HEIGHT)
    rows, (before, after) = d.split(["edit", "edit-saved"], 0, 0, TOP_HEIGHT)
    form, (old, new, with_sound) = d.split(["form", "form-changed", "form-sound"], 0, 0, TOP_HEIGHT)
    menu_svg, button, popup = menu(d, "edit-menu", 0, 0)
    rows = rows.replace(background, "", 1) + scene.show(before, (0, saved), (reset, end), still=True) + scene.show(after, (saved, reset))
    form = (
        form.replace(background, "", 1)
        + scene.show(old, (0, typed), (reset, end))
        + scene.show(new, (typed, sound))
        + scene.show(with_sound, (sound, reset), still=True)
    )
    scene.tap(opened, button)
    scene.tap(edit, item(popup, 0))
    scene.tap(typed, d.text_center("form-changed", "5"))
    scene.tap(sound, switch(d, "form-sound", "Mealtime sound"))
    scene.tap(saved, d.text_center("form-sound", "Save"))
    scene.add(
        background,
        scene.show(rows, (0, edit + 0.05), (saved + 0.05, end)),
        scene.show(form, (edit + 0.05, saved + 0.05), still=True),
        scene.show(menu_svg, (opened, edit)),
        scene.fingers(),
    )
    return scene


def draw(d):
    scroll_scene, scroll_clip = scrolling(d)
    return d.svg(
        [editing(d), scroll_scene, day(d), skipping(d), dialog(d)],
        WIDTH,
        HEIGHT,
        "Dispenser Schedule Card",
        "Five views of the card: a meal being edited inside the card, a longer schedule in Spanish scrolling in a card of fixed height, "
        "a card without its header going through a day of meals that are dispensed, skipped or fail, with extra ones fed by hand joining the list, "
        "a meal being skipped for today on a feeder with two compartments that also has a disabled meal, and a meal being edited in a dialog.",
        f"""<filter id="s" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="4" stdDeviation="5" flood-opacity=".3"/></filter>
<filter id="d" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="0" dy="10" stdDeviation="10" flood-opacity=".25"/></filter>
{scroll_clip}<clipPath id="p"><rect x="{DIALOG_X}" y="{BOTTOM_Y}" width="{WIDE}" height="{BOTTOM_HEIGHT}" rx="12"/></clipPath>""",
    )
