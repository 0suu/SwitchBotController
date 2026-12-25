import React, { useState, useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import Typography from "@mui/material/Typography";
import Container from "@mui/material/Container";
import TextField from "@mui/material/TextField";
import Button from "@mui/material/Button";
import Box from "@mui/material/Box";
import CircularProgress from "@mui/material/CircularProgress";
import Alert from "@mui/material/Alert";
import Paper from "@mui/material/Paper";
import MenuItem from "@mui/material/MenuItem";

import { AppDispatch, RootState } from "../store/store"; // Adjust path
import {
  testApiCredentials,
  selectValidationMessage,
  selectPollingInterval,
  setPollingInterval,
  clearApiCredentials, // Added for a clear button
  validateAndSaveApiCredentials,
  setLanguage,
  selectLanguage,
  selectTheme,
  setTheme,
} from "../store/slices/settingsSlice"; // Adjust path
import {
  estimateDailyPollingRequests, getEffectivePollingIntervalSeconds, getPollTargets, isValidPollingInterval,
  MAX_DAILY_API_REQUESTS
} from "../devicePolling";
import { isMockMode } from "../../../appMode";
import { useTranslation } from "../useTranslation";

export const SettingsScreen: React.FC = () => {
  const dispatch: AppDispatch = useDispatch();
  const { t } = useTranslation();

  const { authBusy: isLoading, validationError, hasCredentials } = useSelector((state: RootState) => state.settings);
  const validationMsg = useSelector(selectValidationMessage);
  const pollingInterval = useSelector(selectPollingInterval);
  const language = useSelector(selectLanguage);
  const themeSetting = useSelector(selectTheme);

  const [tokenInput, setTokenInput] = useState("");
  const [secretInput, setSecretInput] = useState("");
  const [pollingInput, setPollingInput] = useState(String(pollingInterval));
  const canSaveInterval = pollingInput.trim() !== "" && isValidPollingInterval(Number(pollingInput));
  const pollCount = useSelector((state: RootState) => getPollTargets(state.devices.devices).length);
  const effectiveInterval = getEffectivePollingIntervalSeconds(Number(pollingInput), pollCount);
  const estimate = estimateDailyPollingRequests(pollCount, effectiveInterval);
  const [updateCheckStatus, setUpdateCheckStatus] = useState<"idle" | "checking" | "none" | "error">("idle");

  // Listen for update-not-available / update-available to update the check button status
  useEffect(() => {
    if (!window.autoUpdater) return;
    const unsubNotAvailable = window.autoUpdater.onUpdateNotAvailable(() => {
      setUpdateCheckStatus("none");
    });
    const unsubAvailable = window.autoUpdater.onUpdateAvailable(() => {
      setUpdateCheckStatus("idle");
    });
    const unsubError = window.autoUpdater.onUpdateError(() => {
      setUpdateCheckStatus("error");
    });
    return () => {
      unsubNotAvailable();
      unsubAvailable();
      unsubError();
    };
  }, []);

  useEffect(() => setPollingInput(String(pollingInterval)), [pollingInterval]);

  const handleValidateAndSave = async () => {
    if (!tokenInput.trim() || !secretInput.trim()) return;
    if (await dispatch(validateAndSaveApiCredentials({ token: tokenInput, secret: secretInput }))) {
      setTokenInput("");
      setSecretInput("");
    }
  };

  const handleClear = async () => {
    if (await dispatch(clearApiCredentials())) {
      setTokenInput("");
      setSecretInput("");
    }
  };

  return (
    <Container sx={{ mt: 2 }}>
      <Typography variant="h4" gutterBottom>
        {t("Settings Title")}
      </Typography>
      <Box sx={{ display: "flex", flexDirection: "column", gap: 3, maxWidth: 640 }}>
        {isMockMode ? <Alert severity="info">{t("Demo mode")}</Alert> : <Paper elevation={1} sx={{ p: 2 }}>
          <Typography variant="h6" gutterBottom>
            {t("SwitchBot Cloud Credentials")}
          </Typography>
          <Typography variant="body2" color="text.secondary" paragraph>
            {t(
              "Enter your SwitchBot Open Token and Secret Key so this app can access your devices via the official cloud API."
            )}
          </Typography>
          <Typography variant="body2" color="text.secondary" paragraph>
            {t("On the SwitchBot mobile app instructions")}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            {t("Credentials storage note")}
          </Typography>
          <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <TextField
              label={t("Open Token")}
              variant="outlined"
              type="password"
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              fullWidth
              disabled={isLoading}
              autoComplete="off"
              helperText={t("Copy the Open Token from the SwitchBot mobile app and paste it here.")}
            />
            <TextField
              label={t("Secret Key")}
              variant="outlined"
              type="password"
              value={secretInput}
              onChange={(e) => setSecretInput(e.target.value)}
              fullWidth
              disabled={isLoading}
              autoComplete="off"
              helperText={t("Copy the Secret Key from the SwitchBot mobile app. Keep this value private.")}
            />
            {validationMsg && (
              <Alert
                severity={validationError ? "error" : "success"}
                sx={{ mt: 1 }}
              >
                {t(validationMsg)}
              </Alert>
            )}
            <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1.5, alignItems: "center", mt: 1 }}>
              <Button
                variant="contained"
                onClick={handleValidateAndSave}
                disabled={isLoading || !tokenInput.trim() || !secretInput.trim()}
              >
                {t("Validate and Save")}
              </Button>
              {hasCredentials && <Button disabled={isLoading} onClick={() => dispatch(testApiCredentials())}>
                {t("Test saved connection")}
              </Button>}
              <Button
                variant="outlined"
                color="warning"
                onClick={handleClear}
                disabled={isLoading || !hasCredentials}
              >
                {t("Clear Stored Credentials")}
              </Button>
              {isLoading && <CircularProgress size={24} sx={{ ml: 1 }} />}
            </Box>
            <Typography variant="caption" color="text.secondary">
              {t("Tip: The credentials you enter here will only be saved if validation succeeds.")}
            </Typography>
          </Box>
        </Paper>}

        <Paper elevation={1} sx={{ p: 2 }}>
          <Typography variant="h6" gutterBottom>
            {t("Polling Interval")}
          </Typography>
          <Typography variant="body2" color="text.secondary" gutterBottom>
            {t("Polling description")}
          </Typography>
          {canSaveInterval && pollCount > 0 && (
            <Alert severity={effectiveInterval > Number(pollingInput) ? "warning" : "info"}>
              {effectiveInterval === 0 ? t("Only refresh on startup and by request") :
                t("Polling estimate").replace("{count}", String(pollCount))
                  .replace("{seconds}", String(effectiveInterval))
                  .replace("{daily}", estimate.toLocaleString(language))
                  .replace("{max}", MAX_DAILY_API_REQUESTS.toLocaleString(language))}
            </Alert>
          )}
          <Box sx={{ display: "flex", gap: 1, alignItems: "center", maxWidth: 320, mt: 1 }}>
            <TextField
              label={t("Interval (sec)")}
              type="number"
              size="small"
              value={pollingInput}
              onChange={(e) => setPollingInput(e.target.value)}
              error={!canSaveInterval}
              helperText={!canSaveInterval && t("Enter 0–86400 whole seconds")}
              inputProps={{ min: 0, max: 86400, step: 1 }}
              sx={{ flex: 1 }}
            />
            <Button
              variant="outlined"
              disabled={!canSaveInterval}
              onClick={() => dispatch(setPollingInterval(Number(pollingInput)))}
            >
              {t("Save")}
            </Button>
          </Box>
        </Paper>

        <Paper elevation={1} sx={{ p: 2 }}>
          <Typography variant="h6" gutterBottom>
            {t("Theme")}
          </Typography>
          <Typography variant="body2" color="text.secondary" gutterBottom>
            {t("Select how the app theme is applied.")}
          </Typography>
          <Box sx={{ display: "flex", gap: 2, alignItems: "center", mt: 1 }}>
            <TextField
              select
              label={t("Theme")}
              size="small"
              value={themeSetting}
              onChange={(e) => dispatch(setTheme(e.target.value as "light" | "dark" | "system"))}
              sx={{ width: 220 }}
            >
              <MenuItem value="light">{t("Light Theme")}</MenuItem>
              <MenuItem value="dark">{t("Dark Theme")}</MenuItem>
              <MenuItem value="system">{t("Follow System")}</MenuItem>
            </TextField>
          </Box>
        </Paper>

        <Paper elevation={1} sx={{ p: 2 }}>
          <Typography variant="h6" gutterBottom>
            {t("Language")}
          </Typography>
          <Box sx={{ display: "flex", gap: 2, alignItems: "center", mt: 1 }}>
            <TextField
              select
              label={t("Language")}
              size="small"
              value={language}
              onChange={(e) => dispatch(setLanguage(e.target.value as "en" | "ja"))}
              sx={{ width: 200 }}
            >
              <MenuItem value="en">{t("English")}</MenuItem>
              <MenuItem value="ja">{t("Japanese")}</MenuItem>
            </TextField>
          </Box>
        </Paper>

        <Paper elevation={1} sx={{ p: 2 }}>
          <Typography variant="h6" gutterBottom>
            {t("App Info")}
          </Typography>
          <Typography variant="body2" color="text.secondary" gutterBottom>
            {t("App Version")}: {t("Footer Version")}
          </Typography>
          {window.autoUpdater && (
            <Box sx={{ mt: 1.5, display: "flex", alignItems: "center", gap: 1.5 }}>
              <Button
                variant="outlined"
                size="small"
                disabled={updateCheckStatus === "checking"}
                onClick={() => {
                  setUpdateCheckStatus("checking");
                  window.autoUpdater.checkForUpdates();
                }}
              >
                {updateCheckStatus === "checking" ? t("Checking for updates...") : t("Check for updates")}
              </Button>
              {updateCheckStatus === "none" && (
                <Typography variant="body2" color="success.main">
                  {t("No updates available")}
                </Typography>
              )}
              {updateCheckStatus === "error" && (
                <Typography variant="body2" color="error.main">
                  {t("Update error")}
                </Typography>
              )}
            </Box>
          )}
        </Paper>
      </Box>
    </Container>
  );
};
