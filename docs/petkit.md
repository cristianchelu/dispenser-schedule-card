# PetKit feeders

[← Back to main README](../README.md)

This page covers the `device.type: petkit` adapter. PetKit feeders (Fresh
Element, YumShare, and similar models) work with the
[Jezza34000/homeassistant_petkit](https://github.com/Jezza34000/homeassistant_petkit)
custom integration in Home Assistant.

## Integration version

Full control needs homeassistant_petkit
[1.29.0](https://github.com/Jezza34000/homeassistant_petkit/releases/tag/1.29.0)
or newer. See HACS Docs on
[downloading a specific version of a repository](https://www.hacs.xyz/docs/use/repositories/dashboard/#downloading-a-specific-version-of-a-repository).

Older versions are display only: use [`device.type: custom`](custom.md) with
the integration's comma-separated `raw_distribution_data` string and a
`status_pattern`, as shown in the
[PetKit integration wiki](https://github.com/Jezza34000/homeassistant_petkit/wiki).
That setup cannot edit the schedule and has no weekly or dual-hopper support.

## Minimal YAML

```yaml
type: custom:dispenser-schedule-card
device:
  type: petkit
  device_id: 0123456789abcdef0123456789abcdef
```

`device_id` is the **Home Assistant** device ID of the feeder — the last part
of the URL when you open it under **Settings → Devices & services → Devices**.
It is _not_ the PetKit device ID or serial number shown in the PetKit app or
on the device page. See
[Finding your device ID](../README.md#finding-your-device-id).

The card finds the schedule entity automatically — see
[Discovery](#discovery) if that fails.

## Configuration

| Name        | Required     | Description                                                                                                                                                                             |
| ----------- | ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `type`      | **Required** | Must be `petkit`.                                                                                                                                                                       |
| `device_id` | **Required** | Home Assistant device ID, not the PetKit one — see [Finding your device ID](../README.md#finding-your-device-id). Without it, the card cannot find the schedule entity or save changes. |
| `entity`    | _Optional_   | Override the auto-discovered **Feeding schedule** switch if discovery fails — see [Discovery](#discovery).                                                                              |

## Capabilities

| Capability                  | Supported               | Notes                                                                         |
| --------------------------- | ----------------------- | ----------------------------------------------------------------------------- |
| Read schedule               | Yes                     |                                                                               |
| Add / edit / remove entries | Yes                     | Requires `device_id`. The card stops offering to add at 10 entries.           |
| Toggle individual entry     | No                      | Not offered by the integration.                                               |
| Global enable / disable     | Yes                     | Pauses the whole feeding plan. Entries show as `disabled` while it is paused. |
| Skip / un-skip for today    | Yes                     | Only for today's entries, and only before they run.                           |
| Weekly schedule             | Yes, except D1 and Mini | At least one day per entry. See [Weekly schedule](#weekly-schedule).          |
| Per-entry label             | Yes                     | **Required** by PetKit, so an entry can't be saved without one.               |

PetKit also refuses entries with no food at all, and entries less than five
minutes apart on the same day.

**Dual hoppers (D4S, D4SH):** the card shows two amount fields (blue / orange).
Either one can be 0, but not both.

Amounts follow the device. Fresh Element 3 (D3) has a scale and feeds in
**grams**; every other model feeds in **portions**, with the range the device
allows. Single-hopper models (Fresh Element, Mini, Fresh Element Solo, YumShare
Solo)
also report the cup fraction one portion is — `⅕ cup`, `⅒ cup`, `0.05 cup` —
and the card shows it alongside the portion count, the way the PetKit app
does. The dual hoppers show bare portions, as the app does.

Grams-per-portion is not something the device knows: it depends on your
kibble. If you want an approximate gram figure, set the card’s
[`alternate_unit`](../README.md#alternate_unit-options) with
`approximate: true`; it replaces the device-supplied cup fraction.

## Weekly schedule

Most models let each entry run on its own weekdays.

Fresh Element (D1) and Fresh Element Mini have a single weekday setting for the
whole plan, so the card shows no weekday picker for them and lists every entry
every day. Change the days with the integration's
`petkit.set_feeding_plan_weekdays` action or in the PetKit app. Editing entries
in the card keeps the days as they are.

## Discovery

With `device_id` set, the card looks for the entity on that device that
publishes the schedule: the integration's **Feeding schedule** switch. It is
recognized by its attributes, which follow the
[OpenPetBowl protocol](openpetbowl.md).

If you wish to override this, set `entity` by hand, for example:

```yaml
device:
  type: petkit
  device_id: ...
  entity: switch.your_feeder_feeding_schedule
```

## Native status keys

The integration reports how each of today's meals went. On top of the
[canonical statuses](../README.md#display-customization), it uses the native
keys below for finer-grained `display` overrides.

| Native key           | Meaning                                            | Canonical status |
| -------------------- | -------------------------------------------------- | ---------------- |
| `dispensed_schedule` | Fed on schedule                                    | `dispensed`      |
| `dispensed_remote`   | Fed from the app                                   | `dispensed`      |
| `dispensed_local`    | Fed from the feeder                                | `dispensed`      |
| `cancelled`          | Skipped for today                                  | `skipped`        |
| `surplus_skipped`    | Skipped because the bowl was full (SurplusControl) | `skipped`        |
| `error`              | Feeding failed                                     | `failed`         |
| `past_unknown`       | The time has passed, but there is no result        | `unknown`        |

Override any of these through the card's `display` map:

```yaml
display:
  cancelled:
    icon: mdi:close-circle
```

See the [Display customization](../README.md#display-customization) section  
of the main README for the full overrides API.
