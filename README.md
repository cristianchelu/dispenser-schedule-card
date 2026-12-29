# Dispenser Schedule Card

> A simple card to view and control dispenser schedules in
> [Home Assistant](https://www.home-assistant.io/).

[![Home Assistant Marketplace: custom repository](https://img.shields.io/badge/Marketplace-Custom-41BDF5.svg?style=for-the-badge)](https://www.home-assistant.io/integrations/marketplace/)

![Screenshot of dispenser schedule card](docs/screenshot.svg)

## Contents

- [Installation](#installation)
- [Quick start](#quick-start)
  - [Finding your device ID](#finding-your-device-id)
- [Supported devices](#supported-devices)
- [Card configuration](#card-configuration)
  - [Alternate units](#alternate_unit-options)
  - [Pluralization](#pluralization)
  - [Display customization](#display-customization)
- [Languages](#languages)
- [Contributing](#contributing)

## Installation

Minimum Home Assistant version: **2026.4.0**.

### Using the Marketplace

[![Open your Home Assistant instance and open this card in the Marketplace.](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=cristianchelu&repository=dispenser-schedule-card&category=plugin)

Or follow these steps:

1. Go to **Settings → Marketplace**
2. Select **Add from link** in the top right corner
3. In the **GitHub link** field, enter
   `https://github.com/cristianchelu/dispenser-schedule-card`
4. Select **Add**, and connect your GitHub account if asked
5. Open `Dispenser Schedule Card` in the list and select **Install**
6. Reload your browser

More information in the official guide:
https://www.home-assistant.io/integrations/marketplace/#custom-repositories

#### Before Home Assistant 2026.11

The Marketplace replaced HACS (Home Assistant Community Store) in Home
Assistant 2026.11. If you installed the card with HACS, it moves to the
Marketplace by itself when you update Home Assistant.

On older versions, the button above opens the card in HACS. You can also add it
there as a
[custom repository](https://hacs.xyz/docs/faq/custom_repositories/) of type
`Dashboard`.

### Manually

Download `dispenser-schedule-card.min.js` from the Releases tab of this
repository and place it under your `www` folder, then add it as a resource
of type "Javascript Module", following the official Home Assistant guide:
https://developers.home-assistant.io/docs/frontend/custom-ui/registering-resources

## Quick start

```yaml
type: custom:dispenser-schedule-card
device:
  type: petlibro
  device_id: 0123456789abcdef0123456789abcdef # see "Finding your device ID"
```

Each device family has its own minimal configuration. Pick yours from
[Supported devices](#supported-devices) below.

The card can also be set up from the dashboard's visual editor: pick the
device type, then the device (or entities), and adjust units and status
appearance. Options not covered by the editor (e.g. the PetLibro compound
`switch`) are kept as-is and can be edited in the code editor.

### Finding your device ID

Some device types need `device_id`. If you use the visual editor, its device
picker fills this in for you. This is the **Home Assistant** device ID:
a 32-character hex string that Home Assistant assigns to the device. It is
**not** the ID, serial number or MAC address the manufacturer's app or the
integration shows for the feeder.

To find it:

1. Go to **Settings → Devices & services → Devices** and open your feeder.
2. Copy the last part of the page URL:

   ```text
   http://homeassistant.local:8123/config/devices/device/0123456789abcdef0123456789abcdef
                                                         └───────── device_id ──────────┘
   ```

Alternatively, paste `{{ device_id('sensor.your_feeder_entity') }}` into
**Developer tools → Template**, using any entity of the feeder.

## Supported devices

| Device                      | `device.type`           | Companion integration                                                                       | Capabilities / Docs                                                   |
| --------------------------- | ----------------------- | ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Xiaomi Smart Pet Feeder[^1] | `xiaomi-smart-feeder`   | [esphome-miot](https://github.com/dhewg/esphome-miot/blob/main/config/mmgg.feeder.fi1.yaml) | [Full control 📖](docs/xiaomi-smart-feeder.md)                        |
| Xiaomi Smart Pet Feeder 2   | `xiaomi-smart-feeder-2` | [Xiaomi Home (official)](https://github.com/XiaoMi/ha_xiaomi_home)                          | [Full control 📖](docs/xiaomi-smart-feeder-2.md)                      |
| PetLibro dry feeders        | `petlibro`              | [jjjonesjr33/petlibro](https://github.com/jjjonesjr33/petlibro)                             | [Full control 📖](docs/petlibro.md)                                   |
| PetKit dry feeders          | `petkit`                | [Jezza34000/homeassistant_petkit](https://github.com/Jezza34000/homeassistant_petkit)       | [Full control[^2] 📖](docs/petkit.md)                                 |
| Tuya feeders                | `tuya-local`            | [make-all/tuya-local](https://github.com/make-all/tuya-local)                               | [Untested, testers needed 📖](docs/tuya-local.md)                     |
| Any OpenPetBowl feeder      | `openpetbowl`           | Any that follows the [convention](docs/openpetbowl.md)                                      | [Up to the integration 📖](docs/openpetbowl.md#use-it-with-this-card) |
| DIY / Others                | `custom`                | Any ([Example ESPHome config](docs/dispenser-blueprint.yaml))                               | [Custom :) 📖](docs/custom.md)                                        |

[^1]: `mmgg.feeder.fi1`, only when modified with ESPHome firmware.

[^2]: With homeassistant_petkit 1.29.0 or newer; older versions are display only.

## Card configuration

| Name                  | Required     | Description                                                                                                                                             |
| --------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `device`              | **Required** | Device block. Must include `type`. All other keys in this block depend on the device type — see the per-device docs in the table above for specifics.   |
| `editable`            | _Optional_   | Whether the schedule is editable. `always`, `toggle`, or `never`. Defaults to `toggle` when the device supports editing or toggling; otherwise `never`. |
| `edit_form`           | _Optional_   | Where to edit an entry: `card` (in place of the schedule) or `dialog` (a dialog, or a bottom sheet on small screens). Defaults to `card`.               |
| `show_header`         | _Optional_   | Whether to show the header. Defaults to `true`. The main switch and the buttons for editing and adding entries are hidden with it.                      |
| `unit_of_measurement` | _Optional_   | Unit label. String or object with plural forms — see [Pluralization](#pluralization). Defaults to `portions`.                                           |
| `alternate_unit`      | _Optional_   | Display a secondary unit of measurement, with a conversion factor — see [`alternate_unit` options](#alternate_unit-options).                            |
| `display`             | _Optional_   | Per-status display overrides — see [Display customization](#display-customization).                                                                     |

### `alternate_unit` options

| Name                  | Required     | Description                                                                                    |
| --------------------- | ------------ | ---------------------------------------------------------------------------------------------- |
| `unit_of_measurement` | **Required** | Secondary unit label. String or object with plural forms. See [Pluralization](#pluralization). |
| `conversion_factor`   | **Required** | Number to multiply the primary amount by.                                                      |
| `approximate`         | _Optional_   | Whether the alternate unit is an approximation. Adds a `~` prefix to the value.                |

Fractional results render as `½`, `⅕`, `1¼` and so on where Unicode has a
glyph for them, and as short decimals otherwise.

Some devices supply their own alternate unit (for example the cup fraction one
PetKit portion is). Setting `alternate_unit` in YAML overrides it.

Example:

```yaml
unit_of_measurement: portions
alternate_unit:
  unit_of_measurement: g
  conversion_factor: 5
  approximate: true
```

### Pluralization

Both `unit_of_measurement` and `alternate_unit.unit_of_measurement` support
pluralization based on
[Unicode plural rules](https://www.unicode.org/cldr/charts/43/supplemental/language_plural_rules.html).

Simple string format:

```yaml
unit_of_measurement: portions
alternate_unit:
  unit_of_measurement: grams
```

Pluralization object format:

```yaml
unit_of_measurement:
  one: portion
  other: portions
alternate_unit:
  unit_of_measurement:
    one: gram
    other: grams
```

The plural-rule language is always the current logged-in user's Home
Assistant language setting.

### Display customization

Each status row's icon, color, and label can be overridden via the `display`
option:

| Name    | Required   | Description                                                                        |
| ------- | ---------- | ---------------------------------------------------------------------------------- |
| `color` | _Optional_ | CSS color value to use for the status.                                             |
| `icon`  | _Optional_ | Icon to display for the status. Uses Material Design Icons (e.g. `mdi:icon-name`). |
| `label` | _Optional_ | Text label for the status, overriding any default translation.                     |

Example:

```yaml
display:
  failed:
    color: var(--success-color)
    label: Task failed successfully
  dispensed:
    icon: mdi:bowl-mix
```

The card recognizes the following canonical statuses (case-sensitive):

`dispensed`, `dispensing`, `pending`, `failed`, `skipped`, `disabled`, `unknown`.

Some integrations expose additional **native** sub-status keys layered on
top of the canonical statuses (for example, an entry skipped only for today
versus one permanently disabled). Native keys can be targeted directly:

```yaml
display:
  skipped:
    icon: mdi:ghost
  to_be_skipped:
    label: Tomorrow
```

Each field falls back independently: `display[<native-key>].<field>` falls
back to `display[<canonical-status>].<field>`, which falls back to the card
default. See your device's docs page for the native keys it exposes.

#### Styling rows via CSS

Rows expose a `data-native-status="<key>"` attribute for integration-specific
states, so stylesheets can target them safely:

```css
.dispenser-entity-row[data-native-status="to_be_skipped"] {
  opacity: 0.6;
}
```

## Languages

Translations are currently available for the following languages:

- Català (Catalan)
- Čeština (Czech)
- Deutsch (German)
- English
- Español (Spanish)
- Français (French)
- Italiano (Italian)
- Nederlands (Dutch)
- Română (Romanian)
- Türkçe (Turkish)

## Contributing

Support for additional devices can be added when enough is known about the
schedule structure. Please open an issue with as much detail as possible
about the entity state, attributes, and services your integration provides.

If you maintain an integration, consider publishing the schedule using the
[OpenPetBowl convention](docs/openpetbowl.md). It describes the schedule and the
feeder's features in a brand-independent way, so it works with
`device.type: openpetbowl` without any code specific to your device.

Contributions are welcome!
