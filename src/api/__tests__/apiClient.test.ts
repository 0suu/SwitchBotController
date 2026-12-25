import { switchBotApi } from "../apiClient";

const api = jest.mocked(window.switchBotBridge);
it("rejects malformed successful payloads before rendering", async () => {
  api.getScenes.mockResolvedValueOnce({ success: true, data: { statusCode: 100, body: {} } });
  await expect(switchBotApi.getScenes()).rejects.toThrow("Invalid scene list");
  api.getDeviceStatus.mockResolvedValueOnce({ success: true, data: { statusCode: 100, body: { deviceId: "other" } } });
  await expect(switchBotApi.getDeviceStatus("wanted")).rejects.toThrow("Invalid device status");
});
it("keeps the HTTP status available to the scheduler", async () => {
  api.getDeviceStatus.mockResolvedValueOnce({ success: false, status: 429 });
  await expect(switchBotApi.getDeviceStatus("meter")).rejects.toMatchObject({ status: 429 });
});
