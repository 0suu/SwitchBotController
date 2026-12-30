import React from "react";
import { Box, Button, Typography } from "@mui/material";
import { useTranslation } from "../../useTranslation";
import { DeviceControlProps } from "./DeviceControls.types";
import { getCommandRange } from "../../deviceDefinitions";
import { CommandSlider } from "./CommandSlider";
import { SectionLabel } from "./utils";
import { usePersistedDeviceControlState } from "../../hooks/usePersistedDeviceControlState";
import {
  COMMAND_SET_POSITION,
  COMMAND_TURN_OFF,
  COMMAND_TURN_ON,
} from "../../constants/commandConstants";

export const CurtainControls: React.FC<DeviceControlProps> = ({
  device,
  sendCommand,
  controlsDisabled,
  dense,
}) => {
  const { t } = useTranslation();
  const range = getCommandRange(device.deviceType, COMMAND_SET_POSITION);
  const [draft, setDraft] = usePersistedDeviceControlState(device.deviceId, "curtain", {
    position: range?.defaultValue ?? range?.min ?? 0,
  });
  const { position } = draft;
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
      <SectionLabel label={t("Curtain / Blind")} dense={dense} />
      <Box sx={buttonGridSx}>
        <Button
          size="small"
          variant="contained"
          onClick={() => sendCommand(COMMAND_TURN_ON)}
          disabled={controlsDisabled}
          fullWidth
        >
          {t("Open")}
        </Button>
        <Button
          size="small"
          variant="outlined"
          onClick={() => sendCommand("pause")}
          disabled={controlsDisabled}
          fullWidth
        >
          {t("Pause")}
        </Button>
        <Button
          size="small"
          variant="contained"
          color="secondary"
          onClick={() => sendCommand(COMMAND_TURN_OFF)}
          disabled={controlsDisabled}
          fullWidth
        >
          {t("Close")}
        </Button>
      </Box>
      {range && (
        <Box sx={sliderContainerSx}>
          <CommandSlider
            range={range}
            label={t("Curtain position")}
            caption={t("Position 0 is fully open and 100 is fully closed.")}
            value={position}
            onChange={value => setDraft(current => ({ ...current, position: value }))}
            onCommit={value => sendCommand(COMMAND_SET_POSITION, value)}
            disabled={controlsDisabled}
          />
          <Typography variant="caption" color="text.secondary">
            {t("Applies on release.")}
          </Typography>
        </Box>
      )}
    </>
  );
};
