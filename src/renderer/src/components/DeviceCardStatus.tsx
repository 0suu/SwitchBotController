import type { ReactNode } from "react";
import Chip from "@mui/material/Chip";
import Tooltip from "@mui/material/Tooltip";
import { styled } from "@mui/material/styles";
import type { SvgIconComponent } from "@mui/icons-material";
import Lock from "@mui/icons-material/LockOutlined";
import LockOpen from "@mui/icons-material/LockOpenOutlined";
import Wifi from "@mui/icons-material/Wifi";
import WifiOff from "@mui/icons-material/WifiOff";
import Thermostat from "@mui/icons-material/Thermostat";
import Drop from "@mui/icons-material/WaterDropOutlined";
import Bolt from "@mui/icons-material/BoltOutlined";
import Current from "@mui/icons-material/ShowChart";
import Electricity from "@mui/icons-material/ElectricMeterOutlined";
import Curtain from "@mui/icons-material/CurtainsOutlined";
import Pause from "@mui/icons-material/Pause";
import Horizontal from "@mui/icons-material/SwapHoriz";
import Vertical from "@mui/icons-material/SwapVert";
import Sun from "@mui/icons-material/LightModeOutlined";
import Nightlight from "@mui/icons-material/NightlightOutlined";
import Door from "@mui/icons-material/DoorFrontOutlined";
import Charging from "@mui/icons-material/BatteryChargingFullOutlined";
import Station from "@mui/icons-material/ChargingStationOutlined";
import Motion from "@mui/icons-material/DirectionsWalk";
import Fan from "@mui/icons-material/Air";
import Cleaning from "@mui/icons-material/CleaningServicesOutlined";
import Task from "@mui/icons-material/TaskAlt";
import Leak from "@mui/icons-material/WaterDamageOutlined";
import type { DeviceDefinition } from "../deviceDefinitions";
import { hexToRgbParameter } from "../utils/color";

const readingIcons: Record<string, SvgIconComponent> = {
  voltage: Bolt, electricCurrent: Current, power: Electricity,
  weight: Electricity, waterBaseBattery: Station,
  brightness: Sun, lightLevel: Sun,
  temperature: Thermostat, humidity: Drop, slidePosition: Curtain, position: Curtain,
  doorState: Door, doorStatus: Door, openState: Door, moveDetected: Motion, detected: Motion,
  speed: Fan, fanSpeed: Fan, nightStatus: Nightlight, oscillation: Horizontal,
  shaking: Horizontal, verticalOscillation: Vertical,
  chargingStatus: Charging, workingStatus: Cleaning, taskType: Task,
};

const Value = styled("span")(({ theme }) => {
  const dark = theme.palette.mode === "dark";
  return {
    display: "inline-flex", alignItems: "center", gap: 5, maxWidth: "100%", overflowWrap: "anywhere",
    fontVariantNumeric: "tabular-nums", cursor: "help", lineHeight: 1.45,
    color: dark ? "#e2e9f4" : "#334254",
    "&:focus-visible": { outline: "2px solid", outlineColor: theme.palette.primary.main, outlineOffset: 2 },
    "& svg": { flexShrink: 0, fontSize: 18, color: dark ? "#b7c8dd" : "#5a6b81" },
    "&.weight, &.color": { order: 1 },
    "&.temperature svg, &.brightness svg": { color: dark ? "#ffbd71" : "#bc640a" },
    "&.humidity svg": { color: dark ? "#85c5ff" : "#2375bf" },
    "&.battery": { fontSize: 13, fontWeight: 600 },
    "&.battery svg": { color: dark ? "#6adeb4" : "#168161" },
    "&.alert, &.alert svg": { color: dark ? "#ff9190" : "#bf363d" },
    "&.channel, &.state": {
      justifyContent: "center", backgroundColor: dark ? "#373c44" : "#e9edf2",
    },
    "&.channel": { borderRadius: 16, padding: "4px 7px", fontSize: 13, fontWeight: 600 },
    "&.state": {
      borderRadius: "50%", width: 30, height: 30,
      "@container (max-width: 280px)": { width: 26, height: 26 },
    },
    "&.active": { backgroundColor: dark ? "#0c4636" : "#dcf7ed" },
    "&.enabled svg, &.active svg": { color: dark ? "#66e7b0" : "#00805b" },
  };
});

function indicator(key: string, label: string, content: ReactNode, className = key) {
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

function colorSwatch(value: string) {
  const rgb = hexToRgbParameter(value) ?? value;
  const channels = rgb.split(":");
  if (channels.length !== 3 || !channels.every(v => /^\d{1,3}$/.test(v) && Number(v) <= 255)) return null;
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <circle cx="9" cy="9" r="7" stroke="currentColor" fill={`rgb(${channels.join(",")})`} />
    </svg>
  );
}

const switches = new Set(["switchStatus", "switch1Status", "switch2Status"]);
const lightPower = new Set(["mainLightPower", "colorLightPower"]);

// Power can also be a measurement in watts. Only dedicated switches use numeric on/off codes.
function powerState(raw: unknown, isSwitch: boolean) {
  const state = String(raw).trim().toLowerCase();
  if (state === "on" || raw === true || (isSwitch && state === "1")) return true;
  if (state === "off" || raw === false || (isSwitch && state === "0")) return false;
  return undefined;
}

function readingText(key: string, text: string, t: (key: string) => string) {
  switch (key) {
    case "waterBaseBattery": return `${t("Water base")} ${text}`;
    case "colorLightBrightness":
    case "mainLightBrightness": return /^\d+$/.test(text) ? `${text}%` : text;
    case "mainLightColorTemp": return /^\d+$/.test(text) ? `${text} K` : text;
    case "chargingStatus": return text === "charging" ? t("Charging") : text;
    default: return text;
  }
}

export function getCardStatus(
  definition: DeviceDefinition | undefined,
  status: Record<string, unknown> | undefined,
  t: (key: string) => string,
) {
  const header: ReactNode[] = [];
  const climate: ReactNode[] = [];
  const readings: ReactNode[] = [];
  const useLabels = definition?.icon === "humidifier" || definition?.icon === "light";

  for (const field of definition?.statusFields ?? []) {
    const { key } = field;
    const raw = status?.[key];
    if (field.detailOnly || raw == null || raw === "") continue;
    const isSwitch = switches.has(key);
    // Respect the model's wattage format, but never coerce unknown switch codes to "Off".
    const formatted = field.formatter && !isSwitch ? field.formatter(raw, status) : raw;
    if (formatted == null) continue;
    const name = t(field.label ?? key);
    if (isSwitch || key === "power" || lightPower.has(key)) {
      const on = powerState(raw, isSwitch);
      if (on !== undefined) {
        const label = `${name}: ${t(on ? "On" : "Off")}`;
        const icon = <PowerIcon on={on} />;
        if (key === "switch1Status" || key === "switch2Status") {
          const channel = key === "switch1Status" ? 1 : 2;
          header.push(indicator(key, label, <>{channel}{icon}</>, on ? "channel active" : "channel"));
        } else if (lightPower.has(key)) {
          readings.push(indicator(key, label, <>{name}{icon}</>, on ? "enabled" : key));
        } else {
          header.push(indicator(key, label, icon, on ? "state active" : "state"));
        }
        continue;
      }
    }
    const text = t(String(formatted));
    const label = `${name}: ${text}`;

    if (key === "battery" && /^\d{1,3}$/.test(String(raw)) && Number(raw) <= 100) {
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
    if (key === "onlineStatus" || key === "online") {
      const online = raw === "online" || raw === true;
      if (online || raw === "offline" || raw === false) {
        readings.push(indicator(key, t(online ? "online" : "offline"), online ? <Wifi /> : <WifiOff />, online ? key : "alert"));
        continue;
      }
    }
    if (key === "moving" && typeof raw === "boolean") {
      readings.push(indicator(key, label, raw ? <Horizontal /> : <Pause />));
      continue;
    }
    if (key === "status" && definition?.key === "waterLeak") {
      const leak = Number(raw) === 1;
      const message = leak ? t("Leak detected") : Number(raw) === 0 ? t("No leak") : `${name}: ${raw}`;
      readings.push(indicator(key, message, <><Leak />{message}</>, leak ? "alert" : key));
      continue;
    }
    if (key === "color" || key === "colorLightRGB") {
      const swatch = colorSwatch(text);
      if (swatch) {
        readings.push(indicator(key, label, swatch));
        continue;
      }
    }
    if (key === "CO2") {
      readings.push(indicator(key, label, <><small>CO₂</small>{text}</>));
      continue;
    }
    const value = readingText(key, text, t);
    if (useLabels) {
      readings.push(<Chip key={key} label={`${name}: ${value}`} size="small" variant="outlined" />);
      continue;
    }
    const Icon = readingIcons[key];
    if (Icon && (key !== "power" || typeof raw === "number")) {
      const target = definition?.supportsEnvironmentStatus && (key === "temperature" || key === "humidity")
        ? climate : readings;
      target.push(indicator(key, label, <><Icon />{value}</>));
    } else {
      readings.push(<span key={key} style={{ maxWidth: "100%", overflowWrap: "anywhere" }}>{label}</span>);
    }
  }
  return { header, climate, readings, useLabels };
}
