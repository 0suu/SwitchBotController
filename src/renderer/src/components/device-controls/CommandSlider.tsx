import { Slider, Typography } from "@mui/material";
import type { ParameterSpec } from "../../deviceDefinitions";
import { clamp } from "./utils";

type Range = Extract<ParameterSpec, { type: "range" }>;

export const rangeValue = (range: Range, value: number) =>
  clamp(Number.isFinite(value) ? value : range.defaultValue ?? range.min, range.min, range.max);

interface CommandSliderProps {
  range: Range;
  label: string;
  caption?: string;
  value: number;
  disabled: boolean;
  onChange: (value: number) => void;
  /** Omit for a draft that is submitted with a separate mode button. */
  onCommit?: (parameter: unknown) => void;
}

export function CommandSlider({ range, label, caption, value, disabled, onChange, onCommit }: CommandSliderProps) {
  const { min, max, step = 1, displayFormatter, mapValue } = range;
  return (
    <>
      <Typography variant="caption" color="text.secondary">
        {caption ?? `${label} (${min}–${max}${range.unit ?? ""})`}
      </Typography>
      <Slider
        size="small"
        value={rangeValue(range, value)}
        min={min}
        max={max}
        step={step}
        onChange={(_, next) => {
          if (typeof next === "number") onChange(next);
        }}
        onChangeCommitted={(_, next) => {
          if (typeof next !== "number" || !onCommit) return;
          const safeValue = rangeValue(range, next);
          onCommit(mapValue ? mapValue(safeValue) : safeValue);
        }}
        valueLabelFormat={displayFormatter}
        valueLabelDisplay="auto"
        aria-label={label}
        disabled={disabled}
      />
    </>
  );
}
