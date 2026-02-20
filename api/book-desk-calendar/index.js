const { onBehalfOfGraphClient } = require("../auth/obo");

module.exports = async function (context, req) {
  try {
    const { userName, userEmail, date, workspaceEmail } = req.body;

    context.log("Preparing Graph calendar booking:", {
      userName,
      userEmail,
      date,
      workspaceEmail
    });

    const accessToken = req.headers["x-ms-token-aad-access-token"];
    const client = onBehalfOfGraphClient(accessToken);

    const startDateTime = `${date}T08:00:00`;
    const endDateTime = `${date}T18:00:00`;

    const event = {
      subject: `Desk Booking for ${userName}`,
      body: {
        contentType: "Text",
        content: `Booking made via Akixi Desk Booking for ${userName}`
      },
      start: {
        dateTime: startDateTime,
        timeZone: "GMT Standard Time"
      },
      end: {
        dateTime: endDateTime,
        timeZone: "GMT Standard Time"
      },
      attendees: [
        {
          emailAddress: {
            address: userEmail,
            name: userName
          },
          type: "required"
        }
      ]
    };

    context.log("Creating event via Graph:", event);

    const response = await client
      .api(`/users/${workspaceEmail}/calendar/events`)
      .post(event);

    context.log("Event created:", response?.id);
    context.res = {
      status: 200,
      body: { success: true, eventId: response?.id }
    };
  } catch (err) {
    context.log("Graph calendar error:", err.message || err.toString());
    context.res = {
      status: 500,
      body: {
        success: false,
        error: err.message || "Unknown error"
      }
    };
  }
};
