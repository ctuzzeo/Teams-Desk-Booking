import { useEffect, useState, useCallback } from "react";
import * as microsoftTeams from "@microsoft/teams-js";

export interface UserInfo {
  name: string;
  token: string;
}

interface SsoDebugEvent {
  t: string;
  msg: string;
  data?: unknown;
}

function base64UrlDecode(input: string): string {
  // Convert base64url -> base64 and pad
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + "=".repeat(padLen);
  if (typeof atob === "function") return atob(padded);
  // node fallback (shouldn't be needed in browser)
  return Buffer.from(padded, "base64").toString("utf8");
}

export function useTeamsSSO() {
  const [user, setUser] = useState<UserInfo | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  const [debug, setDebug] = useState<SsoDebugEvent[]>([]);
  const [context, setContext] = useState<any>(null);

  // Determine resource URL based on current hostname
  // Teams requires the resource URL to match the domain where the app is hosted
  // Both staging and production resource URLs are registered in Azure AD as identifier URIs
  const getResourceUrl = (): string => {
    if (typeof window !== 'undefined') {
      const hostname = window.location.hostname;
      if (hostname.includes('blue-field-082fa2903')) {
        // Staging environment
        return "api://blue-field-082fa2903.3.azurestaticapps.net/6bb14c2a-2b70-47bb-95fc-7df2b8e1fcc2";
      }
    }
    // Production environment (default)
    return "api://happy-river-07a308303.6.azurestaticapps.net/6bb14c2a-2b70-47bb-95fc-7df2b8e1fcc2";
  };
  
  const MANIFEST_RESOURCE = getResourceUrl();
  const AUTH_START = "/teams-auth-start.html";
  const AUTH_END = "/teams-auth-end.html";

  const log = useCallback((msg: string, data?: unknown) => {
    setDebug((d) => [...d, { t: new Date().toISOString(), msg, data }]);
  }, []);

  const getTokenOnce = useCallback((resources?: string[]): Promise<string> => {
    return new Promise((resolve, reject) => {
      log("getAuthToken: request", { resources: resources || [] });
      microsoftTeams.authentication.getAuthToken({
        resources: resources || [],
        successCallback: (aadToken) => {
          log("getAuthToken: success", { hasToken: !!aadToken, len: aadToken?.length });
          resolve(aadToken);
        },
        failureCallback: (reason) => {
          const msg = typeof reason === "string" && reason ? reason : JSON.stringify(reason || { reason: "unknown" });
          log("getAuthToken: failure", { reason: msg });
          reject(new Error(`getAuthToken failed: ${msg}`));
        },
      });
    });
  }, [log]);

  const getTokenViaPopup = useCallback((): Promise<string> => {
    return new Promise((resolve, reject) => {
      log("authenticate: open popup", { start: AUTH_START, end: AUTH_END });
      microsoftTeams.authentication.authenticate({
        url: AUTH_START,
        width: 620,
        height: 600,
        successCallback: (result) => {
          log("authenticate: success", { hasResult: !!result, len: String(result || "").length });
          if (typeof result === "string" && result.split(".").length === 3) {
            resolve(result);
          } else {
            reject(new Error(`authenticate returned non-JWT: ${String(result)}`));
          }
        },
        failureCallback: (reason) => {
          const msg = typeof reason === "string" && reason ? reason : JSON.stringify(reason || { reason: "unknown" });
          log("authenticate: failure", { reason: msg });
          reject(new Error(`authenticate failed: ${msg}`));
        },
      });
    });
  }, [log]);

  const getToken = useCallback(async (): Promise<string> => {
    try {
      return await getTokenOnce();
    } catch (e1) {
      log("fallback: retry with explicit resource", { resource: MANIFEST_RESOURCE, err: String(e1) });
      try {
        return await getTokenOnce([MANIFEST_RESOURCE]);
      } catch (e2) {
        log("fallback: open authenticate popup", { err: String(e2) });
        return await getTokenViaPopup();
      }
    }
  }, [getTokenOnce, getTokenViaPopup, log]);

  const refreshToken = useCallback(async () => {
    setLoading(true);
    try {
      log("init: teams sdk initialize");
      await microsoftTeams.app.initialize();
      log("init: initialized", { sdkVersion: (microsoftTeams as any)?.version });
      try {
        const ctx = await microsoftTeams.app.getContext();
        setContext(ctx);
        log("context: fetched", { host: ctx?.app?.host, appId: ctx?.app?.appId, frameContext: ctx?.page?.frameContext });
      } catch (ctxErr) {
        log("context: failed", { err: String(ctxErr) });
      }

      const aadToken = await getToken();
      log("token: received", { length: aadToken?.length, head: aadToken?.slice(0, 12) });

      if (!aadToken || typeof aadToken !== "string" || aadToken.split(".").length !== 3) {
        throw new Error("Invalid or non-JWT token returned by Teams SSO");
      }

      const parts = aadToken.split(".");
      const payloadJson = base64UrlDecode(parts[1]);
      const payload = JSON.parse(payloadJson);
      setUser({
        name: payload.name || payload.preferred_username || "Unknown user",
        token: aadToken,
      });
      setToken(aadToken);
    } catch (e) {
      const err = e as Error;
      log("refreshToken: error", { err: err?.message || String(err) });
      setError(err);
      throw err;
    } finally {
      setLoading(false);
    }
  }, [getToken, log]);

  useEffect(() => {
    refreshToken().catch(() => {
      /* handled by App.jsx */
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { user, token, loading, error, refreshToken, debug, context };
}