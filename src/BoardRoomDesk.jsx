import React from "react";
import "./BoardRoomDesk.css";

/**
 * BoardRoomDesk - Visual representation of the Board Room desk layout
 * Shows 12 chairs: 2 at the ends (semi-circle apex), 5 on each side of the rectangle
 * When isBooked is true, shows attendees in a column down the middle of the table
 */
export default function BoardRoomDesk({ attendees = [], isBooked = false }) {
  // Total 12 chairs: 2 at ends, 10 on sides (5 each side)
  // Chairs are always empty - attendees are shown in a column on the table when booked

  return (
    <div className={`board-room-desk ${isBooked ? "board-room-desk--booked" : ""}`}>
      <div className="board-room-desk__container">
        {/* Top semi-circle end */}
        <div className="board-room-desk__end board-room-desk__end--top">
          <div className="board-room-desk__semicircle board-room-desk__semicircle--top"></div>
          <div className="board-room-desk__chair board-room-desk__chair--end">
            <div className="board-room-desk__chair-empty"></div>
          </div>
        </div>

        {/* Main rectangular section with chairs on both sides */}
        <div className="board-room-desk__middle">
          <div className="board-room-desk__rectangle"></div>
          
          {/* Attendees column in the middle of the table */}
          {isBooked && attendees.length > 0 && (
            <div className="board-room-desk__attendees-column">
              {attendees.map((attendee, index) => (
                <div key={index} className="board-room-desk__attendee-name">
                  {attendee}
                </div>
              ))}
            </div>
          )}
          
          {/* Left side chairs (5 chairs) - always empty */}
          <div className="board-room-desk__side board-room-desk__side--left">
            {Array.from({ length: 5 }, (_, i) => (
              <div key={`left-${i}`} className="board-room-desk__chair board-room-desk__chair--side">
                <div className="board-room-desk__chair-empty"></div>
              </div>
            ))}
          </div>

          {/* Right side chairs (5 chairs) - always empty */}
          <div className="board-room-desk__side board-room-desk__side--right">
            {Array.from({ length: 5 }, (_, i) => (
              <div key={`right-${i}`} className="board-room-desk__chair board-room-desk__chair--side">
                <div className="board-room-desk__chair-empty"></div>
              </div>
            ))}
          </div>
        </div>

        {/* Bottom semi-circle end */}
        <div className="board-room-desk__end board-room-desk__end--bottom">
          <div className="board-room-desk__semicircle board-room-desk__semicircle--bottom"></div>
          <div className="board-room-desk__chair board-room-desk__chair--end">
            <div className="board-room-desk__chair-empty"></div>
          </div>
        </div>
      </div>
    </div>
  );
}

