import React, { memo } from "react";
import Typography from "@mui/material/Typography";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Chip from "@mui/material/Chip";
import Stack from "@mui/material/Stack";
import ButtonBase from "@mui/material/ButtonBase";
import { useTheme } from "@mui/material/styles";
import Tooltip from "@mui/material/Tooltip";
import { useSelector } from "react-redux";

// Icons
import ThermostatIcon from "@mui/icons-material/Thermostat";
import WaterDropIcon from "@mui/icons-material/WaterDrop";
import LightbulbIcon from "@mui/icons-material/Lightbulb";
import PowerSettingsNewIcon from "@mui/icons-material/PowerSettingsNew";
import SensorsIcon from "@mui/icons-material/Sensors";
import RouterIcon from "@mui/icons-material/Router";
import TvIcon from "@mui/icons-material/Tv";
import AcUnitIcon from "@mui/icons-material/AcUnit";
import DeviceUnknownIcon from "@mui/icons-material/DeviceUnknown";
import { AnyDevice } from "../../../api/types";
import { DeviceControls } from "./DeviceControls";
import { findDeviceDefinition, findRemoteDefinition, getStatusFieldsForDevice } from "../deviceDefinitions";
import { useTranslation } from "../useTranslation";
import { RootState } from "../store/store";

interface DeviceCardProps {
    device: AnyDevice;
    status?: Record<string, any>;
    onSelect: (deviceId: string) => void;
    isReordering?: boolean;
}

const icons = {
    hub: RouterIcon, sensors: SensorsIcon, light: LightbulbIcon,
    plug: PowerSettingsNewIcon, tv: TvIcon, climate: AcUnitIcon,
};

const DeviceCardView: React.FC<DeviceCardProps> = ({ device, status: providedStatus, onSelect, isReordering = false }) => {
    const { t } = useTranslation();
    const theme = useTheme();
    const isInfraredRemote = !!(device as any).isInfraredRemote;
    const def = isInfraredRemote ? undefined : findDeviceDefinition(device.deviceType);
    const icon = isInfraredRemote
        ? findRemoteDefinition(("remoteType" in device && device.remoteType) || device.deviceType)?.icon
        : def?.icon;
    const Icon = icon ? icons[icon] : DeviceUnknownIcon;
    const statusFields = isInfraredRemote ? [] : getStatusFieldsForDevice(device.deviceType).filter(field => !field.detailOnly);
    const status = useSelector((state: RootState) => isInfraredRemote ? undefined : state.devices.deviceStatuses[device.deviceId]);
    const statusMetadata = useSelector((state: RootState) => isInfraredRemote ? undefined : state.devices.deviceStatusMetadata[device.deviceId]);
    const deviceStatus = isInfraredRemote ? undefined : providedStatus ?? status;

    const hasTemperature = statusFields.some((field) => field.key === "temperature");
    const hasHumidity = statusFields.some((field) => field.key === "humidity");
    const highlightTempHumidity =
        hasTemperature &&
        hasHumidity &&
        !!def?.supportsEnvironmentStatus;

    const renderStatusValue = (fieldKey: string) => {
        const field = statusFields.find((f) => f.key === fieldKey);
        if (!field) return undefined;
        const raw = deviceStatus ? deviceStatus[field.key] : undefined;
        const formatted = field.formatter ? field.formatter(raw, deviceStatus) : raw;
        return formatted === undefined ? undefined : String(formatted);
    };

    const temperatureText = highlightTempHumidity ? renderStatusValue("temperature") : undefined;
    const humidityText = highlightTempHumidity ? renderStatusValue("humidity") : undefined;

    const secondaryStatusFields = highlightTempHumidity
        ? statusFields.filter((f) => f.key !== "temperature" && f.key !== "humidity")
        : statusFields;

    return (
        <Card
            elevation={0}
            sx={{
                height: "100%",
                display: "flex",
                flexDirection: "column",
                border: "1px solid",
                borderColor: "divider",
                transition: "all 0.2s ease-in-out",
                "&:hover": {
                    borderColor: "primary.main",
                    transform: "translateY(-4px)",
                    boxShadow: theme.shadows[4],
                },
            }}
        >
            <CardContent sx={{ flexGrow: 1, p: 2.5 }}>
                <Box sx={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", mb: 2 }}>
                    <ButtonBase
                        onClick={() => onSelect(device.deviceId)}
                        disabled={isReordering}
                        aria-label={device.deviceName || t("Unnamed Device")}
                        sx={{
                            display: "flex",
                            alignItems: "center",
                            gap: 1.5,
                            overflow: "hidden",
                            textAlign: "left",
                            borderRadius: 2,
                            p: 0.5,
                        }}
                    >
                        <Box
                            sx={{
                                p: 1,
                                borderRadius: "50%",
                                bgcolor: "primary.light",
                                color: "primary.contrastText",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                            }}
                        >
                            <Icon />
                        </Box>
                        <Box sx={{ minWidth: 0 }}>
                            <Typography variant="subtitle1" component="div" fontWeight="bold" noWrap>
                                {device.deviceName || t("Unnamed Device")}
                            </Typography>
                            <Typography variant="caption" color="text.secondary" display="block" noWrap>
                                {device.deviceType || t("Unknown device type")}
                            </Typography>
                        </Box>
                    </ButtonBase>
                </Box>

                {highlightTempHumidity && (temperatureText || humidityText) ? (
                    <Stack direction="row" spacing={2} sx={{ mb: 2, mt: 1 }}>
                        {temperatureText && (
                            <Box>
                                <Stack direction="row" alignItems="center" spacing={0.5} color="text.secondary">
                                    <ThermostatIcon fontSize="small" />
                                    <Typography variant="caption">{t("Temp")}</Typography>
                                </Stack>
                                <Typography variant="h5" fontWeight="bold">
                                    {temperatureText}
                                </Typography>
                            </Box>
                        )}
                        {humidityText && (
                            <Box>
                                <Stack direction="row" alignItems="center" spacing={0.5} color="text.secondary">
                                    <WaterDropIcon fontSize="small" />
                                    <Typography variant="caption">{t("Humidity")}</Typography>
                                </Stack>
                                <Typography variant="h5" fontWeight="bold">
                                    {humidityText}
                                </Typography>
                            </Box>
                        )}
                    </Stack>
                ) : null}

                {secondaryStatusFields.length > 0 && (
                    <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, mb: 2 }}>
                        {secondaryStatusFields.map((field) => {
                            const raw = deviceStatus ? deviceStatus[field.key] : undefined;
                            const formatted = field.formatter ? field.formatter(raw, deviceStatus) : raw;
                            if (formatted === undefined) return null;
                            return (
                                <Chip
                                    key={field.key}
                                    label={`${t(field.label || field.key)}: ${t(String(formatted))}`}
                                    size="small"
                                    variant="outlined"
                                />
                            );
                        })}
                    </Box>
                )}

                {statusMetadata?.lastError && (
                    <Tooltip title={t(statusMetadata.lastError)}>
                        <Chip label={t("Status update failed")} size="small" color="warning" variant="outlined" sx={{ mb: 1 }} />
                    </Tooltip>
                )}

                {!isReordering && (
                    <Box sx={{ mt: "auto" }}>
                        <DeviceControls
                            device={device}
                            status={deviceStatus}
                            dense
                            showCustomCommands={false}
                            showNightLightInstruction={false}
                        />
                    </Box>
                )}
            </CardContent>

        </Card>
    );
};

export const DeviceCard = memo(DeviceCardView);
