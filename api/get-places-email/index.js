const { Client } = require("@microsoft/microsoft-graph-client");
const { ClientSecretCredential } = require("@azure/identity");

module.exports = async function (context, req) {
  context.log("[get-places-email] Invoked with /places/{emailAddress}");
  try {
    const tenantId = process.env["AZURE_AD_TENANT_ID"];
    const clientId = process.env["AZURE_AD_CLIENT_ID"];
    const clientSecret = process.env["AZURE_AD_CLIENT_SECRET"];
    if (!tenantId || !clientId || !clientSecret) {
      context.res = { status: 500, body: { error: "Missing Azure AD credentials in environment variables." } };
      return;
    }

    const credential = new ClientSecretCredential(tenantId, clientId, clientSecret);
    const scope = "https://graph.microsoft.com/.default";
    const tokenResponse = await credential.getToken(scope);
    const client = Client.init({ authProvider: (done) => done(null, tokenResponse.token) });

    // List of email addresses to try
    const emails = [
      "G7ea22fec5ff6484ab015012722b0b3f4@akixi.com",
      "PeterboroughDesk02@akixi.com",
      "PeterboroughWorkspace@akixi.com"
    ];

    let results = [];

    for (const email of emails) {
      context.log(`[get-places-email] Checking /places/${email} ...`);
      try {
        const result = await client.api(`/places/${email}`).version('beta').get();
        results.push({ email, found: true, data: result });
      } catch (err) {
        results.push({
          email,
          found: false,
          error: err.body || err.message,
          statusCode: err.statusCode || (err.code === "ResourceNotFound" ? 404 : 500)
        });
      }
    }

    context.res = { status: 200, body: results };
  } catch (err) {
    context.res = { status: 500, body: { error: err.message, stack: err.stack } };
  }
};
