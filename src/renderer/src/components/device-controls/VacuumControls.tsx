import React from "react";
import { Box, Button } from "@mui/material";
import { useTranslation } from "../../useTranslation";
import { DeviceControlProps } from "./DeviceControls.types";
import { getCommandRange } from "../../deviceDefinitions";
import { CommandSlider } from "./CommandSlider";
import { SectionLabel } from "./utils";
import { usePersistedDeviceControlState } from "../../hooks/usePersistedDeviceControlState";

export const VacuumControls: React.FC<DeviceControlProps> = ({
  device,
  sendCommand,
  controlsDisabled,
  dense,
}) => {
  const { t } = useTranslation();
  const range = getCommandRange(device.deviceType, "PowLevel");
  const [draft, setDraft] = usePersistedDeviceControlState(device.deviceId, "vacuum", {
    vacuumPowerLevel: range?.defaultValue ?? range?.min ?? 0,
  }, {
    legacyState: {
      namespace: "dynamicControls",
      migrate: (storedValue) => {
        if (!storedValue || typeof storedValue !== "object" || Array.isArray(storedValue)) return {};
        const level = (storedValue as Record<string, unknown>).PowLevel;
        return range && typeof level === "number" && Number.isInteger(level) && level >= range.min && level <= range.max
          ? { vacuumPowerLevel: level }
          : {};
      },
    },
  });
  const { vacuumPowerLevel } = draft;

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
      <SectionLabel label={t("Vacuum")} dense={dense} />
      <Box sx={buttonGridSx}>
        <Button
          size="small"
          variant="contained"
          onClick={() => sendCommand("start")}
          disabled={controlsDisabled}
          fullWidth
        >
          {t("Start")}
        </Button>
        <Button
          size="small"
          variant="contained"
          color="secondary"
          onClick={() => sendCommand("dock")}
          disabled={controlsDisabled}
          fullWidth
        >
          {t("Dock")}
        </Button>
        <Button
          size="small"
          variant="outlined"
          color="secondary"
          onClick={() => sendCommand("stop")}
          disabled={controlsDisabled}
          fullWidth
        >
          {t("Stop")}
        </Button>
      </Box>
      {range && (
        <Box sx={sliderContainerSx}>
          <CommandSlider
            range={range}
            label={t("Vacuum suction level")}
            caption={`${t("Vacuum suction level")} · ${t("Vacuum suction level map")}`}
            value={vacuumPowerLevel}
            onChange={value => setDraft(current => ({ ...current, vacuumPowerLevel: value }))}
            onCommit={value => sendCommand("PowLevel", value)}
            disabled={controlsDisabled}
          />
        </Box>
      )}
    </>
  );
};
