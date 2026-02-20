const { OnBehalfOfCredential } = require("@azure/identity");
const { Client } = require("@microsoft/microsoft-graph-client");
require("isomorphic-fetch");

const clientId     = process.env['AZURE_CLIENT_ID']     
const clientSecret = process.env['AZURE_CLIENT_SECRET'] 
const tenantId     = process.env['AZURE_TENANT_ID']     

module.exports = async function (context, req) {
  // 1. Auth: OBO with SSO token from Teams
  const userToken = req.headers["authorization"]?.split(" ")[1];
  if (!userToken) {
    context.res = { status: 401, body: "No access token found." };
    return;
  }

  // 2. Get query params
  const building = req.query.building || req.body?.building;
  const date = req.query.date || req.body?.date; // "YYYY-MM-DD"
  if (!building || !date) {
    context.res = { status: 400, body: "Missing building or date." };
    return;
  }

  // 3. Create MS Graph client using OBO
  const credential = new OnBehalfOfCredential({
    tenantId,
    clientId,
    clientSecret,
    userAssertion: userToken,
  });
  const graphClient = Client.initWithMiddleware({
    authProvider: {
      getAccessToken: async () =>
        (await credential.getToken("https://graph.microsoft.com/.default")).token,
    },
  });

  try {
    // 4. Find all desk mailboxes for this building
    //    (Assume "Peterborough Desk" in displayName, or filter as you need)
    const desks = await graphClient
      .api("/places/microsoft.graph.workspace")
      .filter(`building eq '${building}'`)
      .top(50) // adjust if you have more desks
      .get();

    // 5. For each desk, check bookings for that date
    const startDateTime = `${date}T00:00:00`;
    const endDateTime = `${date}T23:59:59`;

    const desksWithBookings = await Promise.all(
      desks.value.map(async (desk) => {
        try {
          // Get events for this desk mailbox on that day
          const events = await graphClient
            .api(`/users/${desk.emailAddress}/calendarView`)
            .query({
              startDateTime,
              endDateTime,
              $top: 10,
            })
            .select("subject,organizer,start,end,attendees")
            .get();

          // Is it free? Show bookings and by whom
          let bookedBy = null;
          if (events.value && events.value.length > 0) {
            // Show the first booking (or all, if needed)
            bookedBy = events.value.map((e) => ({
              subject: e.subject,
              start: e.start,
              end: e.end,
              organizer: e.organizer?.emailAddress?.address || "",
              organizerName: e.organizer?.emailAddress?.name || "",
            }));
          }

          return {
            deskName: desk.displayName,
            deskEmail: desk.emailAddress,
            booked: !!bookedBy,
            bookings: bookedBy || [],
          };
        } catch (e) {
          // If can't access this desk, return as error
          return {
            deskName: desk.displayName,
            deskEmail: desk.emailAddress,
            error: e.message,
            booked: false,
            bookings: [],
          };
        }
      })
    );

    context.res = {
      status: 200,
      body: desksWithBookings,
    };
  } catch (err) {
    context.res = {
      status: 500,
      body: `Error: ${err.message}`,
    };
  }
};
