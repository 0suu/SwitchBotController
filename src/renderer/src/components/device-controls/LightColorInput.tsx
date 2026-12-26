import { Button, Stack, TextField } from "@mui/material";
import { useTranslation } from "../../useTranslation";

interface LightColorInputProps {
  value: string;
  error?: string;
  dense?: boolean;
  disabled: boolean;
  onChange: (value: string) => void;
  onApply: () => void;
}

export function LightColorInput({ value, error, dense, disabled, onChange, onApply }: LightColorInputProps) {
  const { t } = useTranslation();
  return (
    <Stack direction="row" spacing={1} alignItems="center" sx={{ width: "100%", maxWidth: dense ? 360 : 520 }}>
      <TextField
        label={t("Color (#RRGGBB)")}
        size="small"
        value={value}
        error={!!error}
        helperText={error}
        onChange={event => onChange(event.target.value)}
        sx={{ minWidth: 0, flex: 1, maxWidth: dense ? 220 : 260 }}
      />
      <Button size="small" variant="outlined" disabled={disabled || !!error} onClick={onApply}>
        {t("Apply")}
      </Button>
    </Stack>
  );
}
