const { Client } = require("@microsoft/microsoft-graph-client");
const { ClientSecretCredential } = require("@azure/identity");

module.exports = async function (context, req) {
  context.log("[get-places] Invoked (Multi-endpoint & PlaceID Test)");

  // Read from environment variables
  const tenantId = process.env["AZURE_AD_TENANT_ID"];
  const clientId = process.env["AZURE_AD_CLIENT_ID"];
  const clientSecret = process.env["AZURE_AD_CLIENT_SECRET"];

  // Basic check
  if (!tenantId || !clientId || !clientSecret) {
    context.res = {
      status: 500,
      body: { error: "Missing Azure AD credentials in environment variables." }
    };
    return;
  }

  // App-only auth
  const credential = new ClientSecretCredential(tenantId, clientId, clientSecret);
  const scope = "https://graph.microsoft.com/.default";
  let tokenResponse;
  try {
    tokenResponse = await credential.getToken(scope);
  } catch (err) {
    context.log("[get-places] ERROR acquiring token", err);
    context.res = {
      status: 500,
      body: { error: "Failed to get Graph token", details: err.message }
    };
    return;
  }

  const graphClient = Client.init({
    authProvider: (done) => done(null, tokenResponse.token)
  });

  // Endpoints to test
  const endpoints = [
    { name: "places", path: "/places" },
    { name: "places/building", path: "/places/building" },
    { name: "places/room", path: "/places/room" },
    { name: "places/workspace", path: "/places/workspace" },
    { name: "places/roomlist", path: "/places/roomlist" }
  ];

  // Place IDs to test (from your PowerShell output)
  const placeIds = [
    "46a501b8-4a3a-4390-a38b-6a26fbc8f351" // Peterborough
  ];

  const results = [];

  // Test each endpoint in turn
  for (const ep of endpoints) {
    context.log(`[get-places] Testing endpoint: ${ep.path}`);
    try {
      const res = await graphClient.api(ep.path).version("beta").get();
      const value = res.value || [];
      context.log(`[get-places] - ${ep.name}: ${value.length} items`);
      results.push({
        endpoint: ep.path,
        count: value.length,
        sample: value.slice(0, 2),
        raw: value
      });
    } catch (err) {
      context.log(`[get-places] - ERROR at ${ep.path}:`, err.message);
      results.push({
        endpoint: ep.path,
        error: err.message
      });
    }
  }

  // Test each Place ID directly
  for (const placeId of placeIds) {
    const ep = `/places/${placeId}`;
    context.log(`[get-places] Testing endpoint: ${ep}`);
    try {
      const res = await graphClient.api(ep).version("beta").get();
      context.log(`[get-places] - placeId: ${placeId} — result:`, !!res ? "OK" : "No data");
      results.push({
        endpoint: ep,
        result: res
      });
    } catch (err) {
      context.log(`[get-places] - ERROR at ${ep}:`, err.message);
      results.push({
        endpoint: ep,
        error: err.message
      });
    }
  }

  context.res = {
    status: 200,
    body: { checkedEndpoints: endpoints.map(e=>e.path).concat(placeIds.map(id=>"/places/"+id)), results }
  };
};
