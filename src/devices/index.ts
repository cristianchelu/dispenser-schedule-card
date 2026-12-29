import { Device } from "../types/common";
import { HomeAssistant } from "../types/ha";
import CustomDevice from "./CustomDevice";
import OpenPetBowlDevice from "./OpenPetBowlDevice";
import PetKitDevice from "./PetKitDevice";
import PetLibroDevice from "./PetLibroDevice";
import TuyaLocalDevice from "./TuyaLocalDevice";
import XiaomiSmartFeeder from "./XiaomiSmartFeeder";
import XiaomiSmartPetFeeder2 from "./XiaomiSmartPetFeeder2";

export type {
  CustomDeviceConfig,
  ServiceCallActionConfig,
} from "./CustomDevice";
export type {
  PetLibroDeviceConfig,
  PetLibroGlobalToggleConfig,
} from "./PetLibroDevice";
export type { PetKitDeviceConfig } from "./PetKitDevice";
export type { OpenPetBowlDeviceConfig } from "./OpenPetBowlDevice";
export type { TuyaLocalDeviceConfig } from "./TuyaLocalDevice";
export type { XiaomiSmartFeederDeviceConfig } from "./XiaomiSmartFeeder";
export type { XiaomiSmartPetFeeder2DeviceConfig } from "./XiaomiSmartPetFeeder2";

import type { CustomDeviceConfig } from "./CustomDevice";
import type { OpenPetBowlDeviceConfig } from "./OpenPetBowlDevice";
import type { PetKitDeviceConfig } from "./PetKitDevice";
import type { PetLibroDeviceConfig } from "./PetLibroDevice";
import type { TuyaLocalDeviceConfig } from "./TuyaLocalDevice";
import type { XiaomiSmartFeederDeviceConfig } from "./XiaomiSmartFeeder";
import type { XiaomiSmartPetFeeder2DeviceConfig } from "./XiaomiSmartPetFeeder2";

export type DeviceConfig =
  | CustomDeviceConfig
  | OpenPetBowlDeviceConfig
  | PetKitDeviceConfig
  | PetLibroDeviceConfig
  | TuyaLocalDeviceConfig
  | XiaomiSmartFeederDeviceConfig
  | XiaomiSmartPetFeeder2DeviceConfig;

export type DeviceType = DeviceConfig["type"];

export function createDevice(
  deviceConfig: DeviceConfig,
  hass: HomeAssistant
): Device {
  switch (deviceConfig.type) {
    case "xiaomi-smart-feeder":
      return new XiaomiSmartFeeder(deviceConfig, hass);
    case "xiaomi-smart-feeder-2":
      return new XiaomiSmartPetFeeder2(deviceConfig, hass);
    case "openpetbowl":
      return new OpenPetBowlDevice(deviceConfig, hass);
    case "petkit":
      return new PetKitDevice(deviceConfig, hass);
    case "petlibro":
      return new PetLibroDevice(deviceConfig, hass);
    case "tuya-local":
      return new TuyaLocalDevice(deviceConfig, hass);
    case "custom":
      return new CustomDevice(deviceConfig, hass);
    default: {
      const _exhaustive: never = deviceConfig;
      throw new Error(
        `Unknown device type: ${(_exhaustive as { type: string }).type}`
      );
    }
  }
}
