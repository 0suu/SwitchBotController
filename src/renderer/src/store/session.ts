import { createAction } from "@reduxjs/toolkit";
import type { DeviceListResponseBody } from "../../../api/types";

// Validation already returns the device list. Reset every account-scoped cache together.
export const sessionChanged = createAction<DeviceListResponseBody | null>("session/changed");

// A successful check of saved credentials refreshes the list without replacing the account.
export const sessionRefreshed = createAction<DeviceListResponseBody & { deviceListRevision: number }>("session/refreshed");
