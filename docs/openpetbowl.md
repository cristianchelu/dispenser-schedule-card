# OpenPetBowl convention

[← Back to main README](../README.md)

OpenPetBowl is a small convention for exposing a feeder's schedule in Home
Assistant. An integration publishes the schedule, and what the feeder can do
with it, as attributes on one entity. A card can then show and edit that
schedule without knowing anything about the brand.

This page is for developers of integrations (**providers**) and of cards or
other clients (**consumers**).

## Contents

- [How it works](#how-it-works)
- [Current support](#current-support)
- [Use it with this card](#use-it-with-this-card)
- [The schedule entity](#the-schedule-entity)
- [`capabilities`](#capabilities)
- [`schedule` rows](#schedule-rows)
- [Actions](#actions)
- [Complete example](#complete-example)
- [Provider checklist](#provider-checklist)
- [Consumer checklist](#consumer-checklist)

## How it works

1. The provider adds three attributes to one entity of the feeder:
   `device_id`, `capabilities` and `schedule`.
2. The consumer finds that entity by the shape of its attributes. There is no
   marker or version field.
3. To change something, the consumer calls the Home Assistant services named
   in `capabilities.actions`.
4. The provider updates the entity, and the consumer re-renders from it.

The provider does all the translation. Vendor weekday numbering, seconds since
midnight, amount scaling and result codes should never reach the entity.

## Current support

| Role     | Project                                                                                                                                                                                                           |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Provider | [homeassistant_petkit](https://github.com/Jezza34000/homeassistant_petkit) 1.29.0 or newer, in [`schedule.py`](https://github.com/Jezza34000/homeassistant_petkit/blob/main/custom_components/petkit/schedule.py) |
| Consumer | This card, in [`OpenPetBowlDevice.ts`](../src/devices/OpenPetBowlDevice.ts)                                                                                                                                       |

## Use it with this card

This needs a version of the card newer than 0.9.0. Older versions don't have this
device type and support only part of what this page describes.

```yaml
type: custom:dispenser-schedule-card
device:
  type: openpetbowl
  device_id: 0123456789abcdef0123456789abcdef
```

| Name        | Required     | Description                                                                                                                                                                  |
| ----------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `type`      | **Required** | Must be `openpetbowl`.                                                                                                                                                       |
| `device_id` | **Required** | Home Assistant device ID — see [Finding your device ID](../README.md#finding-your-device-id). Without it, you have to set `entity`, and the card can only show the schedule. |
| `entity`    | _Optional_   | The [schedule entity](#the-schedule-entity), if the card doesn't find the right one.                                                                                         |

What you can change from the card depends on the feeder's
[`capabilities`](#capabilities).

PetKit feeders also work with this type, but [`petkit`](petkit.md) adds labels
and icons for PetKit's own statuses.

## The schedule entity

Use a `switch` if the whole schedule can be paused, with its state being
whether the schedule is active. Otherwise a `sensor` or `binary_sensor` works,
and its state has no meaning in the convention.

| Attribute      | Type             | Required | Description                                                                                                        |
| -------------- | ---------------- | -------- | ------------------------------------------------------------------------------------------------------------------ |
| `device_id`    | number or string | Yes      | The ID your services use for the feeder. Sent back unchanged in every action call.                                 |
| `capabilities` | object           | Yes      | See [`capabilities`](#capabilities).                                                                               |
| `schedule`     | list or `null`   | Yes      | See [`schedule` rows](#schedule-rows). An empty list means there are no meals, `null` means they aren't known yet. |

Extra attributes are allowed and ignored.

`device_id` can be the vendor's ID or the Home Assistant device ID, whichever
your services take.

### Unknown schedule

Some feeders only send their schedule when it changes, so it can be unknown for a
while after Home Assistant restarts. Publish `"schedule": null` until you have
it, or restore the last known one. **Never publish an empty list instead.** The
user would see no meals, and adding one through [`set`](#set-as-a-fallback) would
erase the others from the feeder.

While `schedule` is `null`, the card shows the schedule as unavailable and
doesn't allow changes.

### Discovery

The card looks at every entity registered to the configured Home Assistant
device, and accepts those where:

- `capabilities.compartments` is `1` or `2`,
- `capabilities.amount` has numeric `min`, `max` and `step`, and
- `schedule` is a list or `null`.

If several match, it prefers `switch`, then `binary_sensor`, then `sensor`,
then anything else, and then the first entity ID alphabetically. The entity
must be in the entity registry and linked to the device.

## `capabilities`

| Key             | Type              | Required | Default | Description                                                                                                                                  |
| --------------- | ----------------- | -------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `compartments`  | `1` or `2`        | Yes      |         | Number of hoppers or bowls with their own amount. Every row's `values` has this many items.                                                  |
| `amount`        | object            | Yes      |         | Limits and units for each amount. See [`amount`](#amount).                                                                                   |
| `max_entries`   | integer           | No       | `10`    | Most rows the feeder can store. The card stops offering to add rows when it is reached.                                                      |
| `weekly`        | boolean or object | No       | `true`  | Whether each row has its own weekdays. Set `false` explicitly if it doesn't. Use `{"allow_never": true}` if a row can also have no weekdays. |
| `today_skip`    | boolean           | No       | `false` | Whether a single meal can be skipped just for today. Needs the `skip_today` and `unskip_today` actions.                                      |
| `global_toggle` | boolean           | No       | `false` | Whether the whole schedule can be paused. Needs the entity to be a `switch`.                                                                 |
| `entry_toggle`  | boolean           | No       | `false` | Whether each row can be switched on and off by itself. Needs the `enable` and `disable` actions, or `set`.                                   |
| `call_sound`    | boolean           | No       | `false` | Whether each row can play a sound to call the pet.                                                                                           |
| `labels`        | boolean or object | No       | `false` | Whether rows have a name. Use `true` for optional names without special rules, or an object. See [`labels`](#labels).                        |
| `actions`       | object            | No       | `{}`    | Services that change the schedule. Without any, the schedule is read-only. See [Actions](#actions).                                          |

### `amount`

The same limits apply to every compartment.

| Key              | Type   | Required | Description                                                                                                                        |
| ---------------- | ------ | -------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `min`            | number | Yes      | Smallest amount. Use `0` with two compartments, so that one of them can stay empty.                                                |
| `max`            | number | Yes      | Largest amount.                                                                                                                    |
| `step`           | number | Yes      | Increment between valid amounts.                                                                                                   |
| `unit`           | string | No       | Unit of the amounts. `portions` (the default) is translated by the card; anything else, such as `g`, is shown as is.               |
| `alternate_unit` | object | No       | A second unit to show next to the first. Same format as the card's [`alternate_unit` option](../README.md#alternate_unit-options). |

Amounts are whole numbers in the unit the user sees. If the device counts in
something else, convert in the provider. For example, a feeder whose portion is
a tenth of a cup:

```json
{
  "min": 1,
  "max": 10,
  "step": 1,
  "unit": "portions",
  "alternate_unit": { "unit_of_measurement": "cup", "conversion_factor": 0.1 }
}
```

The user's `unit_of_measurement` and `alternate_unit` card options override
these.

### `labels`

All keys are optional.

| Key          | Type    | Default                   | Description                                                                       |
| ------------ | ------- | ------------------------- | --------------------------------------------------------------------------------- |
| `required`   | boolean | `false`                   | Whether every row needs a name.                                                   |
| `min_length` | integer | `1` if required, else `0` | Shortest name. An empty name is still fine if names aren't required.              |
| `max_length` | integer | `50`                      | Longest name.                                                                     |
| `pattern`    | string  | any text                  | Regular expression the whole name must match, as in the HTML `pattern` attribute. |

For example, optional names of up to 20 characters without spaces:

```json
{ "max_length": 20, "pattern": "\\S+" }
```

## `schedule` rows

One row is one meal time. A meal that repeats on several days is **one row**
with several weekdays, not one row per day.

| Key             | Type             | Required | Description                                                                                                                           |
| --------------- | ---------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `key`           | string           | Yes      | Identifies the row in action calls. Must be unique in the list. Consumers must not parse it.                                          |
| `hour`          | integer          | Yes      | 0–23, in the feeder's local time.                                                                                                     |
| `minute`        | integer          | Yes      | 0–59.                                                                                                                                 |
| `values`        | list of integers | Yes      | One amount per compartment.                                                                                                           |
| `weekdays`      | list of integers | No       | ISO weekdays: `1` is Monday, `7` is Sunday. Missing or `null` means every day, an empty list means no day. See [Weekdays](#weekdays). |
| `label`         | string           | No       | Name of the meal, such as "Breakfast".                                                                                                |
| `status`        | string           | No       | What is happening with this meal **today**. See [Status](#status). Defaults to `pending`.                                             |
| `native_status` | string           | No       | A more specific, brand-specific status. See [Status](#status).                                                                        |
| `today`         | boolean          | No       | Whether the row runs today. See [Weekdays](#weekdays).                                                                                |
| `enabled`       | boolean          | No       | Whether the row is switched on. See [Switching a row on and off](#switching-a-row-on-and-off).                                        |
| `call_sound`    | boolean          | No       | Whether the feeder plays a sound to call the pet. Used with the `call_sound` capability.                                              |
| `readonly`      | boolean          | No       | The row can be shown but not changed, such as a one-time feed. The card hides it while editing the schedule.                          |

Send the rows sorted by time. The card shows them in the order it gets them.

Read-only rows count towards `max_entries`. If the feeder has a fixed number of
slots, leave out the empty ones and let `add` pick a free slot.

### Status

| `status`     | Meaning                                                                    |
| ------------ | -------------------------------------------------------------------------- |
| `pending`    | Not run yet today.                                                         |
| `dispensing` | Running now.                                                               |
| `dispensed`  | Ran successfully.                                                          |
| `failed`     | Ran, but something went wrong.                                             |
| `skipped`    | Won't run, or didn't run, today only.                                      |
| `disabled`   | Won't run until enabled again, for example because the schedule is paused. |
| `unknown`    | The provider can't tell what happened.                                     |
| `none`       | The feeder doesn't report results. The row is shown without a status.      |

If the feeder never says how a meal went, use `none` for active rows and
`disabled` for switched-off ones. Don't leave `status` out: a missing or
unrecognized status counts as `pending`, so a meal from this morning would still
look like it is about to run.

Statuses describe the current day, so rows go back to `pending` when a new day
starts for the feeder.

`native_status` adds detail without replacing `status`: PetKit reports
`skipped` with either `cancelled` (the user skipped it) or `surplus_skipped`
(the bowl was still full). Always send a sensible `status` with it.

The card doesn't know what a new provider's native statuses mean, so the row
still looks like its `status`. Users can give each one a label, icon and color
through the card's [`display` option](../README.md#display-customization).

### Weekdays

With weekly schedules, the card shows only today's rows outside of edit mode. It
works out today from the row's `weekdays` and Home Assistant's time zone, and
ignores `today`.

A row with an empty `weekdays` list doesn't repeat. The card shows it only if
`today` is `true`, such as for a one-time feed that runs today. Users can only
save a row like this with `{"allow_never": true}`.

With `weekly: false`, the card shows all rows and ignores `weekdays`. If the
feeder still runs only on some days, for example because one weekday setting
covers the whole schedule, use `today` to say whether each row runs today. The
card then offers to skip it only on the right days. Without `today`, rows are
assumed to run every day.

## Actions

`capabilities.actions` maps each operation to a service, written as
`domain.service`. List only the services the feeder supports.

| Action         | Data sent, besides `device_id`                                       |
| -------------- | -------------------------------------------------------------------- |
| `add`          | `hour`, `minute`, `values`, `weekdays`, `label`, `call_sound`        |
| `edit`         | `key`, `hour`, `minute`, `values`, `weekdays`, `label`, `call_sound` |
| `remove`       | `key`                                                                |
| `set`          | `schedule`: the full list of rows, replacing the current one         |
| `skip_today`   | `key`                                                                |
| `unskip_today` | `key`                                                                |
| `enable`       | `key`                                                                |
| `disable`      | `key`                                                                |

- `device_id` is the entity's `device_id` attribute, unchanged.
- `weekdays` is left out when the meal runs every day, and always when `weekly`
  is `false`. In the second case, keep whatever days the feeder already has.
- An empty `weekdays` list means no day, which is not the same as leaving it
  out. It is only sent with `{"allow_never": true}`. Without that, reject it:
  never treat it as every day.
- `label` is always sent, and is an empty string when there is no name.
- `call_sound` is only sent with the `call_sound` capability.
- `edit` replaces the whole row. A consumer must also send back what it doesn't
  show, such as the `label`, the `weekdays` or the second compartment's amount.
  Otherwise, changing the amount of a Monday meal could make it run every day.
- On `edit`, `key` is the row's key **before** the change. If you build keys
  from the time, the row gets a new key afterwards.

### `set` as a fallback

If `add`, `edit` or `remove` is missing, the card uses `set` instead: it applies
the change to the current rows and sends them all. A provider that can only
write whole schedules needs just `set`.

Each row in `schedule` has `key`, `hour`, `minute`, `values`, `weekdays`, `label`
and `call_sound`, following the rules above. With the `entry_toggle` capability
it also has `enabled`. Also expect that:

- a new row has no `key`, so give it one;
- `status` and `readonly` are not sent, nor is `enabled` without `entry_toggle`,
  so carry over any state you need from the current row with the same key;
- read-only rows are included.

If `enable` or `disable` is missing, switching a row on or off also uses `set`.
`skip_today` and `unskip_today` have no fallback.

### Several changes at once

A consumer that saves several changes together should send one `set` if the
provider has it. Separate calls can fail halfway, or be rejected when one meal
moves to a time that another is about to leave.

Without `set`, make one call at a time and wait for each to finish. Send
`remove` calls first, and expect a row's `key` to change after an `edit`.

Providers must apply each call on top of the previous one, even if the entity
hasn't updated in between. Starting from an old copy of the schedule silently
undoes the previous change.

### Pausing the schedule

There is no action for this. With `global_toggle: true`, the card calls
`switch.turn_on` and `switch.turn_off` on the schedule entity. While paused,
report the rows as `disabled`.

### Switching a row on and off

This needs `entry_toggle: true`. Report the row's own setting in `enabled`, even
while the whole schedule is paused, so the card knows which way to switch it.
Without `enabled`, the card takes a row to be off when its `status` is
`disabled`.

`enabled` doesn't change how a row looks, so also report a switched-off row as
`disabled`, unless today's result matters more.

### Skipping a meal

With `today_skip: true`, the card offers to skip rows that are `pending` and run
today, and to restore rows that are `skipped`. Both are only offered until the
meal's time has passed in Home Assistant's time zone. Reject the call if it's too
late for the feeder.

### Validation and errors

The card checks that each amount is between `min` and `max`, that the name follows
[`labels`](#labels), and that at least one weekday is selected unless
`allow_never` is set. It does not enforce `step`. The provider must validate
everything else, including duplicate times, minimum gaps between meals, and
stale keys. Automations can call the services too, so don't rely on the card's
checks.

Raise `ServiceValidationError` or `HomeAssistantError` when a call fails. The
card then keeps the edit form open so the user can fix the problem. When a call
succeeds, the form closes, so update the entity right away instead of waiting
for the next poll.

## Complete example

A feeder with one hopper, weekly schedules and all the actions, on a Wednesday
afternoon. State of `switch.kitchen_feeder_schedule`: `on`. Attributes:

<!-- example:attributes -->

```json
{
  "device_id": 10014481,
  "capabilities": {
    "compartments": 1,
    "amount": { "min": 1, "max": 10, "step": 1, "unit": "portions" },
    "weekly": true,
    "today_skip": true,
    "global_toggle": true,
    "labels": true,
    "actions": {
      "set": "my_feeder.set_schedule",
      "add": "my_feeder.add_entry",
      "edit": "my_feeder.edit_entry",
      "remove": "my_feeder.remove_entry",
      "skip_today": "my_feeder.skip_entry",
      "unskip_today": "my_feeder.unskip_entry"
    }
  },
  "schedule": [
    {
      "key": "a1",
      "hour": 7,
      "minute": 30,
      "values": [2],
      "weekdays": [1, 2, 3, 4, 5, 6, 7],
      "label": "Breakfast",
      "status": "dispensed"
    },
    {
      "key": "b2",
      "hour": 18,
      "minute": 0,
      "values": [3],
      "weekdays": [1, 3, 5],
      "label": "Dinner",
      "status": "pending"
    }
  ]
}
```

Moving dinner to 18:30 calls `my_feeder.edit_entry` with:

<!-- example:edit -->

```json
{
  "device_id": 10014481,
  "key": "b2",
  "hour": 18,
  "minute": 30,
  "values": [3],
  "weekdays": [1, 3, 5],
  "label": "Dinner"
}
```

If the provider had only `set`, the card would call `my_feeder.set_schedule`
instead:

<!-- example:set -->

```json
{
  "device_id": 10014481,
  "schedule": [
    {
      "key": "a1",
      "hour": 7,
      "minute": 30,
      "values": [2],
      "label": "Breakfast"
    },
    {
      "key": "b2",
      "hour": 18,
      "minute": 30,
      "values": [3],
      "weekdays": [1, 3, 5],
      "label": "Dinner"
    }
  ]
}
```

Breakfast runs every day, so its `weekdays` are left out.

## Provider checklist

- [ ] The entity is linked to the feeder's device in Home Assistant.
- [ ] `device_id` is the ID that your services accept.
- [ ] `schedule` is sorted by time, with unique keys.
- [ ] `schedule` is `null`, not an empty list, until the feeder's meals are known.
- [ ] `max_entries` is set if the feeder doesn't hold exactly 10 rows.
- [ ] `status` is `none` if the feeder doesn't report results.
- [ ] A meal repeating on several days is a single row.
- [ ] Weekdays are ISO: Monday is `1`, Sunday is `7`.
- [ ] Amounts are in the unit the user sees, with one per compartment.
- [ ] `weekly: false` is set explicitly if rows don't have their own weekdays.
- [ ] With `entry_toggle`, `enabled` stays correct while the schedule is paused.
- [ ] Services treat missing `weekdays` as every day, or keep the feeder's
      current days if `weekly` is `false`.
- [ ] Services validate their input and raise an error on failure.
- [ ] Calls made back to back all take effect.
- [ ] An empty `weekdays` list is rejected without `allow_never`.
- [ ] The entity updates right after a successful call.

## Consumer checklist

- [ ] Nothing can be changed while `schedule` is `null`.
- [ ] `edit` and `set` send back the fields you don't show.
- [ ] `set` includes the read-only rows, and only the keys listed in this page.
- [ ] With two compartments, both amounts are always sent.
- [ ] If `labels.required` is set and you have no name field, you create a name
      that follows the `labels` rules.
- [ ] At least one weekday is required, unless `allow_never` is set.
- [ ] Controls the feeder doesn't support are hidden, such as the on/off switch
      without `entry_toggle`.
- [ ] Amounts use `amount.unit`, without assuming they are portions.
