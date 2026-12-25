import React from "react";
import { Box, Button } from "@mui/material";
import { useTranslation } from "../../useTranslation";
import { DeviceControlProps } from "./DeviceControls.types";
import { getCommandRange, getCommandOptions } from "../../deviceDefinitions";
import { CommandSlider } from "./CommandSlider";
import { SectionLabel } from "./utils";
import { usePersistedDeviceControlState } from "../../hooks/usePersistedDeviceControlState";
import {
  COMMAND_TURN_OFF,
  COMMAND_TURN_ON,
} from "../../constants/commandConstants";

export const FanControls: React.FC<DeviceControlProps> = ({
  device,
  sendCommand,
  controlsDisabled,
  dense,
}) => {
  const { t } = useTranslation();
  const range = getCommandRange(device.deviceType, "setWindSpeed");
  const [draft, setDraft] = usePersistedDeviceControlState(device.deviceId, "fan", {
    fanSpeed: range?.defaultValue ?? range?.min ?? 0,
  });
  const { fanSpeed } = draft;

  const gridColumns = dense ? 2 : 3;
  const maxControlWidth = dense ? 360 : 520;
  const buttonGridSx = {
    display: "grid",
    gridTemplateColumns: `repeat(${gridColumns}, minmax(0, 1fr))`,
    gap: dense ? 0.5 : 1,
    width: "100%",
    maxWidth: maxControlWidth,
  };
  const sliderContainerSx = { width: "100%", maxWidth: maxControlWidth };

  return (
    <>
      <SectionLabel label={t("Fan")} dense={dense} />
      <Box sx={buttonGridSx}>
        <Button
          size="small"
          variant="contained"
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
      {["setWindMode", "setNightLightMode"].map(command => (
        <Box key={command} sx={buttonGridSx}>
          {getCommandOptions(device.deviceType, command).map(({ label, value }) => (
            <Button
              key={label}
              size="small"
              variant="outlined"
              onClick={() => sendCommand(command, value)}
              disabled={controlsDisabled}
              fullWidth
            >
              {t(label)}
            </Button>
          ))}
        </Box>
      ))}
      {range && (
        <Box sx={sliderContainerSx}>
          <CommandSlider
            range={range}
            label={t("Fan speed")}
            value={fanSpeed}
            onChange={value => setDraft(current => ({ ...current, fanSpeed: value }))}
            onCommit={value => sendCommand("setWindSpeed", value)}
            disabled={controlsDisabled}
          />
        </Box>
      )}
    </>
  );
};
