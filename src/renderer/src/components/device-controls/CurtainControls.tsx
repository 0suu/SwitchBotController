import React from "react";
import { Box, Button, Slider, Typography } from "@mui/material";
import { useTranslation } from "../../useTranslation";
import { DeviceControlProps } from "./DeviceControls.types";
import { clamp, SectionLabel } from "./utils";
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
  const [draft, setDraft] = usePersistedDeviceControlState(device.deviceId, "curtain", {
    position: 50,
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
  const sliderLabel = (value: number) => `${value}`;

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
      <Box sx={sliderContainerSx}>
        <Slider
          size="small"
          value={position}
          min={0}
          max={100}
          step={1}
          onChange={(_, value) =>
            setDraft((current) => ({ ...current, position: value as number }))
          }
          onChangeCommitted={(_, value) =>
            sendCommand(
              COMMAND_SET_POSITION,
              `0,ff,${clamp(value as number, 0, 100)}`
            )
          }
          valueLabelDisplay="auto"
          valueLabelFormat={sliderLabel}
          aria-label={t("Curtain position")}
          disabled={controlsDisabled}
        />
        <Typography variant="caption" color="text.secondary">
          {t("Adjust position (0-100). Applies on release.")}
        </Typography>
      </Box>
    </>
  );
};
