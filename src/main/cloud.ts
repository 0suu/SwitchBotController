import axios from "axios";
import { createHmac, randomUUID } from "node:crypto";
import type { Credentials } from "./credentials";
import type { ApiReply } from "../api/responses";

const baseURL = "https://api.switch-bot.com/v1.1";
export const REQUEST_TIMEOUT_MS = 15000;

export async function requestCloud(
  credentials: Credentials | undefined, url: string, data?: unknown
): Promise<ApiReply> {
  if (!credentials) return { success: false, error: "API Token and Secret are not set." };
  const { token, secret } = credentials;
  const t = String(Date.now());
  const nonce = randomUUID();
  const sign = createHmac("sha256", secret).update(token + t + nonce).digest("base64");
  try {
    const result = await axios.request({
      method: data === undefined ? "GET" : "POST", baseURL, url, data,
      timeout: REQUEST_TIMEOUT_MS,
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      headers: { Authorization: token, "Content-Type": "application/json; charset=utf8", t, nonce, sign },
    });
    return { success: true, data: result.data };
  } catch (error) {
    // Never retry a POST. A command may have completed even if its reply timed out.
    const response = axios.isAxiosError(error) ? error.response : undefined;
    const status = response?.status;
    const code = response?.data?.statusCode;
    const message = status === 429 ? "API rate limit reached" :
      status === 401 ? "Check credentials or daily API quota" :
      status ? "SwitchBot HTTP " + status :
      data === undefined ? "Cannot reach SwitchBot" : "Command outcome unknown. Check device before retrying.";
    return { success: false, error: message, status, code };
  }
}
