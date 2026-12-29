import React, { memo } from "react";
import Typography from "@mui/material/Typography";
import Box from "@mui/material/Box";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import Chip from "@mui/material/Chip";
import ButtonBase from "@mui/material/ButtonBase";
import { useTheme } from "@mui/material/styles";
import Tooltip from "@mui/material/Tooltip";
import { useSelector } from "react-redux";

import RouterIcon from "@mui/icons-material/Router";
import SensorsIcon from "@mui/icons-material/Sensors";
import LightbulbIcon from "@mui/icons-material/Lightbulb";
import PowerOutlinedIcon from "@mui/icons-material/PowerOutlined";
import TvIcon from "@mui/icons-material/Tv";
import AcUnitIcon from "@mui/icons-material/AcUnit";
import ToggleOffOutlinedIcon from "@mui/icons-material/ToggleOffOutlined";
import CurtainsOutlinedIcon from "@mui/icons-material/CurtainsOutlined";
import BlindsOutlinedIcon from "@mui/icons-material/BlindsOutlined";
import DoorFrontOutlinedIcon from "@mui/icons-material/DoorFrontOutlined";
import GarageOutlinedIcon from "@mui/icons-material/GarageOutlined";
import WindPowerOutlinedIcon from "@mui/icons-material/WindPowerOutlined";
import CleaningServicesOutlinedIcon from "@mui/icons-material/CleaningServicesOutlined";
import DialpadIcon from "@mui/icons-material/Dialpad";
import SettingsRemoteOutlinedIcon from "@mui/icons-material/SettingsRemoteOutlined";
import VideocamOutlinedIcon from "@mui/icons-material/VideocamOutlined";
import DoorbellOutlinedIcon from "@mui/icons-material/DoorbellOutlined";
import ImageOutlinedIcon from "@mui/icons-material/ImageOutlined";
import MicNoneIcon from "@mui/icons-material/MicNone";
import PetsIcon from "@mui/icons-material/Pets";
import WaterDamageOutlinedIcon from "@mui/icons-material/WaterDamageOutlined";
import SensorDoorOutlinedIcon from "@mui/icons-material/SensorDoorOutlined";
import DirectionsWalkIcon from "@mui/icons-material/DirectionsWalk";
import AirIcon from "@mui/icons-material/Air";
import ThermostatIcon from "@mui/icons-material/Thermostat";
import WaterDropOutlinedIcon from "@mui/icons-material/WaterDropOutlined";
import DeviceUnknownIcon from "@mui/icons-material/DeviceUnknown";
import { getCardStatus } from "./DeviceCardStatus";
import { AnyDevice } from "../../../api/types";
import { DeviceControls } from "./DeviceControls";
import { findDeviceDefinition, findRemoteDefinition } from "../deviceDefinitions";
import { useTranslation } from "../useTranslation";
import { RootState } from "../store/store";

interface DeviceCardProps {
    device: AnyDevice;
    status?: Record<string, any>;
    onSelect: (deviceId: string) => void;
    isReordering?: boolean;
}

const icons = {
    hub: RouterIcon,
    sensors: SensorsIcon,
    light: LightbulbIcon,
    plug: PowerOutlinedIcon,
    tv: TvIcon,
    climate: AcUnitIcon,
    bot: ToggleOffOutlinedIcon,
    curtain: CurtainsOutlinedIcon,
    shade: BlindsOutlinedIcon,
    lock: DoorFrontOutlinedIcon,
    garage: GarageOutlinedIcon,
    fan: WindPowerOutlinedIcon,
    vacuum: CleaningServicesOutlinedIcon,
    keypad: DialpadIcon,
    remote: SettingsRemoteOutlinedIcon,
    camera: VideocamOutlinedIcon,
    doorbell: DoorbellOutlinedIcon,
    frame: ImageOutlinedIcon,
    mic: MicNoneIcon,
    pet: PetsIcon,
    leak: WaterDamageOutlinedIcon,
    contact: SensorDoorOutlinedIcon,
    motion: DirectionsWalkIcon,
    purifier: AirIcon,
    thermostat: ThermostatIcon,
    humidifier: WaterDropOutlinedIcon,
};

const DeviceCardView: React.FC<DeviceCardProps> = ({ device, status: providedStatus, onSelect, isReordering = false }) => {
    const { t } = useTranslation();
    const theme = useTheme();
    const isInfraredRemote = "isInfraredRemote" in device && !!device.isInfraredRemote;
    const def = isInfraredRemote ? undefined : findDeviceDefinition(device.deviceType);
    const icon = isInfraredRemote
        ? findRemoteDefinition(("remoteType" in device && device.remoteType) || device.deviceType)?.icon ?? "remote"
        : def?.icon;
    const Icon = icon ? icons[icon] : DeviceUnknownIcon;
    const status = useSelector((state: RootState) => isInfraredRemote ? undefined : state.devices.deviceStatuses[device.deviceId]);
    const statusMetadata = useSelector((state: RootState) => isInfraredRemote ? undefined : state.devices.deviceStatusMetadata[device.deviceId]);
    const deviceStatus = isInfraredRemote ? undefined : providedStatus ?? status;

    const { header, climate, readings, useLabels } = getCardStatus(def, deviceStatus, t);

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
            <CardContent sx={{ flexGrow: 1, p: 2.5, containerType: "inline-size" }}>
                <Box sx={{
                    display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 0.5, mb: 2,
                    pr: isReordering ? 3 : 0, // Leave room for the drag handle.
                }}>
                    <ButtonBase
                        title={[device.deviceName, device.deviceType].filter(Boolean).join(" · ")}
                        onClick={() => onSelect(device.deviceId)}
                        disabled={isReordering}
                        aria-label={device.deviceName || t("Unnamed Device")}
                        sx={{
                            display: "flex",
                            alignItems: "flex-start",
                            justifyContent: "flex-start",
                            flex: 1,
                            gap: 1.5,
                            minWidth: 0,
                            overflow: "hidden",
                            textAlign: "left",
                            borderRadius: 2,
                            p: 0.5,
                            "@container (max-width: 280px)": { gap: 0.75, px: 0 },
                        }}
                    >
                        <Box
                            sx={{
                                p: 1,
                                "@container (max-width: 280px)": { p: 0.5, mt: 0.5 },
                                flexShrink: 0,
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
                        <Box sx={{ flex: 1, minWidth: 0 }}>
                            <Typography variant="subtitle1" component="div" fontWeight="bold" sx={{
                                display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical",
                                overflow: "hidden", overflowWrap: "anywhere", lineHeight: 1.45,
                                "@container (max-width: 280px)": { fontSize: 15 },
                            }}>
                                {device.deviceName || t("Unnamed Device")}
                            </Typography>
                            <Typography variant="caption" color="text.secondary" sx={{
                                display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical",
                                overflow: "hidden", overflowWrap: "anywhere",
                            }}>
                                {device.deviceType || t("Unknown device type")}
                            </Typography>
                        </Box>
                    </ButtonBase>
                    {header.length > 0 && (
                        <Box sx={{
                            // Keep the first row aligned with the device icon even when the name wraps.
                            display: "grid", gridTemplateRows: "48px", gridAutoFlow: "column", alignItems: "center",
                            columnGap: 1.25, flexShrink: 0,
                            "@container (max-width: 280px)": { columnGap: 0.75 },
                            "@container (max-width: 235px)": { gridAutoFlow: "row", justifyItems: "end" },
                        }}>
                            {header}
                        </Box>
                    )}
                </Box>

                {climate.length > 0 && (
                    <Box sx={{ display: "flex", flexWrap: "wrap", gap: 2, mb: 2, fontSize: 22, fontWeight: 700 }}>
                        {climate}
                    </Box>
                )}
                {readings.length > 0 && (
                    <Box sx={{
                        display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1, columnGap: useLabels ? 1 : 2,
                        fontSize: 14, fontWeight: useLabels ? 400 : 500, mb: 2, minHeight: useLabels ? 24 : 29,
                        "@container (max-width: 280px)": { columnGap: 1, fontSize: 13 },
                    }}>
                        {readings}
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
