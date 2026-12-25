import React from "react";
import { Box, Button, Slider, Stack, Typography } from "@mui/material";
import { useTranslation } from "../../useTranslation";
import { DeviceControlProps } from "./DeviceControls.types";
import { clamp, SectionLabel } from "./utils";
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

  const [draft, setDraft] = usePersistedDeviceControlState(
    device.deviceId,
    "humidifier",
    {
      targetHumidify: 60,
      humidifierLevel: 50,
    }
  );
  const { targetHumidify, humidifierLevel } = draft;

  type EvaporativeModeKey =
    | "level1"
    | "level2"
    | "level3"
    | "level4"
    | "humidity"
    | "sleep"
    | "auto"
    | "dry";
  type StandardHumidifierModeKey = "auto" | "low" | "medium" | "high";

  const sendHumidifierMode = (
    mode: EvaporativeModeKey | StandardHumidifierModeKey
  ) => {
    if (isEvaporativeHumidifier) {
      const safeTarget = clamp(targetHumidify, 0, 100);
      const modeMap: Record<EvaporativeModeKey, number> = {
        level4: 1, // highest
        level3: 2,
        level2: 3,
        level1: 4, // lowest
        humidity: 5,
        sleep: 6,
        auto: 7,
        dry: 8,
      };
      if (mode in modeMap) {
        sendCommand(COMMAND_SET_MODE, {
          mode: modeMap[mode as EvaporativeModeKey],
          targetHumidify: safeTarget,
        });
      }
      return;
    }

    const modeMap = { auto: "auto", low: "101", medium: "102", high: "103" };
    sendCommand(COMMAND_SET_MODE, modeMap[mode as StandardHumidifierModeKey]);
  };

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

  const evaporativeModeButtons: Array<{
    label: string;
    mode: EvaporativeModeKey;
  }> = [
    { label: t("Auto"), mode: "auto" },
    { label: t("Humidity"), mode: "humidity" },
    { label: t("Sleep"), mode: "sleep" },
    { label: t("Dry"), mode: "dry" },
    { label: t("Level 4"), mode: "level4" },
    { label: t("Level 3"), mode: "level3" },
    { label: t("Level 2"), mode: "level2" },
    { label: t("Level 1"), mode: "level1" },
  ];

  const standardHumidifierModes: Array<{
    label: string;
    mode: StandardHumidifierModeKey;
  }> = [
    { label: t("Auto"), mode: "auto" },
    { label: t("Low"), mode: "low" },
    { label: t("Medium"), mode: "medium" },
    { label: t("High"), mode: "high" },
  ];

  const humidifierModeGridColumns = gridColumns;
  const humidifierModeGridMaxWidth = Math.min(
    maxControlWidth,
    dense ? 340 : 480
  );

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
      {isEvaporativeHumidifier ? (
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: `repeat(${humidifierModeGridColumns}, minmax(0, 1fr))`,
            gap: dense ? 0.5 : 1,
            width: "100%",
            maxWidth: humidifierModeGridMaxWidth,
          }}
        >
          {evaporativeModeButtons.map(({ label, mode }) => (
            <Button
              key={mode}
              size="small"
              variant="outlined"
              onClick={() => sendHumidifierMode(mode)}
              disabled={controlsDisabled}
              fullWidth
            >
              {label}
            </Button>
          ))}
        </Box>
      ) : (
        <>
          <Box sx={buttonGridSx}>
            {standardHumidifierModes.map(({ label, mode }) => (
              <Button
                key={mode}
                size="small"
                variant="outlined"
                onClick={() => sendHumidifierMode(mode)}
                disabled={controlsDisabled}
                fullWidth
              >
                {label}
              </Button>
            ))}
          </Box>
          <Box
            sx={{
              ...sliderContainerSx,
              maxWidth: Math.min(humidifierModeGridMaxWidth, 320),
            }}
          >
            <Typography variant="caption" color="text.secondary">
              {t("Atomization efficiency (0-100)")}
            </Typography>
            <Slider
              size="small"
              value={humidifierLevel}
              min={0}
              max={100}
              step={1}
              onChange={(_, value) =>
                setDraft((current) => ({
                  ...current,
                  humidifierLevel: value as number,
                }))
              }
              onChangeCommitted={(_, value) =>
                sendCommand(COMMAND_SET_MODE, clamp(value as number, 0, 100))
              }
              valueLabelDisplay="auto"
              aria-label={t("Atomization efficiency")}
              disabled={controlsDisabled}
            />
          </Box>
        </>
      )}
      {isEvaporativeHumidifier && showChildLockControls && (
        <Box sx={buttonGridSx}>
          <Button
            size="small"
            variant="outlined"
            onClick={() => sendCommand("setChildLock", true)}
            disabled={controlsDisabled}
            fullWidth
          >
            {t("Child Lock On")}
          </Button>
          <Button
            size="small"
            variant="outlined"
            onClick={() => sendCommand("setChildLock", false)}
            disabled={controlsDisabled}
            fullWidth
          >
            {t("Child Lock Off")}
          </Button>
        </Box>
      )}
      {isEvaporativeHumidifier && (
        <Stack
          spacing={0.5}
          sx={{ maxWidth: Math.min(humidifierModeGridMaxWidth, 320) }}
        >
          <Typography variant="caption" color="text.secondary">
            {t("Target humidity (%)")}
          </Typography>
          <Slider
            size="small"
            value={targetHumidify}
            min={0}
            max={100}
            step={1}
            onChange={(_, value) =>
              setDraft((current) => ({
                ...current,
                targetHumidify: value as number,
              }))
            }
            valueLabelDisplay="auto"
            aria-label={t("Target humidity")}
            disabled={controlsDisabled}
          />
        </Stack>
      )}
    </>
  );
};
