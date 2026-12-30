import { useMemo, useState, useSyncExternalStore } from "react";
import { shallowEqual, useDispatch, useSelector } from "react-redux";
import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import Typography from "@mui/material/Typography";
import Menu from "@mui/material/Menu";
import MenuItem from "@mui/material/MenuItem";
import ListItemText from "@mui/material/ListItemText";
import ListItemIcon from "@mui/material/ListItemIcon";
import ThermostatIcon from "@mui/icons-material/Thermostat";
import WaterDropIcon from "@mui/icons-material/WaterDrop";
import Co2Icon from "@mui/icons-material/Co2";
import BoltIcon from "@mui/icons-material/Bolt";
import ArrowDropDownIcon from "@mui/icons-material/ArrowDropDown";
import CheckIcon from "@mui/icons-material/Check";
import CloseIcon from "@mui/icons-material/Close";
import { useTheme } from "@mui/material/styles";

import { AppDispatch, RootState } from "../store/store";
import { selectAllDevices } from "../store/slices/deviceSlice";
import {
  selectPinnedEnvironmentDeviceIds,
  setPinnedEnvironmentDeviceIds,
} from "../store/slices/settingsSlice";
import { getStatusFieldsForDevice, normalizeStatusValue, supportsEnvironmentStatus } from "../deviceDefinitions";
import { useTranslation } from "../useTranslation";

const getSnapshot = () => window.innerWidth;
const getServerSnapshot = () => 1024;

type Reading = string | { temp: string; hum: string; co2?: string };

const subscribeToResize = (onStoreChange: () => void) => {
  window.addEventListener("resize", onStoreChange);
  return () => window.removeEventListener("resize", onStoreChange);
};

export const EnvironmentStatusBar: React.FC = () => {
  const dispatch: AppDispatch = useDispatch();
  const { t } = useTranslation();
  const devices = useSelector(selectAllDevices);
  const pinnedIds = useSelector(selectPinnedEnvironmentDeviceIds);
  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);

  const theme = useTheme();
  const width = useSyncExternalStore(subscribeToResize, getSnapshot, getServerSnapshot);
  const sm = theme.breakpoints.values.sm;
  const md = theme.breakpoints.values.md;
  const lg = theme.breakpoints.values.lg;
  const maxVisible = width >= lg ? 4 : width >= md ? 3 : width >= sm ? 2 : 1;

  const candidateDevices = useMemo(
    () => devices.filter((device) => supportsEnvironmentStatus(device.deviceType, !!(device as any).isInfraredRemote)),
    [devices]
  );
  const statusDeviceIds = useMemo(() => candidateDevices.map((device) => device.deviceId), [candidateDevices]);
  const statusMap = useSelector((state: RootState) => {
    const next: Record<string, RootState["devices"]["deviceStatuses"][string]> = {};
    statusDeviceIds.forEach((deviceId) => {
      next[deviceId] = state.devices.deviceStatuses[deviceId];
    });
    return next;
  }, shallowEqual);
  const failedIds = useSelector((state: RootState) => statusDeviceIds.filter(id =>
    state.devices.deviceStatusMetadata[id]?.lastError && state.devices.deviceStatuses[id]
  ), shallowEqual);
  const candidatesById = useMemo(() => new Map(candidateDevices.map((device) => [device.deviceId, device])), [candidateDevices]);

  // Nothing to show if no pin-eligible devices exist
  if (candidateDevices.length === 0) return null;

  const pinnedDevices = pinnedIds
    .map((id) => candidatesById.get(id))
    .filter((d): d is (typeof candidateDevices)[number] => Boolean(d));

  const getFormattedValue = (
    deviceId: string,
    fieldKey: string
  ): string | undefined => {
    const device = candidatesById.get(deviceId);
    if (!device) return undefined;
    const statusFields = getStatusFieldsForDevice(device.deviceType);
    const field = statusFields.find((f) => f.key === fieldKey);
    if (!field) return undefined;
    const status = statusMap[deviceId];
    const raw = normalizeStatusValue(status?.[field.key]);
    if (raw === undefined) return undefined;
    const formatted = field.formatter ? field.formatter(raw, status) : raw;
    if (fieldKey === "power" && typeof formatted === "boolean") return t(formatted ? "On" : "Off");
    return formatted === undefined || formatted === null ? undefined : t(String(formatted));
  };

  const getPlugReading = (deviceId: string) => {
    const watts = getFormattedValue(deviceId, "weight");
    if (watts) return watts;
    const power = getFormattedValue(deviceId, "power");
    if (power && (typeof statusMap[deviceId]?.power === "number" || power.endsWith(" W"))) return power;
    const raw = statusMap[deviceId]?.power;
    const hasPowerState = power && (typeof raw === "boolean" || (typeof raw === "string" && /^(on|off)$/i.test(raw.trim())));
    return getFormattedValue(deviceId, "electricCurrent") ?? getFormattedValue(deviceId, "voltage")
      ?? (hasPowerState ? power : getFormattedValue(deviceId, "switchStatus") ?? power);
  };

  const getReading = (deviceId: string, deviceType?: string): Reading | undefined => {
    const climate = getStatusFieldsForDevice(deviceType).some(field => field.key === "temperature");
    if (!climate) return getPlugReading(deviceId);
    const temp = getFormattedValue(deviceId, "temperature") ?? "—";
    const hum = getFormattedValue(deviceId, "humidity") ?? "—";
    const co2 = getFormattedValue(deviceId, "CO2");
    if (temp === "—" && hum === "—" && !co2) return undefined;
    return { temp, hum, co2 };
  };

  const getDeviceSummary = (deviceId: string, deviceType?: string) => {
    const reading = getReading(deviceId, deviceType);
    if (!reading) return "—";
    const prefix = failedIds.includes(deviceId) ? `${t("Last reading")}: ` : "";
    return prefix + (typeof reading === "string" ? reading :
      [reading.temp, reading.hum, reading.co2].filter(Boolean).join(" / "));
  };

  const handleOpen = (e: React.MouseEvent<HTMLElement>) => setAnchorEl(e.currentTarget);
  const handleClose = () => setAnchorEl(null);

  const handleToggle = (deviceId: string) => {
    const next = pinnedIds.includes(deviceId)
      ? pinnedIds.filter((id) => id !== deviceId)
      : [...pinnedIds, deviceId];
    dispatch(setPinnedEnvironmentDeviceIds(next));
  };

  const handleClear = () => {
    dispatch(setPinnedEnvironmentDeviceIds([]));
    handleClose();
  };

  const renderDeviceReadings = (reading: Reading) => {
    if (typeof reading === "string") {
      return (
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.3 }}>
          <BoltIcon sx={{ fontSize: 18, color: "warning.main" }} />
          <Typography variant="body2" fontWeight="bold" noWrap>
            {reading}
          </Typography>
        </Box>
      );
    }
    const { temp, hum, co2 } = reading;
    return (
      <>
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.3 }}>
          <ThermostatIcon sx={{ fontSize: 18, color: "warning.main" }} />
          <Typography variant="body2" fontWeight="bold" noWrap>
            {temp}
          </Typography>
        </Box>
        <Box sx={{ display: "flex", alignItems: "center", gap: 0.3, ml: 1 }}>
          <WaterDropIcon sx={{ fontSize: 18, color: "info.main" }} />
          <Typography variant="body2" fontWeight="bold" noWrap>
            {hum}
          </Typography>
        </Box>
        {co2 && (
          <Box sx={{ display: "flex", alignItems: "center", gap: 0.3, ml: 1 }}>
            <Co2Icon sx={{ fontSize: 20, color: "success.main" }} />
            <Typography variant="body2" fontWeight="bold" noWrap>
              {co2}
            </Typography>
          </Box>
        )}
      </>
    );
  };

  // Reserve each pin's position even when a later device responds first.
  const visibleDevices = pinnedDevices.slice(0, maxVisible);
  const hiddenCount = pinnedDevices.length - visibleDevices.length;

  const ariaLabel =
    visibleDevices.length > 0
      ? [
          ...visibleDevices.map((device) => {
            const deviceName = device.deviceName || t("Unnamed Device");
            return `${deviceName}: ${getDeviceSummary(device.deviceId, device.deviceType)}`;
          }),
          ...(hiddenCount > 0 ? [`+${hiddenCount}`] : []),
        ].join(", ")
      : t("Select sensor");

  return (
    <>
      <ButtonBase
        onClick={handleOpen}
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={Boolean(anchorEl)}
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 1,
          px: 1.5,
          py: 0.5,
          borderRadius: 2,
          maxWidth: "100%",
          overflow: "hidden",
          "&:hover": { bgcolor: "action.hover" },
        }}
      >
        {visibleDevices.length > 0 ? (
          <Box
            sx={{
              display: "flex",
              alignItems: "center",
              rowGap: 1,
              columnGap: 3,
              flexWrap: "wrap",
              justifyContent: "center",
            }}
          >
            {visibleDevices.map((device) => {
              const reading = getReading(device.deviceId, device.deviceType);
              return (
                <Box
                  key={device.deviceId}
                  title={device.deviceName || t("Unnamed Device")}
                  sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", justifyContent: "center" }}
                >
                  {reading && failedIds.includes(device.deviceId) && (
                    <Typography variant="caption" color="text.secondary" sx={{ mr: 0.5 }}>{t("Last reading")}</Typography>
                  )}
                  {reading ? renderDeviceReadings(reading) : <Typography variant="body2" color="text.secondary">—</Typography>}
                </Box>
              );
            })}
          </Box>
        ) : (
          <Typography variant="body2" color="text.secondary" noWrap>{t("Select sensor")}</Typography>
        )}
        {hiddenCount > 0 && (
          <Typography variant="caption" color="text.secondary" noWrap sx={{ flexShrink: 0 }}>
            +{hiddenCount}
          </Typography>
        )}
        <ArrowDropDownIcon sx={{ fontSize: 18, color: "text.secondary" }} />
      </ButtonBase>

      <Menu
        anchorEl={anchorEl}
        open={Boolean(anchorEl)}
        onClose={handleClose}
        anchorOrigin={{ vertical: "bottom", horizontal: "left" }}
        transformOrigin={{ vertical: "top", horizontal: "left" }}
        slotProps={{ paper: { sx: { minWidth: 240 } } }}
      >
        {candidateDevices.map((device) => {
          const isSelected = pinnedIds.includes(device.deviceId);
          const preview = getDeviceSummary(device.deviceId, device.deviceType);
          return (
            <MenuItem key={device.deviceId} onClick={() => handleToggle(device.deviceId)}
              role="menuitemcheckbox" aria-checked={isSelected}
              sx={{ whiteSpace: "normal", overflowWrap: "anywhere" }}>
              <ListItemIcon>
                {isSelected ? <CheckIcon fontSize="small" /> : null}
              </ListItemIcon>
              <ListItemText>{device.deviceName || t("Unnamed Device")}</ListItemText>
              <Typography variant="caption" color="text.secondary" sx={{ ml: 2 }}>
                {preview}
              </Typography>
            </MenuItem>
          );
        })}
        {pinnedIds.length > 0 && (
          <MenuItem onClick={handleClear} sx={{ borderTop: 1, borderColor: "divider" }}>
            <ListItemIcon>
              <CloseIcon fontSize="small" />
            </ListItemIcon>
            <ListItemText>{t("Clear selection")}</ListItemText>
          </MenuItem>
        )}
      </Menu>
    </>
  );
};
