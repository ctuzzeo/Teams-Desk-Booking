import React, { useEffect, useState } from "react";
import MeetingRoomLayout from "./MeetingRoomLayout";
import { ConfirmDialog, MessageDialog } from "./components/Dialog";
import { SeriesCancelDialog } from "./components/SeriesCancelDialog";
import { ConflictWarningDialog } from "./components/ConflictWarningDialog";
import { MeetingRoomBookingDialog } from "./components/MeetingRoomBookingDialog";
import ErrorBoundary from "./components/ErrorBoundary";
import "./BookingPage.css";

// Map meeting room names to their email addresses
const MEETING_ROOM_EMAILS = {
  "Board Room": "peterboroughboardroom@akixi.com",
  "Meeting Room": "peterboroughmeetingroom@akixi.com",
  "The Snug": "thesnug@akixi.com",
};

// Time slots for meeting rooms (8am-6pm)
const TIME_SLOTS = [
  { hour: 8, label: "8:00 AM", start: "08:00", end: "09:00" },
  { hour: 9, label: "9:00 AM", start: "09:00", end: "10:00" },
  { hour: 10, label: "10:00 AM", start: "10:00", end: "11:00" },
  { hour: 11, label: "11:00 AM", start: "11:00", end: "12:00" },
  { hour: 12, label: "12:00 PM", start: "12:00", end: "13:00" },
  { hour: 13, label: "1:00 PM", start: "13:00", end: "14:00" },
  { hour: 14, label: "2:00 PM", start: "14:00", end: "15:00" },
  { hour: 15, label: "3:00 PM", start: "15:00", end: "16:00" },
  { hour: 16, label: "4:00 PM", start: "16:00", end: "17:00" },
  { hour: 17, label: "5:00 PM", start: "17:00", end: "18:00" },
];

function pad2(n) { return String(n).padStart(2, "0"); }
function yyyyMmDd(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

// Format date as "Wednesday 11th November"
function formatLongDate(dateString) {
  const date = new Date(dateString + 'T12:00:00');
  const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 
                      'July', 'August', 'September', 'October', 'November', 'December'];
  
  const dayOfWeek = dayNames[date.getDay()];
  const day = date.getDate();
  const month = monthNames[date.getMonth()];
  
  const getOrdinal = (n) => {
    const s = ['th', 'st', 'nd', 'rd'];
    const v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  };
  
  return `${dayOfWeek} ${getOrdinal(day)} ${month}`;
}

function isHistoricalDate(selectedDate) {
  const today = yyyyMmDd(new Date());
  return selectedDate < today;
}

/**
 * Parse calendar events into hourly slot states
 * Returns array of slot states, one per hour (8am-6pm)
 */
function parseHourlyBookings(events, date, user) {
  const userEmail = user?.email || user;
  const slots = TIME_SLOTS.map(() => ({
    booked: false,
    bookingName: null,
    canCancel: false,
    attendees: [],
  }));

  if (!Array.isArray(events) || events.length === 0) {
    return slots;
  }

    // Process each calendar event
  for (let i = 0; i < events.length; i++) {
    const event = events[i];
    
    // Handle different event formats
    const startDateTime = event.start?.dateTime || event.start || event.startDateTime;
    const endDateTime = event.end?.dateTime || event.end || event.endDateTime;
    const startTimeZone = event.start?.timeZone || event.startTimeZone;
    const endTimeZone = event.end?.timeZone || event.endTimeZone;
    
    if (!startDateTime || !endDateTime) {
      continue;
    }

    // Parse dates - handle timezone properly
    // If the date string has a timezone indicator, new Date() will parse it correctly
    // If not, and timezone is GMT/UTC/Europe/London, we need to treat it as UTC
    let eventStart, eventEnd;
    
    // Check if date string has timezone indicator
    const hasTimezone = startDateTime.includes('Z') || 
                       startDateTime.includes('+') || 
                       startDateTime.includes('-') && /[+-]\d{2}:\d{2}$/.test(startDateTime);
    
    // Determine if we should use UTC or local time
    // If timezone is GMT, UTC, or Europe/London, use UTC methods
    // Note: In November, Europe/London is GMT (UTC+0)
    const isGMT = startTimeZone === 'GMT' || startTimeZone === 'UTC' || 
                  startTimeZone === 'Europe/London' || 
                  startTimeZone === 'GMT Standard Time' ||
                  hasTimezone;
    
    if (isGMT && !hasTimezone) {
      // Date string doesn't have timezone, but event is in GMT
      // Append 'Z' to indicate UTC
      const utcStart = startDateTime.endsWith('Z') ? startDateTime : startDateTime + 'Z';
      const utcEnd = endDateTime.endsWith('Z') ? endDateTime : endDateTime + 'Z';
      eventStart = new Date(utcStart);
      eventEnd = new Date(utcEnd);
    } else {
      // Date string has timezone or event is not GMT - parse as-is
      eventStart = new Date(startDateTime);
      eventEnd = new Date(endDateTime);
    }
    
    // Check if dates are valid
    if (isNaN(eventStart.getTime()) || isNaN(eventEnd.getTime())) {
      continue;
    }
    
    const eventDate = eventStart.toISOString().split("T")[0];

    // Only process events for the selected date
    if (eventDate !== date) {
      continue;
    }

    // Extract booking name from subject or attendees
    let bookingName = null;
    if (event.subject) {
      const subjectMatch = event.subject.match(/Meeting Room Booking for (.+)/i);
      if (subjectMatch) {
        bookingName = subjectMatch[1];
      } else if (!event.subject.toLowerCase().includes("meeting room")) {
        bookingName = event.subject;
      }
    }

    // Extract attendee information (for desk visualization)
    // Store as objects with email and name to detect external users
    const attendeeObjects = [];
    const attendeeEmails = new Set(); // Track emails to avoid duplicates
    
    // First, add organizer if it's a person (not a room)
    if (event.organizer?.emailAddress) {
      const orgEmail = event.organizer.emailAddress.address?.toLowerCase() || "";
      const orgName = event.organizer.emailAddress.name || "";
      // Check if organizer is not a room email
      if (!orgEmail.includes("room") && !orgEmail.includes("boardroom") && !orgEmail.includes("meetingroom") && !orgEmail.includes("thesnug")) {
        if (orgEmail && !attendeeEmails.has(orgEmail)) {
          attendeeObjects.push({ email: orgEmail, name: orgName || orgEmail.split("@")[0] });
          attendeeEmails.add(orgEmail);
        }
      }
    }
    
    // Then add all attendees
    if (Array.isArray(event.attendees)) {
      for (const attendee of event.attendees) {
        const email = attendee.emailAddress?.address?.toLowerCase() || "";
        const name = attendee.emailAddress?.name || attendee.emailAddress?.address?.split("@")[0];
        // Only add if it's not a room email and not already in the list
        if (email && 
            !email.includes("room") && 
            !email.includes("boardroom") && 
            !email.includes("meetingroom") && 
            !email.includes("thesnug") &&
            !attendeeEmails.has(email)) {
          attendeeObjects.push({ email, name: name || email.split("@")[0] });
          attendeeEmails.add(email);
        }
      }
    }
    
    // Extract attendee names for backward compatibility (used for booking name)
    const attendeeNames = attendeeObjects.map(att => att.name);

    // Try to get name from attendees for booking name
    if (!bookingName && attendeeNames.length > 0) {
      bookingName = attendeeNames[0];
    }

    bookingName = bookingName || "Booked";

    // Determine user's role in this event
    const organizerEmail = event.organizer?.emailAddress?.address?.toLowerCase() || "";
    const organizerEmailLower = organizerEmail.toLowerCase();
    const organizerIsRoom = organizerEmailLower.includes("room") || 
                            organizerEmailLower.includes("boardroom") || 
                            organizerEmailLower.includes("meetingroom") ||
                            organizerEmailLower.includes("thesnug");
    
    // Find the actual person organizer (not the room)
    // The organizer might be the room itself, so look for the first person attendee
    let actualOrganizerName = event.organizer?.emailAddress?.name || organizerEmail.split("@")[0] || "Organizer";
    let actualOrganizerEmail = organizerEmail;
    
    // If organizer appears to be a room, find the first person attendee
    if (organizerIsRoom && Array.isArray(event.attendees)) {
      for (const attendee of event.attendees) {
        const attendeeEmail = attendee.emailAddress?.address?.toLowerCase() || "";
        const attendeeName = attendee.emailAddress?.name || "";
        if (attendeeName && 
            !attendeeEmail.includes("room") && 
            !attendeeEmail.includes("boardroom") && 
            !attendeeEmail.includes("meetingroom") &&
            !attendeeEmail.includes("thesnug")) {
          actualOrganizerName = attendeeName;
          actualOrganizerEmail = attendeeEmail;
          break;
        }
      }
    }
    
    // Check if user is the organizer (either direct match or first person attendee if organizer is room)
    const isOrganizer = userEmail && (
      organizerEmail === userEmail.toLowerCase() || // Direct organizer match
      (organizerIsRoom && actualOrganizerEmail === userEmail.toLowerCase()) // First person attendee when organizer is room
    );
    
    const isAttendee = userEmail && !isOrganizer && Array.isArray(event.attendees) &&
      event.attendees.some((a) => a.emailAddress?.address?.toLowerCase() === userEmail.toLowerCase());
    
    // Subject visibility: only show to organizer and attendees
    // For others, show actual organizer name (person, not room)
    const shouldShowSubject = isOrganizer || isAttendee;
    const displayName = shouldShowSubject ? (event.subject || bookingName) : actualOrganizerName;
    
    // Check if user can cancel (organizer) or decline (attendee)
    const canCancel = isOrganizer; // Only organizer can cancel
    const canDecline = isAttendee; // Attendees can decline

    // Determine which slots this event covers
    // Convert event times to minutes since midnight for precise comparison
    // Use UTC methods if the event is in GMT/UTC timezone to avoid timezone conversion issues
    // Note: If the date string doesn't have a timezone indicator, new Date() parses it as local time
    // So if we're in GMT and the event is in GMT, we should use local time methods
    // But if the API explicitly says it's UTC/GMT, we should use UTC methods
    const eventStartMinutes = isGMT 
      ? eventStart.getUTCHours() * 60 + eventStart.getUTCMinutes()
      : eventStart.getHours() * 60 + eventStart.getMinutes();
    const eventEndMinutes = isGMT
      ? eventEnd.getUTCHours() * 60 + eventEnd.getUTCMinutes()
      : eventEnd.getHours() * 60 + eventEnd.getMinutes();
    
    // Debug: log the times to see what we're getting
    // For an event 10:00-18:00 GMT, we should see eventStartMinutes = 600, eventEndMinutes = 1080

    // Find the slot indices this event covers
    for (let i = 0; i < TIME_SLOTS.length; i++) {
      const slot = TIME_SLOTS[i];
      const slotStartMinutes = slot.hour * 60; // e.g., 9:00 AM = 540 minutes
      const slotEndMinutes = (slot.hour + 1) * 60; // e.g., 10:00 AM = 600 minutes

      // Check if event overlaps with this slot
      // Event overlaps slot if: eventStart < slotEnd AND eventEnd > slotStart
      // For inclusive start and exclusive end: eventStart >= slotStart && eventStart < slotEnd
      // OR eventEnd > slotStart && eventEnd <= slotEnd
      // OR eventStart < slotStart && eventEnd > slotEnd (event completely contains slot)
      // Simplified: eventStart < slotEnd && eventEnd > slotStart
      // But we want to be more precise: event should start within the slot OR end within the slot OR span the slot
      // Actually, the current logic is correct, but let's ensure we're not including slots where event starts exactly at slot end
      if (eventStartMinutes < slotEndMinutes && eventEndMinutes > slotStartMinutes) {
        // Use event ID or subject to identify if this is the same event
        // If slot is not booked, or if it's the same event (same subject), update it
        const eventId = event.id || event['@odata.etag'] || event.subject;
        const existingEventId = slots[i].eventId;
        const isSameEvent = existingEventId && eventId && existingEventId === eventId;
        
        if (!slots[i].booked || isSameEvent || slots[i].bookingName === displayName) {
          // Merge attendees if slot already has some
          // Keep existing attendee objects, add new ones, avoiding duplicates by email
          const existingAttendees = slots[i].attendees || [];
          const existingEmails = new Set(existingAttendees.map(att => typeof att === 'string' ? att : att.email));
          
          // Convert existing string attendees to objects if needed
          const existingAttendeeObjects = existingAttendees.map(att => 
            typeof att === 'string' ? { email: att, name: att } : att
          );
          
          // Add new attendees that aren't already present
          const newAttendees = attendeeObjects.filter(att => !existingEmails.has(att.email));
          const mergedAttendees = [...existingAttendeeObjects, ...newAttendees];
          
          // Check if this is part of a recurring series
          const isRecurringSeries = !!(event.seriesMasterId || event.recurrence || event.type === 'occurrence' || event.type === 'seriesMaster');
          const seriesMasterId = event.seriesMasterId || (event.type === 'seriesMaster' ? event.id : null);
          
          slots[i] = {
            booked: true,
            bookingName: displayName, // Use displayName (subject or organizer name based on visibility)
            canCancel: slots[i].canCancel || canCancel,
            canDecline: slots[i].canDecline || canDecline,
            isOrganizer: slots[i].isOrganizer || isOrganizer,
            isAttendee: slots[i].isAttendee || isAttendee,
            subject: event.subject, // Store original subject for reference
            organizerName: actualOrganizerName, // Store organizer name
            eventId: eventId, // Store event ID for matching
            isRecurringSeries: slots[i].isRecurringSeries || isRecurringSeries, // Store if this is part of a series
            seriesMasterId: slots[i].seriesMasterId || seriesMasterId, // Store series master ID if applicable
            occurrenceId: event.occurrenceId || null, // Store occurrence ID if this is a single instance
            attendees: mergedAttendees, // Store as objects with email and name
          };
        }
      }
    }
  }

  return slots;
}

async function fetchJsonFlexible(url) {
  const r = await fetch(url, { headers: { "content-type": "application/json" } });
  const txt = await r.text();
  try {
    return JSON.parse(txt);
  } catch {
    return txt;
  }
}

// Function to calculate all occurrence dates for a recurring meeting
function calculateOccurrenceDates(startDate, pattern, endDate) {
  const occurrences = [];
  const current = new Date(startDate + 'T12:00:00');
  const end = new Date(endDate + 'T23:59:59');
  
  while (current <= end) {
    occurrences.push(current.toISOString().split('T')[0]);
    
    switch (pattern) {
      case 'daily':
        current.setDate(current.getDate() + 1);
        break;
      case 'weekly':
        current.setDate(current.getDate() + 7);
        break;
      case 'monthly':
        current.setMonth(current.getMonth() + 1);
        break;
      default:
        current.setDate(current.getDate() + 7); // Default to weekly
    }
  }
  
  return occurrences;
}

// Function to check attendee availability
async function checkAttendeeAvailability(attendees, startDate, endDate, startTime, endTime, pattern, recurrenceEndDate) {
  try {
    if (!attendees || attendees.length === 0) {
      return [];
    }
    
    // Calculate all occurrence dates
    const occurrenceDates = pattern && recurrenceEndDate 
      ? calculateOccurrenceDates(startDate, pattern, recurrenceEndDate)
      : [startDate];
    
    const conflicts = [];
    
    // For each attendee, check their calendar
    for (const attendeeEmail of attendees) {
      if (!attendeeEmail || typeof attendeeEmail !== 'string') continue;
      
      // For each occurrence date, check if attendee is busy
      for (const occurrenceDate of occurrenceDates) {
        try {
          // Use a generic building name since we're checking user calendars
          const dateResponse = await fetch(
            `/api/bookings?date=${occurrenceDate}&building=${encodeURIComponent("User")}&room=${encodeURIComponent(attendeeEmail)}`
          );
          const dateData = await dateResponse.json();
          
          if (dateData.results && dateData.results.length > 0) {
            const userResult = dateData.results.find(r => 
              r.emailAddress?.toLowerCase() === attendeeEmail.toLowerCase()
            );
            
            if (userResult && userResult.events && userResult.events.length > 0) {
              // Check if any event overlaps with our time slot
              const bookingStart = `${occurrenceDate}T${startTime}:00`;
              const bookingEnd = `${occurrenceDate}T${endTime}:00`;
              
              for (const event of userResult.events) {
                const eventStart = event.start?.dateTime || event.start;
                const eventEnd = event.end?.dateTime || event.end;
                
                if (eventStart && eventEnd) {
                  // Check for overlap
                  const bookingStartTime = new Date(bookingStart).getTime();
                  const bookingEndTime = new Date(bookingEnd).getTime();
                  const eventStartTime = new Date(eventStart).getTime();
                  const eventEndTime = new Date(eventEnd).getTime();
                  
                  // Overlap if: bookingStart < eventEnd AND bookingEnd > eventStart
                  if (bookingStartTime < eventEndTime && bookingEndTime > eventStartTime) {
                    // Get attendee name (try to extract from email or use email)
                    const attendeeName = attendeeEmail.split('@')[0].replace(/\./g, ' ').replace(/\b\w/g, l => l.toUpperCase());
                    
                    // Get conflicting event subject
                    const conflictSubject = event.subject || 'Busy';
                    
                    conflicts.push({
                      date: occurrenceDate,
                      startTime,
                      endTime,
                      attendeeEmail,
                      attendeeName,
                      conflictSubject
                    });
                    break; // Only need one conflict per date per attendee
                  }
                }
              }
            }
          }
        } catch (err) {
          console.error(`Error checking availability for ${attendeeEmail} on ${occurrenceDate}:`, err);
        }
      }
    }
    
    return conflicts;
  } catch (err) {
    console.error('Error checking attendee availability:', err);
    return [];
  }
}

// Function to check for conflicts with existing bookings
async function checkConflicts(email, startDate, endDate, startTime, endTime, pattern, recurrenceEndDate) {
  try {
    // Calculate all occurrence dates
    const occurrenceDates = calculateOccurrenceDates(startDate, pattern, recurrenceEndDate);
    
    const conflicts = [];
    
    // For each occurrence date, check if there's a conflict
    for (const occurrenceDate of occurrenceDates) {
      try {
        const dateResponse = await fetch(
          `/api/bookings?date=${occurrenceDate}&building=${encodeURIComponent("Board Room")}&room=${encodeURIComponent(email)}`
        );
        const dateData = await dateResponse.json();
        
        if (dateData.results && dateData.results.length > 0) {
          const roomResult = dateData.results.find(r => 
            r.emailAddress?.toLowerCase() === email.toLowerCase()
          );
          
          if (roomResult && roomResult.events && roomResult.events.length > 0) {
            // Check if any event overlaps with our time slot
            const bookingStart = `${occurrenceDate}T${startTime}:00`;
            const bookingEnd = `${occurrenceDate}T${endTime}:00`;
            
            for (const event of roomResult.events) {
              const eventStart = event.start?.dateTime || event.start;
              const eventEnd = event.end?.dateTime || event.end;
              
              if (eventStart && eventEnd) {
                // Check for overlap
                const bookingStartTime = new Date(bookingStart).getTime();
                const bookingEndTime = new Date(bookingEnd).getTime();
                const eventStartTime = new Date(eventStart).getTime();
                const eventEndTime = new Date(eventEnd).getTime();
                
                // Overlap if: bookingStart < eventEnd AND bookingEnd > eventStart
                if (bookingStartTime < eventEndTime && bookingEndTime > eventStartTime) {
                  // Extract organizer name - similar logic to parseHourlyBookings
                  // The organizer might be the room itself, so look for the first person attendee
                  const organizerEmail = event.organizer?.emailAddress?.address?.toLowerCase() || "";
                  const organizerName = event.organizer?.emailAddress?.name || "";
                  const organizerIsRoom = organizerEmail.includes("room") || 
                                          organizerEmail.includes("boardroom") || 
                                          organizerEmail.includes("meetingroom") ||
                                          organizerEmail.includes("thesnug");
                  
                  let actualOrganizerName = organizerName || organizerEmail.split("@")[0] || "Unknown Organizer";
                  
                  // If organizer appears to be a room, find the first person attendee
                  if (organizerIsRoom && Array.isArray(event.attendees)) {
                    for (const attendee of event.attendees) {
                      const attendeeEmail = attendee.emailAddress?.address?.toLowerCase() || "";
                      const attendeeName = attendee.emailAddress?.name || "";
                      if (attendeeName && 
                          !attendeeEmail.includes("room") && 
                          !attendeeEmail.includes("boardroom") && 
                          !attendeeEmail.includes("meetingroom") &&
                          !attendeeEmail.includes("thesnug")) {
                        actualOrganizerName = attendeeName;
                        break;
                      }
                    }
                  }
                  
                  conflicts.push({
                    date: occurrenceDate,
                    startTime,
                    endTime,
                    organizerName: actualOrganizerName
                  });
                  break; // Only need one conflict per date
                }
              }
            }
          }
        }
      } catch (err) {
        console.error(`Error checking conflicts for ${occurrenceDate}:`, err);
      }
    }
    
    return conflicts;
  } catch (err) {
    console.error('Error checking conflicts:', err);
    return [];
  }
}

async function postBooking({ 
  email, 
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
}) {
  const res = await fetch("/api/bookings", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ 
      email, 
      date, 
      user, 
      sendEmailNotification, 
      startTime, 
      endTime,
      subject,
      attendees,
      isRecurring,
      recurrencePattern,
      recurrenceEndDate,
      isTeamsMeeting,
    }),
  });
  const txt = await res.text();
  try { return JSON.parse(txt); } catch { return { raw: txt, ok: res.ok }; }
}

async function deleteBooking({ email, date, user, startTime, endTime, action = 'cancel', cancelSeries = false, seriesMasterId = null, occurrenceId = null }) {
  const res = await fetch("/api/bookings", {
    method: "DELETE",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, date, user, startTime, endTime, action, cancelSeries, seriesMasterId, occurrenceId }),
  });
  const txt = await res.text();
  try { 
    const parsed = JSON.parse(txt);
    return { ...parsed, ok: res.ok, status: res.status };
  } catch { 
    return { raw: txt, ok: res.ok, status: res.status, error: txt || `HTTP ${res.status}` }; 
  }
}

export default function MeetingRoomBookingPage({ roomName, user, date, onDateChange, onRoomChange }) {
  const [slotStates, setSlotStates] = useState([]);
  const [reloadKey, setReloadKey] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [debug, setDebug] = useState({ events: [], errors: [] });
  const [bookingDialogOpen, setBookingDialogOpen] = useState(false);
  const [pendingBooking, setPendingBooking] = useState(null);
  const [isDebugOpen, setIsDebugOpen] = useState(false);
  const isStaging = typeof window !== 'undefined' && window.location.hostname.includes('blue-field-082fa2903');
  const debugPanelId = "meeting-room-debug-panel";

  // Custom dialog state
  const [confirmDialog, setConfirmDialog] = useState({ isOpen: false, message: "", onConfirm: null, onCancel: null });
  const [seriesCancelDialog, setSeriesCancelDialog] = useState({ isOpen: false, message: "", onConfirm: null, onCancel: null, isDecline: false });
  const [conflictDialog, setConflictDialog] = useState({ isOpen: false, conflicts: [], onConfirm: null, onCancel: null, isAttendeeConflict: false });
  const [messageDialog, setMessageDialog] = useState({ isOpen: false, message: "", isError: false });

  const showConfirm = (message, showEmailCheckbox = false) => {
    return new Promise((resolve) => {
      const handleConfirm = (sendEmailNotification) => {
        setConfirmDialog({ isOpen: false, message: "", onConfirm: null, onCancel: null, showEmailCheckbox: false });
        resolve({ confirmed: true, sendEmailNotification });
      };
      const handleCancel = () => {
        setConfirmDialog({ isOpen: false, message: "", onConfirm: null, onCancel: null, showEmailCheckbox: false });
        resolve({ confirmed: false, sendEmailNotification: false });
      };
      setConfirmDialog({
        isOpen: true,
        message,
        onConfirm: handleConfirm,
        onCancel: handleCancel,
        showEmailCheckbox,
      });
    });
  };

  const showMessage = (message, isError = false) => {
    setMessageDialog({ isOpen: true, message, isError });
  };

  const log = (msg, payload) =>
    setDebug((d) => ({ ...d, events: [...d.events, { t: new Date().toISOString(), msg, payload }] }));
  const logError = (msg, error) =>
    setDebug((d) => ({ ...d, errors: [...d.errors, { t: new Date().toISOString(), msg, error: String(error) }] }));

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    (async () => {
      try {
        const roomEmail = MEETING_ROOM_EMAILS[roomName];
        if (!roomEmail) {
          setIsLoading(false);
          return;
        }

        log("fetch meeting room bookings", { roomName, roomEmail, date });
        
        // Fetch bookings for this meeting room - query directly by email
        const apiUrl = `/api/bookings?date=${encodeURIComponent(date)}&building=${encodeURIComponent(roomName)}&room=${encodeURIComponent(roomEmail)}`;
        log("API request URL", apiUrl);
        
        const bkResp = await fetchJsonFlexible(apiUrl);

        // Include server-side debug log in frontend debug output
        if (Array.isArray(bkResp?.debugLog)) {
          bkResp.debugLog.forEach((logEntry) => {
            if (typeof logEntry === 'string') {
              log("API Debug", logEntry);
            }
          });
        }
        
        log("meeting room API response", {
          roomEmail,
          responseType: typeof bkResp,
          responseKeys: Object.keys(bkResp || {}),
          hasResults: !!bkResp?.results,
          hasValue: !!bkResp?.value,
          resultsLength: Array.isArray(bkResp?.results) ? bkResp.results.length : 0,
          valueLength: Array.isArray(bkResp?.value) ? bkResp.value.length : 0,
          fullResponse: JSON.stringify(bkResp, null, 2).substring(0, 5000), // First 5000 chars
        });

        // Extract events from response - handle multiple possible formats
        let events = [];
        
        // Format 1: { results: [{ booking: {...}, events: [...], ... }] }
        if (Array.isArray(bkResp?.results)) {
          events = bkResp.results.flatMap(r => {
            // If there's an events array, use that (for meeting rooms)
            if (Array.isArray(r.events) && r.events.length > 0) {
              return r.events;
            }
            // Otherwise use booking if available
            if (r.booking) {
              return [r.booking];
            }
            // If the result itself is an event-like object
            if (r.start || r.startDateTime) {
              return [r];
            }
            return [];
          });
        }
        // Format 2: { value: [...] } - direct array of events
        else if (Array.isArray(bkResp?.value)) {
          events = bkResp.value;
        }
        // Format 3: Direct array
        else if (Array.isArray(bkResp)) {
          events = bkResp;
        }
        // Format 4: Single result object with booking
        else if (bkResp?.booking) {
          events = [bkResp.booking];
        }
        // Format 5: Check if there's a results array in a nested structure
        else if (bkResp?.data?.results) {
          events = bkResp.data.results.flatMap(r => r.booking ? [r.booking] : []);
        }

        log("meeting room bookings loaded", {
          roomEmail,
          eventCount: events.length,
          events: events.slice(0, 5).map(ev => ({
            subject: ev.subject,
            start: ev.start?.dateTime || ev.start,
            end: ev.end?.dateTime || ev.end,
            startObj: ev.start,
            endObj: ev.end,
            hasStart: !!ev.start,
            hasEnd: !!ev.end,
            organizer: ev.organizer?.emailAddress?.name || ev.organizer?.emailAddress?.address,
            attendeeCount: Array.isArray(ev.attendees) ? ev.attendees.length : 0,
            attendees: Array.isArray(ev.attendees) ? ev.attendees.map(att => ({
              name: att.emailAddress?.name,
              address: att.emailAddress?.address,
            })) : [],
          })),
        });

        // Parse events into hourly slots
        log("parsing events into hourly slots", { eventCount: events.length, date });
        const parsedSlots = parseHourlyBookings(events, date, user);
        
        log("parsed slots result", {
          totalSlots: parsedSlots.length,
          bookedSlots: parsedSlots.filter(s => s.booked).length,
          slotDetails: parsedSlots.map((slot, idx) => ({
            time: TIME_SLOTS[idx].label,
            booked: slot.booked,
            bookingName: slot.bookingName,
            canCancel: slot.canCancel,
            attendees: Array.isArray(slot.attendees) 
              ? slot.attendees.map(att => typeof att === 'string' ? att : (att.name || att.email || 'Unknown'))
              : [],
            attendeeCount: Array.isArray(slot.attendees) ? slot.attendees.length : 0,
          })),
        });
        
        if (!cancelled) {
          setSlotStates(parsedSlots);
          log("slot states updated in component");
        } else {
          log("update cancelled - component unmounted");
        }
      } catch (err) {
        logError("load meeting room failed", err);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();

    return () => { cancelled = true; };
  }, [roomName, date, reloadKey, user?.email]);

  async function handleBook(target) {
    try {
      const { email, startTime, endTime, slotIndex } = target;
      const slot = TIME_SLOTS[slotIndex];
      const slotLabel = slot?.label || `${startTime}-${endTime}`;
      
      // Check if this time slot is in the past
      // Exception: allow booking the current hour (e.g., if it's 12:55, allow 12:00-13:00)
      const now = new Date();
      const today = yyyyMmDd(now);
      const slotStartDateTime = new Date(`${date}T${startTime}:00`);
      const slotEndDateTime = new Date(`${date}T${endTime}:00`);
      
      // Allow if: date is in the future, OR (date is today AND slot end time is in the future)
      if (date < today || (date === today && slotEndDateTime <= now)) {
        showMessage("Cannot book a time slot in the past.", true);
        return;
      }
      
      log("handleBook called", { roomName, slotLabel, date });
      
      // Store pending booking and open dialog
      setPendingBooking({ email, startTime, endTime, slotIndex, slotLabel });
      setBookingDialogOpen(true);
    } catch (err) {
      logError("book meeting room failed", err);
      showMessage("Booking failed: " + (err.message || String(err)), true);
    }
  }

  const showConflictDialog = (conflicts, isAttendeeConflict = false) => {
    return new Promise((resolve) => {
      const handleConfirm = () => {
        setConflictDialog({ isOpen: false, conflicts: [], onConfirm: null, onCancel: null, isAttendeeConflict: false });
        resolve(true);
      };
      const handleCancel = () => {
        setConflictDialog({ isOpen: false, conflicts: [], onConfirm: null, onCancel: null, isAttendeeConflict: false });
        resolve(false);
      };
      setConflictDialog({ isOpen: true, conflicts, onConfirm: handleConfirm, onCancel: handleCancel, isAttendeeConflict });
    });
  };

  async function handleConfirmBooking(bookingDetails) {
    try {
      if (!pendingBooking) return;

      const { email } = pendingBooking;
      const { startTime, endTime } = bookingDetails;
      const formattedDate = formatLongDate(date);

      // Format time for display
      const formatTime = (timeStr) => {
        const [hour, minute] = timeStr.split(':');
        const h = parseInt(hour, 10);
        const period = h >= 12 ? 'PM' : 'AM';
        const displayHour = h > 12 ? h - 12 : (h === 0 ? 12 : h);
        return `${displayHour}:${minute} ${period}`;
      };
      const timeRange = `${formatTime(startTime)} - ${formatTime(endTime)}`;

      // Check for conflicts if this is a recurring meeting
      let conflicts = [];
      if (bookingDetails.isRecurring && bookingDetails.recurrencePattern && bookingDetails.recurrenceEndDate) {
        // Update dialog to show loading state
        setPendingBooking({ ...pendingBooking, isCheckingConflicts: true });
        
        log("checking for conflicts in recurring meeting", { 
          startDate: date, 
          endDate: bookingDetails.recurrenceEndDate, 
          pattern: bookingDetails.recurrencePattern 
        });
        
        conflicts = await checkConflicts(
          email,
          date,
          date, // start date
          startTime,
          endTime,
          bookingDetails.recurrencePattern,
          bookingDetails.recurrenceEndDate
        );
        
        log("conflict check result", { conflictCount: conflicts.length, conflicts });
        
        // Reset loading state
        setPendingBooking({ ...pendingBooking, isCheckingConflicts: false });
        
        if (conflicts.length > 0) {
          // Close booking dialog before showing conflict dialog
          setBookingDialogOpen(false);
          // Wait for state update to complete before showing conflict dialog
          await new Promise(resolve => setTimeout(resolve, 0));
          const proceed = await showConflictDialog(conflicts, false);
          if (!proceed) {
            log("user cancelled booking due to conflicts");
            return;
          }
        }
      }
      
      // Check attendee availability (for both recurring and non-recurring meetings)
      const validAttendees = bookingDetails.attendees?.filter(att => att && typeof att === 'string' && att.trim() !== "") || [];
      if (validAttendees.length > 0) {
        // Update dialog to show loading state
        setPendingBooking({ ...pendingBooking, isCheckingConflicts: true });
        
        log("checking attendee availability", { 
          attendees: validAttendees,
          startDate: date,
          startTime,
          endTime,
          isRecurring: bookingDetails.isRecurring,
          pattern: bookingDetails.recurrencePattern,
          endDate: bookingDetails.recurrenceEndDate
        });
        
        const attendeeConflicts = await checkAttendeeAvailability(
          validAttendees,
          date,
          date,
          startTime,
          endTime,
          bookingDetails.isRecurring ? bookingDetails.recurrencePattern : null,
          bookingDetails.isRecurring ? bookingDetails.recurrenceEndDate : null
        );
        
        log("attendee availability check result", { conflictCount: attendeeConflicts.length, conflicts: attendeeConflicts });
        
        // Reset loading state
        setPendingBooking({ ...pendingBooking, isCheckingConflicts: false });
        
        if (attendeeConflicts.length > 0) {
          // Close booking dialog before showing conflict dialog
          setBookingDialogOpen(false);
          // Wait for state update to complete before showing conflict dialog
          await new Promise(resolve => setTimeout(resolve, 0));
          const proceed = await showConflictDialog(attendeeConflicts, true);
          if (!proceed) {
            log("user cancelled booking due to attendee conflicts");
            return;
          }
        }
      }

      const userPayload = {
        email: user?.email || user?.userPrincipalName || user?.preferred_username || "unknown@akixi.com",
        displayName: user?.name || user?.displayName || user?.given_name || undefined,
      };

      // Create Teams meeting booking
      const bookingPayload = {
        email, 
        date, 
        user: userPayload, 
        sendEmailNotification: true, // Always send for Teams meetings
        startTime,
        endTime,
        subject: bookingDetails.subject,
        attendees: bookingDetails.attendees,
        isRecurring: bookingDetails.isRecurring,
        recurrencePattern: bookingDetails.recurrencePattern,
        recurrenceEndDate: bookingDetails.recurrenceEndDate,
        isTeamsMeeting: true,
      };
      
      log("book meeting room - sending payload", bookingPayload);
      const resp = await postBooking(bookingPayload);
      log("book meeting room result", resp);
      
      if (!resp.ok && resp.error) {
        throw new Error(resp.error || "Booking failed");
      }
      
      showMessage(`Successfully booked ${roomName} from ${timeRange} on ${formattedDate}!`);
      // Use setTimeout to defer state updates - prevents React error #300
      setTimeout(() => {
        setBookingDialogOpen(false);
        setPendingBooking(null);
      }, 0);
      setReloadKey((k) => k + 1);
    } catch (err) {
      logError("book meeting room failed", err);
      showMessage("Booking failed: " + (err.message || String(err)), true);
    }
  }

  const showSeriesCancelDialog = (message, isDecline = false) => {
    return new Promise((resolve) => {
      const handleConfirm = (cancelSeries) => {
        setSeriesCancelDialog({ isOpen: false, message: "", onConfirm: null, onCancel: null, isDecline: false });
        resolve({ confirmed: true, cancelSeries });
      };
      const handleCancel = () => {
        setSeriesCancelDialog({ isOpen: false, message: "", onConfirm: null, onCancel: null, isDecline: false });
        resolve({ confirmed: false, cancelSeries: false });
      };
      setSeriesCancelDialog({ isOpen: true, message, onConfirm: handleConfirm, onCancel: handleCancel, isDecline });
    });
  };

  async function handleCancel(target) {
    try {
      const { email, slotIndices, bookingName, action, isOrganizer, isAttendee, isRecurringSeries, seriesMasterId, occurrenceId } = target;
      const firstSlot = TIME_SLOTS[slotIndices[0]];
      const lastSlot = TIME_SLOTS[slotIndices[slotIndices.length - 1]];
      const timeRange = slotIndices.length > 1 
        ? `${firstSlot.label} - ${lastSlot.end === "18:00" ? "6:00 PM" : TIME_SLOTS[slotIndices[slotIndices.length - 1] + 1]?.label || "6:00 PM"}`
        : firstSlot.label;
      
      const isDecline = action === 'decline' || (isAttendee && !isOrganizer);
      
      log("handleCancel called", { roomName, timeRange, date, isDecline, isOrganizer, isAttendee, isRecurringSeries });
      
      const formattedDate = formatLongDate(date);
      let confirmed = false;
      let cancelSeries = false;
      
      // If this is a recurring series, show special dialog
      if (isRecurringSeries) {
        const confirmMessage = isDecline 
          ? `Are you sure you want to decline this meeting invitation for ${roomName} from ${timeRange} on ${formattedDate}?`
          : `Are you sure you want to cancel this meeting for ${roomName} from ${timeRange} on ${formattedDate}? This will cancel the meeting for all attendees.`;
        
        const result = await showSeriesCancelDialog(confirmMessage, isDecline);
        confirmed = result.confirmed;
        cancelSeries = result.cancelSeries;
      } else {
        // Regular confirmation for non-recurring meetings
        const confirmMessage = isDecline 
          ? `Are you sure you want to decline this meeting invitation for ${roomName} from ${timeRange} on ${formattedDate}?`
          : `Are you sure you want to cancel this meeting for ${roomName} from ${timeRange} on ${formattedDate}? This will cancel the meeting for all attendees.`;
        
        const confirmResult = await showConfirm(confirmMessage);
        confirmed = confirmResult && (typeof confirmResult === 'boolean' ? confirmResult : confirmResult.confirmed);
      }
      
      if (!confirmed) {
        log("cancellation/decline cancelled by user");
        return;
      }

      const userPayload = {
        email: user?.email || user?.userPrincipalName || user?.preferred_username || "unknown@akixi.com",
        displayName: user?.name || user?.displayName || user?.given_name || undefined,
      };

      // Cancel or decline booking
      const resp = await deleteBooking({ 
        email, 
        date, 
        user: userPayload, 
        startTime: firstSlot.start, 
        endTime: lastSlot.end,
        action: isDecline ? 'decline' : 'cancel',
        cancelSeries: cancelSeries,
        seriesMasterId: seriesMasterId,
        occurrenceId: occurrenceId,
      });
      
      log("cancel meeting room result", resp);
      
      if (!resp.ok || (resp.error && !resp.message)) {
        let errorMsg = resp.error || resp.message || resp.raw || "Unknown error";
        if (resp.debugLog && Array.isArray(resp.debugLog)) {
          const debugSummary = resp.debugLog.slice(-5).join('\n');
          errorMsg = `${errorMsg}\n\nDebug: ${debugSummary}`;
        }
        throw new Error(errorMsg);
      }
      
      const successMessage = isDecline
        ? `Successfully declined meeting invitation for ${roomName} from ${timeRange} on ${formattedDate}!`
        : `Successfully cancelled booking for ${roomName} from ${timeRange} on ${formattedDate}!`;
      showMessage(successMessage);
      setReloadKey((k) => k + 1);
    } catch (err) {
      logError("cancel meeting room failed", err);
      showMessage("Cancellation failed: " + (err.message || String(err)), true);
    }
  }

  const roomEmail = MEETING_ROOM_EMAILS[roomName];

  return (
    <div className="booking-page" style={{ minHeight: "100dvh", background: "#1b1e2e" }}>
      {/* Controls */}
      <header className="booking-controls">
        <div className="booking-controls__left">
          <div className="building-switch">
            <button
              type="button"
              className="akx-btn"
              onClick={() => onRoomChange && onRoomChange("Peterborough")}
            >
              Peterborough
            </button>
            <button
              type="button"
              className={roomName === "Board Room" ? "akx-btn akx-btn--active" : "akx-btn"}
              onClick={() => onRoomChange && onRoomChange("Board Room")}
            >
              Board Room
            </button>
            <button
              type="button"
              className={roomName === "Meeting Room" ? "akx-btn akx-btn--active" : "akx-btn"}
              onClick={() => onRoomChange && onRoomChange("Meeting Room")}
            >
              Meeting Room
            </button>
            <button
              type="button"
              className={roomName === "The Snug" ? "akx-btn akx-btn--active" : "akx-btn"}
              onClick={() => onRoomChange && onRoomChange("The Snug")}
            >
              The Snug
            </button>
          </div>
          <input
            className="akx-date"
            type="date"
            value={date}
            onChange={(e) => onDateChange(e.target.value)}
          />
        </div>
        <button
          type="button"
          className={`akx-btn debug-toggle${isDebugOpen ? " akx-btn--active" : ""}${!isStaging ? " debug-toggle--hidden" : ""}`}
          onClick={() => setIsDebugOpen((open) => !open)}
          aria-expanded={isDebugOpen}
          aria-controls={debugPanelId}
        >
          Debug Log
        </button>
      </header>

      <div className={`layout-shell ${isDebugOpen ? " layout-shell--debug-open" : ""}`}>
        <MeetingRoomLayout
          roomName={roomName}
          roomEmail={roomEmail}
          slotStates={slotStates}
          onBook={handleBook}
          onCancel={handleCancel}
          user={user}
          isHistorical={isHistoricalDate(date)}
          date={date}
        />
        
        {pendingBooking && (
          <ErrorBoundary>
            <MeetingRoomBookingDialog
              isOpen={bookingDialogOpen}
              roomName={roomName}
              timeSlot={pendingBooking.slotLabel}
              date={date}
              defaultStartTime={pendingBooking.startTime}
              defaultEndTime={pendingBooking.endTime}
              onConfirm={handleConfirmBooking}
              onCancel={() => {
                // Use setTimeout to defer state updates - prevents React error #300
                setTimeout(() => {
                  setBookingDialogOpen(false);
                  setPendingBooking(null);
                }, 0);
              }}
              onLog={log}
              isCheckingConflicts={pendingBooking?.isCheckingConflicts || false}
            />
          </ErrorBoundary>
        )}

        {isDebugOpen && (
          <aside id={debugPanelId} className="debug-log" aria-label="Debug log output">
            <div className="debug-log__title">Debug Log</div>
            <pre style={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas" }}>
              {JSON.stringify(
                {
                  Room: roomName,
                  RoomEmail: roomEmail,
                  Date: date,
                  User: user?.email || user?.displayName || "Unknown",
                  SlotStates: slotStates.map((slot, idx) => ({
                    time: TIME_SLOTS[idx].label,
                    booked: slot.booked,
                    bookingName: slot.bookingName,
                    canCancel: slot.canCancel,
                  })),
                  Events: debug.events,
                  Errors: debug.errors,
                },
                null,
                2
              )}
            </pre>
          </aside>
        )}

        {isLoading && (
          <div className="booking-loading-overlay" role="status" aria-live="polite">
            <div className="booking-loading-spinner" aria-hidden="true" />
            <span className="booking-loading-text">Loading</span>
          </div>
        )}
      </div>

      {/* Custom Dialogs */}
        <ConfirmDialog
          isOpen={confirmDialog.isOpen}
          message={confirmDialog.message}
          onConfirm={confirmDialog.onConfirm || (() => {})}
          onCancel={confirmDialog.onCancel || (() => {})}
          showEmailCheckbox={confirmDialog.showEmailCheckbox || false}
        />
        <SeriesCancelDialog
          isOpen={seriesCancelDialog.isOpen}
          message={seriesCancelDialog.message}
          onConfirm={seriesCancelDialog.onConfirm || (() => {})}
          onCancel={seriesCancelDialog.onCancel || (() => {})}
          isDecline={seriesCancelDialog.isDecline}
        />
        <ConflictWarningDialog
          isOpen={conflictDialog.isOpen}
          conflicts={conflictDialog.conflicts}
          onConfirm={conflictDialog.onConfirm || (() => {})}
          onCancel={conflictDialog.onCancel || (() => {})}
          isAttendeeConflict={conflictDialog.isAttendeeConflict || false}
        />
      <MessageDialog
        isOpen={messageDialog.isOpen}
        message={messageDialog.message}
        isError={messageDialog.isError}
        onClose={() => setMessageDialog({ isOpen: false, message: "", isError: false })}
      />
    </div>
  );
}

