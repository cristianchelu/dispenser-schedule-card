// The cards in docs/screenshot.svg, captured from the production build.
// Run by homeassistant.readme-animation in https://github.com/cristianchelu/oddware, last with 904b875
import { fileURLToPath } from "node:url";

const card = fileURLToPath(
  new URL("../../dist/dispenser-schedule-card.min.js", import.meta.url)
);
const NOW = "2026-12-29T14:03:00+02:00";

const action = (name) => [name, `demo.${name}`];
const CAPABILITIES = {
  compartments: 1,
  amount: { min: 1, max: 10, step: 1, unit: "portions" },
  weekly: { allow_never: true },
  today_skip: true,
  global_toggle: true,
  labels: true,
  actions: Object.fromEntries(
    [
      "add",
      "edit",
      "remove",
      "skip_today",
      "unskip_today",
      "enable",
      "disable",
    ].map(action)
  ),
  max_entries: 12,
};
const row = (hour, minute, value, label, status, native_status) => ({
  key: `${hour}${minute}`,
  hour,
  minute,
  values: [value].flat(),
  label,
  status,
  ...(native_status && { native_status }),
});

const DAY = [
  row(7, 0, 5, "Breakfast", "dispensed"),
  row(10, 30, 2, "Snack", "failed"),
  row(13, 0, 8, "Lunch", "skipped"),
  row(18, 0, 6, "Dinner", "dispensing"),
  row(23, 0, 4, "Late", "pending"),
];
const with13 = (change) =>
  DAY.map((meal) => (meal.hour === 13 ? { ...meal, ...change } : meal));

const LONG = [
  row(5, 30, 2, "Madrugador", "dispensed"),
  row(7, 0, 5, "Desayuno", "dispensed"),
  row(9, 0, 2, "Tentempié", "skipped"),
  row(11, 0, 2, "Media mañana", "failed"),
  row(13, 0, 6, "Almuerzo", "dispensed"),
  row(15, 30, 2, "Merienda", "pending"),
  row(18, 0, 6, "Cena", "pending"),
  row(20, 30, 2, "Segunda cena", "pending"),
  row(22, 0, 2, "Premio", "pending"),
  row(23, 0, 4, "Última ración", "pending"),
  row(23, 45, 1, "Medianoche", "pending"),
];

// How a day goes: [hour, minute, amount, label, final status, final PetKit status]. The unnamed ones are fed by hand.
const OUTCOMES = [
  [7, 0, 5, "Breakfast", "dispensed", "dispensed_schedule"],
  [9, 30, 1, "Snack", "skipped", "surplus_skipped"],
  [12, 0, 6, "Lunch", "dispensed", "dispensed_schedule"],
  [15, 12, 1, undefined, "dispensed", "dispensed_local"],
  [18, 0, 6, "Dinner", "failed", "error"],
  [20, 47, 1, undefined, "dispensed", "dispensed_remote"],
  [23, 0, 4, "Late", "skipped", "cancelled"],
];
const outcomes = (status) =>
  OUTCOMES.map(([h, m, v, label, final, native]) =>
    status ? row(h, m, v, label, status) : row(h, m, v, label, final, native)
  );

const hoppers = (skipped) => [
  row(6, 30, [3, 2], "Breakfast", "dispensed"),
  row(9, 0, [1, 0], "Morning snack", "dispensed"),
  row(12, 0, [2, 2], "Lunch", "dispensed"),
  row(17, 30, [4, 0], "Dry food only", skipped ? "skipped" : "pending"),
  row(20, 0, [2, 3], "Dinner", "pending"),
  row(22, 0, [0, 1], "Treat", "pending"),
  row(23, 30, [1, 1], "Midnight snack", "disabled"),
];

const TO_BE_SKIPPED = {
  label: "To be skipped",
  icon: "mdi:debug-step-over",
  color: "var(--warning-color)",
};
const TWO = { alternate_unit: undefined, display: { skipped: TO_BE_SKIPPED } };
const petkit = (display) => ({ type: "petkit", show_header: false, display });

const [LEFT, MIDDLE, RIGHT] = [
  { x: 0, width: 352 },
  { x: 364, width: 534 },
  { x: 910, width: 352 },
];
/** name: [schedule, position, card options, capabilities] */
const CARDS = {
  // A day of meals. `day-3` and `day-4` only check that the drawing moves rows to where the card has them.
  "day-pending": [
    outcomes("pending"),
    { ...LEFT, y: 0 },
    petkit({ cancelled: TO_BE_SKIPPED }),
  ],
  "day-dispensing": [
    outcomes("dispensing"),
    { ...LEFT, y: 360 },
    petkit({ cancelled: TO_BE_SKIPPED }),
  ],
  "day-done": [
    outcomes(),
    { ...LEFT, y: 720 },
    petkit({ cancelled: TO_BE_SKIPPED }),
  ],
  "day-over": [outcomes(), { ...LEFT, y: 1080 }, petkit({})],
  "day-3": [
    outcomes("pending").filter((meal) => meal.label),
    { ...LEFT, y: 1440 },
    petkit({ cancelled: TO_BE_SKIPPED }),
  ],
  "day-4": [
    outcomes().filter((_, i) => i !== 5),
    { ...LEFT, y: 1800 },
    petkit({ cancelled: TO_BE_SKIPPED }),
  ],
  "hoppers-edit": [
    hoppers(false),
    { ...MIDDLE, y: 0 },
    { ...TWO, editing: true },
    { compartments: 2 },
  ],
  "hoppers-edit-skipped": [
    hoppers(true),
    { ...MIDDLE, y: 420 },
    { ...TWO, editing: true },
    { compartments: 2 },
  ],
  "hoppers": [hoppers(false), { ...MIDDLE, y: 840 }, TWO, { compartments: 2 }],
  "hoppers-skipped": [
    hoppers(true),
    { ...MIDDLE, y: 1260 },
    TWO,
    { compartments: 2 },
  ],
  "dialog": [
    DAY,
    { ...MIDDLE, y: 1680 },
    { edit_form: "dialog", editing: true },
    { labels: false },
  ],
  "dialog-saved": [
    with13({ weekdays: [1, 2, 3, 4, 5] }),
    { ...MIDDLE, y: 2000 },
    { edit_form: "dialog", editing: true },
    { labels: false },
  ],
  "edit": [DAY, { ...RIGHT, y: 0 }, { editing: true }],
  "edit-saved": [
    with13({ values: [5] }),
    { ...RIGHT, y: 330 },
    { editing: true },
  ],
  "form": [DAY, { ...RIGHT, y: 660 }, { editing: true }, { call_sound: true }],
  "form-changed": [
    DAY,
    { ...RIGHT, y: 1060 },
    { editing: true },
    { call_sound: true },
  ],
  "form-sound": [
    DAY,
    { ...RIGHT, y: 1460 },
    { editing: true },
    { call_sound: true },
  ],
};

const STUDIO = { scripts: [card], now: NOW, height: 2400 };

const mountCards = (page, cards) =>
  page.evaluate(
    async ([cards, capabilities]) => {
      for (const [
        name,
        [schedule, at, { type = "openpetbowl", editing, ...options }, extra],
      ] of Object.entries(cards)) {
        const entity = `switch.${name.replaceAll("-", "_")}`;
        await studio.setState(entity, "on", {
          friendly_name: "Feeder",
          device_id: entity,
          capabilities: { ...capabilities, ...extra },
          schedule,
        });
        const card = await studio.mount(
          name,
          {
            type: "custom:dispenser-schedule-card",
            device: {
              type,
              entity,
              ...(type === "openpetbowl" && { device_id: entity }),
            },
            alternate_unit: {
              unit_of_measurement: "g",
              conversion_factor: 5,
              approximate: false,
            },
            editable: "toggle",
            ...options,
          },
          at
        );
        if (editing) card._isEditing = true;
      }
    },
    [cards, CAPABILITIES]
  );

const captureMenu = async (page, name, index) => {
  await page.evaluate(
    ([name, index]) =>
      studio.cards[name].shadowRoot
        .querySelectorAll(".edit-menu")
        [index].querySelector("[slot=trigger]")
        .click(),
    [name, index]
  );
  await page.waitForTimeout(800);
  const out = await page.evaluate(
    ([name, index]) => {
      const card = studio.cards[name];
      return studio.capture(
        card.shadowRoot.querySelectorAll(".edit-menu")[index],
        card
      );
    },
    [name, index]
  );
  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);
  return { out };
};

const captureDialog = (page) =>
  page.evaluate(() => {
    const find = (node) => {
      if (node.localName === "dialog") return node;
      for (const child of [
        ...(node.shadowRoot?.children ?? []),
        ...node.children,
      ]) {
        const found = find(child);
        if (found) return found;
      }
    };
    document.activeElement?.blur?.();
    const dialog = find(
      document
        .querySelector("home-assistant")
        .shadowRoot.querySelector("dispenser-schedule-entry-dialog")
    );
    const { width: w, height: h } = dialog.getBoundingClientRect();
    return { w, h, out: studio.capture(dialog) };
  });

async function captureEnglish({ openStudio, parkMouse }, scheme) {
  const page = await openStudio({ ...STUDIO, scheme });
  await mountCards(page, CARDS);
  await page.evaluate(() => {
    const edits = {
      "form": {},
      "form-changed": { values: [5] },
      "form-sound": { values: [5], callSound: true },
    };
    for (const [name, edit] of Object.entries(edits)) {
      const card = studio.cards[name];
      card.handleEditEntry(card._schedules[2]);
      card._editSchedule = { ...card._editSchedule, ...edit };
    }
  });
  await page.waitForTimeout(1500);
  await parkMouse(page);
  const captures = await page.evaluate(() =>
    studio.captureCards({ rows: ".scroller > .timeline" })
  );
  captures["hoppers-menu"] = await captureMenu(page, "hoppers-edit", 3);
  captures["edit-menu"] = await captureMenu(page, "edit", 2);
  captures["dialog-menu"] = await captureMenu(page, "dialog", 2);

  await page.evaluate(() =>
    studio.cards.dialog.handleEditEntry(studio.cards.dialog._schedules[2])
  );
  await page.waitForTimeout(1000);
  const weekday = page.locator(
    "dispenser-schedule-entry-dialog .weekday-buttons ha-button"
  );
  captures["dialog-open"] = await captureDialog(page);
  for (const [name, day] of [
    ["dialog-no-saturday", 5],
    ["dialog-no-weekend", 6],
  ]) {
    await weekday.nth(day).click();
    await parkMouse(page);
    await page.waitForTimeout(600);
    captures[name] = await captureDialog(page);
  }
  await page.close();
  return captures;
}

async function captureSpanish({ openStudio, parkMouse }, scheme) {
  const page = await openStudio({ ...STUDIO, scheme, language: "es" });
  await mountCards(page, { long: [LONG, { ...LEFT, y: 0 }, {}] });
  await page.waitForTimeout(1200);
  await parkMouse(page);
  const captures = await page.evaluate(() =>
    studio.captureCards({ rows: ".scroller > .timeline" })
  );
  await page.close();
  return captures;
}

/** What scrolling does to each row: its opacity, and the opacity of the line before it, twice, as it also turns dashed. */
async function captureScrolling({ openStudio }) {
  const page = await openStudio(STUDIO);
  await mountCards(page, { long: [LONG, { ...LEFT, y: 0, height: 388 }, {}] });
  await page.waitForTimeout(800);
  const scroll = await page.evaluate(async () => {
    const card = studio.cards.long,
      scroller = card.shadowRoot.querySelector(".scroller");
    const rows = [...scroller.querySelectorAll(":scope > .timeline")];
    const top = card.getBoundingClientRect().top,
      box = scroller.getBoundingClientRect();
    const max = scroller.scrollHeight - scroller.clientHeight,
      start = scroller.scrollTop,
      steps = [];
    const painted = () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve))
      );
    for (let y = 0; y <= max; y += 3) {
      scroller.scrollTop = y;
      await painted();
      steps.push({
        y: scroller.scrollTop,
        rows: rows.map((row) => {
          const line = getComputedStyle(row, "::before"),
            color = line.backgroundColor;
          const alpha =
            color.startsWith("rgba") || color.includes("/")
              ? +color.match(/[\d.]+/g)[3]
              : 1;
          const opacity = +(+getComputedStyle(
            row.querySelector(".dispenser-entity-row__row")
          ).opacity).toFixed(3);
          return [
            opacity,
            line.display === "none" ? 0 : +(+line.opacity).toFixed(3),
            alpha,
          ];
        }),
      });
    }
    return { max, start, top: box.top - top, bottom: box.bottom - top, steps };
  });
  await page.close();
  return scroll;
}

export default async function capture(tool) {
  const { SCHEMES } = tool;
  const [scroll, ...parts] = await Promise.all([
    captureScrolling(tool),
    ...SCHEMES.flatMap((scheme) => [
      captureEnglish(tool, scheme),
      captureSpanish(tool, scheme),
    ]),
  ]);
  const captures = Object.fromEntries(
    SCHEMES.map((scheme, i) => [
      scheme,
      { ...parts[2 * i], ...parts[2 * i + 1] },
    ])
  );
  return { captures, scroll };
}
