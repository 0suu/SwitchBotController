import React, { useEffect, useMemo, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import {
  Box,
  Button,
  MenuItem,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { useTranslation } from "../../useTranslation";
import { DeviceControlProps } from "./DeviceControls.types";
import { getCommandRange } from "../../deviceDefinitions";
import { CommandSlider, rangeValue } from "./CommandSlider";
import { SectionLabel } from "./utils";
import { hexToRgbParameter } from "../../utils/color";
import { useDeviceType } from "../../hooks/useDeviceType";
import { usePersistedDeviceControlState } from "../../hooks/usePersistedDeviceControlState";
import {
  COMMAND_SET_BRIGHTNESS,
  COMMAND_SET_COLOR,
  COMMAND_SET_COLOR_TEMPERATURE,
  COMMAND_TOGGLE,
  COMMAND_TURN_OFF,
  COMMAND_TURN_ON,
} from "../../constants/commandConstants";
import { AppDispatch, RootState } from "../../store/store";
import { selectIsTokenValidated } from "../../store/slices/settingsSlice";
import {
  executeScene,
  fetchScenes,
  selectNightLightSceneForDevice,
  selectSceneExecutionError,
  selectSceneIsExecuting,
  selectScenes,
  selectScenesError,
  selectScenesLoading,
  setNightLightSceneForDevice,
} from "../../store/slices/sceneSlice";

export const LightControls: React.FC<DeviceControlProps> = ({
  device,
  sendCommand,
  controlsDisabled,
  dense,
  showNightLightInstruction,
}) => {
  const { t } = useTranslation();
  const dispatch: AppDispatch = useDispatch();
  const {
    isCeilingLight,
    hasPredefinedControls,
    supportsLightToggle,
    supportsLightColor,
  } = useDeviceType(device);

  const sceneOnly = isCeilingLight && !hasPredefinedControls;
  const brightnessRange = getCommandRange(device.deviceType, COMMAND_SET_BRIGHTNESS);
  const temperatureRange = getCommandRange(device.deviceType, COMMAND_SET_COLOR_TEMPERATURE);
  const isTokenValid = useSelector(selectIsTokenValidated);

  const [draft, setDraft] = usePersistedDeviceControlState(device.deviceId, "light", {
    brightness: brightnessRange?.defaultValue ?? brightnessRange?.min ?? 0,
    colorTemp: temperatureRange?.defaultValue ?? temperatureRange?.min ?? 0,
    color: "#ffffff",
  }, { enabled: !sceneOnly });
  const { brightness, colorTemp, color } = draft;
  const rgb = hexToRgbParameter(color);

  // Night light scene logic
  const scenes = useSelector(selectScenes);
  const scenesLoading = useSelector(selectScenesLoading);
  const scenesError = useSelector(selectScenesError);
  const assignedNightLightSceneId = useSelector((state: RootState) =>
    selectNightLightSceneForDevice(state, device.deviceId)
  );
  const nightLightExecuting = useSelector((state: RootState) =>
    assignedNightLightSceneId
      ? selectSceneIsExecuting(state, assignedNightLightSceneId)
      : false
  );
  const nightLightExecutionError = useSelector((state: RootState) =>
    assignedNightLightSceneId
      ? selectSceneExecutionError(state, assignedNightLightSceneId)
      : null
  );

  const [nightLightSceneSelection, setNightLightSceneSelection] = useState<string>(
    assignedNightLightSceneId || ""
  );
  const sessionGeneration = useSelector((state: RootState) => state.scenes.sessionGeneration);

  useEffect(() => {
    setNightLightSceneSelection(assignedNightLightSceneId || "");
  }, [assignedNightLightSceneId]);

  useEffect(() => {
    if (!isCeilingLight || !isTokenValid) return;
    dispatch(fetchScenes());
  }, [dispatch, isCeilingLight, isTokenValid, sessionGeneration]);

  const nightLightScene = useMemo(
    () => scenes.find((scene) => scene.sceneId === assignedNightLightSceneId) || null,
    [assignedNightLightSceneId, scenes]
  );
  const hasScenes = scenes.length > 0;
  const nightLightSelectionChanged =
    nightLightSceneSelection !== (assignedNightLightSceneId || "");
  const nightLightButtonDisabled =
    controlsDisabled ||
    !isTokenValid ||
    !nightLightScene ||
    nightLightExecuting;
  const nightLightSaveDisabled =
    !isTokenValid ||
    scenesLoading ||
    (!hasScenes && !assignedNightLightSceneId && nightLightSceneSelection === "") ||
    (nightLightSceneSelection !== "" && !scenes.some(scene => scene.sceneId === nightLightSceneSelection)) ||
    !nightLightSelectionChanged;
  const nightLightInfoText = nightLightScene
    ? `${t("Assigned scene")}: ${nightLightScene.sceneName || t("Unnamed Scene")}`
    : showNightLightInstruction
    ? t("Assign a scene to enable the night light button.")
    : null;
  const nightLightInfoColor = nightLightScene ? "text.secondary" : "warning.main";

  const handleExecuteNightLightScene = () => {
    if (nightLightScene) {
      dispatch(executeScene(nightLightScene.sceneId));
    }
  };

  const handleSaveNightLightScene = () => {
    if (nightLightSaveDisabled) return;
    dispatch(
      setNightLightSceneForDevice({
        deviceId: device.deviceId,
        sceneId: nightLightSceneSelection || null,
      })
    );
  };

  const handleRefreshScenes = () => {
    dispatch(fetchScenes({ force: true }));
  };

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
  const compactInputWidth = dense ? 220 : 260;
  const nightLightButton = isCeilingLight && (
    <Button
      size="small"
      variant="contained"
      onClick={handleExecuteNightLightScene}
      disabled={nightLightButtonDisabled}
      fullWidth
    >
      {nightLightExecuting ? t("Executing...") : t("Night Light")}
    </Button>
  );

  return (
    <>
      {sceneOnly ? (
        <Box sx={buttonGridSx}>{nightLightButton}</Box>
      ) : (
        <>
          <SectionLabel label={t("Lighting")} dense={dense} />
          <Box sx={buttonGridSx}>
            <Button
              size="small"
              variant="contained"
              onClick={() => {
                if (isCeilingLight && brightnessRange) {
                  sendCommand(
                    COMMAND_SET_BRIGHTNESS,
                    Math.round(rangeValue(brightnessRange, brightness))
                  );
                  return;
                }
                sendCommand(COMMAND_TURN_ON);
              }}
              disabled={controlsDisabled}
              fullWidth
            >
              {t("On")}
            </Button>
            <Button
              size="small"
              variant="contained"
              color="secondary"
              onClick={() => sendCommand(COMMAND_TURN_OFF)}
              disabled={controlsDisabled}
              fullWidth
            >
              {t("Off")}
            </Button>
            {supportsLightToggle && (
              <Button
                size="small"
                variant="outlined"
                onClick={() => sendCommand(COMMAND_TOGGLE)}
                disabled={controlsDisabled}
                fullWidth
              >
                {t("Toggle")}
              </Button>
            )}
            {nightLightButton}
          </Box>
          {brightnessRange && (
            <Box sx={sliderContainerSx}>
              <CommandSlider
                range={brightnessRange}
                label={t("Brightness")}
                value={brightness}
                onChange={value => setDraft(current => ({ ...current, brightness: value }))}
                onCommit={value => sendCommand(COMMAND_SET_BRIGHTNESS, value)}
                disabled={controlsDisabled}
              />
            </Box>
          )}
          {temperatureRange && (
            <Box sx={sliderContainerSx}>
              <CommandSlider
                range={temperatureRange}
                label={t("Color temperature")}
                value={colorTemp}
                onChange={value => setDraft(current => ({ ...current, colorTemp: value }))}
                onCommit={value => sendCommand(COMMAND_SET_COLOR_TEMPERATURE, value)}
                disabled={controlsDisabled}
              />
            </Box>
          )}
          {supportsLightColor && (
            <Stack
              direction="row"
              spacing={1}
              alignItems="center"
              sx={{ width: "100%", maxWidth: maxControlWidth }}
            >
              <TextField
                label={t("Color (#RRGGBB)")}
                size="small"
                value={color}
                error={!rgb}
                helperText={!rgb && t("Enter a color in #RRGGBB format")}
                onChange={(e) =>
                  setDraft((current) => ({ ...current, color: e.target.value }))
                }
                sx={{ minWidth: 0, flex: 1, maxWidth: compactInputWidth }}
              />
              <Button
                size="small"
                variant="outlined"
                disabled={controlsDisabled || !rgb}
                onClick={() => {
                  if (rgb) sendCommand(COMMAND_SET_COLOR, rgb);
                }}
              >
                {t("Apply")}
              </Button>
            </Stack>
          )}
        </>
      )}
      {isCeilingLight && (
        <Stack spacing={0.25} sx={{ width: "100%", maxWidth: maxControlWidth }}>
          {nightLightInfoText && (
            <Typography variant="caption" color={nightLightInfoColor}>
              {nightLightInfoText}
            </Typography>
          )}
          {assignedNightLightSceneId && !nightLightScene && (
            <Typography variant="caption" color="error">
              {t("The assigned scene is not available. Refresh scenes or reassign.")}
            </Typography>
          )}
          {nightLightExecutionError && (
            <Typography variant="caption" color="error">
              {t(nightLightExecutionError)}
            </Typography>
          )}
        </Stack>
      )}
      {isCeilingLight && !dense && (
        <Stack spacing={0.75} sx={{ width: "100%", maxWidth: maxControlWidth }}>
          <SectionLabel label={t("Night light button settings")} dense={dense} />
          <TextField
            select
            size="small"
            label={t("Assign scene")}
            value={nightLightSceneSelection}
            onChange={(e) => setNightLightSceneSelection(e.target.value)}
            disabled={
              !isTokenValid ||
              scenesLoading ||
              (!hasScenes && !assignedNightLightSceneId)
            }
            helperText={
              hasScenes
                ? t("Select a scene to run when pressing the night light button.")
                : t("No scenes found. Create a manual scene in the SwitchBot app.")
            }
          >
            <MenuItem value="">{t("No scene assigned")}</MenuItem>
            {scenes.map((scene) => (
              <MenuItem key={scene.sceneId} value={scene.sceneId}>
                {scene.sceneName || t("Unnamed Scene")}
              </MenuItem>
            ))}
          </TextField>
          <Stack direction="row" spacing={1}>
            <Button
              variant="contained"
              size="small"
              onClick={handleSaveNightLightScene}
              disabled={nightLightSaveDisabled}
            >
              {t("Save assignment")}
            </Button>
            <Button
              variant="outlined"
              size="small"
              onClick={handleRefreshScenes}
              disabled={scenesLoading || !isTokenValid}
            >
              {scenesLoading ? t("Loading scenes...") : t("Reload scenes")}
            </Button>
          </Stack>
          {scenesError && (
            <Typography variant="caption" color="error">
              {t(scenesError)}
            </Typography>
          )}
        </Stack>
      )}
    </>
  );
};
