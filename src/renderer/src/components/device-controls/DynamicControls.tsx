import React, { useMemo, useState } from "react";
import {
  Box,
  Button,
  MenuItem,
  Slider,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { DeviceControlProps } from "./DeviceControls.types";
import { LightColorInput } from "./LightColorInput";
import { CommandSlider } from "./CommandSlider";
import { SectionLabel } from "./utils";
import { useDeviceType } from "../../hooks/useDeviceType";
import { DeviceCommandDefinition, ParameterSpec } from "../../deviceDefinitions";
import {
  COMMAND_TYPE_COMMAND,
  COMMAND_TOGGLE,
  COMMAND_TURN_ON,
  COMMAND_TURN_OFF,
  COMMAND_SET_COLOR,
  DEFAULT_PARAMETER,
} from "../../constants/commandConstants";
import { usePersistedDeviceControlState } from "../../hooks/usePersistedDeviceControlState";
import { useTranslation } from "../../useTranslation";

interface DynamicControlsProps extends DeviceControlProps {
  supplementalOnly?: boolean;
}

export const DynamicControls: React.FC<DynamicControlsProps> = ({
  device,
  sendCommand,
  controlsDisabled,
  dense,
  supplementalOnly = false,
}) => {
  const { t } = useTranslation();
  const { definition, isHiddenByDefinition, isRgbLighting } = useDeviceType(device);
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});
  const isSensitiveCommand = (command: DeviceCommandDefinition) =>
    command.sensitive === true;
  const cmds = useMemo(() => {
    const commands = definition?.commands || [];
    if (isRgbLighting) {
      // LightControls renders the shared power row and night-light assignments.
      return commands.filter(({ command }) =>
        command !== COMMAND_TURN_ON && command !== COMMAND_TURN_OFF && command !== COMMAND_TOGGLE);
    }
    return supplementalOnly
      ? commands.filter((command) => command.supplemental)
      : commands;
  }, [definition, isRgbLighting, supplementalOnly]);
  const hasDynamicControls = cmds.length > 0 && !isHiddenByDefinition;
  const persistParameters = !cmds.some(isSensitiveCommand);
  const legacyState = useMemo(() => {
    if (!persistParameters) return undefined;
    const mappings = definition?.key === "rgbicwwStripLight"
      ? { brightness: "setBrightness", colorTemp: "setColorTemperature", color: "setColor" }
      : definition?.key === "rgbicwwCeilingLight"
        ? { brightness: "setMainLightBrightness", colorTemp: "setMainLightColorTemp", color: "setColorLightRGB" }
        : definition?.key === "fan2Pro"
          ? { fanSpeed: "setWindSpeed" }
          : undefined;
    if (!mappings) return undefined;

    return {
      namespace: definition?.key === "fan2Pro" ? "fan" : "light",
      migrate: (storedValue: unknown) => {
        if (!storedValue || typeof storedValue !== "object" || Array.isArray(storedValue)) return {};
        const stored = storedValue as Record<string, unknown>;
        const migrated: Record<string, unknown> = {};
        for (const [legacyKey, commandKey] of Object.entries(mappings)) {
          const value = stored[legacyKey];
          const command = cmds.find((item) => (item.id ?? item.command) === commandKey);
          if (value === undefined || !command?.parameter) continue;

          const spec = command.parameter;
          if (spec.type === "range" && typeof value === "number" && Number.isInteger(value) && value >= spec.min && value <= spec.max) {
            migrated[commandKey] = value;
          } else if (spec.type === "text" && typeof value === "string") {
            if (!spec.validate || spec.validate(value)) migrated[commandKey] = value;
          }
        }
        return migrated;
      },
    };
  }, [cmds, definition?.key, persistParameters]);
  const defaultDynamicParams = useMemo(() => {
    const defaults: Record<string, any> = {};
    cmds.forEach((cmd) => {
      const param = cmd.parameter;
      if (!param || cmd.fixedParameter !== undefined) return;
      const key = cmd.id ?? cmd.command;
      if (param.type === "range" && param.defaultValue !== undefined)
        defaults[key] = param.defaultValue;
      if (param.type === "enum" && param.defaultValue !== undefined)
        defaults[key] = param.defaultValue;
      if (param.type === "text" && param.defaultValue !== undefined)
        defaults[key] = isSensitiveCommand(cmd) ? "" : param.defaultValue;
    });
    return defaults;
  }, [cmds]);
  const [dynamicParams, setDynamicParams] = usePersistedDeviceControlState(
    device.deviceId,
    "dynamicControls",
    defaultDynamicParams,
    { persist: persistParameters, enabled: hasDynamicControls, legacyState }
  );
  const maxControlWidth = dense ? 360 : 520;

  const resolveParameterValue = (cmd: DeviceCommandDefinition):
    | { valid: true; value: any }
    | { valid: false; message: string } => {
    if (cmd.fixedParameter !== undefined) {
      return { valid: true, value: cmd.fixedParameter };
    }
    const spec = cmd.parameter;
    if (!spec || spec.type === "none") {
      return { valid: true, value: DEFAULT_PARAMETER };
    }
    const key = cmd.id ?? cmd.command;
    const raw = dynamicParams[key];
    if (spec.type === "range") {
      const numVal = Number(raw);
      if (raw === "" || raw === null || !Number.isFinite(numVal) || numVal < spec.min || numVal > spec.max) {
        return { valid: false, message: t("Enter a value within the allowed range.") };
      }
      const mapped = spec.mapValue ? spec.mapValue(numVal) : numVal;
      return { valid: true, value: mapped };
    }
    if (spec.type === "enum") {
      const value = raw ?? spec.defaultValue;
      if (!spec.options.some((option) => String(option.value) === String(value))) {
        return { valid: false, message: t("Choose a valid option.") };
      }
      return { valid: true, value };
    }
    if (spec.type === "text") {
      const textValue = raw ?? spec.defaultValue ?? "";
      if (
        (spec.required || isSensitiveCommand(cmd)) &&
        (typeof textValue !== "string" || !textValue.trim())
      ) {
        return { valid: false, message: t("Enter a value before sending this command.") };
      }
      if (spec.validate && (typeof textValue !== "string" || !spec.validate(textValue))) {
        return { valid: false, message: t(spec.helperText || "Enter a value within the allowed range.") };
      }
      if (spec.parseAsJson) {
        try {
          const parsed = JSON.parse(textValue || "{}");
          if (isSensitiveCommand(cmd)) {
            const validationError = validateSensitiveParameter(cmd.command, parsed);
            if (validationError) {
              return { valid: false, message: validationError };
            }
          }
          return { valid: true, value: parsed };
        } catch (e) {
          return { valid: false, message: t("Enter valid JSON before sending this command.") };
        }
      }
      const value = raw ?? spec.defaultValue ?? DEFAULT_PARAMETER;
      return { valid: true, value: spec.mapValue ? spec.mapValue(value) : value };
    }
    return { valid: true, value: raw ?? DEFAULT_PARAMETER };
  };

  const specNeedsMargin = (spec?: ParameterSpec) => !!spec && spec.type !== "none";

  const validateSensitiveParameter = (command: string, value: any) => {
    if (command !== "createKey" && command !== "deleteKey") return null;
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return t("Enter all required keypad details before sending.");
    }
    if (command === "deleteKey") {
      const id = value.id;
      const validId =
        (typeof id === "string" && id.trim().length > 0) ||
        (typeof id === "number" && Number.isSafeInteger(id) && id > 0);
      return validId ? null : t("Enter a keypad passcode ID before deleting.");
    }

    const nameIsValid = typeof value.name === "string" && value.name.trim().length > 0;
    const passcodeTypeIsValid = ["permanent", "timeLimit", "disposable", "urgent"].includes(value.type);
    const passcodeIsValid = typeof value.password === "string" && /^\d{6,12}$/.test(value.password);
    if (!nameIsValid || !passcodeTypeIsValid) {
      return t("Enter all required keypad details before sending.");
    }
    if (!passcodeIsValid) {
      return t("Enter a 6 to 12 digit keypad passcode.");
    }
    if (value.type === "timeLimit" || value.type === "disposable") {
      const isTenDigitTimestamp = (timestamp: unknown) =>
        typeof timestamp === "number" &&
        Number.isInteger(timestamp) &&
        timestamp >= 1_000_000_000 &&
        timestamp <= 9_999_999_999;
      if (
        !isTenDigitTimestamp(value.startTime) ||
        !isTenDigitTimestamp(value.endTime) ||
        value.endTime <= value.startTime
      ) {
        return t("Enter valid 10 digit start and end times for this passcode.");
      }
    }
    return null;
  };

  const renderParameterControl = (cmd: DeviceCommandDefinition) => {
    const spec = cmd.parameter;
    if (!spec || spec.type === "none" || cmd.fixedParameter !== undefined) return null;
    const key = cmd.id ?? cmd.command;
    const value = dynamicParams[key] ?? (isSensitiveCommand(cmd) ? "" : spec.defaultValue) ?? "";
    const validationError = validationErrors[key];
    if (spec.type === "range") {
      return (
        <Stack spacing={0.5} sx={{ width: "100%", maxWidth: maxControlWidth }}>
          <Typography variant="caption" color="text.secondary">
            {t(cmd.label)} · {spec.displayFormatter?.(Number(value)) ?? String(value) + (spec.unit ?? "")}
          </Typography>
          <Slider
            size="small"
            min={spec.min}
            max={spec.max}
            step={spec.step || 1}
            value={Number(value)}
            onChange={(_, v) => {
              setDynamicParams((prev) => ({
                ...prev,
                [key]: v as number,
              }));
              setValidationErrors((prev) => ({ ...prev, [key]: "" }));
            }}
            valueLabelDisplay="auto"
            aria-label={t(cmd.label)}
            disabled={controlsDisabled}
          />
        </Stack>
      );
    }
    if (spec.type === "enum") {
      const toTypedValue = (val: unknown) =>
        spec.options.find(option => String(option.value) === String(val))?.value;
      return (
        <TextField
          select
          size="small"
          label={t(cmd.label)}
          value={value}
          onChange={(e) => {
            setDynamicParams((prev) => ({
              ...prev,
              [key]: toTypedValue(e.target.value),
            }));
            setValidationErrors((prev) => ({ ...prev, [key]: "" }));
          }}
          fullWidth
          sx={{ maxWidth: maxControlWidth }}
        >
          {spec.options.map((opt) => (
            <MenuItem key={String(opt.value)} value={opt.value}>
              {t(opt.label)}
            </MenuItem>
          ))}
        </TextField>
      );
    }
    if (spec.type === "text") {
      return (
        <TextField
          label={t(cmd.label)}
          size="small"
          value={value}
          error={Boolean(validationError)}
          onChange={(e) => {
            setDynamicParams((prev) => ({ ...prev, [key]: e.target.value }));
            setValidationErrors((prev) => ({ ...prev, [key]: "" }));
          }}
          autoComplete={isSensitiveCommand(cmd) ? "off" : undefined}
          placeholder={spec.placeholder && t(spec.placeholder)}
          helperText={validationError || (spec.helperText && t(spec.helperText))}
          required={spec.required}
          fullWidth
          multiline={spec.multiline}
          sx={{ maxWidth: maxControlWidth }}
        />
      );
    }
    return null;
  };

  if (!hasDynamicControls || cmds.length === 0) return null;

  return (
    <Stack spacing={dense ? 0.6 : 1.2}>
      {!isRgbLighting && <SectionLabel label={t("Controls")} dense={dense} />}
      <Stack spacing={dense ? 0.5 : 1}>
        {cmds.map((cmd) => {
          const key = cmd.id ?? cmd.command;
          const spec = cmd.parameter;
          if (isRgbLighting && spec?.type === "range") {
            return (
              <Box key={key} sx={{ width: "100%", maxWidth: maxControlWidth }}>
                <CommandSlider
                  range={spec}
                  label={t(cmd.label)}
                  value={dynamicParams[key]}
                  disabled={controlsDisabled}
                  onChange={value => setDynamicParams(previous => ({ ...previous, [key]: value }))}
                  onCommit={value => sendCommand(cmd.command, value)}
                />
              </Box>
            );
          }
          if (isRgbLighting && cmd.command === COMMAND_SET_COLOR) {
            const resolved = resolveParameterValue(cmd);
            return (
              <LightColorInput
                key={key}
                value={dynamicParams[key] ?? ""}
                dense={dense}
                disabled={controlsDisabled}
                error={resolved.valid ? undefined : resolved.message}
                onChange={value => setDynamicParams(previous => ({ ...previous, [key]: value }))}
                onApply={() => { if (resolved.valid) sendCommand(cmd.command, resolved.value); }}
              />
            );
          }
          return (
            <Box
              key={key}
              sx={{
                borderBottom: "1px dashed rgba(255,255,255,0.12)",
                pb: dense ? 0.5 : 1,
                mb: dense ? 0.5 : 1,
              }}
            >
              {renderParameterControl(cmd)}
              <Button
                size="small"
                variant="contained"
                sx={{ mt: specNeedsMargin(cmd.parameter) ? 0.5 : 0 }}
                disabled={controlsDisabled}
                onClick={() => {
                  const resolved = resolveParameterValue(cmd);
                  if (!resolved.valid) {
                    setValidationErrors((prev) => ({ ...prev, [key]: resolved.message }));
                    return;
                  }
                  setValidationErrors((prev) => ({ ...prev, [key]: "" }));
                  sendCommand(
                    cmd.command,
                    resolved.value,
                    cmd.commandType || COMMAND_TYPE_COMMAND,
                    cmd.requiresConfirmation || isSensitiveCommand(cmd)
                  );
                }}
              >
                {t(cmd.label)}
              </Button>
            </Box>
          );
        })}
      </Stack>
    </Stack>
  );
};
