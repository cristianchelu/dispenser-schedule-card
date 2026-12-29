# Xiaomi Smart Pet Feeder 2

[← Back to main README](../README.md)

This page covers the `device.type: xiaomi-smart-feeder-2` adapter. It works
with the Xiaomi Smart Pet Feeder 2 via the official
[Xiaomi Home integration](https://github.com/XiaoMi/ha_xiaomi_home).

## Minimal YAML

```yaml
type: custom:dispenser-schedule-card
device:
  type: xiaomi-smart-feeder-2
  entity: text.my_feeder_schedule
```

The schedule is read from and written to the same `text` entity exposed by
the integration — no separate switch, action services, or device id are
needed.

## Configuration

| Name     | Required     | Description                                      |
| -------- | ------------ | ------------------------------------------------ |
| `type`   | **Required** | Must be `xiaomi-smart-feeder-2`.                 |
| `entity` | **Required** | The `text.*` entity holding the schedule string. |

## Capabilities

- Full schedule control (add / edit / remove individual entries).
- Up to 10 entries.
- Amount range: 1–15 portions, step 1.
- Global on/off (encoded inside the same entity state).
- Skip / un-skip for today, only before the meal's time and, for skipping, only
  while the schedule is on.
- No per-entry on/off, weekly schedule, per-entry labels, or calling sound.

The device does not report whether a meal was dispensed, so the card does not
show `dispensed` / `failed` statuses for this device. Past-due entries simply
remain unstyled.

### Skipping a meal

This feeder can't turn a single meal off for good. It can only skip it for the
day: at midnight, the feeder itself sets every meal back to active. To stop a
meal permanently, remove it from the schedule.

The feeder only does this while the schedule is on. If you turn the schedule off
overnight, meals that were skipped stay skipped until the first midnight with
the schedule back on, or until you resume them.

## Schedule format (power-user note)

The feeder uses the format below, found in its stock firmware. The card writes
back to the same `text` entity using `text.set_value`. The
state grammar is:

```
[<g>,<HHMMAASS>,<HHMMAASS>,...]
```

An empty schedule is `[0]` or `[1]`. If the state is anything else, such as
`unknown`, the card shows the schedule as unavailable and does not write to it,
because every write replaces the whole schedule.

- `g` — global toggle: `0` (off) or `1` (on).
- Each subsequent token is 8 digits split as `HH`, `MM`, `AA`, `SS`:
  - `HH` (00–23) — hour
  - `MM` (00–59) — minute
  - `AA` (01–15) — amount
  - `SS` — status: `01` active, `00` skipped until midnight

For example, `[1,08300501,18001000]` represents two entries — one at 08:30
for 5 portions, one at 18:00 for 10 portions (skipped today) — with
the schedule globally on.
