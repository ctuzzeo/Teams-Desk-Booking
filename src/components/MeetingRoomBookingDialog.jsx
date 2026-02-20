import React, { useEffect, useState, useRef } from "react";
import { flushSync } from "react-dom";
import "./Dialog.css";
import { UserPicker } from "./UserPicker";

export function MeetingRoomBookingDialog({ 
  isOpen, 
  roomName, 
  timeSlot, 
  date, 
  defaultStartTime,
  defaultEndTime,
  onConfirm, 
  onCancel,
  onLog,
  isCheckingConflicts = false
}) {
  // Attendees can be: null, { email: string, isInternal: boolean }, or legacy string format
  const [attendees, setAttendees] = useState([null]);
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("10:00");
  const [subject, setSubject] = useState("");
  const [isRecurring, setIsRecurring] = useState(false);
  const [recurrencePattern, setRecurrencePattern] = useState("weekly");
  const [recurrenceEndDate, setRecurrenceEndDate] = useState("");
  // APPROACH: Ref-based storage + dummy state for forced re-renders
  // This approach stores data in refs (no React state updates that could cause error #300)
  // and uses a dummy state variable to trigger re-renders when data changes.
  // This is the safest approach because:
  // 1. Data is stored in refs (no setState calls for actual data)
  // 2. Only dummy state is updated (simple number increment, less likely to cause issues)
  // 3. All dummy state updates are guarded and deferred
  
  // Store availability in ref: { email: 'free' | 'busy' | 'checking' }
  const availabilityRef = useRef({});
  
  // Dummy state to trigger re-renders when availability changes
  // This allows real-time updates without causing React error #300
  const [availabilityRenderKey, setAvailabilityRenderKey] = useState(0);
  
  // Store validation error in state (needs to trigger re-render to display error)
  // We use a safe setter to prevent React error #300
  const [validationError, setValidationError] = useState("");
  
  // Refs to track component state and avoid stale closures
  const isMountedRef = useRef(true); // Track if component is mounted
  const isOpenRef = useRef(isOpen); // Track dialog open state (updated when prop changes)
  const abortControllersRef = useRef([]); // Track all AbortControllers to cancel on unmount
  const pendingTimeoutsRef = useRef([]); // Track all setTimeout IDs to cancel when handleConfirm is called
  const isConfirmingRef = useRef(false); // Flag to prevent new setRenderKey calls once handleConfirm starts
  
  // Create a generic safe setter wrapper
  // This wrapper prevents React error #300 by:
  // 1. Checking mount status BEFORE queuing the update
  // 2. Using functional updates that check mount status INSIDE the updater
  // 3. Returning previous value (no-op) if unmounted
  const createSafeSetter = (setterName, setter) => {
    return (updater) => {
      // Check mount status BEFORE calling setter
      if (isConfirmingRef.current || !isMountedRef.current || !isOpenRef.current) {
        return;
      }
      
      // Use try-catch to handle any errors React might throw
      try {
        setter((prev) => {
          // Check mount status INSIDE the updater function
          // React calls this function when processing the update, which might be after unmount
          if (isConfirmingRef.current || !isMountedRef.current || !isOpenRef.current) {
            return prev; // Return previous value - no state change
          }
          
          // Component is still mounted - safe to update
          return typeof updater === 'function' ? updater(prev) : updater;
        });
      } catch (error) {
        // Catch React error #300 but don't re-throw (Error Boundary will handle it)
        if (error.message && (error.message.includes('React error #300') || error.message.includes('Minified React error #300'))) {
          return;
        }
        throw error;
      }
    };
  };
  
  // Wrap all state setters with mount checks to prevent React error #300
  // These wrappers use functional updates that check mount status inside the updater
  // This ensures that even if React processes the update after unmount, it won't cause error #300
  const safeSetAttendees = createSafeSetter('setAttendees', setAttendees);
  
  const safeSetStartTime = createSafeSetter('setStartTime', setStartTime);
  const safeSetEndTime = createSafeSetter('setEndTime', setEndTime);
  const safeSetSubject = createSafeSetter('setSubject', setSubject);
  const safeSetIsRecurring = createSafeSetter('setIsRecurring', setIsRecurring);
  const safeSetRecurrencePattern = createSafeSetter('setRecurrencePattern', setRecurrencePattern);
  const safeSetRecurrenceEndDate = createSafeSetter('setRecurrenceEndDate', setRecurrenceEndDate);
  const safeSetValidationError = createSafeSetter('setValidationError', setValidationError);
  
  // Safe setter for availability render key to trigger re-renders
  const safeSetAvailabilityRenderKey = createSafeSetter('setAvailabilityRenderKey', setAvailabilityRenderKey);
  
  // Helper function to safely update availability - updates ref and triggers re-render
  const safeSetAvailability = (updates) => {
    // Don't update if confirming, unmounted, or closed
    if (isConfirmingRef.current || !isMountedRef.current || !isOpenRef.current) {
      return;
    }
    
    // Merge updates into ref - this is safe, refs don't cause React errors
    Object.assign(availabilityRef.current, updates);
    
    // Trigger a re-render by updating the dummy state key
    // This allows real-time availability updates to be visible to users
    safeSetAvailabilityRenderKey((prev) => prev + 1);
  };
  
  // Get current availability from ref (read during render)
  const attendeeAvailability = availabilityRef.current;

  // Function to calculate default end date based on recurrence pattern
  const getDefaultEndDate = (pattern, bookingDateStr) => {
    const bookingDate = new Date(bookingDateStr + 'T12:00:00');
    const endDate = new Date(bookingDate);
    
    switch (pattern) {
      case 'daily':
        // Daily: 2 weeks
        endDate.setDate(endDate.getDate() + 14);
        break;
      case 'weekly':
        // Weekly: 1 month
        endDate.setMonth(endDate.getMonth() + 1);
        break;
      case 'monthly':
        // Monthly: 5 months
        endDate.setMonth(endDate.getMonth() + 5);
        break;
      default:
        // Default to 1 month (weekly)
        endDate.setMonth(endDate.getMonth() + 1);
    }
    
    return endDate.toISOString().split('T')[0];
  };

  // Update isOpenRef whenever isOpen prop changes (avoids stale closures)
  useEffect(() => {
    isOpenRef.current = isOpen;
  }, [isOpen]);
  
  
  // Track component mount status and clean up on unmount
  useEffect(() => {
    isMountedRef.current = true;
    isConfirmingRef.current = false; // Reset confirming flag on mount
    return () => {
      isMountedRef.current = false;
      isConfirmingRef.current = true; // Set to true to prevent any pending updates
      
      // Cancel all pending timeouts
      pendingTimeoutsRef.current.forEach((timeoutId) => {
        clearTimeout(timeoutId);
      });
      pendingTimeoutsRef.current = [];
      
      // Cancel all in-flight requests on unmount
      abortControllersRef.current.forEach((controller) => {
        try {
          controller.abort();
        } catch (err) {
          // Ignore abort errors
        }
      });
      abortControllersRef.current = [];
    };
  }, []);

  useEffect(() => {
    if (isOpen) {
      // Reset form when dialog opens
      isConfirmingRef.current = false; // Reset confirming flag when dialog opens
      safeSetAttendees([null]);
      safeSetSubject("");
      safeSetIsRecurring(false);
      safeSetRecurrencePattern("weekly");
      // Set start and end times from defaults or use provided slot times
      if (defaultStartTime && defaultEndTime) {
        safeSetStartTime(defaultStartTime);
        safeSetEndTime(defaultEndTime);
      } else if (timeSlot) {
        // Try to extract times from timeSlot string (e.g., "9:00 AM")
        const match = timeSlot.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
        if (match) {
          let hour = parseInt(match[1], 10);
          const minute = match[2];
          const period = match[3].toUpperCase();
          if (period === 'PM' && hour !== 12) hour += 12;
          if (period === 'AM' && hour === 12) hour = 0;
          const startHour = String(hour).padStart(2, '0');
          const endHour = String((hour + 1) % 24).padStart(2, '0');
          safeSetStartTime(`${startHour}:${minute}`);
          safeSetEndTime(`${endHour}:${minute}`);
        }
      }
      // Set default end date based on recurrence pattern
      safeSetRecurrenceEndDate(getDefaultEndDate("weekly", date));
      // Clear validation errors when dialog opens
      safeSetValidationError("");
      // Prevent body scroll when dialog is open
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = "";
      };
    }
  }, [isOpen, date, timeSlot, defaultStartTime, defaultEndTime]);

  const handleAddAttendee = () => {
    safeSetAttendees([...attendees, null]);
  };

  const handleRemoveAttendee = (index) => {
    const newAttendees = attendees.filter((_, i) => i !== index);
    // If we removed the last attendee, ensure we have at least one null slot
    if (newAttendees.length === 0) {
      safeSetAttendees([null]);
    } else {
      safeSetAttendees(newAttendees);
    }
    
    // Clear availability for removed attendee
    const removedAttendee = attendees[index];
    const removedEmail = typeof removedAttendee === 'string' ? removedAttendee : (removedAttendee?.email);
    if (removedEmail) {
      delete availabilityRef.current[removedEmail];
      safeSetAvailability({});
    }
  };

  const handleAttendeeChange = (index, attendeeData) => {
    const newAttendees = [...attendees];
    newAttendees[index] = attendeeData;
    safeSetAttendees(newAttendees);
    
    // Clear availability for removed attendee
    if (!attendeeData) {
      const prevAttendee = attendees[index];
      const prevEmail = typeof prevAttendee === 'string' ? prevAttendee : (prevAttendee?.email);
      if (prevEmail) {
        delete availabilityRef.current[prevEmail];
        safeSetAvailability({});
      }
    }
  };
  
  
  // Helper function to calculate occurrence dates (similar to MeetingRoomBookingPage)
  const calculateOccurrenceDates = (startDate, pattern, endDate) => {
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
          current.setDate(current.getDate() + 7);
      }
    }
    
    return occurrences;
  };
  
  // Real-time availability checking - safely implemented with refs and AbortController
  useEffect(() => {
    // Don't check availability if user is confirming
    // We already show busy/free status, no need to recheck on confirm
    if (isConfirmingRef.current) {
      return;
    }
    
    // If dialog is closed, cancel all in-flight requests and clear availability
    if (!isOpen) {
      abortControllersRef.current.forEach((controller) => {
        try {
          controller.abort();
        } catch (err) {
          // Ignore abort errors
        }
      });
      abortControllersRef.current = [];
      availabilityRef.current = {};
      return;
    }
    
    // Reset availability when dialog opens
    availabilityRef.current = {};
    safeSetAvailability({});
    abortControllersRef.current = [];
    
    // Filter valid attendees and extract emails, only check internal users
    const validAttendees = attendees
      .map(att => {
        if (!att) return null;
        if (typeof att === 'string') {
          // Legacy format: just email string, treat as external
          return { email: att.trim(), isInternal: false };
        }
        if (att.email) {
          return { email: att.email.trim(), isInternal: att.isInternal !== undefined ? att.isInternal : false };
        }
        return null;
      })
      .filter(att => att && att.email !== "");
    
    // Only check availability for internal users
    const internalAttendees = validAttendees.filter(att => att.isInternal).map(att => att.email);
    
    // Clear availability for removed attendees
    const currentEmails = Object.keys(availabilityRef.current);
    const validEmails = validAttendees.map(att => att.email);
    const removedEmails = currentEmails.filter(email => !validEmails.includes(email));
    if (removedEmails.length > 0) {
      removedEmails.forEach(email => {
        delete availabilityRef.current[email];
      });
      safeSetAvailability({});
    }
    
    // Check availability for each internal attendee
    internalAttendees.forEach((attendeeEmail, index) => {
      (async () => {
        // Validate email
        if (!attendeeEmail || typeof attendeeEmail !== 'string' || !attendeeEmail.includes('@')) {
          return;
        }
        
        // Create AbortController for this check
        const abortController = new AbortController();
        abortControllersRef.current.push(abortController);
        
        // Check if dialog is still open, component is mounted, and not confirming before starting
        if (isConfirmingRef.current || !isMountedRef.current || !isOpenRef.current) {
          abortController.abort();
          return;
        }
        
        // Set checking status
        safeSetAvailability({ [attendeeEmail]: 'checking' });
        
        try {
          // Calculate occurrence dates if recurring
          const occurrenceDates = isRecurring && recurrencePattern && recurrenceEndDate
            ? calculateOccurrenceDates(date, recurrencePattern, recurrenceEndDate)
            : [date];
          
          let hasConflict = false;
          
          // Check each occurrence date
          for (const occurrenceDate of occurrenceDates) {
            // Check if aborted, confirming, dialog closed, or component unmounted before each check
            if (abortController.signal.aborted || isConfirmingRef.current || !isMountedRef.current || !isOpenRef.current) {
              return;
            }
            
            try {
              const dateResponse = await fetch(
                `/api/bookings?date=${occurrenceDate}&building=${encodeURIComponent("User")}&room=${encodeURIComponent(attendeeEmail)}`,
                { signal: abortController.signal }
              );
              
              // Check again after fetch completes
              if (abortController.signal.aborted || isConfirmingRef.current || !isMountedRef.current || !isOpenRef.current) {
                return;
              }
              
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
                      const bookingStartTime = new Date(bookingStart).getTime();
                      const bookingEndTime = new Date(bookingEnd).getTime();
                      const eventStartTime = new Date(eventStart).getTime();
                      const eventEndTime = new Date(eventEnd).getTime();
                      
                      // Overlap if: bookingStart < eventEnd AND bookingEnd > eventStart
                      if (bookingStartTime < eventEndTime && bookingEndTime > eventStartTime) {
                        hasConflict = true;
                        break;
                      }
                    }
                  }
                }
              }
            } catch (err) {
              if (err.name === 'AbortError') {
                return; // Request was aborted, just return
              }
              // Ignore other errors - availability check is best effort
            }
            
            if (hasConflict) break;
          }
          
          // Check if aborted, confirming, dialog closed, or component unmounted before updating
          if (abortController.signal.aborted || isConfirmingRef.current || !isMountedRef.current || !isOpenRef.current) {
            return;
          }
          
          // Store result using safe update function
          safeSetAvailability({ [attendeeEmail]: hasConflict ? 'busy' : 'free' });
        } catch (err) {
          if (err.name === 'AbortError') {
            return; // Request was aborted, just return
          }
          
          // Store error state using safe update function
          if (!abortController.signal.aborted && !isConfirmingRef.current && isMountedRef.current && isOpenRef.current) {
            safeSetAvailability({ [attendeeEmail]: 'free' }); // Default to free on error
          }
        } finally {
          // Remove AbortController from tracking array
          const controllerIndex = abortControllersRef.current.indexOf(abortController);
          if (controllerIndex > -1) {
            abortControllersRef.current.splice(controllerIndex, 1);
          }
        }
      })();
    });
    
    // Cleanup: cancel all requests when effect re-runs or component unmounts
    return () => {
      abortControllersRef.current.forEach((controller) => {
        try {
          controller.abort();
        } catch (err) {
          // Ignore abort errors
        }
      });
      abortControllersRef.current = [];
    };
  }, [attendees, date, startTime, endTime, isRecurring, recurrencePattern, recurrenceEndDate, isOpen]);

  const handleConfirm = () => {
    // Filter out empty/null attendees and extract emails
    const validAttendees = attendees
      .map(att => {
        if (!att) return null;
        if (typeof att === 'string') {
          return att.trim();
        }
        if (att.email) {
          return att.email.trim();
        }
        return null;
      })
      .filter(email => email && email !== "");
    
    // Clear any previous validation errors
    safeSetValidationError("");
    
    // Validate times
    if (!startTime || !endTime) {
      safeSetValidationError("Please select both start and end times.");
      return;
    }
    
    // Validate that end time is after start time
    const [startHour, startMin] = startTime.split(':').map(Number);
    const [endHour, endMin] = endTime.split(':').map(Number);
    const startMinutes = startHour * 60 + startMin;
    const endMinutes = endHour * 60 + endMin;
    
    if (endMinutes <= startMinutes) {
      safeSetValidationError("End time must be after start time.");
      return;
    }
    
    // Check if the selected time is in the past
    // Exception: allow booking the current hour (e.g., if it's 12:55, allow 12:00-13:00)
    const now = new Date();
    const today = now.toISOString().split('T')[0];
    const slotStartDateTime = new Date(`${date}T${startTime}:00`);
    const slotEndDateTime = new Date(`${date}T${endTime}:00`);
    
    // Check if the booking date is in the past
    if (date < today) {
      safeSetValidationError("Cannot book a time slot in the past.");
      return;
    }
    
    // Check if the booking time is in the past (with exception for current hour)
    if (date === today) {
      // If start time is in the past and not the current hour, reject
      if (slotStartDateTime < now) {
        // Check if it's the current hour - allow if end time is in the future
        const currentHour = new Date(now);
        currentHour.setMinutes(0, 0, 0);
        const nextHour = new Date(currentHour);
        nextHour.setHours(nextHour.getHours() + 1);
        
        // Only allow if start time is within current hour AND end time is in the future
        if (!(slotStartDateTime >= currentHour && slotStartDateTime < nextHour && slotEndDateTime > now)) {
          safeSetValidationError("Cannot book a time slot in the past.");
          return;
        }
      }
      
      // If end time is in the past, reject
      if (slotEndDateTime <= now) {
        safeSetValidationError("Cannot book a time slot that ends in the past.");
        return;
      }
    }
    
    // Validate recurrence end date if recurring
    if (isRecurring && !recurrenceEndDate) {
      safeSetValidationError("Please select an end date for the recurring meeting.");
      return;
    }

    // All validation passed - now set flag to prevent any new state updates
    // This prevents React error #300 by stopping all pending state updates
    isConfirmingRef.current = true;
    
    // Cancel all pending timeouts
    pendingTimeoutsRef.current.forEach((timeoutId) => {
      clearTimeout(timeoutId);
    });
    pendingTimeoutsRef.current = [];

    // All validation passed - call onConfirm
    // Use setTimeout to defer the call, allowing any pending state updates to complete
    const timeoutId = setTimeout(async () => {
      // Remove timeout ID from tracking array when it executes
      const index = pendingTimeoutsRef.current.indexOf(timeoutId);
      if (index > -1) {
        pendingTimeoutsRef.current.splice(index, 1);
      }
      
      // Check if still mounted before calling onConfirm
      if (isMountedRef.current && isOpenRef.current) {
        try {
          // Use flushSync to force React to process all pending state updates synchronously
          // This ensures that any queued state updates are processed BEFORE we call onConfirm
          // This prevents React error #300 by ensuring no updates are queued when the component unmounts
          try {
            flushSync(() => {
              // This empty function forces React to process all pending updates
            });
          } catch (error) {
            // Continue anyway - the error might be expected if component is unmounting
          }
          
          // Check one more time before calling onConfirm - we should proceed if we're confirming, mounted, and open
          // If we're NOT confirming, NOT mounted, or NOT open, abort
          // Note: isConfirmingRef should be true at this point, but check anyway in case something reset it
          if (!isConfirmingRef.current || !isMountedRef.current || !isOpenRef.current) {
            return;
          }
          
          // All checks passed - we're confirming, mounted, and open, so proceed with onConfirm
          // onConfirm is async, so await it and handle errors properly
          try {
            await onConfirm({
              attendees: validAttendees,
              startTime,
              endTime,
              subject: subject.trim() || null,
              isRecurring,
              recurrencePattern: isRecurring ? recurrencePattern : null,
              recurrenceEndDate: isRecurring ? recurrenceEndDate : null,
            });
          } catch (error) {
            // Log the error for debugging - errors in async callbacks won't reach error boundaries
            // but the parent component (MeetingRoomBookingPage.handleConfirmBooking) has its own
            // try-catch that should handle and display errors to the user
            if (onLog) {
              onLog("error in onConfirm callback", { error: error?.message || String(error), stack: error?.stack });
            } else {
              // Fallback to console if onLog is not available
              console.error("[MeetingRoomBookingDialog] Error in onConfirm callback:", error);
            }
            // Don't re-throw - the parent component's error handler will display the error to the user
            // Re-throwing here would cause an unhandled promise rejection since we're in a setTimeout callback
          }
        } catch (error) {
          // Catch any errors from flushSync or other synchronous operations
          // Log but don't crash - the component should continue to function
          if (onLog) {
            onLog("error in handleConfirm", { error: error?.message || String(error), stack: error?.stack });
          } else {
            console.error("[MeetingRoomBookingDialog] Error in handleConfirm:", error);
          }
        }
      }
    }, 0);
    
    // Track the timeout ID so it can be cancelled if needed
    pendingTimeoutsRef.current.push(timeoutId);
  };

  // Early return must be AFTER all hooks to prevent React error #310
  if (!isOpen) return null;

  return (
    <div className="dialog-overlay" onClick={onCancel}>
      <div className="dialog-container dialog-container--large" onClick={(e) => e.stopPropagation()}>
        <div className="dialog-content">
          <h2 className="dialog-title">Book {roomName}</h2>
          <p className="dialog-message">
            {new Date(date + 'T12:00:00').toLocaleDateString('en-GB', { 
              weekday: 'long', 
              year: 'numeric', 
              month: 'long', 
              day: 'numeric' 
            })}
          </p>

          <div className="dialog-section">
            <label className="dialog-label">Meeting Time</label>
            <div className="dialog-input-group" style={{ marginBottom: '0.5rem' }}>
              <input
                type="time"
                className="dialog-input"
                value={startTime}
                onChange={(e) => {
                  safeSetStartTime(e.target.value);
                }}
                style={{ flex: '1' }}
              />
              <span style={{ color: '#ccc', padding: '0 0.5rem', alignSelf: 'center' }}>to</span>
              <input
                type="time"
                className="dialog-input"
                value={endTime}
                onChange={(e) => {
                  safeSetEndTime(e.target.value);
                }}
                style={{ flex: '1' }}
              />
            </div>
          </div>

          <div className="dialog-section">
            <label className="dialog-label">Subject</label>
            <input
              type="text"
              className="dialog-input"
              placeholder="Meeting subject (optional)"
              value={subject}
              onChange={(e) => {
                safeSetSubject(e.target.value);
              }}
            />
          </div>

          <div className="dialog-section">
            <label className="dialog-label">Attendees</label>
            {attendees.map((attendee, index) => {
              // Extract email from attendee (could be string, object, or null)
              const attendeeEmail = !attendee ? null : (typeof attendee === 'string' ? attendee : attendee.email);
                        const availability = attendeeEmail ? attendeeAvailability[attendeeEmail] : null;
              const showRemoveButton = attendee !== null;
              return (
                <div key={index} style={{ marginBottom: '8px' }}>
                  <UserPicker
                    value={attendee}
                    onChange={(attendeeData) => handleAttendeeChange(index, attendeeData)}
                    placeholder="Search for a user..."
                    onLog={onLog}
                    showRemoveButton={showRemoveButton}
                    onRemove={showRemoveButton ? () => handleRemoveAttendee(index) : undefined}
                    availability={availability}
                  />
                </div>
              );
            })}
            <button
              type="button"
              className="dialog-btn-link"
              onClick={handleAddAttendee}
            >
              + Add another attendee
            </button>
          </div>

          <div className="dialog-section">
            <label className="dialog-checkbox">
              <input
                type="checkbox"
                checked={isRecurring}
                onChange={(e) => {
                  safeSetIsRecurring(e.target.checked);
                }}
              />
              <span>Make this a recurring meeting</span>
            </label>

            {isRecurring && (
              <div className="dialog-recurrence-options">
                <label className="dialog-label">Recurrence pattern</label>
                <select
                  className="dialog-select"
                  value={recurrencePattern}
                  onChange={(e) => {
                    const newPattern = e.target.value;
                    safeSetRecurrencePattern(newPattern);
                    // Update end date when pattern changes
                    if (isRecurring && date) {
                      const newEndDate = getDefaultEndDate(newPattern, date);
                      safeSetRecurrenceEndDate(newEndDate);
                    }
                  }}
                >
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                </select>

                <label className="dialog-label">End date</label>
                <input
                  type="date"
                  className="dialog-input"
                  value={recurrenceEndDate}
                  onChange={(e) => {
                    safeSetRecurrenceEndDate(e.target.value);
                  }}
                  min={date}
                />
              </div>
            )}
          </div>
          
          {validationError && (
            <div style={{ 
              color: '#f19ab2', 
              fontSize: '0.9rem', 
              marginTop: '1rem', 
              padding: '0.75rem', 
              backgroundColor: 'rgba(197, 61, 95, 0.1)', 
              borderRadius: '4px',
              border: '1px solid rgba(197, 61, 95, 0.3)'
            }}>
              {validationError}
            </div>
          )}
        </div>
        <div className="dialog-actions">
          <button 
            className="dialog-btn dialog-btn--primary" 
            onClick={handleConfirm}
            disabled={isCheckingConflicts}
          >
            {isCheckingConflicts ? (
              <>
                <span style={{ display: 'inline-block', marginRight: '8px' }}>⏳</span>
                Checking for conflicts...
              </>
            ) : (
              'Book Meeting'
            )}
          </button>
          <button 
            className="dialog-btn dialog-btn--secondary" 
            onClick={onCancel}
            disabled={isCheckingConflicts}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

