import React, { useState } from "react";
import { Alert, Box, Button, LinearProgress, Snackbar } from "@mui/material";
import { useTranslation } from "../useTranslation";
import { useUpdater } from "../hooks/useUpdater";

export function UpdateNotice() {
  const { t } = useTranslation();
  const { state, run } = useUpdater();
  const [dismissed, dismiss] = useState<typeof state | null>(null);
  if (state === dismissed || !window.autoUpdater || state.phase === "idle" ||
    state.phase === "checking" || state.phase === "current") return null;

  const message = {
    error: "Update error", ready: "Update ready", manual: "Manual update available",
    downloading: "Update available", verifying: "Verifying update", installing: "Installing update",
  }[state.phase];
  const canDismiss = ["manual", "ready", "error"].includes(state.phase);
  return (
    <Snackbar open anchorOrigin={{ vertical: "bottom", horizontal: "center" }}>
      <Alert severity={state.phase === "error" ? "error" : "info"}
        action={canDismiss && <Box sx={{ display: "flex", gap: 1 }}>
          <Button color="inherit" size="small" onClick={() => dismiss(state)}>{t("Later")}</Button>
          {state.phase === "ready"
            ? <Button color="inherit" size="small" onClick={() => run(window.autoUpdater.installUpdate)}>{t("Restart now")}</Button>
            : <Button color="inherit" size="small" onClick={() => run(window.autoUpdater.openDownloads)}>{t("Open downloads")}</Button>}
        </Box>}>
        {t(message).replace("{version}", "version" in state ? state.version : "")}
        {state.phase === "downloading" && <LinearProgress variant="determinate" value={state.percent} />}
      </Alert>
    </Snackbar>
  );
}
