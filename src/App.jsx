// /src/App.jsx
import React, { useEffect, useState } from "react";
import * as microsoftTeams from "@microsoft/teams-js";
import { FluentProvider, teamsDarkTheme } from "@fluentui/react-components";
import BookingPage from "./BookingPage";
import { useTeamsSSO } from "./useTeamsSSO";

// Determine resource URL based on current hostname
// Teams requires the resource URL to match the domain where the app is hosted
// Both staging and production resource URLs are registered in Azure AD as identifier URIs
const getResourceUrl = () => {
  const hostname = window.location.hostname;
  if (hostname.includes('blue-field-082fa2903')) {
    // Staging environment
    return "api://blue-field-082fa2903.3.azurestaticapps.net/6bb14c2a-2b70-47bb-95fc-7df2b8e1fcc2";
  }
  // Production environment (default)
  return "api://happy-river-07a308303.6.azurestaticapps.net/6bb14c2a-2b70-47bb-95fc-7df2b8e1fcc2";
};

const manifestWebAppInfo = {
  id: "6bb14c2a-2b70-47bb-95fc-7df2b8e1fcc2",
  resource: getResourceUrl(),
};

function b64urlDecode(str) {
  try {
    const normalized = str.replace(/-/g, "+").replace(/_/g, "/");
    const pad = (4 - (normalized.length % 4)) % 4;
    const padded = normalized + "=".repeat(pad);
    return typeof atob === "function" ? atob(padded) : Buffer.from(padded, "base64").toString("utf8");
  } catch {
    return "{}";
  }
}
/**
 * Safely enrich the user with email/name/ids from the Teams SSO JWT.
 * Falls back gracefully if anything is missing.
 */
function enrichUserWithEmail(user, token) {
  if (!user || !token) return user || {};
  try {
    const [, payload] = token.split(".");
    const json = b64urlDecode(payload);
    const decoded = JSON.parse(json || "{}");

    return {
      ...user,
      email:
        decoded.preferred_username ||
        decoded.upn ||
        decoded.email ||
        user.email ||
        "",
      displayName: decoded.name || user.displayName || "",
      oid: decoded.oid || user.oid || "",
      tid: decoded.tid || user.tid || "",
    };
  } catch {
    return user || {};
  }
}

function SsoDebugPanel({ ssoError, token, debug, ctx }) {
  const [teamsContext, setTeamsContext] = useState(null);
  useEffect(() => {
    try {
      microsoftTeams.app.getContext().then(ctxInner => setTeamsContext(ctxInner));
    } catch (_) {}
  }, []);
  // Try not to break for circular/complex error objects
  let errorStr = "";
  try {
    errorStr = JSON.stringify(ssoError, null, 2);
  } catch (err) {
    errorStr = String(ssoError);
  }

  return (
    <div style={{
      background: "#222",
      border: "1px solid #444",
      color: "#f97a7a",
      fontFamily: "monospace",
      whiteSpace: "pre-wrap",
      wordBreak: "break-all",
      margin: "24px auto",
      padding: 16,
      maxWidth: 1000,
      fontSize: 16,
      lineHeight: "1.35"
    }}>
      <div style={{fontSize:22,color:'#f97a7a',fontWeight:'bold'}}>SSO Failure Diagnostics</div>
      <div style={{marginTop:12}}>Manifest webApplicationInfo:</div>
      <div><b>id:</b> {manifestWebAppInfo.id}</div>
      <div><b>resource:</b> {manifestWebAppInfo.resource}</div>
      <div style={{marginTop:16}}>Token returned:</div>
      <div style={{color:'#aaa',fontSize:13}}>{token && token.length > 0 ? token : "(none)"}</div>
      <div style={{marginTop:16}}>Error object:</div>
      <pre style={{color:'#f97a7a',background:'#282b36',padding:8,borderRadius:4,fontSize:14}}>{errorStr}</pre>
      <div style={{marginTop:16}}>Teams Context (from hook):</div>
      <pre style={{color:'#6f9',background:'#232',padding:8,borderRadius:4,fontSize:14}}>
        {ctx ? JSON.stringify(ctx, null, 2) : "(none)"}
      </pre>
      <div style={{marginTop:16}}>Teams Context (direct call):</div>
      <pre style={{color:'#6f9',background:'#232',padding:8,borderRadius:4,fontSize:14}}>
        {teamsContext ? JSON.stringify(teamsContext, null, 2) : "(fetching...)"}
      </pre>
      <div style={{marginTop:16}}>SSO Step Log:</div>
      <pre style={{color:'#9cf',background:'#001b33',padding:8,borderRadius:4,fontSize:14,overflow:'auto',maxHeight:360}}>
        {JSON.stringify(debug || [], null, 2)}
      </pre>
      <div style={{marginTop:16}}>Browser Info:</div>
      <pre style={{color:'#6cf',background:'#224',padding:8,borderRadius:4,fontSize:14}}>{navigator.userAgent || "(n/a)"}</pre>
    </div>
  );
}

function App() {
  const { user, token, loading: ssoLoading, error: ssoError, debug, context } = useTeamsSSO();
  const userWithEmail = enrichUserWithEmail(user, token);
  return (
    <FluentProvider theme={teamsDarkTheme}>
      <div style={{ minHeight: "100dvh", background: "#1b1e2e", color: "white" }}>
        {!ssoLoading && !ssoError && userWithEmail ? (
          <BookingPage
            user={userWithEmail}
            token={token}
            ssoLoading={ssoLoading}
            ssoError={ssoError}
          />
        ) : (
          <div
            style={{
              maxWidth: 800,
              margin: "120px auto",
              textAlign: "center",
              fontSize: 22,
              color: "#ccc",
            }}
          >
            {ssoLoading ? "Loading..." : ssoError ? "Unable to sign in" : "User not found"}
            {ssoError && (
              <SsoDebugPanel ssoError={ssoError} token={token} debug={debug} ctx={context} />
            )}
          </div>
        )}
      </div>
    </FluentProvider>
  );
}

export default App;
