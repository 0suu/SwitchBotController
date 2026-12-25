/** @jest-environment node */
import axios from "axios";
import { requestCloud, REQUEST_TIMEOUT_MS } from "../cloud";

jest.mock("axios", () => ({
  __esModule: true,
  default: { request: jest.fn(), isAxiosError: () => true },
}));
const request = jest.mocked(axios.request);
const pair = { token: "example", secret: "mock" };
beforeEach(() => { request.mockReset(); });

it("uses the v1.1 Open Token header and a request deadline", async () => {
  request.mockResolvedValueOnce({ data: { statusCode: 100 } });
  await requestCloud(pair, "/devices");
  expect(request).toHaveBeenCalledWith(expect.objectContaining({
    method: "GET", timeout: REQUEST_TIMEOUT_MS,
    headers: expect.objectContaining({ Authorization: "example", sign: expect.any(String) }),
  }));
});

it("does not retry timed out commands or pass transport internals to the UI", async () => {
  request.mockRejectedValueOnce(new Error("private transport details"));
  const result = await requestCloud(pair, "/devices/test/commands", { command: "press" });
  expect(result.error).toMatch(/unknown/i);
  expect(request).toHaveBeenCalledTimes(1);
});

it.each([401, 429, 503])("preserves HTTP %d", async status => {
  request.mockRejectedValueOnce({ response: { status, data: { statusCode: 190 } } });
  expect(await requestCloud(pair, "/devices")).toMatchObject({ success: false, status, code: 190 });
});
