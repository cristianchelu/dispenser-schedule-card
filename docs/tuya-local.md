# Tuya feeders (Tuya Local)

[← Back to main README](../README.md)

This page covers the `device.type: tuya-local` adapter. It works with feeders in
the [Tuya Local integration](https://github.com/make-all/tuya-local) that have a
**Meal plan** text entity.

> [!WARNING]
> **Untested, testers needed.** The author has no Tuya feeder, so this has only
> been tried with a simulated one. Before relying on it, compare the card with
> the feeder's own app, weekdays included, and check there after each change.
>
> Please [open an issue](https://github.com/cristianchelu/dispenser-schedule-card/issues)
> with your feeder's model and whether it works. If it doesn't, add the state of
> the **Meal plan** entity and a screenshot of the same schedule in the app.

## Minimal YAML

```yaml
type: custom:dispenser-schedule-card
device:
  type: tuya-local
  entity: text.my_feeder_meal_plan
```

Tuya Local leaves the **Meal plan** entity disabled. Enable it on the feeder's
device page first.

## Configuration

| Name          | Required     | Description                                                 |
| ------------- | ------------ | ----------------------------------------------------------- |
| `type`        | **Required** | Must be `tuya-local`.                                       |
| `entity`      | **Required** | The feeder's **Meal plan** `text.*` entity.                 |
| `max_amount`  | Optional     | Most portions the feeder accepts for a meal. Default: `10`. |
| `max_entries` | Optional     | Most meals the feeder can store. Default: `10`.             |

## Capabilities

- Full schedule control (add / edit / remove individual entries).
- Per-entry on/off.
- Weekly schedule.
- No global on/off, skip for today, labels, or calling sound.

The meal plan does not say whether a meal was dispensed, so the card does not
show `dispensed` / `failed` statuses.

## Not supported

- Feeders that store the meal plan differently, such as the HoneyGuardian S56
  and WellToBe (no weekdays), the Tesla fish feeder, or those with a hex or plain
  text plan. The [mealplan-card](https://github.com/FredrikM97/mealplan-card)
  supports many of these.
- Home Assistant's own Tuya integration, which has no entity for the meal plan.

## Schedule format (power-user note)

The state is a list of 5-byte meals in base64:

| Byte | Content                                                    |
| ---- | ---------------------------------------------------------- |
| 1    | Weekdays, one bit each, from Monday (`64`) to Sunday (`1`) |
| 2    | Hour                                                       |
| 3    | Minute                                                     |
| 4    | Portions                                                   |
| 5    | `1` on, `0` off                                            |

For example, `fwceAgFUEgADAA==` is every day at 07:30 for 2 portions, and
Monday, Wednesday and Friday at 18:00 for 3 portions, turned off.

If the state is anything else, or could also be a plan without weekdays, the card
shows "Unsupported" and does not write to it, because every write replaces the
whole plan.

## Credits

This adapter builds on other people's work:

- [Tuya Local](https://github.com/make-all/tuya-local) and its contributors, who
  made these feeders available in Home Assistant and documented the format.
- [FredrikM97](https://github.com/FredrikM97) and the users of
  [mealplan-card](https://github.com/FredrikM97/mealplan-card), who worked out
  which feeders use which variant of it.
