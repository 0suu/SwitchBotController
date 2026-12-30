import React, { useState } from "react";
import {
  Button,
  Chip,
  Divider,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useTranslation } from "../../useTranslation";
import { DeviceControlProps } from "./DeviceControls.types";
import { useDeviceType } from "../../hooks/useDeviceType";
import { getSensitiveCommandInput, optionFor, parseCommandJson } from "../../deviceDefinitions";
import {
  COMMAND_TYPE_COMMAND,
  COMMAND_TYPE_CUSTOMIZE,
  DEFAULT_PARAMETER,
  type CommandType,
} from "../../constants/commandConstants";

export const CustomCommandControls: React.FC<DeviceControlProps> = ({
  device,
  sendCommand,
  controlsDisabled,
  dense,
}) => {
  const { t } = useTranslation();
  const { definition, isInfraredRemote } = useDeviceType(device);
  const [customCommand, setCustomCommand] = useState("");
  const [parameterInput, setParameterInput] = useState<string>();
  const [parameterError, setParameterError] = useState("");
  const [customCommandType, setCustomCommandType] = useState<CommandType>(
    COMMAND_TYPE_COMMAND
  );

  const maxControlWidth = dense ? 360 : 520;
  const command = customCommand.trim();
  const sensitiveInput = isInfraredRemote ? undefined : getSensitiveCommandInput(command);
  const declared = definition?.commands?.find(item => item.command === command);
  const spec = sensitiveInput ?? declared?.parameter;
  const noParameter = !isInfraredRemote && !!declared && !spec && declared.fixedParameter === undefined;
  const stationText = spec?.type === "text" && (command === "customPage" || command === "customQuote");
  // Switching from a quote to a single-line input must not send invisible line breaks.
  const customParameter = noParameter ? DEFAULT_PARAMETER : stationText ? parameterInput ?? "" : (parameterInput ?? DEFAULT_PARAMETER).replace(/[\r\n]/g, "");

  const handleSend = () => {
    // An empty page is an explicit clear request. Other commands use the API default.
    const clearPage = stationText && command === "customPage" && customParameter === "";
    if (spec?.type === "text" && !clearPage) {
      if ((spec.required || stationText) && !customParameter.trim()) {
        setParameterError(command === "customPage"
          ? t("Use up to 300 bytes without line breaks. To clear the page, leave the parameter empty and confirm.")
          : t("Enter a value before sending this command."));
        return;
      }
      if (spec.validate && !spec.validate(customParameter)) {
        setParameterError(stationText && command === "customPage"
          ? t("Use up to 300 bytes without line breaks. To clear the page, leave the parameter empty and confirm.")
          : t(spec.helperText || "Enter a value within the allowed range."));
        return;
      }
    }
    let parameter: unknown = clearPage ? "" : customParameter || DEFAULT_PARAMETER;
    if (spec?.type === "text" && spec.parseAsJson) {
      const parsed = parseCommandJson(command, spec, customParameter);
      if (!parsed.valid) {
        setParameterError(t(parsed.message));
        return;
      }
      parameter = parsed.value;
    } else if (spec?.type === "text" && spec.mapValue) {
      parameter = spec.mapValue(customParameter);
    } else if (spec?.type === "enum") {
      const option = optionFor(command, spec, customParameter);
      if (!option) {
        setParameterError(t("Enter one of {values}.").replace("{values}", spec.options.map(option => option.value).join(" / ")));
        return;
      }
      parameter = spec.mapValue ? spec.mapValue(option.value) : option.value;
    } else if (spec?.type === "range" && spec.parseAsJson) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(customParameter);
      } catch {
        parsed = undefined;
      }
      if (!spec.validateJson?.(parsed)) {
        setParameterError(t("Enter a valid JSON command parameter."));
        return;
      }
      parameter = parsed;
    } else if (spec?.type === "range") {
      const raw = customParameter.trim();
      const number = Number(raw);
      const preset = spec.presets?.some(item => item.parameter(spec.defaultValue ?? spec.min) === raw);
      const encodedCurtainPosition = command === "setPosition" && /^0,(?:0|1|ff),(?:0|[1-9]\d?|100)$/.test(raw);
      if (preset || (spec.mapValue && encodedCurtainPosition)) {
        // Keep string presets and the API's legacy Curtain encoding intact.
        parameter = raw;
      } else if (!/^-?\d+$/.test(raw) || number < spec.min || number > spec.max) {
        setParameterError(t("Enter a value within the allowed range."));
        return;
      } else {
        parameter = spec.mapValue ? spec.mapValue(number) : number;
      }
    }
    setParameterError("");
    sendCommand(command, parameter, isInfraredRemote ? customCommandType : undefined, !!sensitiveInput);
  };

  return (
    <>
      <Divider>
        <Chip label={t("Custom command")} size="small" />
      </Divider>
      <Stack spacing={1} sx={{ width: "100%", maxWidth: maxControlWidth }}>
        <TextField
          label={t("Command name")}
          size="small"
          value={customCommand}
          onChange={(e) => {
            setCustomCommand(e.target.value);
            setParameterError("");
          }}
          placeholder={
            isInfraredRemote ? t("e.g. customButtonName") : t("e.g. toggle, refresh")
          }
          fullWidth
        />
        <TextField
          label={t("Parameter")}
          size="small"
          value={customParameter}
          disabled={noParameter}
          error={Boolean(parameterError)}
          helperText={parameterError || undefined}
          multiline={stationText}
          onChange={(e) => {
            setParameterInput(e.target.value);
            setParameterError("");
          }}
          placeholder={
            isInfraredRemote
              ? t("default or command-specific")
              : t("default, 0,ff,50, etc.")
          }
          fullWidth
        />
        {isInfraredRemote && (
          <TextField
            select
            label={t("Command type")}
            size="small"
            value={customCommandType}
            onChange={(e) =>
              setCustomCommandType(e.target.value as CommandType)
            }
          >
            <MenuItem value={COMMAND_TYPE_COMMAND}>{t("command")}</MenuItem>
            <MenuItem value={COMMAND_TYPE_CUSTOMIZE}>
              {t("customize (for user-defined buttons)")}
            </MenuItem>
          </TextField>
        )}
        <Button
          variant="outlined"
          size="small"
          disabled={!customCommand.trim() || controlsDisabled}
          onClick={handleSend}
        >
          {t("Send custom command")}
        </Button>
        <Typography variant="caption" color="text.secondary">
          {isInfraredRemote
            ? t("For customized infrared buttons, set command type to customize.")
            : t(
                "Sends directly to SwitchBot API. Keep parameters consistent with your device specification."
              )}
        </Typography>
      </Stack>
    </>
  );
};
