import React, { useEffect, useMemo, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import Typography from "@mui/material/Typography";
import Container from "@mui/material/Container";
import Button from "@mui/material/Button";
import Box from "@mui/material/Box";
import CircularProgress from "@mui/material/CircularProgress";
import Alert from "@mui/material/Alert";
import IconButton from "@mui/material/IconButton";
import { motion, AnimatePresence } from "framer-motion";

import { AppDispatch } from "../store/store";
import {
  fetchDevices,
  selectAllDevices,
  selectDevicesLoading,
  selectDevicesError,
  setError,
  pollAllDeviceStatuses,
  setDeviceOrder,
  selectDeviceOrder,
} from "../store/slices/deviceSlice";
import { selectIsTokenValidated, selectHasCredentials } from "../store/slices/settingsSlice";
import { DeviceCard } from "./DeviceCard";
import { shouldHideDevice } from "../deviceDefinitions";
import { useTranslation } from "../useTranslation";
import SwapVertIcon from "@mui/icons-material/SwapVert";
import DragIndicatorIcon from "@mui/icons-material/DragIndicator";
import { AnyDevice } from "../../../api/types";

// Animation variants
const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.03
    }
  }
};

const itemVariants = {
  hidden: { y: 20, opacity: 0 },
  visible: {
    y: 0,
    opacity: 1,
    transition: {
      type: "spring" as const,
      stiffness: 260,
      damping: 20
    }
  }
};

export const DeviceListScreen: React.FC<{ onDeviceSelect: (deviceId: string) => void }> = ({ onDeviceSelect }) => {
  const dispatch: AppDispatch = useDispatch();
  const { t } = useTranslation();
  const devices = useSelector(selectAllDevices);
  const deviceOrder = useSelector(selectDeviceOrder);
  const isLoading = useSelector(selectDevicesLoading);
  const error = useSelector(selectDevicesError);
  const isTokenValid = useSelector(selectIsTokenValidated);
  const apiTokenSet = useSelector(selectHasCredentials);
  const press = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const [isReorderMode, setIsReorderMode] = useState(false);
  const [reorderList, setReorderList] = useState<string[]>([]);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  const shouldAnimateLayout = !isReorderMode;

  const orderedDevices = useMemo(() => {
    const idToDevice = new Map<string, AnyDevice>();
    devices.forEach((device) => {
      idToDevice.set(device.deviceId, device);
    });
    const seen = new Set<string>();
    const ordered: AnyDevice[] = [];

    deviceOrder.forEach((id) => {
      const device = idToDevice.get(id);
      if (device && !seen.has(id)) {
        ordered.push(device);
        seen.add(id);
      }
    });

    devices.forEach((device) => {
      if (!seen.has(device.deviceId)) {
        ordered.push(device);
      }
    });

    return ordered;
  }, [devices, deviceOrder]);

  const filteredDevices = useMemo(
    () => orderedDevices.filter(device =>
      ("isInfraredRemote" in device && device.isInfraredRemote) || !shouldHideDevice(device.deviceType)
    ),
    [orderedDevices]
  );

  const filteredDeviceMap = useMemo(() => {
    const map = new Map<string, AnyDevice>();
    filteredDevices.forEach((device) => map.set(device.deviceId, device));
    return map;
  }, [filteredDevices]);

  const gridSx = useMemo(
    () => ({
      display: "grid",
      gap: 3,
      gridTemplateColumns: {
        xs: "repeat(1, minmax(0, 1fr))",
        sm: "repeat(2, minmax(0, 1fr))",
        md: "repeat(3, minmax(0, 1fr))",
        lg: "repeat(4, minmax(0, 1fr))",
      },
    }),
    []
  );

  // Device fetching is handled at the App level. This effect only sets
  // contextual error messages for the list view.
  useEffect(() => {
    if (apiTokenSet && !isTokenValid) {
      dispatch(setError(t("API credentials are set but not validated. Please test them in Settings.")));
    } else if (!apiTokenSet) {
      dispatch(setError(t("API credentials not configured. Please go to Settings.")));
    }
  }, [dispatch, isTokenValid, apiTokenSet, t]);

  const handleRefresh = () => {
    if (isTokenValid && apiTokenSet) {
      void dispatch(fetchDevices())
        .unwrap()
        .then(() => dispatch(pollAllDeviceStatuses()))
        .catch(() => undefined);
    } else {
      dispatch(setError(t("Cannot refresh. API credentials are not valid or not set.")));
    }
  };

  useEffect(() => {
    if (isReorderMode && filteredDevices.length === 0) {
      setIsReorderMode(false);
      setReorderList([]);
    }
  }, [filteredDevices.length, isReorderMode]);

  // Keep the reorder list in sync if devices are added/removed during reorder mode.
  useEffect(() => {
    if (!isReorderMode) return;
    const visibleIds = filteredDevices.map((device) => device.deviceId);
    setReorderList((prev) => {
      const next = prev.filter((id) => visibleIds.includes(id));
      visibleIds.forEach((id) => {
        if (!next.includes(id)) {
          next.push(id);
        }
      });
      return next;
    });
  }, [filteredDevices, isReorderMode]);

  // Enable wheel scrolling during drag
  useEffect(() => {
    if (!draggingId) return;

    const handleWheel = (e: WheelEvent) => {
      // Allow default wheel behavior (scrolling) during drag
      window.scrollBy(0, e.deltaY);
    };

    window.addEventListener('wheel', handleWheel, { passive: true });

    return () => {
      window.removeEventListener('wheel', handleWheel);
    };
  }, [draggingId]);

  const moveIdInList = (list: string[], fromId: string, toId: string) => {
    if (fromId === toId) return list;
    const fromIndex = list.indexOf(fromId);
    const toIndex = list.indexOf(toId);
    if (fromIndex === -1 || toIndex === -1) return list;
    const next = [...list];
    next.splice(fromIndex, 1);
    next.splice(toIndex, 0, fromId);
    return next;
  };

  const trackButtonDrag = (event: React.MouseEvent) => {
    const start = press.current;
    if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 6) {
      start.moved = true;
    }
  };

  const handleDragStart = (id: string) => (event: React.DragEvent<HTMLDivElement>) => {
    // A selected text drag starts on the input and bubbles up to the card.
    if (event.target !== event.currentTarget) return;
    if (press.current) press.current.moved = true;
    setDraggingId(id);
    setDragOverId(null);
    event.dataTransfer.effectAllowed = "move";
  };

  const handleDragOver = (overId: string) => (event: React.DragEvent<HTMLDivElement>) => {
    if (!draggingId) return;
    event.preventDefault();
    if (draggingId === overId) return;

    // Only track hover state, don't update the list during drag
    setDragOverId((current) => (current === overId ? current : overId));
  };

  const handleDragLeave = () => {
    setDragOverId(null);
  };

  const handleDrop = (overId: string) => (event: React.DragEvent<HTMLDivElement>) => {
    if (!draggingId) return;
    event.preventDefault();
    setReorderList((prev) => moveIdInList(prev, draggingId, overId));
    setDraggingId(null);
    setDragOverId(null);
  };

  const handleDragEnd = () => {
    setDraggingId(null);
    setDragOverId(null);
  };

  const startReorder = () => {
    setReorderList(filteredDevices.map((device) => device.deviceId));
    setIsReorderMode(true);
  };

  const finishReorder = () => {
    const currentOrder = devices.map((device) => device.deviceId);
    const mergedOrder =
      reorderList.length > 0
        ? [...reorderList, ...currentOrder.filter((id) => !reorderList.includes(id))]
        : currentOrder;
    dispatch(setDeviceOrder(mergedOrder));
    setIsReorderMode(false);
  };

  const toggleReorderMode = () => {
    if (isReorderMode) {
      finishReorder();
    } else {
      startReorder();
    }
  };

  if (!apiTokenSet) {
    return (
      <Container sx={{ mt: 4 }}>
        <Alert severity="warning" variant="filled">
          {t("API Token not set. Please configure your API credentials in the Settings screen.")}
        </Alert>
      </Container>
    );
  }

  if (isLoading) {
    return (
      <Box sx={{ display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", height: "60vh" }}>
        <CircularProgress size={60} thickness={4} />
        <Typography variant="h6" sx={{ mt: 3, color: "text.secondary" }}>{t("Loading devices...")}</Typography>
      </Box>
    );
  }

  return (
    <Container maxWidth="xl" sx={{ mt: 2 }}>
      <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 2, mb: 3 }}>
        <Typography variant="h4" component="h1" fontWeight="bold">
          {t("Device List")}
        </Typography>
        <Box sx={{ display: "flex", gap: 1 }}>
          <Button
            variant={isReorderMode ? "contained" : "outlined"}
            color="primary"
            startIcon={<SwapVertIcon />}
            onClick={toggleReorderMode}
            disabled={filteredDevices.length === 0 || isLoading}
            sx={{ px: 2.5, py: 1 }}
          >
            {isReorderMode ? t("Done") : t("Reorder")}
          </Button>
          <Button
            variant="contained"
            onClick={handleRefresh}
            disabled={isLoading || !isTokenValid}
            sx={{ px: 3, py: 1 }}
          >
            {t("Refresh")}
          </Button>
        </Box>
      </Box>

      {isReorderMode && (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          {t("Drag cards by the handle to reorder. Press Done to save.")}
        </Typography>
      )}

      {error && (
        <Alert severity="error" sx={{ mb: 4 }} onClose={() => dispatch(setError(null))}>
          {t(error)}
        </Alert>
      )}

      {!isLoading && !error && filteredDevices.length === 0 && isTokenValid && (
        <Box sx={{ textAlign: "center", py: 8, bgcolor: "background.paper", borderRadius: 4 }}>
          <Typography variant="h6" color="text.secondary">
            {t("No devices found, or check API permissions.")}
          </Typography>
        </Box>
      )}

      <motion.div
        variants={containerVariants}
        initial="hidden"
        animate="visible"
      >
        <Box
          sx={gridSx}
          onMouseDownCapture={event => {
            press.current = isReorderMode && event.currentTarget.contains(event.target as Node)
              && (event.target as Element).closest("button")
              ? { x: event.clientX, y: event.clientY, moved: false } : null;
          }}
          onMouseMoveCapture={event => {
            // Chromium may issue a click without a native drag when a press returns to the button.
            if (event.buttons === 1) trackButtonDrag(event);
          }}
          onMouseUpCapture={trackButtonDrag}
          onMouseLeave={() => {
            if (press.current) press.current.moved = true;
          }}
          onClickCapture={event => {
            if (isReorderMode && event.detail > 0 && press.current?.moved) {
              event.preventDefault();
              event.stopPropagation();
            }
            press.current = null;
          }}
        >
          <AnimatePresence>
            {(isReorderMode
              ? reorderList
                .map((deviceId) => filteredDeviceMap.get(deviceId))
                .filter((device): device is AnyDevice => !!device)
              : filteredDevices
            ).map((device) => (
              <motion.div variants={itemVariants} layout={shouldAnimateLayout} key={device.deviceId}>
                <Box
                  sx={{
                    position: "relative",
                    opacity: draggingId === device.deviceId ? 0.5 : 1,
                    transition: "opacity 0.2s ease",
                    outline: dragOverId === device.deviceId ? "2px solid" : "none",
                    outlineColor: "primary.main",
                    outlineOffset: "2px",
                    borderRadius: 2,
                  }}
                  draggable={isReorderMode}
                  onDragStart={isReorderMode ? handleDragStart(device.deviceId) : undefined}
                  onDragOver={isReorderMode ? handleDragOver(device.deviceId) : undefined}
                  onDragLeave={isReorderMode ? handleDragLeave : undefined}
                  onDrop={isReorderMode ? handleDrop(device.deviceId) : undefined}
                  onDragEnd={isReorderMode ? handleDragEnd : undefined}
                >
                  {isReorderMode && (
                    <IconButton
                      size="small"
                      sx={{
                        position: "absolute",
                        top: 8,
                        right: 8,
                        zIndex: 1,
                        bgcolor: "background.paper",
                        boxShadow: 1,
                        pointerEvents: "none",
                      }}
                      aria-label={t("Reorder")}
                    >
                      <DragIndicatorIcon fontSize="small" />
                    </IconButton>
                  )}
                  <DeviceCard
                    device={device}
                    onSelect={onDeviceSelect}
                    isReordering={isReorderMode}
                  />
                </Box>
              </motion.div>
            ))}
          </AnimatePresence>
        </Box>
      </motion.div>
    </Container>
  );
};
