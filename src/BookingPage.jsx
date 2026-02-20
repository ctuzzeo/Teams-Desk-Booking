import React, { useEffect, useMemo, useState } from "react";
import * as microsoftTeams from "@microsoft/teams-js";
import PeterboroughLayout from "./PeterboroughLayout";
import MeetingRoomBookingPage from "./MeetingRoomBookingPage";
import { ConfirmDialog, MessageDialog } from "./components/Dialog";
import "./BookingPage.css";

// Cache for desk states by building and date
// Format: { "building:date": { deskState, timestamp } }
const deskStateCache = new Map();
const CACHE_MAX_AGE = 5 * 60 * 1000; // 5 minutes

// Teams-native dialog helpers
async function showTeamsConfirm(message, setDebug = null) {
  return new Promise((resolve) => {
    const logDebug = (msg, payload) => {
      console.log(`[Teams Dialog] ${msg}`, payload);
      if (setDebug) {
        setDebug((d) => ({ ...d, events: [...d.events, { t: new Date().toISOString(), msg: `[Dialog] ${msg}`, payload }] }));
      }
    };
    try {
      // Check if Teams dialog API is available
      console.log('[Teams Dialog] Checking availability:', {
        hasTeams: typeof microsoftTeams !== 'undefined',
        hasDialog: typeof microsoftTeams !== 'undefined' && !!microsoftTeams.dialog,
        hasAdaptiveCard: typeof microsoftTeams !== 'undefined' && !!microsoftTeams.dialog?.adaptiveCard,
        hasOpen: typeof microsoftTeams !== 'undefined' && !!microsoftTeams.dialog?.adaptiveCard?.open,
        teamsVersion: typeof microsoftTeams !== 'undefined' ? microsoftTeams.version : 'not available'
      });
      
      if (typeof microsoftTeams !== 'undefined' && microsoftTeams.dialog?.adaptiveCard?.open) {
        const adaptiveCard = {
          type: "AdaptiveCard",
          version: "1.3",
          body: [
            {
              type: "Container",
              spacing: "none",
              padding: { top: "small", bottom: "none", left: "small", right: "small" },
              backgroundColor: "#1b1e2e",
              items: [
                {
                  type: "TextBlock",
                  text: message,
                  size: "medium",
                  wrap: true,
                  spacing: "none",
                  color: "#e8e8ff",
                },
              ],
            },
          ],
          actions: [
            {
              type: "Action.Submit",
              title: "Yes",
              data: { 
                result: "yes" 
              },
              style: "positive",
            },
            {
              type: "Action.Submit",
              title: "No",
              data: { 
                result: "no" 
              },
              style: "default",
            },
          ],
          actionAlignment: "stretch",
          $schema: "http://adaptivecards.io/schemas/adaptive-card.json",
        };

        logDebug('Opening Teams dialog', { cardSize: '320x100' });
        
        try {
          microsoftTeams.dialog.adaptiveCard.open(
            {
              card: adaptiveCard,
              size: { width: 320, height: 100 },
            },
            (resultObj) => {
              // Teams dialog callback signature: (resultObj)
              // resultObj has structure: { err: null, result: "..." } or { err: Error, result: null }
              logDebug('Dialog callback invoked', { 
                hasResult: !!resultObj,
                resultType: typeof resultObj,
                result: resultObj 
              });
              
              // Check if there's an error
              if (resultObj && resultObj.err) {
                logDebug('Dialog error', { err: resultObj.err });
                resolve(false);
                return;
              }
              
              // Extract the result - it's a JSON string that needs parsing
              const resultString = resultObj?.result;
              
              if (!resultString) {
                logDebug('No result - treating as cancelled');
                resolve(false);
                return;
              }
              
              // Parse the JSON string
              let parsedResult = null;
              try {
                parsedResult = JSON.parse(resultString);
                logDebug('Parsed JSON string from result', { original: resultString, parsed: parsedResult });
              } catch (parseErr) {
                logDebug('Failed to parse result as JSON', { error: parseErr, resultString });
                resolve(false);
                return;
              }
              
              // Extract the result value from the parsed object
              // The parsed object should be { result: "yes" } or { result: "no" }
              const userResult = parsedResult?.result;
              const confirmed = userResult === "yes" || userResult === true || userResult === "true";
              
              logDebug('Dialog result parsed', { 
                originalString: resultString,
                parsedResult: parsedResult,
                userResult, 
                confirmed 
              });
              resolve(confirmed);
            }
          );
        } catch (openErr) {
          logDebug('Error opening Teams dialog, falling back', openErr);
          // Fallback to window.confirm
          const fallbackResult = window.confirm(message);
          resolve(fallbackResult);
        }
      } else {
        // Fallback to window.confirm for web Teams
        const result = window.confirm(message);
        resolve(result);
      }
    } catch (err) {
      // Fallback to window.confirm if Teams API fails
      try {
        const result = window.confirm(message);
        resolve(result);
      } catch {
        resolve(true); // Default to yes if all else fails
      }
    }
  });
}

function showTeamsMessage(message, isError = false) {
  try {
    // Try Teams dialog API first (works in both web and desktop Teams)
    if (typeof microsoftTeams !== 'undefined' && microsoftTeams.dialog?.adaptiveCard?.open) {
      const adaptiveCard = {
        type: "AdaptiveCard",
        version: "1.3",
        body: [
          {
            type: "Container",
            spacing: "none",
            padding: { top: "small", bottom: "none", left: "small", right: "small" },
            backgroundColor: "#1b1e2e",
            items: [
              {
                type: "TextBlock",
                text: message,
                size: "medium",
                wrap: true,
                spacing: "none",
                color: "#e8e8ff",
              },
            ],
          },
        ],
        actions: [
          {
            type: "Action.Submit",
            title: "OK",
            data: { result: "ok" },
            style: isError ? "destructive" : "positive",
          },
        ],
        actionAlignment: "stretch",
        $schema: "http://adaptivecards.io/schemas/adaptive-card.json",
      };

      microsoftTeams.dialog.adaptiveCard.open({
        card: adaptiveCard,
        size: { width: 320, height: 90 },
      });
    } else {
      // Fallback to alert for web Teams or if API not available
      alert(message);
    }
  } catch (err) {
    // Fallback to alert if Teams API fails
    alert(message);
  }
}
import {
  extractBookingsArray,
  mapBookingsByEmail,
  extractBookingsEmailMap,
  extractFreeBusyEmailMap,
} from "./lib/bookingsFreeBusy";

// ---------------- utilities ----------------
async function fetchJsonFlexible(url) {
  const r = await fetch(url, { headers: { "content-type": "application/json" } });
  const txt = await r.text();
  try {
    return JSON.parse(txt);
  } catch {
    return txt;
  }
}
function pad2(n) { return String(n).padStart(2, "0"); }
function yyyyMmDd(d) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

// Format date as "Wednesday 11th November"
function formatLongDate(dateString) {
  const date = new Date(dateString + 'T12:00:00'); // Use noon to avoid timezone issues
  const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const monthNames = ['January', 'February', 'March', 'April', 'May', 'June', 
                      'July', 'August', 'September', 'October', 'November', 'December'];
  
  const dayOfWeek = dayNames[date.getDay()];
  const day = date.getDate();
  const month = monthNames[date.getMonth()];
  
  // Add ordinal suffix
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
function canonicalDeskEmail(building, n) {
  if (building === "Peterborough") return `PeterboroughDesk${pad2(n)}@akixi.com`;
  return null;
}

// Meeting room names - used to detect if we should route to MeetingRoomBookingPage
const MEETING_ROOMS = ["Board Room", "Meeting Room", "The Snug"];

// Safe localStorage helpers (Teams Desktop may restrict access)
const STORAGE_KEY_BUILDING = "deskBooking.lastBuilding";
const STORAGE_KEY_PB_STANDING = "deskBooking.pbShowStanding";
function safeGetItem(key, fallback) {
  try {
    const v = window.localStorage.getItem(key);
    return v === null ? fallback : v;
  } catch {
    return fallback;
  }
}
function safeSetItem(key, value) {
  try {
    window.localStorage.setItem(key, value);
  } catch {}
}

// Parse "Peterborough Desk 10" -> 10
function parseDeskNumber(label) {
  const m = String(label || "").match(/(\d{1,2})\b/);
  return m ? Number(m[1]) : null;
}
function normalizeBookingName(value) {
  if (value == null) return null;
  const name = String(value).trim();
  if (!name) return null;
  return /^(book(ed)?|busy|occupied)$/i.test(name) ? null : name;
}

function summarizeBookingForDebug(entry, depth = 0) {
  if (!entry || depth > 2) return entry;
  if (Array.isArray(entry)) {
    return entry.slice(0, 2).map((item) => summarizeBookingForDebug(item, depth + 1));
  }
  if (typeof entry === 'object') {
    const summary = {};
    const keys = [
      'showAs',
      'status',
      'state',
      'busyType',
      'booked',
      'isBooked',
      'reserved',
      'isReserved',
      'occupied',
      'isOccupied',
      'bookingName',
      'displayName',
      'subject'
    ];
    for (const key of keys) {
      if (entry[key] != null) summary[key] = entry[key];
    }
    if (entry.organizer) {
      const o = entry.organizer;
      if (typeof o === 'string') {
        summary.organizer = o;
      } else if (o.emailAddress) {
        summary.organizer = o.emailAddress.address || o.emailAddress.name || null;
      } else {
        summary.organizer = o.name || o.address || null;
      }
    }
    if (entry.start && entry.start.dateTime) {
      summary.start = entry.start.dateTime;
    }
    if (entry.end && entry.end.dateTime) {
      summary.end = entry.end.dateTime;
    }
    if (Array.isArray(entry.attendeeNames)) {
      summary.attendeeNames = entry.attendeeNames.slice(0, 3);
    }
    if (Array.isArray(entry.attendees)) {
      summary.attendees = entry.attendees.slice(0, 2).map((a) => {
        const email = a?.emailAddress?.address || a?.emailAddress?.name || null;
        return email || a;
      });
    }
    if (entry.emailAddress) {
      summary.emailAddress = entry.emailAddress.address || entry.emailAddress.name || entry.emailAddress;
    }
    return summary;
  }
  return entry;
}
// Define capacity for multi-person resources
const RESOURCE_CAPACITIES = {
  'peterboroughstandup@akixi.com': 8,
};

// Interpret multiple bookings for capacity-based resources
function interpretMultipleBookings(entries, capacity) {
  if (!entries) {
    return { booked: false, bookingNames: [], bookingCount: 0, isFull: false };
  }
  
  // The backend aggregates all bookings into a single entry with attendeeNames array
  // Handle both single entry (from backend) and array of entries (from mapBookingsByEmail)
  const entriesArray = Array.isArray(entries) ? entries : [entries];
  
  // First, check if we have a single entry with attendeeNames already aggregated by backend
  if (entriesArray.length === 1 && Array.isArray(entriesArray[0]?.attendeeNames) && entriesArray[0].attendeeNames.length > 0) {
    const entry = entriesArray[0];
    // Backend has already aggregated all names into attendeeNames
    // Extract actual person names, filtering out resource names and extracting from subject lines
    const allNames = [];
    
    for (const item of entry.attendeeNames) {
      if (!item) continue;
      
      // Check if it's a subject line like "Desk Booking for Chris Admin"
      const subjectMatch = String(item).match(/Desk Booking for (.+)/i);
      if (subjectMatch) {
        const name = normalizeBookingName(subjectMatch[1]);
        if (name && !name.includes('Desk') && !name.includes('Peterborough') && !name.includes('Meeting')) {
          allNames.push(name);
        }
        continue;
      }
      
      // Check if it's a resource name (contains Desk, Peterborough, or Meeting)
      const normalized = normalizeBookingName(item);
      const isResourceName = normalized && (
        normalized.includes('Desk') || 
        normalized.includes('Peterborough') || 
        normalized.includes('Meeting')
      );
      
      if (normalized && !isResourceName) {
        allNames.push(normalized);
      }
    }
    
    // Remove duplicates
    const uniqueNames = Array.from(new Set(allNames));
    const bookingCount = uniqueNames.length;
    const isFull = bookingCount >= capacity;
    
    return {
      booked: bookingCount > 0,
      bookingNames: uniqueNames,
      bookingCount,
      isFull,
      capacity,
    };
  }
  
  // Otherwise, process multiple entries (each entry is a separate calendar event)
  const allBookings = [];
  
  for (const entry of entriesArray) {
    if (!entry) continue;
    
    // Extract booking name from this entry
    let name = null;
    
    if (entry.booking) {
      // Try subject first
      const subjectMatch = entry.booking.subject?.match(/Desk Booking for (.+)/);
      if (subjectMatch) {
        name = normalizeBookingName(subjectMatch[1]);
      }
      
      // Fallback to organizer
      if (!name) {
        name = normalizeBookingName(entry.booking.organizer);
      }
      
      // If organizer is the resource name, try attendees
      if (name && (name.includes('Desk') || name.includes('Peterborough') || name.includes('Meeting'))) {
        name = null;
      }
    }
    
    // Try attendees from this single event
    if (!name && Array.isArray(entry.attendeeNames) && entry.attendeeNames.length > 0) {
      // Filter out resource names from attendees
      const realAttendees = entry.attendeeNames.filter(a => 
        a && !a.includes('Desk') && !a.includes('Peterborough') && !a.includes('Meeting')
      );
      if (realAttendees.length > 0) {
        name = normalizeBookingName(realAttendees[0]);
      }
    }
    
    // Try attendees from booking object
    if (!name && entry.booking && Array.isArray(entry.booking.attendees)) {
      for (const attendee of entry.booking.attendees) {
        const attendeeName = attendee?.emailAddress?.name || attendee?.emailAddress?.address?.split('@')[0];
        if (attendeeName && !attendeeName.includes('Desk') && !attendeeName.includes('Peterborough') && !attendeeName.includes('Meeting')) {
          name = normalizeBookingName(attendeeName);
          break;
        }
      }
    }
    
    if (name) {
      allBookings.push(name);
    }
  }
  
  // Remove duplicates
  const uniqueBookings = Array.from(new Set(allBookings));
  const bookingCount = uniqueBookings.length;
  const isFull = bookingCount >= capacity;
  
  return {
    booked: bookingCount > 0,
    bookingNames: uniqueBookings,
    bookingCount,
    isFull,
    capacity,
  };
}

function interpretBookingEntry(entry) {
  if (!entry) {
    return { booked: false, bookingName: null };
  }

  // Handle entries with just desk info (no booking) FIRST
  if (entry.displayName && !entry.booking && (!entry.attendeeNames?.length)) {
    return { booked: false, bookingName: null };
  }

  // Then check for actual bookings and attendees
  if (entry.booking) {
    // Try to extract booker's name from subject first (more reliable)
    let name = null;
    
    // Check if subject contains "Desk Booking for [Name]" pattern
    const subjectMatch = entry.booking.subject?.match(/Desk Booking for (.+)/);
    if (subjectMatch) {
      name = normalizeBookingName(subjectMatch[1]);
    }
    
    // Fallback to organizer if subject doesn't have the pattern
    if (!name) {
      name = normalizeBookingName(entry.booking.organizer);
    }
    
    // If organizer is the desk name (contains "Desk" or "Peterborough"), try attendees
    if (name && (name.includes('Desk') || name.includes('Peterborough'))) {
      // This is likely the desk name, not the booker's name
      name = null;
    }
    
    return { booked: true, bookingName: name };
  }

  // Check for attendees (indicates a booking)
  if (Array.isArray(entry.attendeeNames) && entry.attendeeNames.length > 0) {
    return { booked: true, bookingName: entry.attendeeNames[0] };
  }

  // Check for a direct "Booked" status - but only if we haven't already determined it's free
  if (entry.displayName === "Booked" || entry.subject === "Booked") {
    return { booked: true, bookingName: null };
  }

  // We'll skip the generic busy status check since it's causing false positives
  // Only check showAs if we have a real booking
  if (entry.booking && entry.showAs === "busy") {
    return { booked: true, bookingName: null };
  }

  const fromArray = (arr) => {
    const items = (arr || []).filter(Boolean);
    if (items.length === 0) {
      return { booked: false, bookingName: null };
    }
    const first = items[0];
    
    if (first.booking || first.attendeeNames?.length > 0) {
      return interpretBookingEntry(first);
    }

    const busyItems = items.filter((item) => {
      // Only consider an item "busy" if it has an actual booking or attendees
      if (item.booking || (Array.isArray(item.attendeeNames) && item.attendeeNames.length > 0)) {
        return true;
      }
      return false;
    });
    
    if (busyItems.length === 0) {
      return { booked: false, bookingName: null };
    }
    
    const fallbackName =
      normalizeBookingName(first?.organizer?.name) ||
      normalizeBookingName(first?.organizer?.address) ||
      normalizeBookingName(first?.bookedBy) ||
      normalizeBookingName(first?.createdBy?.displayName) ||
      normalizeBookingName(first?.subject) ||
      normalizeBookingName(first?.title) ||
      normalizeBookingName(first?.summary) ||
      normalizeBookingName(first?.owner);
    return { booked: true, bookingName: fallbackName };
  };

  if (Array.isArray(entry)) {
    return fromArray(entry);
  }

  if (entry && typeof entry === 'object') {
    if (entry.booked === false) {
      return { booked: false, bookingName: null };
    }

    const nestedKeys = ['events', 'items', 'bookings', 'value', 'scheduleItems'];
    for (const key of nestedKeys) {
      if (Array.isArray(entry?.[key]) && entry[key].length > 0) {
        const nested = interpretBookingEntry(entry[key]);
        if (nested.booked) {
          return nested;
        }
      }
    }

    // Handle the booking field format from backend
    // Handle mapped results from emailMap/freeBusyMap
    if (entry.displayName === "Booked") {
      return { booked: true, bookingName: null };
    }

    // Handle direct status indicators
    const statusRaw = String(entry.status || entry.showAs || entry.state || entry.busyType || '').toLowerCase();
    const statusBusy = statusRaw ? !['', 'free', 'available', 'unknown'].includes(statusRaw) : false;
    const busyFlag = [
      entry.booked,
      entry.isBooked,
      entry.reserved,
      entry.isReserved,
      entry.occupied,
      entry.isOccupied,
      entry.busy,
      entry.isBusy,
    ].some((v) => v === true);
    const attendeeNames = Array.isArray(entry.attendeeNames)
      ? entry.attendeeNames.map(normalizeBookingName).filter(Boolean)
      : [];
    const attendeeFlag = attendeeNames.length > 0;

    if (statusBusy || busyFlag || attendeeFlag) {
      const name =
        normalizeBookingName(entry.organizer?.name) ||
        normalizeBookingName(entry.subject) ||
        normalizeBookingName(entry.bookingName) ||
        normalizeBookingName(entry.bookedBy) ||
        normalizeBookingName(entry.displayName) ||
        attendeeNames[0] ||
        null;
      return { booked: true, bookingName: name };
    }

    if (entry.raw) {
      const nested = interpretBookingEntry(entry.raw);
      if (nested.booked) {
        return nested;
      }
    }
  }

  return { booked: false, bookingName: null };
}

function formatDeskLabel(building, rawLabel, n) {
  const fallback = `Desk ${pad2(n)}`;
  if (!rawLabel) return fallback;
  const prefixRegex = new RegExp(`^${building}\s+`, 'i');
  const withoutPrefix = rawLabel.replace(prefixRegex, '').trim();
  const candidate = withoutPrefix || rawLabel;
  const parsedNumber = parseDeskNumber(candidate);
  if (parsedNumber) return `Desk ${pad2(parsedNumber)}`;
  return candidate || fallback;
}

// Build quick maps of places we care about, by desk number
function mapPlacesToDesksForBuilding(workResp, building) {
  const desks = [];
  const workspaces = [];

  if (Array.isArray(workResp?.desks)) {
    for (const d of workResp.desks) {
      const isPB = /peterborough/i.test(d.displayName) || /peterborough/i.test(d.emailAddress);
      if (building === "Peterborough" && isPB) {
        desks.push(d);
      }
    }
  }
  if (Array.isArray(workResp?.workspaces)) {
    for (const w of workResp.workspaces) {
      const isPB = /peterborough/i.test(w.displayName) || /peterborough/i.test(w.emailAddress);
      if (building === "Peterborough" && isPB) {
        workspaces.push(w);
      }
    }
  }

  // Merge to a uniform "place" list (Peterborough desks are in `desks`)
  const places = [];
  if (building === "Peterborough") {
    places.push(...desks);
    // include standing desk workspace if present
    const stand = workspaces.find((w) => /standing/i.test(w.displayName));
    if (stand) places.push(stand);
  }

  const byNumber = new Map(); // number -> place
  for (const p of places) {
    const n = parseDeskNumber(p.displayName);
    if (!n) continue;
    if (!byNumber.has(n)) byNumber.set(n, p);
  }

  return { places, byNumber };
}

// Build the UI state we need per desk number
function buildDeskState(building, placesByNumber, bookingsByEmail) {
  const result = {};
  const maxN = building === "Peterborough" ? 34 : 0;

  for (let n = 1; n <= maxN; n++) {
    const place = placesByNumber.get(n) || null;
    const email =
      (place?.emailAddress || canonicalDeskEmail(building, n) || "").toLowerCase();
    const label = formatDeskLabel(building, place?.displayName, n);

    const bookingInfo = interpretBookingEntry(bookingsByEmail[email]);
    const booked = bookingInfo.booked;
    const bookingName = bookingInfo.bookingName;

    result[`desk${pad2(n)}`] = {
      number: n,
      label,
      email,
      booked,
      bookingName,
      place: place || undefined,
    };
  }

  // Standing desk entry (fixed) - use multi-booking interpretation
  if (building === "Peterborough") {
    const email = "peterboroughstandup@akixi.com";
    const capacity = RESOURCE_CAPACITIES[email] || 8;
    
    // Try both lowercase and original case for email lookup
    const bookingData = bookingsByEmail[email] || bookingsByEmail[email.toLowerCase()];
    
    const standingInfo = interpretMultipleBookings(bookingData, capacity);
    
    result["standing"] = {
      label: "Large Standing Desk",
      email,
      booked: standingInfo.booked,
      bookingName: standingInfo.bookingNames[0] || null, // For backward compatibility
      bookingNames: standingInfo.bookingNames,
      bookingCount: standingInfo.bookingCount,
      isFull: standingInfo.isFull,
      capacity: standingInfo.capacity,
    };
    
    // Store debug info in the state object so it can be logged later
    result["standing"]._debug = {
      email,
      bookingData: bookingData ? {
        isArray: Array.isArray(bookingData),
        length: Array.isArray(bookingData) ? bookingData.length : 0,
        firstItem: bookingData[0] ? {
          hasAttendeeNames: Array.isArray(bookingData[0].attendeeNames),
          attendeeNames: bookingData[0].attendeeNames,
          displayName: bookingData[0].displayName
        } : null
      } : null,
      standingInfo
    };
  }

  return result;
}

// ---------------- booking actions ----------------
async function postBooking({ email, date, user, sendEmailNotification = false }) {
  const res = await fetch("/api/bookings", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, date, user, sendEmailNotification }),
  });
  const txt = await res.text();
  try { return JSON.parse(txt); } catch { return { raw: txt, ok: res.ok }; }
}

async function deleteBooking({ email, date, user }) {
  const res = await fetch("/api/bookings", {
    method: "DELETE",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, date, user }),
  });
  const txt = await res.text();
  try { 
    const parsed = JSON.parse(txt);
    return { ...parsed, ok: res.ok, status: res.status };
  } catch { 
    return { raw: txt, ok: res.ok, status: res.status, error: txt || `HTTP ${res.status}` }; 
  }
}

// ---------------- component ---------------- 
export default function BookingPage({ user }) {
  // Restore persisted defaults
  const initialBuilding = safeGetItem(STORAGE_KEY_BUILDING, "Peterborough");
  const initialStanding = safeGetItem(STORAGE_KEY_PB_STANDING, "false") === "true";

  // Check if we're on staging environment
  const isStaging = typeof window !== 'undefined' && window.location.hostname.includes('blue-field-082fa2903');

  const [building, setBuilding] = useState(initialBuilding); // or "Board Room", "Meeting Room", "The Snug"
  const [date, setDate] = useState(() => yyyyMmDd(new Date()));
  const [debug, setDebug] = useState({ events: [], errors: [] });
  const [deskState, setDeskState] = useState({}); // number -> {booked,...}
  const [reloadKey, setReloadKey] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [isDebugOpen, setIsDebugOpen] = useState(false);
  const [showStandingDesksOnly, setShowStandingDesksOnly] = useState(initialStanding);
  
  // Custom dialog state
  const [confirmDialog, setConfirmDialog] = useState({ isOpen: false, message: "", onConfirm: null, onCancel: null });
  const [messageDialog, setMessageDialog] = useState({ isOpen: false, message: "", isError: false });

  // Helper functions for custom dialogs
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

  // Persist on change
  useEffect(() => {
    safeSetItem(STORAGE_KEY_BUILDING, building);
  }, [building]);
  useEffect(() => {
    if (building === "Peterborough") {
      safeSetItem(STORAGE_KEY_PB_STANDING, String(showStandingDesksOnly));
    }
  }, [building, showStandingDesksOnly]);

  async function handleBook(target) {
    try {
      setDebug((d) => ({ ...d, events: [...d.events, { t: new Date().toISOString(), msg: "handleBook called", payload: { target, user: !!user, building, date } }] }));
      
      // Desk booking logic only
      const candidate = typeof target === "object" && target !== null ? target : null;
      const n =
        typeof target === "number"
          ? target
          : typeof candidate?.number === "number"
          ? candidate.number
          : parseDeskNumber(candidate?.label || candidate?.id || candidate?.displayName || "");
      const hasNumber = typeof n === "number" && Number.isFinite(n);
      const key = hasNumber ? `desk${pad2(n)}` : null;
      const entry =
        candidate && (candidate.email || candidate.emailAddress)
          ? candidate
          : key
          ? deskState[key]
          : null;
      const email =
        (candidate?.email ||
          candidate?.emailAddress ||
          entry?.email ||
          (hasNumber ? canonicalDeskEmail(building, n) : null) ||
          "").toLowerCase();
      if (!email) throw new Error("Could not resolve desk email");
      if (!date) throw new Error("Date is required");

      const deskName = typeof target === 'number' ? `Desk ${String(target).padStart(2, '0')}` : 
                      target?.label || target?.displayName || 'Desk';

      // Show confirmation dialog with email notification checkbox
      setDebug((d) => ({ ...d, events: [...d.events, { t: new Date().toISOString(), msg: "showing confirmation dialog" }] }));
      const formattedDate = formatLongDate(date);
      const result = await showConfirm(`Are you sure you want to book ${deskName} for ${formattedDate}?`, true);
      setDebug((d) => ({ ...d, events: [...d.events, { t: new Date().toISOString(), msg: "confirmation result", payload: result }] }));
      
      if (!result.confirmed) {
        setDebug((d) => ({ ...d, events: [...d.events, { t: new Date().toISOString(), msg: "booking cancelled by user" }] }));
        return;
      }

      const userPayload = {
        email: user?.email || user?.userPrincipalName || user?.preferred_username || "unknown@akixi.com",
        displayName: user?.name || user?.displayName || user?.given_name || undefined,
      };

      // Create booking then reload
      const resp = await postBooking({ email, date, user: userPayload, sendEmailNotification: result.sendEmailNotification });
      setDebug((d) => ({ ...d, events: [...d.events, { t: new Date().toISOString(), msg: "book desk result", payload: resp }] }));
      
      // Show success confirmation
      showMessage(`Successfully booked ${deskName} for ${formattedDate}!`);
      
      // Invalidate cache for this building and date
      const cacheKey = `${building}:${date}`;
      deskStateCache.delete(cacheKey);
      
      setReloadKey((k) => k + 1);
    } catch (err) {
      setDebug((d) => ({ ...d, errors: [...d.errors, { t: new Date().toISOString(), msg: "book desk failed", error: String(err) }] }));
      showMessage("Booking failed: " + (err.message || String(err)), true);
    }
  }

  async function handleCancel(target) {
    try {
      setDebug((d) => ({ ...d, events: [...d.events, { t: new Date().toISOString(), msg: "handleCancel called", payload: { target, user: !!user, building, date } }] }));
      
      // Desk cancellation logic only
      const candidate = typeof target === "object" && target !== null ? target : null;
      const n =
        typeof target === "number"
          ? target
          : typeof candidate?.number === "number"
          ? candidate.number
          : parseDeskNumber(candidate?.label || candidate?.id || candidate?.displayName || "");
      const hasNumber = typeof n === "number" && Number.isFinite(n);
      const key = hasNumber ? `desk${pad2(n)}` : null;
      const entry =
        candidate && (candidate.email || candidate.emailAddress)
          ? candidate
          : key
          ? deskState[key]
          : null;
      const email =
        (candidate?.email ||
          candidate?.emailAddress ||
          entry?.email ||
          (hasNumber ? canonicalDeskEmail(building, n) : null) ||
          "").toLowerCase();
      if (!email) throw new Error("Could not resolve desk email");
      if (!date) throw new Error("Date is required");

      const deskName = typeof target === 'number' ? `Desk ${String(target).padStart(2, '0')}` : 
                      target?.label || target?.displayName || 'Desk';

      // Show confirmation dialog
      setDebug((d) => ({ ...d, events: [...d.events, { t: new Date().toISOString(), msg: "showing cancellation confirmation dialog" }] }));
      const formattedDate = formatLongDate(date);
      const confirmed = await showConfirm(`Are you sure you want to cancel your booking for ${deskName} on ${formattedDate}?`);
      setDebug((d) => ({ ...d, events: [...d.events, { t: new Date().toISOString(), msg: "cancellation confirmation result", payload: { confirmed } }] }));
      
      if (!confirmed) {
        setDebug((d) => ({ ...d, events: [...d.events, { t: new Date().toISOString(), msg: "cancellation cancelled by user" }] }));
        return;
      }

      const userPayload = {
        email: user?.email || user?.userPrincipalName || user?.preferred_username || "unknown@akixi.com",
        displayName: user?.name || user?.displayName || user?.given_name || undefined,
      };

      // Log the user payload for debugging
      setDebug((d) => ({ ...d, events: [...d.events, { t: new Date().toISOString(), msg: "cancel booking request", payload: { email, date, user: userPayload } }] }));

      // Cancel booking then reload
      const resp = await deleteBooking({ email, date, user: userPayload });
      setDebug((d) => ({ ...d, events: [...d.events, { t: new Date().toISOString(), msg: "cancel booking result", payload: resp }] }));
      
      // Check if the response was successful
      if (!resp.ok || (resp.error && !resp.message)) {
        // Try to get a detailed error message from the response
        let errorMsg = resp.error || resp.message || resp.raw || "Unknown error";
        
        // If we have debugLog from the backend, include it in the error
        if (resp.debugLog && Array.isArray(resp.debugLog)) {
          const debugSummary = resp.debugLog.slice(-5).join('\n'); // Last 5 log entries
          errorMsg = `${errorMsg}\n\nDebug: ${debugSummary}`;
        }
        
        // Log the full response for debugging
        setDebug((d) => ({ ...d, errors: [...d.errors, { t: new Date().toISOString(), msg: "cancel booking response details", error: JSON.stringify(resp, null, 2) }] }));
        
        throw new Error(errorMsg);
      }
      
      // Show success confirmation
      showMessage(`Successfully cancelled booking for ${deskName} on ${formattedDate}!`);
      
      // Invalidate cache for this building and date
      const cacheKey = `${building}:${date}`;
      deskStateCache.delete(cacheKey);
      
      setReloadKey((k) => k + 1);
    } catch (err) {
      setDebug((d) => ({ ...d, errors: [...d.errors, { t: new Date().toISOString(), msg: "cancel booking failed", error: String(err) }] }));
      showMessage("Cancellation failed: " + (err.message || String(err)), true);
    }
  }

  const log = (msg, payload) =>
    setDebug((d) => ({ ...d, events: [...d.events, { t: new Date().toISOString(), msg, payload }] }));
  const logError = (msg, error) =>
    setDebug((d) => ({ ...d, errors: [...d.errors, { t: new Date().toISOString(), msg, error: String(error) }] }));

  useEffect(() => {
    // Skip data loading for meeting rooms - they have their own component
    if (MEETING_ROOMS.includes(building)) {
      setIsLoading(false);
      setDeskState({});
      return;
    }

    // Check cache first for Peterborough
    const cacheKey = `${building}:${date}`;
    const cached = deskStateCache.get(cacheKey);
    const now = Date.now();
    const isCacheValid = cached && (now - cached.timestamp) < CACHE_MAX_AGE;
    
    // If we have valid cached data, use it immediately
    if (isCacheValid && cached.deskState) {
      log("using cached desk state", { cacheKey, age: now - cached.timestamp });
      setDeskState(cached.deskState);
      setIsLoading(false);
      
      // Continue to fetch fresh data in background (don't set loading state)
      // This will update the cache and refresh only changed desks
    } else {
      setIsLoading(true);
    }

    let cancelled = false;
    (async () => {
      try {
        log("fetch /api/workspaces");
        const ws = await fetchJsonFlexible("/api/workspaces");

        const topKeys = ws && typeof ws === "object" ? Object.keys(ws) : [];
        const counts = {
          workspaces: Array.isArray(ws?.workspaces) ? ws.workspaces.length : 0,
          desks: Array.isArray(ws?.desks) ? ws.desks.length : 0,
          all:
            (Array.isArray(ws?.workspaces) ? ws.workspaces.length : 0) +
            (Array.isArray(ws?.desks) ? ws.desks.length : 0),
        };

        const { byNumber } = mapPlacesToDesksForBuilding(ws, building);
        const filteredWorkspaces = (ws?.workspaces || []).filter(w =>
          new RegExp(building, "i").test(w.displayName || "") ||
          new RegExp(building, "i").test(w.emailAddress || "")
        ).length;
        const filteredDesks = (ws?.desks || []).filter(d =>
          new RegExp(building, "i").test(d.displayName || "") ||
          new RegExp(building, "i").test(d.emailAddress || "")
        ).length;

        log("workspaces loaded", {
          rawType: typeof ws,
          topLevelKeys: topKeys,
          counts,
          filteredWorkspaces,
          filteredDesks,
          [`${building.toLowerCase()}DeskPreview`]: Array.from(byNumber.values())
            .slice(0, 3)
            .map((p) => ({ id: p.id, displayName: p.displayName, emailAddress: p.emailAddress })),
        });

        // -------- bookings
        log("fetch /api/bookings", { date, building });
        const bkResp = await fetchJsonFlexible(
          `/api/bookings?date=${encodeURIComponent(date)}&building=${encodeURIComponent(building)}`
        );

        const bookingsArray = extractBookingsArray(bkResp);
        const { map: emailMap, keys } = extractBookingsEmailMap(bkResp);
        const freeBusyMap = extractFreeBusyEmailMap(bkResp, date);

        log("bookings loaded", {
          rawType: typeof bkResp,
          topLevelKeys: bkResp && typeof bkResp === "object" ? Object.keys(bkResp) : [],
          arrayParsedCount: bookingsArray.length,
          emailMapDetected: Object.keys(emailMap).length > 0,
          freeBusyMapDetected: Object.keys(freeBusyMap).length > 0,
          emailMapKeysPreview: (keys || []).slice(0, 6),
          rawBookingsPreview: bkResp?.results?.slice(0, 2) || [],
          parsedBookings: bookingsArray.slice(0, 2),
        });

        // Merge all booking indications by email
        // First gather full booking data
        const byEmailFull = mapBookingsByEmail(bookingsArray);
        
        // Then merge with status data, but don't overwrite full booking info
        // For capacity-based resources, always use the full array from byEmailFull
        const capacityResources = ['peterboroughstandup@akixi.com'];
        const byEmail = {
          ...freeBusyMap,  // lowest priority (just booked status)
          ...emailMap,     // middle priority (might have attendee info)
          ...byEmailFull   // highest priority (full booking details)
        };
        
        // Ensure capacity-based resources always use the full booking array
        for (const email of capacityResources) {
          if (byEmailFull[email] && Array.isArray(byEmailFull[email])) {
            byEmail[email] = byEmailFull[email];
          }
        }

        const debugSummary = {};
        const sampleKeys = Object.keys(byEmail).slice(0, 8);
        const allStates = {};
        
        for (const key of sampleKeys) {
          const rawValue = byEmail[key];
          const interpreted = interpretBookingEntry(rawValue);
          debugSummary[key] = {
            raw: summarizeBookingForDebug(rawValue),
            interpreted: interpreted,
            source: rawValue === byEmailFull[key] ? 'full' : 
                   rawValue === emailMap[key] ? 'emailMap' : 
                   rawValue === freeBusyMap[key] ? 'freeBusy' : 'unknown'
          };
          allStates[key] = interpreted;
        }
        
        log("booking merge summary", { 
          sampleKeys, 
          debugSummary,
          rawBookingSample: byEmailFull[sampleKeys[0]],
          emailMapSample: emailMap[sampleKeys[0]],
          freeBusySample: freeBusyMap[sampleKeys[0]],
          interpretedStates: allStates
        });

        const { byNumber: placesByNumber } = mapPlacesToDesksForBuilding(ws, building);
        const mapped = buildDeskState(building, placesByNumber, byEmail);
        
        // Log standing desk debug info if available
        if (building === "Peterborough" && mapped.standing?._debug) {
          log("standing desk state built", mapped.standing._debug);
          // Remove debug info from state
          delete mapped.standing._debug;
        }
        
        // Log small meeting table debug info if available
        if (false && mapped.smallMeeting?._debug) {
          log("small meeting table state built", mapped.smallMeeting._debug);
          // Remove debug info from state
          delete mapped.smallMeeting._debug;
        }
        
        if (!cancelled) {
          // Recalculate cache validity at fetch completion time
          // The cache may have expired during the fetch, so we need to check again
          const currentCached = deskStateCache.get(cacheKey);
          const fetchCompleteTime = Date.now();
          const isCacheStillValid = currentCached && 
            currentCached.deskState && 
            (fetchCompleteTime - currentCached.timestamp) < CACHE_MAX_AGE;
          
          // If we had cached data that's still valid, check for changes and update accordingly
          if (isCacheStillValid && currentCached.deskState) {
            let hasChanges = false;
            const changedDesks = [];
            
            // Check which desks actually changed
            for (const [key, newDesk] of Object.entries(mapped)) {
              const oldDesk = currentCached.deskState[key];
              // Check if desk state changed (booked status or booking name)
              if (!oldDesk || 
                  oldDesk.booked !== newDesk.booked || 
                  oldDesk.bookingName !== newDesk.bookingName ||
                  JSON.stringify(oldDesk.bookingNames || []) !== JSON.stringify(newDesk.bookingNames || [])) {
                hasChanges = true;
                changedDesks.push(key);
              }
            }
            
            // Only update state if there are actual changes (to avoid unnecessary re-renders)
            if (hasChanges) {
              log("updating changed desks from background fetch", { changedDesks });
              // Update state with complete fresh data - this ensures state and cache stay in sync
              setDeskState(mapped);
            }
            
            // Always update cache with fresh complete data from server
            // This ensures cache reflects the latest state
            deskStateCache.set(cacheKey, { deskState: mapped, timestamp: fetchCompleteTime });
          } else {
            // First load or cache expired - set state and cache it
            // Recalculate timestamp to reflect when data became available
            setDeskState(mapped);
            deskStateCache.set(cacheKey, { deskState: mapped, timestamp: fetchCompleteTime });
            log("cached desk state", { cacheKey });
          }
        }
      } catch (err) {
        logError("load failed", err);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    })();

    return () => { cancelled = true; };
  }, [building, date, reloadKey]);

  const debugPanelId = "booking-debug-panel";

  // Route to MeetingRoomBookingPage if a meeting room is selected
  if (MEETING_ROOMS.includes(building)) {
    return (
      <MeetingRoomBookingPage
        roomName={building}
        user={user}
        date={date}
        onDateChange={setDate}
        onRoomChange={setBuilding}
      />
    );
  }

  return (
    <div className="booking-page" style={{ minHeight: "100dvh", background: "#1b1e2e" }}>
      {/* Controls */}
      <header className="booking-controls">
        <div className="booking-controls__left">
          <div className="building-switch">
            <button
              type="button"
              className={building === "Peterborough" ? "akx-btn akx-btn--active" : "akx-btn"}
              onClick={() => setBuilding("Peterborough")}
            >
              Peterborough
            </button>
            <button
              type="button"
              className={building === "Board Room" ? "akx-btn akx-btn--active" : "akx-btn"}
              onClick={() => setBuilding("Board Room")}
            >
              Board Room
            </button>
            <button
              type="button"
              className={building === "Meeting Room" ? "akx-btn akx-btn--active" : "akx-btn"}
              onClick={() => setBuilding("Meeting Room")}
            >
              Meeting Room
            </button>
            <button
              type="button"
              className={building === "The Snug" ? "akx-btn akx-btn--active" : "akx-btn"}
              onClick={() => setBuilding("The Snug")}
            >
              The Snug
            </button>
          </div>
          <input
            className="akx-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
          {building === "Peterborough" && (
            <label className="standing-desks-filter">
              <input
                type="checkbox"
                checked={showStandingDesksOnly}
                onChange={(e) => setShowStandingDesksOnly(e.target.checked)}
              />
              <span>Show Standing Desks</span>
            </label>
          )}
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

      <div className={`layout-shell ${building === "Peterborough" ? "layout-shell--pboro" : ""}${isDebugOpen ? " layout-shell--debug-open" : ""}`}>
        {building === "Peterborough" ? (
          <PeterboroughLayout 
            deskState={deskState} 
            onBook={handleBook}
            onCancel={handleCancel}
            user={user}
            isHistorical={isHistoricalDate(date)}
            showStandingDesksOnly={showStandingDesksOnly}
          />
        ) : null}

        {isDebugOpen && (
          <aside id={debugPanelId} className="debug-log" aria-label="Debug log output">
            <div className="debug-log__title">Debug Log</div>
            <pre style={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas" }}>
              {JSON.stringify(
                {
                  Date: date,
                  Building: building,
                  "Desks mapped for building":
                    building === "Peterborough"
                      ? Object.values(deskState).filter((d) => d && d.number).length + " / " +
                        (building === "Peterborough" ? 34 : 16)
                      : "N/A (Meeting Room)",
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
      <MessageDialog
        isOpen={messageDialog.isOpen}
        message={messageDialog.message}
        isError={messageDialog.isError}
        onClose={() => setMessageDialog({ isOpen: false, message: "", isError: false })}
      />
    </div>
  );
}


