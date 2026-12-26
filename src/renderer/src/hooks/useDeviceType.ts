import { COMMAND_TOGGLE, COMMAND_SET_COLOR } from "../constants/commandConstants";
import { AnyDevice } from "../../../api/types";
import { findDeviceDefinition, findRemoteDefinition } from "../deviceDefinitions";

export const useDeviceType = (device: AnyDevice) => {
  const isInfraredRemote = "isInfraredRemote" in device && device.isInfraredRemote === true;
  const definition = isInfraredRemote ? undefined : findDeviceDefinition(device.deviceType);
  const isHiddenByDefinition = definition?.hide;
  const controlFamily = definition?.controlFamily;

  const isBot = controlFamily === "bot";
  const isPlug = controlFamily === "plug";
  const isCurtain = controlFamily === "curtain";
  const isLock = controlFamily === "lock";
  const isCeilingLight = controlFamily === "ceilingLight" || definition?.key === "rgbicwwCeilingLight";
  const isRgbLighting = controlFamily === "rgbLighting";
  const isLight = isCeilingLight || controlFamily === "lighting" || isRgbLighting;
  const isHumidifier = controlFamily === "humidifier" || controlFamily === "evaporativeHumidifier";
  const isEvaporativeHumidifier = controlFamily === "evaporativeHumidifier";
  const isFan = controlFamily === "fan";
  const isVacuum = controlFamily === "vacuumBasic";
  const supports = (name: string) => !!definition?.commands?.some(item => item.command === name);
  const supportsLightToggle = isLight && supports(COMMAND_TOGGLE);
  const supportsLightColor = isLight && supports(COMMAND_SET_COLOR);
  const supportsLockDeadbolt = isLock && supports("deadbolt");

  const remoteTypeLabel = ("remoteType" in device && device.remoteType) || device.deviceType;
  const remote = isInfraredRemote ? findRemoteDefinition(remoteTypeLabel) : undefined;

  const hasPredefinedControls = isInfraredRemote || Boolean(controlFamily);

  return {
    definition,
    isHiddenByDefinition,
    isInfraredRemote,
    isBot,
    isPlug,
    isCurtain,
    isLock,
    isCeilingLight,
    isLight,
    isRgbLighting,
    isHumidifier,
    isEvaporativeHumidifier,
    isFan,
    isVacuum,
    supportsLightToggle,
    supportsLightColor,
    supportsLockDeadbolt,
    remoteTypeLabel,
    remote,
    hasPredefinedControls,
  };
};
