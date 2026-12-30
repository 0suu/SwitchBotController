import React, { useEffect, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  LinearProgress,
  Stack,
  Typography,
} from "@mui/material";
import { AnyDevice, DeviceStatusResponseBody } from "../../../api/types";
import { AppDispatch, RootState } from "../store/store";
import {
  selectCommandErrorForDevice,
  selectIsCommandSendingForDevice,
  sendDeviceCommand,
} from "../store/slices/deviceSlice";
import { selectIsTokenValidated } from "../store/slices/settingsSlice";
import { useTranslation } from "../useTranslation";
import { useDeviceType } from "../hooks/useDeviceType";
import {
  COMMAND_PRESS,
  COMMAND_TOGGLE,
  COMMAND_TURN_OFF,
  COMMAND_TURN_ON,
  COMMAND_TYPE_COMMAND,
  DEFAULT_PARAMETER,
  type CommandType,
} from "../constants/commandConstants";
import { getConfirmCommandStorageKey } from "./device-controls/utils";
import { BotControls } from "./device-controls/BotControls";
import { PlugControls } from "./device-controls/PlugControls";
import { CurtainControls } from "./device-controls/CurtainControls";
import { LightControls } from "./device-controls/LightControls";
import { HumidifierControls } from "./device-controls/HumidifierControls";
import { FanControls } from "./device-controls/FanControls";
import { VacuumControls } from "./device-controls/VacuumControls";
import { LockControls } from "./device-controls/LockControls";
import { InfraredRemoteControls } from "./device-controls/InfraredRemoteControls";
import { DynamicControls } from "./device-controls/DynamicControls";
import { CustomCommandControls } from "./device-controls/CustomCommandControls";
import { SendCommand } from "./device-controls/DeviceControls.types";

export { getConfirmCommandStorageKey };

interface DeviceControlsProps {
  device: AnyDevice;
  status?: Partial<DeviceStatusResponseBody> | null;
  dense?: boolean;
  showCustomCommands?: boolean;
  showNightLightInstruction?: boolean;
  showChildLockControls?: boolean;
  confirmOnOffPressActions?: boolean;
  confirmationSettingReady?: boolean;
}

export const DeviceControls: React.FC<DeviceControlsProps> = ({
  device,
  status,
  dense = false,
  showCustomCommands = true,
  showNightLightInstruction = true,
  showChildLockControls = false,
  confirmOnOffPressActions,
  confirmationSettingReady: confirmationSettingReadyProp,
}) => {
  const dispatch: AppDispatch = useDispatch();
  const isSending = useSelector((state: RootState) =>
    selectIsCommandSendingForDevice(state, device.deviceId)
  );
  const deviceError = useSelector((state: RootState) =>
    selectCommandErrorForDevice(state, device.deviceId)
  );
  const isTokenValid = useSelector(selectIsTokenValidated);
  const { t } = useTranslation();

  const {
    definition,
    isInfraredRemote,
    isBot,
    isPlug,
    isCurtain,
    isLock,
    isLight,
    isRgbLighting,
    isHumidifier,
    isFan,
    isVacuum,
    hasPredefinedControls,
  } = useDeviceType(device);
  const hasSupplementalCommands = !!definition?.commands?.some(
    (command) => command.supplemental
  );
  const supplementalOnly = hasPredefinedControls && !isRgbLighting;
  const shouldRenderDynamicControls = !supplementalOnly || hasSupplementalCommands;

  const [storedConfirmation, setStoredConfirmation] = useState<{
    deviceId: string;
    enabled: boolean;
  } | null>(null);
  const [isExecutingCommand, setIsExecutingCommand] = useState(false);
  const inFlightRef = useRef(false);
  const mountedRef = useRef(false);
  const [pendingCommand, setPendingCommand] = useState<{
    deviceId: string;
    command: string;
    parameter: any;
    commandType: CommandType;
  } | null>(null);
  const [confirmationMessage, setConfirmationMessage] = useState<string | null>(null);

  const needsStoredConfirmation =
    confirmationSettingReadyProp === undefined &&
    typeof confirmOnOffPressActions !== "boolean" &&
    !isInfraredRemote &&
    definition?.requiresOnOffConfirmation === true;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    setPendingCommand(null);
    setConfirmationMessage(null);
  }, [device.deviceId]);

  useEffect(() => {
    let isActive = true;
    if (!needsStoredConfirmation) return undefined;
    setStoredConfirmation(null);
    const loadConfirmationSetting = async () => {
      try {
        const stored = await window.electronStore.get(
          getConfirmCommandStorageKey(device.deviceId)
        );
        if (!isActive) return;
        setStoredConfirmation({
          deviceId: device.deviceId,
          enabled: typeof stored === "boolean" ? stored : false,
        });
      } catch (error) {
        console.error("Failed to load confirmation setting:", error);
        if (isActive) {
          // If the preference cannot be read, fail closed and require a prompt.
          setStoredConfirmation({ deviceId: device.deviceId, enabled: true });
        }
      }
    };
    loadConfirmationSetting();
    return () => {
      isActive = false;
    };
  }, [device.deviceId, needsStoredConfirmation]);

  const resolvedConfirmOnOffPress =
    typeof confirmOnOffPressActions === "boolean"
      ? confirmOnOffPressActions
      : storedConfirmation?.deviceId === device.deviceId
        ? storedConfirmation.enabled
        : false;
  const confirmationSettingReady =
    confirmationSettingReadyProp ??
    (!needsStoredConfirmation || storedConfirmation?.deviceId === device.deviceId);

  const confirmMessageForCommand = (command: string, parameter?: unknown) => {
    switch (command) {
      case COMMAND_TURN_ON:
        return t("Confirm turn on");
      case COMMAND_TURN_OFF:
        return t("Confirm turn off");
      case COMMAND_PRESS:
        return t("Confirm press");
      case "deleteImage":
        if (parameter === "random") return t("Confirm random image deletion");
        if (parameter === "newest") return t("Confirm newest image deletion");
        if (parameter === "oldest") return t("Confirm oldest image deletion");
        return t("Delete Image");
      case "customPage":
        if (parameter === "") return t("Confirm custom page deletion");
        return t("Set custom page");
      case "customQuote":
        return t("Set today's quote");
      default:
        return t(
          definition?.commands?.find((item) => item.command === command)?.label ||
            command
        );
    }
  };

  const shouldConfirmCommand = (command: string) =>
    resolvedConfirmOnOffPress &&
    !isInfraredRemote &&
    definition?.requiresOnOffConfirmation === true &&
    (command === COMMAND_TURN_ON ||
      command === COMMAND_TURN_OFF ||
      command === COMMAND_TOGGLE ||
      command === COMMAND_PRESS);

  const executeCommand = (
    command: string,
    parameter: any,
    commandType: CommandType
  ) => {
    if (inFlightRef.current || !isTokenValid) return;
    inFlightRef.current = true;
    const finishExecution = () => {
      inFlightRef.current = false;
      if (mountedRef.current) setIsExecutingCommand(false);
    };
    try {
      const result = dispatch(
        sendDeviceCommand({
          deviceId: device.deviceId,
          command,
          parameter,
          commandType,
        })
      );
      setIsExecutingCommand(true);
      void result.then(finishExecution, finishExecution);
    } catch (error) {
      finishExecution();
      throw error;
    }
  };

  const sendCommand: SendCommand = (
    command,
    parameter = DEFAULT_PARAMETER,
    commandType = COMMAND_TYPE_COMMAND,
    requiresConfirmation = false
  ) => {
    if (inFlightRef.current || controlsDisabled) return;
    const commands = definition?.commands ?? [];
    const spec = commands.find(item => item.command === command && item.fixedParameter === parameter)
      ?? commands.find(item => item.command === command);
    if (requiresConfirmation || spec?.requiresConfirmation || spec?.sensitive || shouldConfirmCommand(command)) {
      setConfirmationMessage(confirmMessageForCommand(command, parameter));
      setPendingCommand({ deviceId: device.deviceId, command, parameter, commandType });
      return;
    }
    executeCommand(command, parameter, commandType);
  };

  const handleConfirmCancel = () => {
    setPendingCommand(null);
  };

  const handleConfirmProceed = () => {
    setPendingCommand(null);
    if (pendingCommand?.deviceId !== device.deviceId) return;
    executeCommand(
      pendingCommand.command,
      pendingCommand.parameter,
      pendingCommand.commandType
    );
  };

  const controlsDisabled =
    isSending ||
    !isTokenValid ||
    isExecutingCommand ||
    !confirmationSettingReady ||
    Boolean(pendingCommand);

  const controlProps = {
    device,
    status,
    dense,
    sendCommand,
    controlsDisabled,
    showNightLightInstruction,
    showChildLockControls,
    showCustomCommands,
  };

  if (isInfraredRemote) {
    return (
      <Box sx={{ p: dense ? 0.5 : 0, borderRadius: 1 }}>
        {isSending && <LinearProgress sx={{ mb: 1 }} />}
        {deviceError && (
          <Alert severity="error" sx={{ mb: 1 }}>
            {t(deviceError)}
          </Alert>
        )}
        <Stack spacing={dense ? 0.6 : 1.2}>
          <InfraredRemoteControls {...controlProps} />
        </Stack>
      </Box>
    );
  }

  return (
    <Box sx={{ p: dense ? 0.5 : 0, borderRadius: 1 }}>
      <Dialog
        open={Boolean(pendingCommand)}
        onClose={handleConfirmCancel}
        slotProps={{
          transition: {
            onExited: () => setConfirmationMessage(null),
          },
        }}
      >
        <DialogTitle>{t("Confirm action")}</DialogTitle>
        <DialogContent>
          <DialogContentText>
            {device.deviceName || device.deviceId}: {confirmationMessage ?? t("Confirm command")}
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={handleConfirmCancel} autoFocus>
            {t("Cancel")}
          </Button>
          <Button
            onClick={handleConfirmProceed}
            variant="contained"
          >
            {t("Confirm")}
          </Button>
        </DialogActions>
      </Dialog>
      {isSending && <LinearProgress sx={{ mb: 1 }} />}
      {deviceError && (
        <Alert severity="error" sx={{ mb: 1 }}>
          {t(deviceError)}
        </Alert>
      )}

      <Stack spacing={dense ? 0.6 : 1.2}>
        {isBot && <BotControls {...controlProps} />}
        {isPlug && <PlugControls {...controlProps} />}
        {isCurtain && <CurtainControls {...controlProps} />}
        {isLight && <LightControls {...controlProps} />}
        {isHumidifier && <HumidifierControls {...controlProps} />}
        {isFan && <FanControls {...controlProps} />}
        {isVacuum && <VacuumControls {...controlProps} />}
        {isLock && <LockControls {...controlProps} />}

        {shouldRenderDynamicControls && (
          <DynamicControls
            {...controlProps}
            supplementalOnly={supplementalOnly}
          />
        )}

        {!hasPredefinedControls && !(definition?.commands?.length) && showCustomCommands && (
          <Typography variant="body2" color="text.secondary">
            {t("No quick controls available for this device type.")}
          </Typography>
        )}

        {showCustomCommands && <CustomCommandControls {...controlProps} />}
      </Stack>
    </Box>
  );
};
