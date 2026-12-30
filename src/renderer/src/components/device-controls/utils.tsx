import React from "react";
import { Typography, SxProps, Theme } from "@mui/material";
import { useTranslation } from "../../useTranslation";

export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export const getConfirmCommandStorageKey = (deviceId: string) => `confirmOnOffPressActions.${deviceId}`;
export const getDeviceControlDraftStorageKey = (deviceId: string, namespace: string) =>
  `deviceControlDrafts.${deviceId}.${namespace}`;

export function DraftLoadWarning() {
  const { t } = useTranslation();
  return (
    <Typography role="alert" variant="caption" color="warning.main">
      {t("Saved settings could not be loaded. Check the displayed values before sending. Changes will not be saved.")}
    </Typography>
  );
}

interface SectionLabelProps {
  label: React.ReactNode;
  dense?: boolean;
}

export const SectionLabel: React.FC<SectionLabelProps> = ({ label, dense }) => {
  if (dense) return null;
  const sectionLabelSx: SxProps<Theme> = { fontWeight: 700, color: "text.secondary", mt: 1 };
  return (
    <Typography variant="subtitle2" sx={sectionLabelSx}>
      {label}
    </Typography>
  );
};
