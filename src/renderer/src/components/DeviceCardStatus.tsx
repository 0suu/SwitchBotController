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
import { type DeviceDefinition, normalizeStatusValue } from "../deviceDefinitions";

const Value = styled("span")(({ theme }) => {
  const dark = theme.palette.mode === "dark";
  return {
    display: "inline-flex", alignItems: "center", gap: 5, maxWidth: "100%", overflowWrap: "anywhere",
    fontVariantNumeric: "tabular-nums", cursor: "help", lineHeight: 1.45,
    color: dark ? "#e2e9f4" : "#334254",
    "&:focus-visible": { outline: "2px solid", outlineColor: theme.palette.primary.main, outlineOffset: 2 },
    "& svg": { flexShrink: 0, fontSize: 18, color: dark ? "#b7c8dd" : "#5a6b81" },
    "&.battery": { fontSize: 13, fontWeight: 600 },
    "&.battery svg": { color: dark ? "#6adeb4" : "#168161" },
    "&.alert, &.alert svg": { color: dark ? "#ff9190" : "#bf363d" },
    "&.state": {
      justifyContent: "center", backgroundColor: dark ? "#373c44" : "#e9edf2",
      borderRadius: "50%", width: 30, height: 30,
      "@container (max-width: 280px)": { width: 26, height: 26 },
    },
    "&.active": { backgroundColor: dark ? "#0c4636" : "#dcf7ed" },
    "&.active svg": { color: dark ? "#66e7b0" : "#00805b" },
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
      strokeWidth="2.3" strokeLinecap="round" aria-hidden="true">
      <path d={on ? "M12 2.5v9m-5.8-6a9 9 0 1 0 11.6 0"
        : "M12 2.5v5m5.8-2a9 9 0 0 1 2.6 10.1M4.2 7.8A9 9 0 0 0 17.1 20M2 2l20 20"} />
    </svg>
  );
}

function BatteryIcon({ level }: { level: number }) {
  return (
    <svg width="24" height="18" viewBox="0 0 26 18" fill="none" aria-hidden="true">
      <rect x="1" y="3" width="21" height="12" rx="2.8" stroke="currentColor" strokeWidth="1.7" />
      <path d="M25 7v4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      <rect x="3.2" y="5.2" width={16.6 * level / 100} height="7.6" rx="1.1" fill="currentColor" />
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
) {
  const header: ReactNode[] = [];
  const climate: ReactNode[] = [];
  const readings: ReactNode[] = [];
  let hasPower = false;

  for (const field of definition?.statusFields ?? []) {
    const { key } = field;
    if (field.detailOnly) continue;
    const raw = normalizeStatusValue(status?.[key]);
    const formatted = field.formatter ? field.formatter(raw, status) : raw;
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
        header.push(indicator(key, label, <PowerIcon on={on} />, on ? "state active" : "state"));
        continue;
      }
    }
    const text = t(String(formatted));
    const label = `${name}: ${text}`;

    if (key === "battery") {
      const level = Number(raw);
      header.push(indicator(key, label, <><BatteryIcon level={level} />{text}</>,
        level <= 20 ? "battery alert" : "battery"));
      continue;
    }
    if (key === "lockState" && (raw === "locked" || raw === "unlocked")) {
      const locked = raw === "locked";
      header.push(indicator(key, text, locked ? <Lock /> : <LockOpen />, locked ? "state active" : "state alert"));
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
