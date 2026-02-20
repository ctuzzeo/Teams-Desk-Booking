import React from "react";
import "./MeetingRoomLayout.css";
import BoardRoomDesk from "./BoardRoomDesk";
import MeetingRoomDesk from "./MeetingRoomDesk";
import SnugDesk from "./SnugDesk";

/**
 * MeetingRoomLayout - displays hourly time slots (8am-6pm) for meeting room bookings
 * Shows booked slots grouped together, with book/cancel buttons
 */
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

// Import TIME_SLOTS from BookingPage or define here - using the same structure

/**
 * Groups consecutive booked slots together
 * Returns array of { startHour, endHour, bookingName, canCancel }
 */
function groupBookedSlots(slotStates, userEmail) {
  const groups = [];
  let currentGroup = null;

  for (let i = 0; i < TIME_SLOTS.length; i++) {
    const slot = slotStates[i];
    if (slot && slot.booked) {
      if (!currentGroup) {
        // Start a new group
        currentGroup = {
          startIndex: i,
          endIndex: i,
          bookingName: slot.bookingName,
          canCancel: slot.canCancel,
          canDecline: slot.canDecline,
          isOrganizer: slot.isOrganizer,
          isAttendee: slot.isAttendee,
          isRecurringSeries: slot.isRecurringSeries,
          seriesMasterId: slot.seriesMasterId,
          occurrenceId: slot.occurrenceId,
          eventId: slot.eventId,
        };
      } else if (
        currentGroup.bookingName === slot.bookingName &&
        currentGroup.canCancel === slot.canCancel &&
        currentGroup.canDecline === slot.canDecline &&
        currentGroup.isOrganizer === slot.isOrganizer &&
        currentGroup.isAttendee === slot.isAttendee &&
        currentGroup.eventId === slot.eventId &&
        i === currentGroup.endIndex + 1
      ) {
        // Extend the current group
        currentGroup.endIndex = i;
      } else {
        // Save current group and start a new one
        groups.push(currentGroup);
        currentGroup = {
          startIndex: i,
          endIndex: i,
          bookingName: slot.bookingName,
          canCancel: slot.canCancel,
          canDecline: slot.canDecline,
          isOrganizer: slot.isOrganizer,
          isAttendee: slot.isAttendee,
          isRecurringSeries: slot.isRecurringSeries,
          seriesMasterId: slot.seriesMasterId,
          occurrenceId: slot.occurrenceId,
          eventId: slot.eventId,
        };
      }
    } else {
      // Slot is free, close any current group
      if (currentGroup) {
        groups.push(currentGroup);
        currentGroup = null;
      }
    }
  }

  // Don't forget the last group
  if (currentGroup) {
    groups.push(currentGroup);
  }

  return groups.map((group) => ({
    startHour: TIME_SLOTS[group.startIndex].hour,
    endHour: TIME_SLOTS[group.endIndex].hour + 1, // End hour is exclusive
    startLabel: TIME_SLOTS[group.startIndex].label,
    endLabel: TIME_SLOTS[group.endIndex + 1]?.label || "6:00 PM",
    bookingName: group.bookingName,
    canCancel: group.canCancel,
    canDecline: group.canDecline,
    isOrganizer: group.isOrganizer,
    isAttendee: group.isAttendee,
    isRecurringSeries: group.isRecurringSeries,
    seriesMasterId: group.seriesMasterId,
    occurrenceId: group.occurrenceId,
    slotIndices: Array.from(
      { length: group.endIndex - group.startIndex + 1 },
      (_, i) => group.startIndex + i
    ),
  }));
}

/**
 * Determines which slots are part of booked groups
 */
function getBookedSlotIndices(groups) {
  const indices = new Set();
  groups.forEach((group) => {
    group.slotIndices.forEach((idx) => indices.add(idx));
  });
  return indices;
}

export default function MeetingRoomLayout({
  roomName,
  roomEmail,
  slotStates = [],
  onBook,
  onCancel,
  user,
  isHistorical = false,
  date,
}) {
  const [selectedSlotIndex, setSelectedSlotIndex] = React.useState(null);
  const bookedGroups = groupBookedSlots(slotStates, user?.email);
  const bookedIndices = getBookedSlotIndices(bookedGroups);

  const handleBook = (slotIndex) => {
    const slot = TIME_SLOTS[slotIndex];
    
    // Check if this time slot is in the past
    // Exception: allow booking the current hour (e.g., if it's 12:55, allow 12:00-13:00)
    if (date) {
      const now = new Date();
      const today = now.toISOString().split('T')[0];
      const slotStartDateTime = new Date(`${date}T${slot.start}:00`);
      const slotEndDateTime = new Date(`${date}T${slot.end}:00`);
      
      // Allow if: date is in the future, OR (date is today AND slot end time is in the future)
      if (date < today || (date === today && slotEndDateTime <= now)) {
        return; // Don't allow booking past slots
      }
    }
    
    onBook({
      email: roomEmail,
      startTime: slot.start,
      endTime: slot.end,
      slotIndex,
    });
  };
  
  const isSlotInPast = (slotIndex) => {
    if (!date) return false;
    const slot = TIME_SLOTS[slotIndex];
    const now = new Date();
    const today = now.toISOString().split('T')[0];
    const slotStartDateTime = new Date(`${date}T${slot.start}:00`);
    const slotEndDateTime = new Date(`${date}T${slot.end}:00`);
    // Allow booking the current hour - check if slot end time is in the future
    return date < today || (date === today && slotEndDateTime <= now);
  };

  const handleCancel = (group) => {
    // Cancel the entire group (all consecutive slots)
    onCancel({
      email: roomEmail,
      slotIndices: group.slotIndices,
      bookingName: group.bookingName,
      isOrganizer: group.isOrganizer,
      isAttendee: group.isAttendee,
      isRecurringSeries: group.isRecurringSeries,
      seriesMasterId: group.seriesMasterId,
      occurrenceId: group.occurrenceId,
    });
  };
  
  const handleDecline = (group) => {
    // Decline the meeting (remove user as attendee)
    onCancel({
      email: roomEmail,
      slotIndices: group.slotIndices,
      bookingName: group.bookingName,
      isOrganizer: false,
      isAttendee: true,
      action: 'decline', // Indicate this is a decline, not a cancel
      isRecurringSeries: group.isRecurringSeries,
      seriesMasterId: group.seriesMasterId,
      occurrenceId: group.occurrenceId,
    });
  };

  // Get attendees for display - if a slot is selected, show that slot's attendees
  // Otherwise, show empty (blue state)
  // For external users (not @akixi.com), show "External User" to non-organizers/non-attendees
  const getAttendeesForDisplay = () => {
    if (roomName !== "Board Room" && roomName !== "Meeting Room" && roomName !== "The Snug") return [];
    
    // If a slot is selected and it's booked, show that slot's attendees
    if (selectedSlotIndex !== null) {
      const slot = slotStates[selectedSlotIndex];
      if (slot && slot.booked && slot.attendees && Array.isArray(slot.attendees)) {
        const isOrganizer = slot.isOrganizer;
        const isAttendee = slot.isAttendee;
        const canSeeDetails = isOrganizer || isAttendee; // Organizer and attendees can see all details
        
        return slot.attendees
          .filter(Boolean)
          .map(attendee => {
            // Handle both string (legacy) and object formats
            if (typeof attendee === 'string') {
              return attendee;
            }
            
            // Check if attendee is external (not @akixi.com)
            const isExternal = attendee.email && !attendee.email.endsWith('@akixi.com');
            
            // If user is organizer/attendee, show actual name
            // If user is not organizer/attendee and attendee is external, show "External User"
            if (canSeeDetails || !isExternal) {
              return attendee.name || attendee.email || 'Unknown';
            } else {
              return 'External User';
            }
          });
      }
    }
    
    // Otherwise return empty array (will show blue/free state)
    return [];
  };

  const attendees = getAttendeesForDisplay();
  const showDesk = roomName === "Board Room" || roomName === "Meeting Room" || roomName === "The Snug";
  const isSlotSelected = selectedSlotIndex !== null && slotStates[selectedSlotIndex]?.booked;

  return (
    <div className="meeting-room-layout">
      <div className="meeting-room-header">
        <h2 className="meeting-room-title">{roomName}</h2>
      </div>

      <div className="meeting-room-content">
        {showDesk && (
          <div className="meeting-room-desk-container">
            {roomName === "Board Room" ? (
              <BoardRoomDesk attendees={attendees} isBooked={isSlotSelected} />
            ) : roomName === "Meeting Room" ? (
              <MeetingRoomDesk attendees={attendees} isBooked={isSlotSelected} />
            ) : (
              <SnugDesk attendees={attendees} isBooked={isSlotSelected} />
            )}
          </div>
        )}
        <div className="time-slots-container">
        {TIME_SLOTS.map((slot, index) => {
          const isBooked = bookedIndices.has(index);
          const slotState = slotStates[index];
          const group = bookedGroups.find((g) => g.slotIndices.includes(index));
          const isFirstInGroup = group && group.slotIndices[0] === index;
          const isLastInGroup = group && group.slotIndices[group.slotIndices.length - 1] === index;
          const isMiddleInGroup = group && !isFirstInGroup && !isLastInGroup;

          // Determine if this slot should show content (only first in group or free slots)
          const showContent = isFirstInGroup || !isBooked;

          // Check if this slot is in the past
          const slotIsInPast = isSlotInPast(index);
          
          return (
            <div
              key={index}
              className={`time-slot ${isBooked ? "time-slot--booked" : "time-slot--free"} ${
                isFirstInGroup ? "time-slot--group-start" : ""
              } ${isLastInGroup ? "time-slot--group-end" : ""} ${
                isMiddleInGroup ? "time-slot--group-middle" : ""
              } ${slotIsInPast ? "time-slot--past" : ""}`}
              onClick={isBooked ? () => setSelectedSlotIndex(index) : undefined}
              style={isBooked ? { cursor: 'pointer' } : undefined}
            >
              <div className="time-slot__time">{slot.label}</div>
              <div className="time-slot__content">
                {showContent && (
                  <>
                    {isBooked ? (
                      <div className="time-slot__booked">
                        <div className="time-slot__booking-info">
                          <div className="time-slot__booking-name">
                            {group.bookingName || "Booked"}
                          </div>
                          {group && group.slotIndices.length > 1 && (
                            <div className="time-slot__booking-range">
                              {group.startLabel} - {group.endLabel}
                            </div>
                          )}
                        </div>
                        {group.canCancel && !isHistorical && !isSlotInPast(group.slotIndices[0]) && (
                          <button
                            className="time-slot__cancel-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleCancel(group);
                            }}
                            title="Cancel booking for all attendees"
                          >
                            Cancel
                          </button>
                        )}
                        {group.canDecline && !isHistorical && !isSlotInPast(group.slotIndices[0]) && (
                          <button
                            className="time-slot__cancel-btn time-slot__decline-btn"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDecline(group);
                            }}
                            title="Decline this meeting invitation"
                          >
                            Decline
                          </button>
                        )}
                      </div>
                    ) : (
                      // Only show Book button if slot is not in the past
                      !isHistorical && !isSlotInPast(index) && (
                        <button
                          className="time-slot__book-btn"
                          onClick={() => {
                            setSelectedSlotIndex(null);
                            handleBook(index);
                          }}
                          title={`Book ${slot.label}`}
                        >
                          Book
                        </button>
                      )
                    )}
                  </>
                )}
              </div>
            </div>
          );
        })}
        </div>
      </div>
    </div>
  );
}

