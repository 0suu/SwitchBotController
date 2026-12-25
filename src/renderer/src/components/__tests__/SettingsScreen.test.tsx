// src/renderer/src/components/__tests__/SettingsScreen.test.tsx
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import devices from "@store/slices/deviceSlice";
import settingsReducer from '@store/slices/settingsSlice'; // Using path alias
import { SettingsScreen } from '../SettingsScreen'; // Relative path to component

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
