import React from "react";
import { Box, Button } from "@mui/material";
import { useTranslation } from "../../useTranslation";
import { DeviceControlProps } from "./DeviceControls.types";
import { getCommandRange, getCommandOptions } from "../../deviceDefinitions";
import { CommandSlider, rangeValue } from "./CommandSlider";
import { DraftLoadWarning, SectionLabel } from "./utils";
import { useDeviceType } from "../../hooks/useDeviceType";
import { usePersistedDeviceControlState } from "../../hooks/usePersistedDeviceControlState";
import {
  COMMAND_SET_MODE,
  COMMAND_TURN_OFF,
  COMMAND_TURN_ON,
} from "../../constants/commandConstants";

export const HumidifierControls: React.FC<DeviceControlProps> = ({
  device,
  sendCommand,
  controlsDisabled,
  dense,
  showChildLockControls,
}) => {
  const { t } = useTranslation();
  const { isEvaporativeHumidifier } = useDeviceType(device);

  const range = getCommandRange(device.deviceType, COMMAND_SET_MODE);
  const childLock = getCommandOptions(device.deviceType, "setChildLock");
  // Preserve the existing draft keys for both models.
  const field = isEvaporativeHumidifier ? "targetHumidify" : "humidifierLevel";
  const [draft, setDraft, restore] = usePersistedDeviceControlState(device.deviceId, "humidifier", {
    [field]: range?.defaultValue ?? range?.min ?? 0,
  });
  const level = range ? rangeValue(range, draft[field]) : 0;

  const gridColumns = dense ? 2 : 3;
  const maxControlWidth = dense ? 360 : 520;
  const buttonGridSx = {
    display: "grid",
    gridTemplateColumns: `repeat(${gridColumns}, minmax(0, 1fr))`,
    gap: dense ? 0.5 : 1,
    width: "100%",
    maxWidth: maxControlWidth,
  };
  return (
    <>
      <SectionLabel label={t("Humidifier")} dense={dense} />
      <Box sx={buttonGridSx}>
        <Button
          size="small"
          variant="contained"
          color="primary"
          onClick={() => sendCommand(COMMAND_TURN_ON)}
          disabled={controlsDisabled}
          fullWidth
        >
          {t("On")}
        </Button>
        <Button
          size="small"
          variant="contained"
          color="secondary"
          onClick={() => sendCommand(COMMAND_TURN_OFF)}
          disabled={controlsDisabled}
          fullWidth
        >
          {t("Off")}
        </Button>
      </Box>
      {range && (
        <>
          {restore.failed && <DraftLoadWarning />}
          <Box sx={buttonGridSx}>
            {range.presets?.map(({ label, parameter }) => (
              <Button
                key={label}
                size="small"
                variant="outlined"
                onClick={() => sendCommand(COMMAND_SET_MODE, parameter(level))}
                disabled={controlsDisabled || (isEvaporativeHumidifier && restore.loading)}
                fullWidth
              >
                {t(label)}
              </Button>
            ))}
          </Box>
          {showChildLockControls && childLock.length > 0 && (
            <Box sx={buttonGridSx}>
              {childLock.map(({ label, value }) => (
                <Button
                  key={label}
                  size="small"
                  variant="outlined"
                  onClick={() => sendCommand("setChildLock", value)}
                  disabled={controlsDisabled}
                  fullWidth
                >
                  {t(label)}
                </Button>
              ))}
            </Box>
          )}
          <Box sx={{ width: "100%", maxWidth: 320 }}>
            <CommandSlider
              range={range}
              label={isEvaporativeHumidifier ? t("Target humidity") : t("Atomization efficiency")}
              caption={isEvaporativeHumidifier ? t("Humidity target hint").replace("{value}", String(level)) : undefined}
              value={level}
              onChange={value => setDraft(current => ({ ...current, [field]: value }))}
              onCommit={isEvaporativeHumidifier ? undefined : value => sendCommand(COMMAND_SET_MODE, value)}
              disabled={controlsDisabled}
            />
          </Box>
        </>
      )}
    </>
  );
};
