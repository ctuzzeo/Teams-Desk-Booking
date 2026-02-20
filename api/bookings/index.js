// /api/bookings/index.js

const { ConfidentialClientApplication } = require('@azure/msal-node');
const fetch = require('node-fetch');

/* ─────────────────────────────────────────────────────────────────────────────
   MSAL config (kept as in your last working file, incl. safe fallbacks)
   ──────────────────────────────────────────────────────────────────────────── */
const clientId     = process.env['AZURE_CLIENT_ID']     
const clientSecret = process.env['AZURE_CLIENT_SECRET'] 
const tenantId     = process.env['AZURE_TENANT_ID']     

const msalConfig = {
  auth: {
    clientId,
    authority: `https://login.microsoftonline.com/${tenantId}`,
    clientSecret,
  },
};
const SCOPES = ['https://graph.microsoft.com/.default'];
let cca;
try {
  cca = new ConfidentialClientApplication(msalConfig);
} catch (e) {
  // MSAL init errors will be caught in acquireToken and added to debugLog
  cca = null;
}

const TZ = 'Europe/London';

/* Standing/Shared labels - capacity-based resources
   - Peterborough standing desk resources
*/
const STANDING_LABELS = [
  // Peterborough
  'Peterborough Large Standing Desk',
  'Peterborough Standing Desk Area'
];

/* ─────────────────────────────────────────────────────────────────────────────
   Small helpers
   ──────────────────────────────────────────────────────────────────────────── */
const j = (x) => JSON.stringify(x, null, 2);

function safeName(s) {
  if (!s || typeof s !== 'string') return '';
  return s.replace(/\s+/g, ' ').trim();
}

function pushErrAndReturn(context, debugLog, status, msg, detail) {
  debugLog.push(`[ERROR] ${msg}`);
  if (detail) debugLog.push(`[DETAIL] ${detail}`);
  context.res = { status, body: { error: msg, detail, debugLog } };
}

async function acquireToken(debugLog) {
  if (!cca) {
    debugLog.push('[ERROR] MSAL not initialized - check client configuration');
    throw new Error('MSAL not initialized (missing client configuration)');
  }
  debugLog.push('[STEP] Acquiring Microsoft Graph token...');
  try {
  const result = await cca.acquireTokenByClientCredential({ scopes: SCOPES });
    if (!result || !result.accessToken) {
      debugLog.push('[ERROR] No access token received from MSAL');
      if (result?.error) debugLog.push(`[ERROR] MSAL error: ${result.error}`);
      if (result?.errorDescription) debugLog.push(`[ERROR] MSAL error description: ${result.errorDescription}`);
      throw new Error('No access token received');
    }
  debugLog.push('[OK] Acquired access token.');
  return result.accessToken;
  } catch (err) {
    debugLog.push(`[ERROR] Token acquisition failed: ${err.message}`);
    throw err;
  }
}

// Follow @odata.nextLink for calendarView (so we don't truncate standing desk)
async function graphGetAllCalendarView(email, startISO, endISO, accessToken, debugLog, includeAttendees = false) {
  // Request attendees field if needed - $expand doesn't work with calendarView, so use $select
  // Include seriesMasterId, type, and recurrence to detect recurring events
  const selectFields = includeAttendees 
    ? 'subject,organizer,start,end,attendees,body,location,seriesMasterId,type,recurrence'
    : 'subject,organizer,start,end,body,location,seriesMasterId,type,recurrence';
  let url = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(email)}` +
            `/calendar/calendarView?startDateTime=${encodeURIComponent(startISO)}` +
            `&endDateTime=${encodeURIComponent(endISO)}&$top=50` +
            `&$select=${encodeURIComponent(selectFields)}`;
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    Prefer: `outlook.timezone="${TZ}"`,
    'Content-Type': 'application/json',
  };
  const all = [];
  let hop = 1;
  while (url) {
    debugLog.push(`[GRAPH] GET hop ${hop}: ${url}`);
    const res = await fetch(url, { headers });
    const text = await res.text();
    debugLog.push(`[GRAPH] ${res.status} payload:`);
    debugLog.push(text);
    if (!res.ok) throw new Error(`Graph calendarView ${res.status}`);
    let data;
    try { data = text ? JSON.parse(text) : {}; } catch { data = {}; }
    if (Array.isArray(data.value)) all.push(...data.value);
    url = data['@odata.nextLink'] || null;
    hop += 1;
  }
  return all;
}

function extractPeopleNames(ev) {
  const names = new Set();
  const add = (n) => {
    const s = safeName(n);
    if (s && s.length > 1) names.add(s);
  };

  if (ev.organizer?.emailAddress?.name) add(ev.organizer.emailAddress.name);
  if (Array.isArray(ev.attendees)) {
    for (const a of ev.attendees) {
      const t = (a.type || '').toLowerCase();
      if (t !== 'resource' && a.emailAddress?.name) add(a.emailAddress.name);
    }
  }
  if (ev.subject) add(ev.subject);

  return Array.from(names);
}

// Resolve the places URL: prefer SWA_BASE_URL; else fall back to your live SWA domain
function getPlacesUrl(debugLog) {
  const base = process.env['SWA_BASE_URL']
    ? String(process.env['SWA_BASE_URL']).replace(/\/+$/, '')
    : 'https://happy-river-07a308303.6.azurestaticapps.net';
  const url = `${base}/api/workspaces`;
  debugLog.push(`[INFO] places URL => ${url}`);
  return url;
}

/* ─────────────────────────────────────────────────────────────────────────────
   Azure Function
   ──────────────────────────────────────────────────────────────────────────── */
module.exports = async function (context, req) {
  const debugLog = [];
  debugLog.push('📟 [Bookings API] Invoked.');
  debugLog.push('HTTP Method: ' + req.method);

  try {
    // ───────────── POST: create booking ─────────────
    if (req.method === 'POST') {
      if (!req.body || !req.body.email || !req.body.date || !req.body.user || !req.body.user.email) {
        return pushErrAndReturn(context, debugLog, 400, 'Missing required fields (email, date, user.email)', j(req.body));
      }

      // Log raw body first to debug
      debugLog.push(`[STEP] Raw request body keys: ${Object.keys(req.body || {}).join(', ')}`);
      debugLog.push(`[STEP] Raw isRecurring value: ${req.body?.isRecurring} (type: ${typeof req.body?.isRecurring})`);
      
      const { 
        email: mailboxEmail, 
        date, 
        user, 
        sendEmailNotification = false,
        startTime,
        endTime,
        subject = null,
        attendees = [],
        isRecurring = false,
        recurrencePattern = null,
        recurrenceEndDate = null,
        isTeamsMeeting = false,
      } = req.body;
      
      // Parse boolean values explicitly (they might come as strings)
      const parsedIsRecurring = isRecurring === true || isRecurring === 'true' || String(isRecurring).toLowerCase() === 'true';
      const parsedIsTeamsMeeting = isTeamsMeeting === true || isTeamsMeeting === 'true' || String(isTeamsMeeting).toLowerCase() === 'true';
      
      // Force Teams meeting for meeting rooms
      const isMeetingRoom = mailboxEmail && (
        mailboxEmail.toLowerCase().includes('boardroom') ||
        mailboxEmail.toLowerCase().includes('meetingroom') ||
        mailboxEmail.toLowerCase().includes('thesnug') ||
        mailboxEmail.toLowerCase().includes('peterboroughboardroom') ||
        mailboxEmail.toLowerCase().includes('peterboroughmeetingroom')
      );
      const finalIsTeamsMeeting = parsedIsTeamsMeeting || isMeetingRoom;
      
      debugLog.push(`[STEP] Booking details: mailboxEmail=${mailboxEmail}, isTeamsMeeting=${parsedIsTeamsMeeting}, isMeetingRoom=${isMeetingRoom}, finalIsTeamsMeeting=${finalIsTeamsMeeting}`);
      debugLog.push(`[STEP] Recurrence: isRecurring=${isRecurring} (parsed: ${parsedIsRecurring}), pattern=${recurrencePattern}, endDate=${recurrenceEndDate}`);
      debugLog.push(`[STEP] Attendees: ${JSON.stringify(attendees)}`);
      
      let accessToken;
      try {
        accessToken = await acquireToken(debugLog);
      } catch (err) {
        return pushErrAndReturn(context, debugLog, 500, 'Failed to acquire access token', err.message);
      }

      // For meeting rooms, use provided startTime/endTime; for desks, use default 8am-6pm
      const start = startTime ? `${date}T${startTime}:00` : `${date}T08:00:00`;
      const end = endTime ? `${date}T${endTime}:00` : `${date}T18:00:00`;
      
      // Build attendees array - include organizer and provided attendees
      const allAttendees = [];
      
      // Add organizer
      allAttendees.push({
        emailAddress: { 
          address: user.email, 
          name: user.displayName || user.email 
        },
        type: 'Required'
      });
      
      // Add room as resource
      allAttendees.push({
        emailAddress: { 
          address: mailboxEmail, 
          name: mailboxEmail 
        },
        type: 'Resource'
      });
      
      // Add provided attendees
      if (Array.isArray(attendees) && attendees.length > 0) {
        attendees.forEach(attendeeEmail => {
          if (attendeeEmail && attendeeEmail.trim() !== '' && attendeeEmail !== user.email) {
            allAttendees.push({
              emailAddress: { 
                address: attendeeEmail.trim(), 
                name: attendeeEmail.trim().split('@')[0] 
              },
              type: 'Required'
            });
          }
        });
      }
      
      // Build recurrence pattern if needed
      let recurrence = null;
      if (parsedIsRecurring && recurrencePattern && recurrenceEndDate) {
        // Ensure dates are in YYYY-MM-DD format
        const endDateStr = recurrenceEndDate.split('T')[0]; // Remove time if present
        const startDateStr = date.split('T')[0]; // Remove time if present
        
        // Determine pattern type
        let patternType = 'weekly'; // default
        if (recurrencePattern === 'daily') {
          patternType = 'daily';
        } else if (recurrencePattern === 'weekly') {
          patternType = 'weekly';
        } else if (recurrencePattern === 'monthly') {
          patternType = 'absoluteMonthly';
        }
        
        // Build pattern object
        const pattern = {
          type: patternType,
          interval: 1,
        };
        
        // For weekly patterns, add daysOfWeek based on the start date
        if (patternType === 'weekly') {
          const startDate = new Date(startDateStr + 'T12:00:00');
          const dayOfWeek = startDate.getDay(); // 0 = Sunday, 1 = Monday, ..., 6 = Saturday
          const dayNames = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
          pattern.daysOfWeek = [dayNames[dayOfWeek]];
        }
        
        // For monthly patterns, add dayOfMonth based on the start date
        if (patternType === 'absoluteMonthly') {
          const startDate = new Date(startDateStr + 'T12:00:00');
          pattern.dayOfMonth = startDate.getDate();
        }
        
        recurrence = {
          pattern: pattern,
          range: {
            type: 'endDate',
            endDate: endDateStr,
            startDate: startDateStr,
          }
        };
        debugLog.push('[STEP] Recurrence pattern:');
        debugLog.push(JSON.stringify(recurrence, null, 2));
      }
      
      // Create event - for Teams meetings, include attendees and set isOnlineMeeting
      // Always include attendees for Teams meetings (at least organizer and room)
      // Use provided subject if available, otherwise use default
      // Map email addresses to display names for default subject
      const getRoomDisplayName = (email) => {
        const emailLower = email.toLowerCase();
        if (emailLower.includes('peterboroughboardroom')) return 'Peterborough Board Room';
        if (emailLower.includes('peterboroughmeetingroom')) return 'Peterborough Meeting Room';
        if (emailLower.includes('thesnug')) return 'The Snug';
        // Fallback: try to format the email address part
        const emailPart = email.split('@')[0];
        return emailPart.replace(/([A-Z])/g, ' $1').trim().replace(/\b\w/g, l => l.toUpperCase());
      };
      
      const eventSubject = subject && subject.trim() 
        ? subject.trim()
        : (finalIsTeamsMeeting 
          ? `Meeting: ${getRoomDisplayName(mailboxEmail)}`
          : `Desk Booking for ${user.displayName || user.email}`);
      
      const event = {
        subject: eventSubject,
        body: { 
          contentType: 'HTML', 
          content: finalIsTeamsMeeting 
            ? `Teams meeting organized by ${user.displayName || user.email}`
            : `Booking requested by ${user.displayName || user.email}` 
        },
        start: { dateTime: start, timeZone: TZ },
        end: { dateTime: end, timeZone: TZ },
        location: { displayName: mailboxEmail },
        isOnlineMeeting: finalIsTeamsMeeting,
        onlineMeetingProvider: finalIsTeamsMeeting ? 'teamsForBusiness' : undefined,
        showAs: 'busy',
        allowNewTimeProposals: false,
        ...(finalIsTeamsMeeting ? { attendees: allAttendees } : {}),
        ...(recurrence ? { recurrence } : {}),
      };

      if (finalIsTeamsMeeting) {
        debugLog.push('[STEP] Creating Teams meeting with attendees:');
      } else {
      debugLog.push('[STEP] Creating calendar event (without attendees):');
      }
      debugLog.push(j(event));

      const createUrl = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(mailboxEmail)}/calendar/events${finalIsTeamsMeeting ? '?sendNotifications=true' : ''}`;
      const createRes = await fetch(createUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Prefer: `outlook.timezone="${TZ}"`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(event),
      });
      const createText = await createRes.text();
      debugLog.push(`[GRAPH create] ${createRes.status} payload:`);
      debugLog.push(createText);

      if (!createRes.ok) {
        return pushErrAndReturn(context, debugLog, createRes.status, 'Failed to create calendar event', createText);
      }

      let eventData = null;
      try { 
        eventData = JSON.parse(createText);
      } catch (e) {
        return pushErrAndReturn(context, debugLog, 500, 'Failed to parse created event response', createText);
      }

      // For Teams meetings, attendees are already included, so we're done
      // For desk bookings, conditionally add attendees based on user preference
      if (!finalIsTeamsMeeting && sendEmailNotification && eventData && eventData.id) {
        const attendee = {
          emailAddress: { address: user.email, name: user.displayName || user.email },
          type: 'Required'
        };
        
        const updateEvent = {
          attendees: [attendee]
        };

        debugLog.push('[STEP] Adding attendee to event (user requested email notification):');
        debugLog.push(j(updateEvent));

        const updateUrl = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(mailboxEmail)}/calendar/events/${eventData.id}?sendNotifications=true`;
        const updateRes = await fetch(updateUrl, {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(updateEvent),
        });
        const updateText = await updateRes.text();
        debugLog.push(`[GRAPH update] ${updateRes.status} payload:`);
        debugLog.push(updateText);

        if (!updateRes.ok) {
          debugLog.push(`[WARNING] Failed to add attendee, but event was created. Status: ${updateRes.status}`);
        } else {
          debugLog.push('[INFO] Attendee added successfully - email notification will be sent');
        }
      } else if (finalIsTeamsMeeting) {
        debugLog.push('[INFO] Teams meeting created with all attendees - invitations will be sent automatically');
      } else {
        debugLog.push('[STEP] Event created without attendees to prevent email notifications');
      }

      context.res = { status: 200, body: { message: 'Booking created successfully', data: eventData, debugLog } };
      return;
    }

    // ───────────── GET: list bookings ─────────────
    if (req.method === 'GET') {
      const building = (req.query.building || '').trim();
      const date     = (req.query.date || '').trim();
      const roomEmail = (req.query.room || '').trim(); // For meeting rooms
      
      if (!building || !date) {
        return pushErrAndReturn(context, debugLog, 400, 'Missing building or date query param', `building: ${building}, date: ${date}`);
      }

      debugLog.push(`[STEP] Building: "${building}", Date: ${date}${roomEmail ? `, Room: ${roomEmail}` : ''}`);

      // Handle meeting room query directly
      if (roomEmail) {
        let accessToken;
        try {
          accessToken = await acquireToken(debugLog);
        } catch (err) {
          return pushErrAndReturn(context, debugLog, 500, 'Failed to acquire access token', err.message);
        }

        // Query a wider time range to catch timezone issues (start earlier, end later)
        // Also query the day before and after to catch any timezone edge cases
        const startISO = `${date}T00:00:00`;  // Start at midnight to catch early bookings
        const endISO   = `${date}T23:59:59`;  // End at end of day
        
        debugLog.push(`[STEP] Querying meeting room directly: ${roomEmail} on ${date}`);
        debugLog.push(`[STEP] Time range: ${startISO} to ${endISO} (timezone: ${TZ})`);
        
        try {
          const events = await graphGetAllCalendarView(roomEmail, startISO, endISO, accessToken, debugLog, true);
          
          debugLog.push(`[OK] Found ${events.length} events for meeting room ${roomEmail}`);
          
          // For Teams meetings, calendarView might not return all attendees
          // Fetch full event details to get complete attendee list
          const eventsWithFullDetails = await Promise.all(
            events.map(async (ev) => {
              if (!ev.id) return ev;
              
              try {
                // Fetch full event - try without $select first to get all fields
                // For Teams meetings, we need all fields to get complete attendee list
                const eventUrl = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(roomEmail)}/calendar/events/${ev.id}`;
                const eventRes = await fetch(eventUrl, {
                  headers: {
                    Authorization: `Bearer ${accessToken}`,
                    'Content-Type': 'application/json',
                  },
                });
                
                if (eventRes.ok) {
                  const eventData = await eventRes.json();
                  const attendeeCount = Array.isArray(eventData.attendees) ? eventData.attendees.length : 0;
                  const isTeamsMeeting = eventData.isOnlineMeeting || !!eventData.onlineMeeting;
                  
                  // Preserve seriesMasterId, type, and recurrence from calendarView if not in full event
                  // These are important for detecting recurring series
                  if (!eventData.seriesMasterId && ev.seriesMasterId) {
                    eventData.seriesMasterId = ev.seriesMasterId;
                  }
                  if (!eventData.type && ev.type) {
                    eventData.type = ev.type;
                  }
                  if (!eventData.recurrence && ev.recurrence) {
                    eventData.recurrence = ev.recurrence;
                  }
                  
                  // For Teams meetings, try to get participants from the online meeting
                  let allAttendees = eventData.attendees || ev.attendees || [];
                  
                  if (isTeamsMeeting) {
                    // Try to get the event from the organizer's perspective - they might see more attendees
                    // Use calendarView instead of direct event access, as the event ID might be different
                    if (eventData.organizer?.emailAddress?.address) {
                      const organizerEmail = eventData.organizer.emailAddress.address;
                      try {
                        // Get the event start/end times to query organizer's calendarView
                        const eventStart = eventData.start?.dateTime || ev.start?.dateTime || ev.start;
                        const eventEnd = eventData.end?.dateTime || ev.end?.dateTime || ev.end;
                        
                        if (eventStart && eventEnd) {
                          // Extract date from event start
                          const eventDate = new Date(eventStart);
                          const dateStr = eventDate.toISOString().split('T')[0];
                          const startISO = `${dateStr}T00:00:00`;
                          const endISO = `${dateStr}T23:59:59`;
                          
                          const orgCalendarViewUrl = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(organizerEmail)}/calendar/calendarView?startDateTime=${encodeURIComponent(startISO)}&endDateTime=${encodeURIComponent(endISO)}&$select=id,subject,attendees,start,end,isOnlineMeeting,onlineMeetingProvider`;
                          const orgEventRes = await fetch(orgCalendarViewUrl, {
                            headers: {
                              Authorization: `Bearer ${accessToken}`,
                              'Content-Type': 'application/json',
                              Prefer: `outlook.timezone="${TZ}"`,
                            },
                          });
                          
                          if (orgEventRes.ok) {
                            const orgCalendarData = await orgEventRes.json();
                            const orgEvents = orgCalendarData.value || [];
                            
                            // Find the matching event by exact time range (most reliable)
                            // Teams meetings may have different subjects in different calendars
                            let matchingEvent = orgEvents.find(orgEv => {
                              const orgStart = orgEv.start?.dateTime || orgEv.start;
                              const orgEnd = orgEv.end?.dateTime || orgEv.end;
                              return orgStart === eventStart && orgEnd === eventEnd;
                            });
                            
                            // If no exact match, try matching by start time within 1 minute (timezone differences)
                            if (!matchingEvent && eventStart) {
                              matchingEvent = orgEvents.find(orgEv => {
                                const orgStart = orgEv.start?.dateTime || orgEv.start;
                                if (!orgStart) return false;
                                const timeDiff = Math.abs(new Date(orgStart).getTime() - new Date(eventStart).getTime());
                                return timeDiff < 60000; // Within 1 minute
                              });
                            }
                            
                            if (matchingEvent) {
                              const orgAttendeeCount = Array.isArray(matchingEvent.attendees) ? matchingEvent.attendees.length : 0;
                              
                              if (orgAttendeeCount > attendeeCount) {
                                allAttendees = matchingEvent.attendees || allAttendees;
                              }
                            }
                          }
                        }
                      } catch (err) {
                        debugLog.push(`[ERROR] Failed to fetch organizer view: ${err.message}`);
                      }
                    }
                  }
                  
                  // Merge full event data, prioritizing the detailed version
                  return { ...ev, ...eventData, attendees: allAttendees };
                } else {
                  return ev;
                }
              } catch (err) {
                debugLog.push(`[ERROR] Error fetching full event: ${err.message}`);
                return ev;
              }
            })
          );
          
          if (eventsWithFullDetails.length === 0) {
            // Try querying a wider range to see if there are any events at all
            const prevDate = new Date(date);
            prevDate.setDate(prevDate.getDate() - 1);
            const nextDate = new Date(date);
            nextDate.setDate(nextDate.getDate() + 1);
            const prevDateStr = prevDate.toISOString().split('T')[0];
            const nextDateStr = nextDate.toISOString().split('T')[0];
            
            debugLog.push(`[DEBUG] No events found. Checking adjacent days...`);
            debugLog.push(`[DEBUG] Checking previous day: ${prevDateStr}`);
            const prevEvents = await graphGetAllCalendarView(
              roomEmail, 
              `${prevDateStr}T00:00:00`, 
              `${prevDateStr}T23:59:59`, 
              accessToken, 
              debugLog
            );
            debugLog.push(`[DEBUG] Previous day events: ${prevEvents.length}`);
            
            debugLog.push(`[DEBUG] Checking next day: ${nextDateStr}`);
            const nextEvents = await graphGetAllCalendarView(
              roomEmail, 
              `${nextDateStr}T00:00:00`, 
              `${nextDateStr}T23:59:59`, 
              accessToken, 
              debugLog
            );
            debugLog.push(`[DEBUG] Next day events: ${nextEvents.length}`);
          }
          
          // Return events in the same format as desk bookings
          context.res = { 
            status: 200, 
            body: { 
              results: [{
                emailAddress: roomEmail,
                displayName: building,
                booking: eventsWithFullDetails.length > 0 ? eventsWithFullDetails[0] : null,
                events: eventsWithFullDetails // Include all events with full details for parsing
              }], 
              debugLog 
            } 
          };
          return;
        } catch (err) {
          return pushErrAndReturn(context, debugLog, 500, `Failed to fetch meeting room bookings: ${err.message}`, err.message);
        }
      }

      // 1) Token
      let accessToken;
      try {
        accessToken = await acquireToken(debugLog);
      } catch (err) {
        return pushErrAndReturn(context, debugLog, 500, 'Failed to acquire access token', err.message);
      }

      // 2) Places (support both legacy array and new {workspaces, desks})
      const placesUrl = getPlacesUrl(debugLog);
      let workspaces = [];
      let desks = [];
      try {
        debugLog.push(`[STEP] Fetching places: ${placesUrl}`);
        const resp = await fetch(placesUrl, { headers: { Accept: 'application/json' } });
        const text = await resp.text();
        debugLog.push(`[PLACES] ${resp.status} payload:`);
        debugLog.push(text);
        if (!resp.ok) return pushErrAndReturn(context, debugLog, resp.status, 'Failed to load places', text);

        let payload = {};
        try { payload = text ? JSON.parse(text) : {}; } catch { payload = {}; }

        if (Array.isArray(payload)) {
          // legacy: array of workspaces
          workspaces = payload;
        } else {
          workspaces = Array.isArray(payload.workspaces) ? payload.workspaces : [];
          desks      = Array.isArray(payload.desks) ? payload.desks : [];
        }
        debugLog.push(`[OK] places parsed: workspaces=${workspaces.length}, desks=${desks.length}`);
      } catch (err) {
        return pushErrAndReturn(context, debugLog, 500, 'Failed to load places', err.message);
      }

      // 3) Choose items by building:
      //    - Peterborough: desks whose name is Peterborough Desk ##, plus its standing workspace
      const isPeterborough = /peterborough/i.test(building);
      let items = [];
      if (isPeterborough) {
        const pbDesks = desks.filter(d => /peterborough/i.test(d.displayName || ''));
        const pbStanding = workspaces.filter(w =>
          STANDING_LABELS.some(lbl => (w.displayName || '').toLowerCase() === lbl.toLowerCase())
        );
        items = [...pbDesks, ...pbStanding];
        debugLog.push(`[OK] Selected ${items.length} items for Peterborough (desks + standing).`);
      }

      // 4) For each item, read events and format output
      const startISO = `${date}T08:00:00`;
      const endISO   = `${date}T18:00:00`;
      const results = [];

      for (const ws of items) {
        const email = ws.emailAddress;
        const isStanding = STANDING_LABELS.some(
          (lbl) => (ws.displayName || '').toLowerCase() === lbl.toLowerCase()
        );

        let booking = null;
        let attendeeNames = [];

        try {
          debugLog.push(`[STEP] Querying Graph for bookings: ${email} on ${date}`);
          const events = await graphGetAllCalendarView(email, startISO, endISO, accessToken, debugLog);

          if (isStanding) {
            // For standing: show distinct names (up to 6)
            let names = [];
            for (const ev of events) names = names.concat(extractPeopleNames(ev));
            const uniq = Array.from(new Set(names.map(safeName).filter(Boolean)));
            attendeeNames = uniq.slice(0, 6);
          } else if (Array.isArray(events) && events.length > 0) {
            const ev = events[0];
            // Extract the actual booker's name from attendees, not organizer (which is the desk)
            const bookerNames = extractPeopleNames(ev);
            const bookerName = bookerNames.length > 0 ? bookerNames[0] : 'Unknown';
            
            booking = {
              subject: ev.subject || '',
              organizer: bookerName, // Use the actual booker's name, not desk name
              start: ev.start,
              end: ev.end
            };
            // Use the booker's name for display
            attendeeNames = [bookerName].filter(Boolean);
          }
        } catch (err) {
          debugLog.push(`[Booking check failed for "${ws.displayName}"] ${err.message}`);
        }

        results.push({
          ...ws,
          booking,
          attendeeNames
        });
      }

      context.res = { status: 200, body: { results, debugLog } };
      return;
    }

    // ───────────── DELETE: cancel or decline booking ─────────────
    if (req.method === 'DELETE') {
      if (!req.body || !req.body.email || !req.body.date || !req.body.user || !req.body.user.email) {
        return pushErrAndReturn(context, debugLog, 400, 'Missing required fields (email, date, user.email)', j(req.body));
      }

      const { email: mailboxEmail, date, user, action = 'cancel', cancelSeries = false, seriesMasterId = null, occurrenceId = null, startTime = null, endTime = null } = req.body;
      const isDecline = action === 'decline';
      
      debugLog.push(`[STEP] Action: ${action} (isDecline: ${isDecline}), cancelSeries: ${cancelSeries}, seriesMasterId: ${seriesMasterId || 'none'}, occurrenceId: ${occurrenceId || 'none'}, startTime: ${startTime || 'none'}, endTime: ${endTime || 'none'}`);
      let accessToken;
      try {
        accessToken = await acquireToken(debugLog);
      } catch (err) {
        return pushErrAndReturn(context, debugLog, 500, 'Failed to acquire access token', err.message);
      }

      // Find the event for this date and user
      const startISO = `${date}T08:00:00`;
      const endISO   = `${date}T18:00:00`;
      
      debugLog.push(`[STEP] Finding booking to cancel: ${mailboxEmail} on ${date} for ${user.email}`);
      
      const events = await graphGetAllCalendarView(mailboxEmail, startISO, endISO, accessToken, debugLog);
      
      // Find the event that has this user as an attendee or matches the user in the subject
      let eventToDelete = null;
      debugLog.push(`[STEP] Checking ${events.length} events for cancellation match`);
      
      for (const ev of events) {
        // Fetch full event details to get complete attendee list
        let fullEvent = ev;
        if (ev.id) {
          try {
            const eventUrl = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(mailboxEmail)}/calendar/events/${ev.id}`;
            const eventRes = await fetch(eventUrl, {
              headers: {
                Authorization: `Bearer ${accessToken}`,
                'Content-Type': 'application/json',
              },
            });
            if (eventRes.ok) {
              fullEvent = await eventRes.json();
              debugLog.push(`[STEP] Fetched full event details for ${ev.id}, attendees: ${Array.isArray(fullEvent.attendees) ? fullEvent.attendees.length : 0}, type: ${fullEvent.type}, seriesMasterId: ${fullEvent.seriesMasterId || 'none'}, recurrence: ${fullEvent.recurrence ? 'yes' : 'no'}`);
            }
          } catch (err) {
            debugLog.push(`[WARNING] Could not fetch full event details: ${err.message}`);
          }
        }
        
        // Check if user email matches any attendee email
        const hasUserAsAttendee = Array.isArray(fullEvent.attendees) && fullEvent.attendees.some(
          (a) => a.emailAddress?.address?.toLowerCase() === user.email.toLowerCase()
        );
        
        // Check if user email matches organizer email (in case the user is the organizer)
        const organizerMatches = fullEvent.organizer?.emailAddress?.address?.toLowerCase() === user.email.toLowerCase();
        
        // Check if subject contains user's display name or email
        // Handle both "Desk Booking for {name}" and "Meeting in..." patterns for Teams meetings
        const subject = fullEvent.subject || '';
        const userDisplayName = user.displayName || '';
        const userEmail = user.email || '';
        const isTeamsMeetingEvent = fullEvent.isOnlineMeeting || fullEvent.onlineMeetingProvider === 'teamsForBusiness';
        
        // For Teams meetings, if the subject contains "Meeting in" and user is an attendee, allow cancellation
        // Also check if subject contains user's name or email
        const subjectMatches = subject && (
          subject.toLowerCase().includes(userDisplayName.toLowerCase()) ||
          subject.toLowerCase().includes(userEmail.toLowerCase()) ||
          (userDisplayName && subject.toLowerCase().includes(`desk booking for ${userDisplayName.toLowerCase()}`)) ||
          (isTeamsMeetingEvent && hasUserAsAttendee && subject.toLowerCase().includes('meeting in'))
        );
        
        // Check if time matches (if startTime and endTime are provided)
        let timeMatches = true; // Default to true if no time specified (backward compatibility)
        if (startTime && endTime) {
          const eventStart = fullEvent.start?.dateTime || fullEvent.start;
          const eventEnd = fullEvent.end?.dateTime || fullEvent.end;
          
          if (eventStart && eventEnd) {
            // Parse the requested time slot
            const requestedStart = `${date}T${startTime}:00`;
            const requestedEnd = `${date}T${endTime}:00`;
            
            // Check if event overlaps with requested time slot
            // Event matches if it overlaps: eventStart < requestedEnd AND eventEnd > requestedStart
            const eventStartTime = new Date(eventStart).getTime();
            const eventEndTime = new Date(eventEnd).getTime();
            const requestedStartTime = new Date(requestedStart).getTime();
            const requestedEndTime = new Date(requestedEnd).getTime();
            
            timeMatches = eventStartTime < requestedEndTime && eventEndTime > requestedStartTime;
            
            debugLog.push(`[MATCH CHECK] Time match: event ${eventStart} - ${eventEnd} vs requested ${requestedStart} - ${requestedEnd} = ${timeMatches}`);
          } else {
            timeMatches = false;
            debugLog.push(`[MATCH CHECK] Time match: false (event missing start/end times)`);
          }
        }
        
        debugLog.push(`[MATCH CHECK] Event subject: "${subject}", User: "${userDisplayName}" (${userEmail})`);
        debugLog.push(`[MATCH CHECK] Is Teams meeting: ${isTeamsMeetingEvent}`);
        debugLog.push(`[MATCH CHECK] Organizer: ${fullEvent.organizer?.emailAddress?.address || 'none'}, Attendees: ${Array.isArray(fullEvent.attendees) ? fullEvent.attendees.map(a => a.emailAddress?.address).join(', ') : 'none'}`);
        debugLog.push(`[MATCH CHECK] Attendee match: ${hasUserAsAttendee}, Organizer match: ${organizerMatches}, Subject match: ${subjectMatches}, Time match: ${timeMatches}`);
        
        // Match must include both user match AND time match (if time is specified)
        if ((hasUserAsAttendee || organizerMatches || subjectMatches) && timeMatches) {
          eventToDelete = fullEvent;
          debugLog.push(`[MATCH] Found matching event: ${fullEvent.id}`);
          break;
        }
      }

      if (!eventToDelete || !eventToDelete.id) {
        return pushErrAndReturn(context, debugLog, 404, `No booking found to ${isDecline ? 'decline' : 'cancel'}`, 'No matching event found for this user');
      }

      // Determine if this is a recurring series event
      const isRecurringEvent = !!(eventToDelete.seriesMasterId || eventToDelete.recurrence || eventToDelete.type === 'occurrence' || eventToDelete.type === 'seriesMaster');
      const eventSeriesMasterId = eventToDelete.seriesMasterId || (eventToDelete.type === 'seriesMaster' ? eventToDelete.id : null);
      const eventOccurrenceId = eventToDelete.occurrenceId || (eventToDelete.type === 'occurrence' ? eventToDelete.id : null);
      
      // Use provided seriesMasterId/occurrenceId if available, otherwise use from event
      const finalSeriesMasterId = seriesMasterId || eventSeriesMasterId;
      const finalOccurrenceId = occurrenceId || eventOccurrenceId;
      
      debugLog.push(`[STEP] Event type: ${eventToDelete.type}, isRecurring: ${isRecurringEvent}, seriesMasterId: ${finalSeriesMasterId || 'none'}, occurrenceId: ${finalOccurrenceId || 'none'}`);
      
      // For decline: remove user from attendees list
      // For cancel: delete the entire event or series
      if (isDecline) {
        debugLog.push(`[STEP] Declining meeting: removing user ${user.email} from attendees`);
        
        // Get current attendees and remove the user
        const currentAttendees = Array.isArray(eventToDelete.attendees) ? eventToDelete.attendees : [];
        const updatedAttendees = currentAttendees.filter(
          (a) => a.emailAddress?.address?.toLowerCase() !== user.email.toLowerCase()
        );
        
        debugLog.push(`[STEP] Attendees before: ${currentAttendees.length}, after: ${updatedAttendees.length}`);
        
        // Determine which event to update
        let updateEventId = eventToDelete.id;
        if (isRecurringEvent && !cancelSeries && finalOccurrenceId) {
          // Update single occurrence
          updateEventId = finalOccurrenceId;
          debugLog.push(`[STEP] Updating single occurrence: ${updateEventId}`);
        } else if (isRecurringEvent && cancelSeries && finalSeriesMasterId) {
          // Update series master
          updateEventId = finalSeriesMasterId;
          debugLog.push(`[STEP] Updating series master: ${updateEventId}`);
        }
        
        // Update the event to remove the user from attendees
        const updateUrl = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(mailboxEmail)}/calendar/events/${updateEventId}`;
        const updateRes = await fetch(updateUrl, {
          method: 'PATCH',
          headers: {
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            attendees: updatedAttendees
          }),
        });

        debugLog.push(`[GRAPH update] ${updateRes.status}`);
        
        if (!updateRes.ok) {
          const errorText = await updateRes.text();
          debugLog.push(`[ERROR] Failed to decline meeting: ${updateRes.status} - ${errorText}`);
          return pushErrAndReturn(context, debugLog, updateRes.status, 'Failed to decline meeting', errorText);
        }

        debugLog.push('[OK] User removed from attendees successfully');
        const successMsg = isRecurringEvent && cancelSeries 
          ? 'Meeting series declined successfully'
          : isRecurringEvent 
          ? 'Meeting instance declined successfully'
          : 'Meeting declined successfully';
        context.res = { status: 200, body: { message: successMsg, debugLog } };
        return;
      } else {
        // Cancel: delete the entire event or series
        let deleteUrl;
        
        if (isRecurringEvent && cancelSeries && finalSeriesMasterId) {
          // Delete entire series - use series master ID
          deleteUrl = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(mailboxEmail)}/calendar/events/${finalSeriesMasterId}`;
          debugLog.push(`[STEP] Cancelling entire series: deleting series master ${finalSeriesMasterId}`);
        } else if (isRecurringEvent && !cancelSeries && eventToDelete.id) {
          // Delete single occurrence - use the occurrence ID directly
          // The event ID from calendarView for an occurrence is the occurrence ID, which can be deleted directly
          const occurrenceId = eventToDelete.id;
          deleteUrl = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(mailboxEmail)}/calendar/events/${occurrenceId}`;
          debugLog.push(`[STEP] Cancelling single occurrence: deleting occurrence ${occurrenceId}`);
        } else {
          // Delete regular event (non-recurring)
          deleteUrl = `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(mailboxEmail)}/calendar/events/${eventToDelete.id}`;
          debugLog.push(`[STEP] Cancelling meeting: deleting event ${eventToDelete.id}`);
        }

      const res = await fetch(deleteUrl, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
      });

      debugLog.push(`[GRAPH delete] ${res.status}`);
      
      if (!res.ok) {
        const text = await res.text();
        debugLog.push(`[GRAPH delete error] ${text}`);
        return pushErrAndReturn(context, debugLog, res.status, 'Failed to delete calendar event', text);
      }

        debugLog.push('[OK] Event deleted successfully');
        const successMsg = isRecurringEvent && cancelSeries 
          ? 'Meeting series cancelled successfully'
          : isRecurringEvent 
          ? 'Meeting instance cancelled successfully'
          : 'Booking cancelled successfully';
        context.res = { status: 200, body: { message: successMsg, debugLog } };
      return;
      }
    }

    // Anything else
    context.res = { status: 405, body: { error: 'Method Not Allowed', debugLog } };
  } catch (outer) {
    pushErrAndReturn(context, debugLog, 500, 'Unhandled error', outer.message);
  }
};
