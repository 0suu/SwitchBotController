// src/renderer/src/components/__tests__/SettingsScreen.test.tsx
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import devices, { fetchDeviceStatus, selectPollTargets } from "@store/slices/deviceSlice";
import { sessionChanged } from "@store/session";
import settingsReducer from '@store/slices/settingsSlice'; // Using path alias
import { SettingsScreen } from '../SettingsScreen';
import { UpdateNotice } from '../UpdateNotice';

// Mock the MUI ThemeProvider and other context if needed, or wrap with a minimal theme
import { ThemeProvider, createTheme } from '@mui/material/styles';
import { act } from 'react';

const theme = createTheme();

// Minimal store for testing this component
const createTestStore = () => {
  return configureStore({
    reducer: {
      settings: settingsReducer,
      devices,
    },
    // Preload state if needed for specific tests
    // preloadedState: { settings: { apiToken: 'test-token' } }
  });
};

describe('SettingsScreen', () => {
  it("lets the user restart from settings after dismissing an already downloaded update", async () => {
    const original = window.autoUpdater;
    const installUpdate = jest.fn().mockResolvedValue(true);
    const checkForUpdates = jest.fn();
    window.autoUpdater = {
      onState: () => () => {},
      getState: async () => ({ phase: "ready", version: "2.0.0" }),
      installUpdate, checkForUpdates, openDownloads: jest.fn(),
    };
    try {
      render(<Provider store={createTestStore()}><UpdateNotice /><SettingsScreen /></Provider>);
      fireEvent.click(await screen.findByRole("button", { name: "Later" }));
      expect(screen.getByText(/Update v2.0.0 is ready/)).toBeInTheDocument();
      expect(installUpdate).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: "Restart now" }));
      expect(installUpdate).toHaveBeenCalledTimes(1);
      expect(checkForUpdates).not.toHaveBeenCalled();
    } finally {
      window.autoUpdater = original;
    }
  });

  it('renders the settings title', async () => {
    const store = createTestStore();
    await act(async () => {
      render(
        <Provider store={store}>
          <ThemeProvider theme={theme}>
            <SettingsScreen />
          </ThemeProvider>
        </Provider>
      );
    });
    // Check for the main title "API Settings"
    // Using a matcher that is flexible with text content (e.g. to ignore case or partial matches if needed)
    expect(screen.getByRole('heading', { name: /Settings/i, level: 4 })).toBeInTheDocument();
  });

  it("explains that credentials in the 1.1.0 settings file remain plain text until explicit clear", () => {
    render(<Provider store={createTestStore()}><SettingsScreen /></Provider>);
    expect(screen.getByText(
      "Newly saved credentials are encrypted on this computer using your operating system. Saved values are never displayed. Credentials in the version 1.1.0 settings file remain in plain text until you clear stored credentials."
    )).toBeInTheDocument();
  });

  it("reuses polling targets during status updates and refreshes the estimate when the list changes", () => {
    const store = createTestStore();
    const meter = { deviceId: "a", deviceName: "A", deviceType: "Meter", hubDeviceId: "hub", enableCloudService: true };
    const second = { ...meter, deviceId: "b" };
    store.dispatch(sessionChanged({
      deviceList: [meter, { ...second, enableCloudService: false }],
      infraredRemoteList: [{ deviceId: "ir", remoteType: "Fan", deviceName: "IR", hubDeviceId: "hub" }],
    }));
    render(<Provider store={store}><SettingsScreen /></Provider>);
    expect(screen.getByText(/1 devices, every 60s/)).toBeInTheDocument();
    const before = selectPollTargets.recomputations();
    act(() => { store.dispatch(fetchDeviceStatus.pending("request", "a")); });
    expect(selectPollTargets.recomputations()).toBe(before);
    act(() => { store.dispatch(sessionChanged({ deviceList: [meter, second], infraredRemoteList: [] })); });
    expect(screen.getByText(/2 devices, every 60s/)).toBeInTheDocument();
    expect(selectPollTargets.recomputations()).toBe(before + 1);
    act(() => { store.dispatch(sessionChanged(null)); });
    expect(screen.queryByText(/devices, every/)).not.toBeInTheDocument();
  });

  it("preserves unfinished credential edits and rejects invalid polling values", () => {
    const store = createTestStore();
    render(<Provider store={store}><SettingsScreen /></Provider>);
    const input = screen.getByLabelText("Open Token");
    fireEvent.change(input, { target: { value: "pending" } });
    const interval = screen.getByRole("spinbutton");
    const save = screen.getByRole("button", { name: "Save" });
    for (const value of ["", "-1", "3000000", "1.5"]) {
      fireEvent.change(interval, { target: { value } });
      expect(save).toBeDisabled();
    }
    fireEvent.change(interval, { target: { value: "180" } });
    fireEvent.click(save);
    expect(store.getState().settings.pollingIntervalSeconds).toBe(180);
    expect(input).toHaveValue("pending");
  });
});
