import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { useDispatch, useSelector } from "react-redux";
import { ThemeProvider } from "@mui/material/styles";
import CssBaseline from "@mui/material/CssBaseline";
import AppBar from "@mui/material/AppBar";
import Toolbar from "@mui/material/Toolbar";
import Typography from "@mui/material/Typography";
import Button from "@mui/material/Button";
import Box from "@mui/material/Box";
import Container from "@mui/material/Container";
import useMediaQuery from "@mui/material/useMediaQuery";
import { UpdateNotice } from "./components/UpdateNotice";
import Alert from "@mui/material/Alert";
import LinearProgress from "@mui/material/LinearProgress";

import { DeviceListScreen } from "./components/DeviceListScreen";
import { DeviceDetailScreen } from "./components/DeviceDetailScreen";
import { SettingsScreen } from "./components/SettingsScreen";
import { ScenesScreen } from "./components/ScenesScreen";
import { HideOnScroll } from "./components/HideOnScroll";
import { EnvironmentStatusBar } from "./components/EnvironmentStatusBar";
import { AppDispatch, retryFailedPreferenceSaves, RootState } from "./store/store";
import { createAppTheme } from "./theme";
import {
  loadApiCredentials,
  selectIsTokenValidated,
  selectPollingInterval,
  testApiCredentials,
  selectTheme,
} from "./store/slices/settingsSlice";
import {
  loadDeviceOrder,
  pollAllDeviceStatuses,
  selectPollingDeviceCount,
} from "./store/slices/deviceSlice";
import { loadNightLightSceneAssignments, loadSceneOrder } from "./store/slices/sceneSlice";
import { isMockMode } from "../../appMode";
import { useTranslation } from "./useTranslation";
import { getEffectivePollingIntervalSeconds } from "./devicePolling";

type View = "list" | "detail" | "settings" | "scenes";
const VIEW_STORAGE_KEY = "lastView";
const isPersistableView = (value: unknown): value is Exclude<View, "detail"> =>
  value === "list" || value === "settings" || value === "scenes";

function App() {
  const dispatch: AppDispatch = useDispatch();
  const { t } = useTranslation();
  const [currentView, setCurrentView] = useState<View>("list");
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null);

  const isTokenValid = useSelector(selectIsTokenValidated);
  const { initialized, validationMessage, validationError, hasCredentials, authBusy, language, unsavedPreferences } = useSelector((state: RootState) => state.settings);
  const pollingIntervalSetting = useSelector(selectPollingInterval); // In seconds
  const statusDeviceCount = useSelector(selectPollingDeviceCount);
  const effectivePollingInterval = getEffectivePollingIntervalSeconds(pollingIntervalSetting, statusDeviceCount);
  const sessionGeneration = useSelector((state: RootState) => state.devices.sessionGeneration);
  const lastPoll = useRef<{ generation: number; at: number } | null>(null);
  const didNavigate = useRef(false);
  const [viewRestored, setViewRestored] = useState(false);
  const themeSetting = useSelector(selectTheme);
  const prefersDarkMode = useMediaQuery("(prefers-color-scheme: dark)");
  const paletteMode = themeSetting === "system" ? (prefersDarkMode ? "dark" : "light") : themeSetting;
  const theme = useMemo(() => createAppTheme(paletteMode), [paletteMode]);

  useEffect(() => {
    dispatch(loadApiCredentials());
    dispatch(loadDeviceOrder());
    dispatch(loadSceneOrder());
    dispatch(loadNightLightSceneAssignments());
  }, [dispatch]);

  useEffect(() => { document.documentElement.lang = language; }, [language]);
  useEffect(() => {
    if (!initialized || !hasCredentials || isTokenValid || authBusy) return;
    const reconnect = () => { dispatch(testApiCredentials()); };
    window.addEventListener("online", reconnect);
    return () => window.removeEventListener("online", reconnect);
  }, [initialized, hasCredentials, isTokenValid, authBusy, dispatch]);

  // Restore the last opened top-level view on startup.
  useEffect(() => {
    let isMounted = true;
    const restoreLastView = async () => {
      try {
        const storedView = await window.electronStore.get(VIEW_STORAGE_KEY);
        if (isMounted && !didNavigate.current && isPersistableView(storedView)) {
          setCurrentView(storedView);
        }
      } catch (error) {
        console.error("Failed to load last view from store:", error);
      } finally {
        if (isMounted) setViewRestored(true);
      }
    };
    restoreLastView();
    return () => {
      isMounted = false;
    };
  }, []);

  // Persist the current top-level view (excluding detail) whenever it changes.
  useEffect(() => {
    if (!viewRestored) return;
    const persistView = async () => {
      try {
        const viewToPersist: Exclude<View, "detail"> =
          currentView === "detail" ? "list" : currentView;
        await window.electronStore.set(VIEW_STORAGE_KEY, viewToPersist);
      } catch (error) {
        console.error("Failed to save last view to store:", error);
      }
    };
    persistView();
  }, [currentView, viewRestored]);

  // One initial refresh per account. Hiding the window suspends the timer.
  useEffect(() => {
    if (!isTokenValid || !statusDeviceCount) return;
    let timer: number | undefined;
    const intervalMs = effectivePollingInterval * 1000;
    const schedule = () => {
      window.clearTimeout(timer);
      if (document.hidden) return;
      const now = Date.now();
      const previous = lastPoll.current;
      const first = previous?.generation !== sessionGeneration;
      const elapsed = first ? 0 : Math.max(0, now - previous.at);
      if (first || (intervalMs > 0 && elapsed >= intervalMs)) {
        lastPoll.current = { at: now, generation: sessionGeneration };
        dispatch(pollAllDeviceStatuses());
      }
      if (intervalMs > 0) {
        const next = first || elapsed >= intervalMs ? intervalMs : intervalMs - elapsed;
        timer = window.setTimeout(schedule, next);
      }
    };
    schedule();
    document.addEventListener("visibilitychange", schedule);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", schedule);
    };
  }, [dispatch, isTokenValid, effectivePollingInterval, statusDeviceCount, sessionGeneration]);

  const navigateTo = useCallback((view: View) => {
    didNavigate.current = true;
    setCurrentView(view);
  }, []);
  const handleDeviceSelect = useCallback((deviceId: string) => {
    setSelectedDeviceId(deviceId);
    navigateTo("detail");
  }, [navigateTo]);

  const renderView = () => {
    switch (currentView) {
      case "detail":
        return <DeviceDetailScreen deviceId={selectedDeviceId} onBack={() => navigateTo("list")} />;
      case "settings":
        return <SettingsScreen />;
      case "scenes":
        return <ScenesScreen />;
      case "list":
      default:
        return <DeviceListScreen onDeviceSelect={handleDeviceSelect} />;
    }
  };

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <Box sx={{ display: "flex", flexDirection: "column", minHeight: "100vh", bgcolor: "background.default" }}>
        <HideOnScroll>
          <AppBar position="sticky" color="default" elevation={0}>
            <Toolbar sx={{ flexWrap: "wrap", py: { xs: 1, md: 0 }, gap: 1 }}>
              <Typography variant="h6" component="div" noWrap sx={{ fontWeight: "bold", letterSpacing: -0.5, fontSize: { xs: 16, md: 20 } }}>
                {t("App Title")}
              </Typography>
              <Box sx={{ flex: { xs: "1 1 max-content", md: "1 1 0" }, maxWidth: "100%", minWidth: 0, display: "flex", justifyContent: "center" }}>
                <EnvironmentStatusBar />
              </Box>
              <Box sx={{ display: "flex", gap: 1, width: { xs: "100%", md: "auto" }, justifyContent: "center" }}>
                <Button
                  disabled={authBusy}
                  color={currentView === "list" ? "primary" : "inherit"}
                  onClick={() => navigateTo("list")}
                  variant={currentView === "list" ? "outlined" : "text"}
                >
                  {t("Devices")}
                </Button>
                <Button
                  disabled={authBusy}
                  color={currentView === "scenes" ? "primary" : "inherit"}
                  onClick={() => navigateTo("scenes")}
                  variant={currentView === "scenes" ? "outlined" : "text"}
                >
                  {t("Scenes")}
                </Button>
                <Button
                  disabled={authBusy}
                  color={currentView === "settings" ? "primary" : "inherit"}
                  onClick={() => navigateTo("settings")}
                  variant={currentView === "settings" ? "outlined" : "text"}
                >
                  {t("Settings")}
                </Button>
              </Box>
            </Toolbar>
          </AppBar>
        </HideOnScroll>
        <Container component="main" maxWidth="lg" sx={{ flexGrow: 1, py: { xs: 2, md: 4 } }}>
          {isMockMode && <Alert severity="info" sx={{ mb: 2 }}>{t("Demo only")}</Alert>}
          {!initialized || (authBusy && !isTokenValid && currentView !== "settings") ? <LinearProgress /> :
            !isTokenValid && validationError && validationMessage && currentView !== "settings" ?
              <Alert severity="error" action={hasCredentials
                ? <Button onClick={() => dispatch(testApiCredentials())}>{t("Retry")}</Button>
                : <Button onClick={() => navigateTo("settings")}>{t("Open settings")}</Button>}>
                {t(validationMessage)}
              </Alert> : renderView()}
          {unsavedPreferences && (
            <Alert
              severity="warning"
              sx={{ position: "sticky", bottom: 0, zIndex: 1, mt: 2 }}
              action={
                <Button
                  color="inherit"
                  size="small"
                  disabled={unsavedPreferences === "retrying"}
                  onClick={() => dispatch(retryFailedPreferenceSaves())}
                >
                  {t(unsavedPreferences === "retrying" ? "Saving…" : "Retry save")}
                </Button>
              }
            >
              {t("Some settings could not be saved. They are active for this session only.")}
            </Alert>
          )}
        </Container>
      </Box>

      <UpdateNotice />
    </ThemeProvider>
  );
}

export default App;
