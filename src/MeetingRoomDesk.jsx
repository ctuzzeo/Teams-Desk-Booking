import React from "react";
import "./MeetingRoomDesk.css";

/**
 * MeetingRoomDesk - Visual representation of the Meeting Room desk layout
 * Shows 8 chairs around a horizontal rounded rectangle table
 * Layout: 2 chairs at each end, 3 chairs on each side
 * When isBooked is true, shows attendees in a column down the middle of the table
 */
export default function MeetingRoomDesk({ attendees = [], isBooked = false }) {
  // Total 8 chairs: 2 at top end, 2 at bottom end, 3 on left side, 3 on right side
  // Chairs are always empty - attendees are shown in a column on the table when booked

  return (
    <div className={`meeting-room-desk ${isBooked ? "meeting-room-desk--booked" : ""}`}>
      <div className="meeting-room-desk__container">
        {/* Main table */}
        <div className="meeting-room-desk__table">
          <div className="meeting-room-desk__oval"></div>
          
          {/* Attendees column in the middle of the table */}
          {isBooked && attendees.length > 0 && (
            <div className="meeting-room-desk__attendees-column">
              {attendees.map((attendee, index) => (
                <div key={index} className="meeting-room-desk__attendee-name">
                  {attendee}
                </div>
              ))}
            </div>
          )}

          {/* Top row chairs (3 chairs) */}
          <div className="meeting-room-desk__row meeting-room-desk__row--top">
            {Array.from({ length: 3 }, (_, i) => (
              <div key={`top-${i}`} className="meeting-room-desk__chair meeting-room-desk__chair--row">
                <div className="meeting-room-desk__chair-empty"></div>
              </div>
            ))}
          </div>

          {/* Left side chair (1 chair in middle) */}
          <div className="meeting-room-desk__side meeting-room-desk__side--left">
            <div className="meeting-room-desk__chair meeting-room-desk__chair--side">
              <div className="meeting-room-desk__chair-empty"></div>
            </div>
          </div>

          {/* Right side chair (1 chair in middle) */}
          <div className="meeting-room-desk__side meeting-room-desk__side--right">
            <div className="meeting-room-desk__chair meeting-room-desk__chair--side">
              <div className="meeting-room-desk__chair-empty"></div>
            </div>
          </div>

          {/* Bottom row chairs (3 chairs) */}
          <div className="meeting-room-desk__row meeting-room-desk__row--bottom">
            {Array.from({ length: 3 }, (_, i) => (
              <div key={`bottom-${i}`} className="meeting-room-desk__chair meeting-room-desk__chair--row">
                <div className="meeting-room-desk__chair-empty"></div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

