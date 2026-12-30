import React, { useEffect, useRef, useState } from "react";
import { useDispatch, useSelector, useStore } from "react-redux";
import Typography from "@mui/material/Typography";
import Container from "@mui/material/Container";
import Button from "@mui/material/Button";
import Box from "@mui/material/Box";
import CircularProgress from "@mui/material/CircularProgress";
import Alert from "@mui/material/Alert";
import Paper from "@mui/material/Paper";
import Grid from "@mui/material/Grid";
import Card from "@mui/material/Card";
import CardContent from "@mui/material/CardContent";
import IconButton from "@mui/material/IconButton";
import Switch from "@mui/material/Switch";
import FormControlLabel from "@mui/material/FormControlLabel";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import RefreshIcon from "@mui/icons-material/Refresh";

import { AppDispatch, RootState } from "../store/store";
import {
  API_RATE_LIMIT_ERROR,
  fetchDeviceStatus,
  selectDeviceByIdFromList,
  selectDeviceStatusById,
  selectDeviceStatusMetadataById,
  clearDeviceCommandError,
} from "../store/slices/deviceSlice";
import { selectIsTokenValidated } from "../store/slices/settingsSlice";
import { DeviceControls, getConfirmCommandStorageKey } from "./DeviceControls";
import { useTranslation } from "../useTranslation";
import { getDetailReadings, supportsDeviceStatus, supportsOnOffConfirmation } from "../deviceDefinitions";

interface DeviceDetailScreenProps {
  deviceId: string | null;
  onBack: () => void;
}

export const DeviceDetailScreen: React.FC<DeviceDetailScreenProps> = ({ deviceId, onBack }) => {
  const dispatch: AppDispatch = useDispatch();
  const store = useStore<RootState>();
  const { t } = useTranslation();
  const deviceDetails = useSelector((state: RootState) => deviceId ? selectDeviceByIdFromList(state, deviceId) : null);
  const status = useSelector((state: RootState) => deviceId ? selectDeviceStatusById(state, deviceId) : undefined);
  const statusMetadata = useSelector((state: RootState) => deviceId ? selectDeviceStatusMetadataById(state, deviceId) : undefined);
  const isLoadingStatus = useSelector((state: RootState) => !!(deviceId && state.devices.statusRequestIds[deviceId]));
  const polling = useSelector((state: RootState) => state.devices.pollRequestId !== null);
  const retryAt = useSelector((state: RootState) => state.devices.pollingRetryAt);
  const isTokenValid = useSelector(selectIsTokenValidated);
  const isVirtualRemote = deviceDetails ? !!(deviceDetails as any).isInfraredRemote : false;
  const supportsStatusApi = !!deviceDetails && supportsDeviceStatus(deviceDetails.deviceType, isVirtualRemote);
  const cloudServiceDisabled = supportsStatusApi && (deviceDetails as any).enableCloudService === false;
  const canFetchStatus = supportsStatusApi && !cloudServiceDisabled;
  const waitingForStatus = canFetchStatus && isTokenValid && !status && !isLoadingStatus;
  const statusError = statusMetadata?.lastError ||
    (waitingForStatus && retryAt > Date.now() ? API_RATE_LIMIT_ERROR : null);
  const deferredEntry = useRef<{ until: number; metadata: typeof statusMetadata } | null>(null);
  const showLoading = isLoadingStatus || (waitingForStatus && polling && !statusError);
  const [confirmationPreference, setConfirmationPreference] = useState<{
    deviceId: string | null;
    enabled: boolean;
    loaded: boolean;
    saving: boolean;
    error: "load" | "save" | "memory" | null;
  }>({ deviceId: null, enabled: true, loaded: false, saving: false, error: null });
  const currentDeviceIdRef = useRef(deviceId);
  currentDeviceIdRef.current = deviceId;
  const supportsConfirmToggle = !!deviceDetails && supportsOnOffConfirmation(deviceDetails.deviceType, isVirtualRemote);
  const confirmationSettingReady =
    confirmationPreference.deviceId === deviceId && confirmationPreference.loaded;
  const confirmOnOffPressActions = confirmationSettingReady
    ? confirmationPreference.enabled
    : true;

  useEffect(() => {
    if (deviceId && isTokenValid && canFetchStatus) {
      const devices = store.getState().devices;
      // Leave queued requests to the poll, but refresh already processed devices on entry.
      const queued = !devices.pollingRetryAt && devices.pollRequestId !== null &&
        devices.deviceStatusMetadata[deviceId]?.completedPollId !== devices.pollRequestId;
      if (!queued && !devices.statusRequestIds[deviceId]) {
        if (Date.now() < devices.pollingRetryAt) {
          deferredEntry.current = { until: devices.pollingRetryAt, metadata: devices.deviceStatusMetadata[deviceId] };
        } else {
          dispatch(fetchDeviceStatus(deviceId));
        }
      }
      dispatch(clearDeviceCommandError(deviceId));
    }
    return () => {
      deferredEntry.current = null;
      if (deviceId) dispatch(clearDeviceCommandError(deviceId));
    };
  }, [dispatch, deviceId, isTokenValid, canFetchStatus, store]);

  useEffect(() => {
    const delay = retryAt - Date.now();
    if (!deviceId || !canFetchStatus || !isTokenValid || isLoadingStatus || !retryAt) return;
    // Only resume this device's deferred request. A different device can hit 429 after ours succeeds.
    const deferred = deferredEntry.current;
    const waitingOnEntry = deferred?.until === retryAt && deferred.metadata === statusMetadata;
    if (!waitingOnEntry && (delay <= 0 || statusError !== API_RATE_LIMIT_ERROR)) return;
    const timer = window.setTimeout(() => {
      const devices = store.getState().devices;
      if (devices.pollingRetryAt === retryAt && !devices.statusRequestIds[deviceId] &&
          devices.deviceStatusMetadata[deviceId] === statusMetadata) {
        dispatch(fetchDeviceStatus(deviceId));
      }
    }, Math.max(0, delay));
    return () => window.clearTimeout(timer);
  }, [deviceId, dispatch, retryAt, store, canFetchStatus, isTokenValid, isLoadingStatus, statusError, statusMetadata]);

  useEffect(() => {
    let isActive = true;
    if (!deviceId || !supportsConfirmToggle) {
      setConfirmationPreference({
        deviceId: null,
        enabled: true,
        loaded: false,
        saving: false,
        error: null,
      });
      return () => { isActive = false; };
    }

    setConfirmationPreference({
      deviceId,
      enabled: true,
      loaded: false,
      saving: false,
      error: null,
    });
    const loadConfirmationSetting = async () => {
      try {
        const key = getConfirmCommandStorageKey(deviceId);
        const stored = await window.electronStore.get(key);
        if (!isActive) return;
        setConfirmationPreference({
          deviceId,
          enabled: typeof stored === "boolean" ? stored : false,
          loaded: true,
          saving: false,
          error: window.electronStore.isMemoryOnly?.(key) ? "memory" : null,
        });
      } catch (error) {
        console.error("Failed to load confirmation setting:", error);
        if (isActive) {
          setConfirmationPreference({
            deviceId,
            enabled: true,
            loaded: true,
            saving: false,
            error: "load",
          });
        }
      }
    };
    void loadConfirmationSetting();
    return () => {
      isActive = false;
    };
  }, [deviceId, supportsConfirmToggle]);

  const handleRefreshStatus = () => {
    if (deviceId && isTokenValid && canFetchStatus) dispatch(fetchDeviceStatus(deviceId));
  };

  const handleConfirmToggleChange = async (_event: React.ChangeEvent<HTMLInputElement>, checked: boolean) => {
    if (!deviceId || !confirmationSettingReady || confirmationPreference.saving) return;
    const targetDeviceId = deviceId;
    setConfirmationPreference((current) => ({ ...current, saving: true, error: null }));
    try {
      const result = await window.electronStore.set(
        getConfirmCommandStorageKey(targetDeviceId),
        checked
      );
      if (result && !result.success && !result.memoryOnly) {
        throw new Error(result.error || "Failed to save confirmation setting");
      }
      if (currentDeviceIdRef.current !== targetDeviceId) return;
      setConfirmationPreference({
        deviceId: targetDeviceId,
        enabled: checked,
        loaded: true,
        saving: false,
        error: result?.memoryOnly ? "memory" : null,
      });
    } catch (error) {
      console.error("Failed to save confirmation setting:", error);
      if (currentDeviceIdRef.current === targetDeviceId) {
        setConfirmationPreference((current) => ({
          ...current,
          saving: false,
          error: "save",
        }));
      }
    }
  };

  if (!deviceId) {
    return (
      <Container sx={{ mt: 4 }}>
        <Alert severity="warning">{t("No device selected.")}</Alert>
        <Button onClick={onBack} sx={{ mt: 2 }} startIcon={<ArrowBackIcon />}>
          {t("Back to List")}
        </Button>
      </Container>
    );
  }
  const deviceName = deviceDetails?.deviceName || deviceId;

  return (
    <Container maxWidth="md" sx={{ mt: 2 }}>
      <Box sx={{ display: "flex", alignItems: "center", mb: 4, flexWrap: "wrap", rowGap: 2 }}>
        <IconButton aria-label={t("Back to List")} onClick={onBack} sx={{ mr: 2 }}>
          <ArrowBackIcon />
        </IconButton>
        <Box sx={{ flexGrow: 1, minWidth: 0, overflowWrap: "anywhere" }}>
          <Typography variant="h4" fontWeight="bold">
            {deviceName}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            ID {deviceId} · {t("Type")} {deviceDetails?.deviceType || t("Unknown device type")}
          </Typography>
        </Box>
        <Button
          variant="outlined"
          startIcon={<RefreshIcon />}
          onClick={handleRefreshStatus}
          disabled={isLoadingStatus || !isTokenValid || !canFetchStatus}
        >
          {t("Refresh Status")}
        </Button>
      </Box>

      {/* Command Panel */}
      {deviceDetails && isTokenValid && (
        <Paper elevation={0} variant="outlined" sx={{ p: 3, mb: 4, borderRadius: 4 }}>
          <Typography variant="h6" gutterBottom fontWeight="bold">
            {t("Controls")}
          </Typography>
          {supportsConfirmToggle && (
            <Box sx={{ mb: 2 }}>
              <FormControlLabel
                control={(
                  <Switch
                    checked={confirmOnOffPressActions}
                    onChange={handleConfirmToggleChange}
                    disabled={!confirmationSettingReady || confirmationPreference.saving}
                    inputProps={{ "aria-label": t("Confirm on/off/press actions") }}
                  />
                )}
                label={t("Confirm on/off/press actions")}
              />
              <Typography variant="caption" color="text.secondary" sx={{ display: "block", ml: 1.5 }}>
                {t("Show confirmation dialog before executing on/off/press actions.")}
              </Typography>
              {confirmationPreference.error && (
                <Alert severity="warning" sx={{ mt: 1 }}>
                  {t(
                    confirmationPreference.error === "load"
                      ? "Confirmation setting could not be loaded. Commands will require confirmation."
                      : confirmationPreference.error === "memory"
                        ? "Confirmation setting applies only to this tab."
                        : "Confirmation setting could not be saved. The previous setting is still active."
                  )}
                </Alert>
              )}
            </Box>
          )}
          <DeviceControls
            device={deviceDetails}
            status={status}
            showCustomCommands
            showChildLockControls
            confirmOnOffPressActions={supportsConfirmToggle ? confirmOnOffPressActions : undefined}
            confirmationSettingReady={
              !supportsConfirmToggle ||
              (confirmationSettingReady && !confirmationPreference.saving)
            }
          />
        </Paper>
      )}

      {/* Status Display */}
      <Typography variant="h5" fontWeight="bold" sx={{ mb: 2 }}>
        {t("Device Status")}
      </Typography>

      {!canFetchStatus && (
        <Alert severity="info" sx={{ mb: 2 }}>
          {isVirtualRemote
            ? t("Status API is not available for virtual infrared remotes. Use the controls above to send commands.")
            : cloudServiceDisabled
              ? t("Cloud service is disabled for this device. Enable it in the SwitchBot app to view status.")
              : t("Status API is not available for this device type.")}
        </Alert>
      )}

      {!isVirtualRemote && showLoading && (
        <Box sx={{ display: "flex", justifyContent: "center", my: status ? 1 : 4 }}>
          <CircularProgress size={status ? 20 : 40} />
          <Typography sx={{ ml: 2 }}>{t("Loading status...")}</Typography>
        </Box>
      )}

      {!isVirtualRemote && statusError && (
        <Alert severity={status ? "warning" : "error"} sx={{ mb: 2 }}>
          {t(status ? "Showing the last successful status because the latest update failed." : "Error fetching status:")} {!isLoadingStatus && t(statusError)}
          {statusMetadata?.lastFetched && (
            <Typography variant="caption" display="block">
              {t("Last successful update:")} {new Date(statusMetadata.lastFetched).toLocaleString()}
            </Typography>
          )}
        </Alert>
      )}

      {canFetchStatus && status && (
        <Grid container spacing={2}>
          {getDetailReadings(deviceDetails?.deviceType, status).map(({ key, label, value }) => (
            <Grid size={{ xs: 12, sm: 6, md: 4 }} key={key}>
              <Card variant="outlined" sx={{ height: "100%", borderRadius: 3 }}>
                <CardContent>
                  <Typography variant="caption" color="text.secondary" textTransform="uppercase" fontWeight="bold">
                    {t(label)}
                  </Typography>
                  <Typography variant="h6" sx={{ mt: 1, overflowWrap: 'anywhere' }}>
                    {typeof value === "object" ? JSON.stringify(value) : t(String(value ?? "—"))}
                  </Typography>
                </CardContent>
              </Card>
            </Grid>
          ))}
        </Grid>
      )}
    </Container>
  );
};
