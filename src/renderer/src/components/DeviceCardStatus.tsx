import type { ReactNode } from "react";
import Chip from "@mui/material/Chip";
import Tooltip from "@mui/material/Tooltip";
import { styled } from "@mui/material/styles";
import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import Lock from "@mui/icons-material/LockOutlined";
import LockOpen from "@mui/icons-material/LockOpenOutlined";
import ThermostatIcon from "@mui/icons-material/Thermostat";
import WaterDropIcon from "@mui/icons-material/WaterDrop";
import { type DeviceDefinition, mergeCameraImageFields, normalizeStatusValue } from "../deviceDefinitions";

const Value = styled("span")(({ theme }) => {
  const dark = theme.palette.mode === "dark";
  return {
    display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "help",
    "&:focus-visible": { outline: "2px solid", outlineColor: theme.palette.primary.main, outlineOffset: 2 },
    "&.power": {
      width: 22, height: 22, color: dark ? "#a1a6af" : "#646e7b",
      "&.on": { color: dark ? "#f3f5f7" : "#14191d" },
    },
    "&.battery": {
      position: "relative", minWidth: 36, height: 17, paddingInline: 2, marginRight: 3, borderRadius: 4,
      font: "700 12px/1 system-ui, sans-serif", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap",
      backgroundColor: dark ? "#ccd2d9" : "#414e5d", color: dark ? "#171b20" : "#fff",
      "&.low": { backgroundColor: dark ? "#ffb560" : "#ba4b0b" },
      "& > span": { textBoxTrim: "trim-both", textBoxEdge: "cap alphabetic" },
      // The terminal sits outside the body so it cannot shift the centered percentage.
      "&::after": {
        content: '""', position: "absolute", right: -3, width: 2, height: 7,
        borderRadius: "0 2px 2px 0", backgroundColor: "inherit",
      },
    },
    "&.lock": {
      backgroundColor: dark ? "#373c44" : "#e9edf2", color: dark ? "#ff9190" : "#bf363d",
      borderRadius: "50%", width: 30, height: 30, "& svg": { fontSize: 18 },
      "@container (max-width: 280px)": { width: 26, height: 26 },
      "&.locked": { backgroundColor: dark ? "#0c4636" : "#dcf7ed", color: dark ? "#66e7b0" : "#00805b" },
    },
  };
});

function indicator(key: string, label: string, content: ReactNode, className: string) {
  return (
    <Tooltip key={key} title={label} arrow>
      <Value role="img" aria-label={label} tabIndex={0} className={className}>{content}</Value>
    </Tooltip>
  );
}

function PowerIcon({ on }: { on: boolean }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2.15" strokeLinecap="round" aria-hidden="true">
      <path d={on ? "M12 2.5v9M6.1 5.5a8.7 8.7 0 1 0 11.8 0"
        : "M12 2.5v5m6-2a8.7 8.7 0 0 1 2.4 9.7M4.7 8A8.7 8.7 0 0 0 16 20M2.5 2.5l19 19"} />
    </svg>
  );
}

function climateReading(key: string, name: string, value: string) {
  const Icon = key === "temperature" ? ThermostatIcon : WaterDropIcon;
  return (
    <Box key={key}>
      <Stack direction="row" alignItems="center" spacing={0.5} color="text.secondary">
        <Icon fontSize="small" />
        <Typography variant="caption">{name}</Typography>
      </Stack>
      <Typography variant="h5" fontWeight="bold">{value}</Typography>
    </Box>
  );
}

export function getCardStatus(
  definition: DeviceDefinition | undefined,
  status: Record<string, unknown> | undefined,
  t: (key: string) => string,
  deviceType?: string,
) {
  const header: ReactNode[] = [];
  const climate: ReactNode[] = [];
  const readings: ReactNode[] = [];
  let hasPower = false;
  if (status) status = mergeCameraImageFields(definition, status);

  for (const field of definition?.statusFields ?? []) {
    const { key } = field;
    if (field.detailOnly) continue;
    const raw = normalizeStatusValue(status?.[key]);
    const formatted = field.formatter ? field.formatter(raw, status, deviceType) : raw;
    if (formatted == null || formatted === "") continue;
    const name = t(field.label ?? key);
    if (key === "power" || key === "switchStatus") {
      // Device definitions distinguish numeric switch codes from power in watts.
      const state = typeof formatted === "string" ? formatted.trim().toLowerCase() : formatted;
      if (state === "on" || state === "off" || typeof state === "boolean") {
        // Legacy Plug Mini can report both. Prefer the first known state in its definition.
        if (hasPower) continue;
        hasPower = true;
        const on = state === "on" || state === true;
        const label = `${name}: ${t(on ? "On" : "Off")}`;
        header.push(indicator(key, label, <PowerIcon on={on} />, on ? "power on" : "power"));
        continue;
      }
    }
    const text = t(String(formatted));
    const label = `${name}: ${text}`;

    if (key === "battery") {
      header.push(indicator(key, label, <span>{text}</span>, Number(raw) <= 20 ? "battery low" : "battery"));
      continue;
    }
    if (key === "lockState" && (formatted === "locked" || formatted === "unlocked")) {
      const locked = formatted === "locked";
      header.push(indicator(key, text, locked ? <Lock /> : <LockOpen />, locked ? "lock locked" : "lock"));
      continue;
    }
    if (definition?.supportsEnvironmentStatus && (key === "temperature" || key === "humidity")) {
      climate.push(climateReading(key, name, text));
      continue;
    }

    readings.push(
      <Chip
        key={key} size="small" variant="outlined" label={label}
        color={definition?.key === "waterLeak" && key === "status" && formatted === "Detected" ? "error" : "default"}
        sx={key === "imageUrl" || key === "latestImage" ? undefined : {
          height: "auto", minHeight: 24,
          "& .MuiChip-label": { whiteSpace: "normal", overflowWrap: "anywhere" },
        }}
      />
    );
  }
  return { header, climate, readings };
}
