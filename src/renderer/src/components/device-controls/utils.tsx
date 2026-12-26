import React from "react";
import { Typography, SxProps, Theme } from "@mui/material";

export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export const getConfirmCommandStorageKey = (deviceId: string) => `confirmOnOffPressActions.${deviceId}`;
export const getDeviceControlDraftStorageKey = (deviceId: string, namespace: string) =>
  `deviceControlDrafts.${deviceId}.${namespace}`;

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
