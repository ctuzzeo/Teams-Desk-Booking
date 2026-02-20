// getLocationsFromGraph.js
// Helpers for acquiring a Graph token and listing Places (workspaces, desks)
// Uses only env vars; no hardcoded secrets.

const { ConfidentialClientApplication } = require("@azure/msal-node");
const fetch = require("node-fetch");

// Gather env vars at call-time (so we can return helpful errors instead of crashing on import)
function getEnv() {
  const tenantId = process.env["AZURE_AD_TENANT_ID"];
  const clientId = process.env["AZURE_AD_CLIENT_ID"];
  const clientSecret = process.env["AZURE_AD_CLIENT_SECRET"];
  const missing = [];
  if (!tenantId) missing.push("AZURE_AD_TENANT_ID");
  if (!clientId) missing.push("AZURE_AD_CLIENT_ID");
  if (!clientSecret) missing.push("AZURE_AD_CLIENT_SECRET");
  return { tenantId, clientId, clientSecret, missing };
}

async function getGraphToken() {
  const { tenantId, clientId, clientSecret, missing } = getEnv();
  if (missing.length) {
    const msg = `Missing environment variables: ${missing.join(", ")}`;
    const err = new Error(msg);
    err.code = "CONFIG_MISSING";
    throw err;
  }

  const cca = new ConfidentialClientApplication({
    auth: {
      clientId,
      authority: `https://login.microsoftonline.com/${tenantId}`,
      clientSecret
    }
  });

  try {
    const result = await cca.acquireTokenByClientCredential({
      scopes: ["https://graph.microsoft.com/.default"]
    });
    if (!result?.accessToken) {
      const err = new Error("Could not acquire access token for Microsoft Graph");
      err.code = "TOKEN_ACQUIRE_FAILED";
      throw err;
    }
    return result.accessToken;
  } catch (e) {
    if (!e.code) e.code = "TOKEN_ACQUIRE_FAILED";
    throw e;
  }
}

// Follow @odata.nextLink to fetch all pages
async function fetchAll(url, token, maxPages = 50) {
  let items = [];
  let next = url;
  let pages = 0;

  while (next) {
    const res = await fetch(next, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json"
      }
    });

    if (!res.ok) {
      const text = await res.text();
      const err = new Error(`Graph error ${res.status}: ${text}`);
      err.code = "GRAPH_ERROR";
      err.status = res.status;
      throw err;
    }

    const data = await res.json();
    items = items.concat(data.value || []);
    next = data["@odata.nextLink"] || null;

    pages += 1;
    if (pages > maxPages) {
      const err = new Error(
        `Pagination exceeded safe limit (${maxPages} pages). Narrow the query.`
      );
      err.code = "PAGINATION_LIMIT";
      throw err;
    }
  }

  return items;
}

/**
 * List workspaces.
 * If ancestorId provided: /beta/places/{id}/descendants/microsoft.graph.workspace
 * Else:                  /beta/places/microsoft.graph.workspace
 */
async function listWorkspaces({ ancestorId } = {}) {
  const token = await getGraphToken();

  const base = ancestorId
    ? `https://graph.microsoft.com/beta/places/${encodeURIComponent(
        ancestorId
      )}/descendants/microsoft.graph.workspace`
    : "https://graph.microsoft.com/beta/places/microsoft.graph.workspace";

  const value = await fetchAll(base, token);

  return value.map((w) => ({
    type: "workspace",
    id: w.id,
    placeId: w.placeId,
    displayName: w.displayName,
    emailAddress: w.emailAddress,
    parentId: w.parentId,
    building: w.building || w.buildingName || null,
    capacity: w.capacity || null,
    visible: true
  }));
}

/**
 * List desks.
 * If ancestorId provided: /beta/places/{id}/descendants/microsoft.graph.desk
 * Else:                  /beta/places/microsoft.graph.desk
 */
async function listDesks({ ancestorId } = {}) {
  const token = await getGraphToken();

  const base = ancestorId
    ? `https://graph.microsoft.com/beta/places/${encodeURIComponent(
        ancestorId
      )}/descendants/microsoft.graph.desk`
    : "https://graph.microsoft.com/beta/places/microsoft.graph.desk";

  const value = await fetchAll(base, token);

  return value.map((d) => ({
    type: "desk",
    id: d.id,
    placeId: d.placeId,
    displayName: d.displayName,
    emailAddress: d?.mailboxDetails?.emailAddress || null,
    parentId: d.parentId || null,
    mode: d?.mode || null,
    isWheelChairAccessible: d?.isWheelChairAccessible ?? null,
    visible: true
  }));
}

module.exports = { listWorkspaces, listDesks };
