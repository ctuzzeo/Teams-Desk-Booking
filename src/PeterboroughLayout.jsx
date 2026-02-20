import "./PeterboroughLayout.css";
import React, { useMemo } from "react";

/**
 * Peterborough - track-math layout (visual unchanged)
 * Uses live `deskState` for availability and disabling the Book button.
 */
const CW = 4;
const RH = 1;
const STEP = CW;

// Responsive bank gap - scales from 1 track at 1660px to 0 tracks at 1400px
function getBankGapTracks() {
  const width = window.innerWidth;
  if (width >= 1660) return 1;
  if (width <= 1400) return 0;
  // Linear interpolation between 1 and 0
  const v = 1 - ((width - 1400) / 260);
  return Math.max(0, Math.min(1, Math.round(v))); // grid lines must be integers
}

// Responsive mid layout bank gap - ensures gaps are always visible
function getMidBankGapColumns() {
  const width = window.innerWidth;
  if (width >= 1400) return 1; // Maximum gaps at maximum size
  if (width <= 800) return 0.5; // Minimum gaps at minimum size (never zero)
  
  // Linear interpolation: 0.5 gaps at 800px, 1 gap at 1400px
  // This ensures gaps are always visible and scale smoothly
  const v = 0.5 + (0.5 * (width - 800)) / 600;
  return Math.max(0.5, Math.min(1, v)); // Use fractional values for smoother scaling
}  // adjust gap in tracks between Abcd and DRight stack

const DESK_IDS = [
  1,2,3,4,5,6,7,8,9,10,
  11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,
  27,28,29,30,31,32,33,34,
];


function pad2(n){ return String(n).padStart(2,"0"); }

// ---- small presentational card ----
function Desk({ id, label, style, className, state, onBook, onCancel, user, isHistorical = false, greyedOut = false }) {
  const hasData = !!state;
  const booked = !!state?.booked;
  const bookingName = state?.bookingName;
  const meta = hasData
    ? booked
      ? bookingName && bookingName !== "Booked"
        ? bookingName
        : "Booked"
      : "Available"
    : "Awaiting data";
  const resolvedLabel = state?.label || label || `Desk ${pad2(id)}`;

  // Check if this is the user's own booking
  const isOwnBooking = booked && user && (
    bookingName === user.displayName || 
    bookingName === user.name ||
    bookingName === user.email?.split('@')[0]
  );

  const classes = ["desk-card"];
  if (!hasData) classes.push("desk-card--placeholder");
  if (booked) classes.push("desk-card--booked");
  if (greyedOut) classes.push("desk-card--greyed-out");
  if (className) classes.push(className);
  if (isOwnBooking) classes.push("desk-card--own-booking");

  // Determine if we need font size reduction for long names
  const metaClasses = ["desk-card__meta"];
  if (booked && bookingName && bookingName !== "Booked") {
    if (bookingName.length > 30) {
      metaClasses.push("very-long-name");
    } else if (bookingName.length > 20) {
      metaClasses.push("long-name");
    }
  }

  const renderAction = () => {
    if (!hasData) {
      return (
        <button className="desk-card__btn" disabled>
          Book
        </button>
      );
    }
    if (!booked && !isHistorical) {
      return (
        <button
          type="button"
          className="desk-card__btn"
          onClick={() => {
            onBook?.(id);
          }}
        >
          Book
        </button>
      );
    }
    if (booked && isOwnBooking && !isHistorical && onCancel) {
      return (
        <button
          type="button"
          className="desk-card__btn desk-card__btn--cancel"
          onClick={() => {
            onCancel?.(id);
          }}
        >
          Cancel
        </button>
      );
    }
    return null;
  };

  return (
    <div className={classes.join(' ')} style={style} data-id={id}>
      <div className="desk-card__title">{resolvedLabel}</div>
      <div className={metaClasses.join(' ')}>{meta}</div>
      {renderAction()}
    </div>
  );
}

// Compute all placements. Supports a special mid-width layout (801-1199px)
function buildPlacement(mode = "default") {
  const P = {};
  const topR = 1;
  const leftC = 1;

  if (mode === "mobile") {
    // For mobile mode, let CSS handle all positioning
    // Just return empty placements so CSS can take over
    return P;
  }
  
  if (mode === "mid") {
    // Mid layout: exact ASCII art implementation
    const midGap = getMidBankGapColumns(); // Use mid-layout gap function
    
    // Row 1: Desk01 Desk02 Desk03 (gap) Desk11 Desk12 (gap) Desk15 Desk16
    P[1] = { c: 1, r: 1, cw: 1, rh: 2 }; // Desk01: single width, double height
    P[2] = { c: 2, r: 1, cw: 1, rh: 1 };
    P[3] = { c: 3, r: 1, cw: 1, rh: 1 };
    
    // Bank A: 11..12 (after Desk03 with fluid gap like high-res)
    const afterDesk3End = 3 + 1; // After Desk03
    const bankAStartC = afterDesk3End + midGap; // Use midGap directly like high-res
    P[11] = { c: bankAStartC, r: 1, cw: 1, rh: 1 };
    P[12] = { c: bankAStartC + 1, r: 1, cw: 1, rh: 1 };
    
    // Bank B: 15..16 (after Bank A with fluid gap like high-res)
    const bankBStartC = bankAStartC + 2 + midGap; // Use midGap directly like high-res
    P[15] = { c: bankBStartC, r: 1, cw: 1, rh: 1 };
    P[16] = { c: bankBStartC + 1, r: 1, cw: 1, rh: 1 };
    
    // Row 2: Desk01 Desk04 Desk05 (gap) Desk13 Desk14 (gap) Desk17 Desk18
    P[4] = { c: 2, r: 2, cw: 1, rh: 1 };
    P[5] = { c: 3, r: 2, cw: 1, rh: 1 };
    P[13] = { c: bankAStartC, r: 2, cw: 1, rh: 1 };
    P[14] = { c: bankAStartC + 1, r: 2, cw: 1, rh: 1 };
    P[17] = { c: bankBStartC, r: 2, cw: 1, rh: 1 };
    P[18] = { c: bankBStartC + 1, r: 2, cw: 1, rh: 1 };
    
    // Row 3: EMPTY ROW (all gaps) - no desks placed here

    // Row 4: (gap) Desk19 Desk21 Desk23 Desk24 Desk27 Desk28
    // Consecutive positioning: Desk19 in col 2, Desk21 in col 3, Desk23 in col 4, Desk24 in col 5, Desk27 in col 6, Desk28 in col 7
    P[19] = { c: 2, r: 4, cw: 1, rh: 1 }; // Column 2
    P[21] = { c: 3, r: 4, cw: 1, rh: 1 }; // Column 3
    P[23] = { c: 4, r: 4, cw: 1, rh: 1 }; // Column 4
    P[24] = { c: 5, r: 4, cw: 1, rh: 1 }; // Column 5
    P[27] = { c: 6, r: 4, cw: 1, rh: 1 }; // Column 6
    P[28] = { c: 7, r: 4, cw: 1, rh: 1 }; // Column 7

    // Row 5: (gap) Desk20 Desk22 Desk25 Desk26 Desk29 Desk30
    // Consecutive positioning: Desk20 in col 2, Desk22 in col 3, Desk25 in col 4, Desk26 in col 5, Desk29 in col 6, Desk30 in col 7
    P[20] = { c: 2, r: 5, cw: 1, rh: 1 }; // Column 2
    P[22] = { c: 3, r: 5, cw: 1, rh: 1 }; // Column 3
    P[25] = { c: 4, r: 5, cw: 1, rh: 1 }; // Column 4
    P[26] = { c: 5, r: 5, cw: 1, rh: 1 }; // Column 5
    P[29] = { c: 6, r: 5, cw: 1, rh: 1 }; // Column 6
    P[30] = { c: 7, r: 5, cw: 1, rh: 1 }; // Column 7

    // Row 6: Desk06 Desk07 (gap) LSD (gap) Desk31 Desk32
    P[6] = { c: 1, r: 6, cw: 1, rh: 1 }; // Left side
    P[7] = { c: 2, r: 6, cw: 1, rh: 1 }; // Left side
    P["StandingDesk"] = { c: 4, r: 6, cw: 2, rh: 2 }; // LSD in columns 4-5, spans 2 columns
    P[31] = { c: 6, r: 6, cw: 1, rh: 1 }; // After gap following LSD (column 6)
    P[32] = { c: 7, r: 6, cw: 1, rh: 1 }; // Consecutive with Desk31 (column 7)

    // Row 7: Desk08 Desk09 (gap) LSD (gap) Desk33 Desk34
    P[8] = { c: 1, r: 7, cw: 1, rh: 1 }; // Left side
    P[9] = { c: 2, r: 7, cw: 1, rh: 1 }; // Left side
    P[33] = { c: 6, r: 7, cw: 1, rh: 1 }; // After gap following LSD (column 6)
    P[34] = { c: 7, r: 7, cw: 1, rh: 1 }; // Consecutive with Desk33 (column 7)

    // Row 8: Desk10 Desk10 (gap) (gap) (gap) (gap) (gap) (gap) (gap)
    P[10] = { c: 1, r: 8, cw: 2, rh: 1 }; // Desk10 double width

    return P;
  }

  // Left cluster (Desks 1..10 with special 10 spanning 2W)
  P[1]  = { c: leftC + STEP*0, r: topR+0, cw: CW,    rh: 2 };
  P[2]  = { c: leftC + STEP*1, r: topR+0, cw: CW,    rh: RH };
  P[3]  = { c: leftC + STEP*2, r: topR+0, cw: CW,    rh: RH };
  P[4]  = { c: leftC + STEP*1, r: topR+1, cw: CW,    rh: RH };
  P[5]  = { c: leftC + STEP*2, r: topR+1, cw: CW,    rh: RH };
  P[6]  = { c: leftC + STEP*1, r: topR+3, cw: CW,    rh: RH };
  P[7]  = { c: leftC + STEP*2, r: topR+3, cw: CW,    rh: RH };
  P[8]  = { c: leftC + STEP*1, r: topR+4, cw: CW,    rh: RH };
  P[9]  = { c: leftC + STEP*2, r: topR+4, cw: CW,    rh: RH };
  P[10] = { c: leftC + STEP*1, r: topR+5, cw: CW*2,  rh: RH };

  // Banks A..D
  const afterDesk3End = leftC + STEP*2 + CW;
  const bankStartC    = afterDesk3End + getBankGapTracks();
  const bankRTop      = topR;

  // Bank A: 11..14
  P[11] = { c: bankStartC + STEP*0, r: bankRTop+0, cw: CW, rh: RH };
  P[12] = { c: bankStartC + STEP*1, r: bankRTop+0, cw: CW, rh: RH };
  P[13] = { c: bankStartC + STEP*0, r: bankRTop+1, cw: CW, rh: RH };
  P[14] = { c: bankStartC + STEP*1, r: bankRTop+1, cw: CW, rh: RH };

  // Bank B: 15..18
  const bankBStartC = bankStartC + STEP*2 + getBankGapTracks();
  P[15] = { c: bankBStartC + STEP*0, r: bankRTop+0, cw: CW, rh: RH };
  P[16] = { c: bankBStartC + STEP*1, r: bankRTop+0, cw: CW, rh: RH };
  P[17] = { c: bankBStartC + STEP*0, r: bankRTop+1, cw: CW, rh: RH };
  P[18] = { c: bankBStartC + STEP*1, r: bankRTop+1, cw: CW, rh: RH };

  // Bank C: 19..22
  const bankCStartC = bankBStartC + STEP*2 + getBankGapTracks();
  P[19] = { c: bankCStartC + STEP*0, r: bankRTop+0, cw: CW, rh: RH };
  P[20] = { c: bankCStartC + STEP*1, r: bankRTop+0, cw: CW, rh: RH };
  P[21] = { c: bankCStartC + STEP*0, r: bankRTop+1, cw: CW, rh: RH };
  P[22] = { c: bankCStartC + STEP*1, r: bankRTop+1, cw: CW, rh: RH };

  // Bank D: 23..26
  const bankDStartC = bankCStartC + STEP*2 + getBankGapTracks();
  P[23] = { c: bankDStartC + STEP*0, r: bankRTop+0, cw: CW, rh: RH };
  P[24] = { c: bankDStartC + STEP*1, r: bankRTop+0, cw: CW, rh: RH };
  P[25] = { c: bankDStartC + STEP*0, r: bankRTop+1, cw: CW, rh: RH };
  P[26] = { c: bankDStartC + STEP*1, r: bankRTop+1, cw: CW, rh: RH };

  // Right rail 27..34 (two-wide stack directly beneath Bank D)
  const rightStartC = bankDStartC;
  const rightSecondCol = rightStartC + STEP;
  const rightRowStart = bankRTop + 3; // start beneath main banks with spacer row
  for (let i = 0; i < 4; i++) {
    const row = rightRowStart + i;
    const baseId = 27 + i * 2;
    P[baseId] = { c: rightStartC, r: row, cw: CW, rh: RH };
    P[baseId + 1] = { c: rightSecondCol, r: row, cw: CW, rh: RH };
  }

  // Standing desk (circular block immediately left of the right rail)
  const standingColumnStart = rightStartC - STEP * 2;
  const standingRowStart = rightRowStart;
  P["StandingDesk"] = {
    c: standingColumnStart,
    r: standingRowStart,
    cw: STEP * 2,
    rh: RH * 2,
  };

  return P;
}

export default function PeterboroughLayout({ onBook, onCancel, user, deskState = {}, isHistorical = false, showStandingDesksOnly = false }) {
  // ?? NEW: tolerate both { desk02: {...} } and { 2: {...} }
  const getState = (id) => {
    const s1 = deskState?.[`desk${pad2(id)}`];
    if (s1) return s1;
    return deskState?.[id] || null;
  };

  // Define standing desk numbers (excluding Large Standing Desk)
  const standingDeskNumbers = [6, 7, 8, 9, 10, 16, 18, 20, 23, 24, 25, 26, 33, 34];
  
  // Function to determine if a desk should be greyed out
  const shouldGreyOutDesk = (deskNumber) => {
    if (!showStandingDesksOnly) return false;
    // Don't grey out standing desks
    if (standingDeskNumbers.includes(deskNumber)) return false;
    // Don't grey out booked desks
    const deskState = getState(deskNumber);
    if (deskState && deskState.booked) return false;
    // Grey out all other desks
    return true;
  };

  const [mode, setMode] = React.useState(() => {
    if (typeof window !== 'undefined') {
      const w = Math.round(window.innerWidth);
      if (w <= 400) return 'mobile';     // Single column mobile: 1px-400px
      if (w < 800) return 'mobile-double'; // Double column mobile: 401px-799px
      if (w < 1401) return 'mid';        // Mid: 800px-1400px
      return 'default';                   // High-res: ≥1401px
    }
    return 'default';
  });

  React.useEffect(() => {
    if (typeof window === 'undefined') return;
    const updateMode = () => {
      const w = Math.round(window.innerWidth);
      if (w <= 400) setMode('mobile');     // Single column mobile: 1px-400px
      else if (w < 800) setMode('mobile-double'); // Double column mobile: 401px-799px
      else if (w < 1401) setMode('mid');   // Mid: 800px-1400px
      else setMode('default');              // High-res: ≥1401px
    };
    updateMode();
    window.addEventListener('resize', updateMode);
    return () => window.removeEventListener('resize', updateMode);
  }, []);

  // Memoize placement calculation - only recalculate when mode changes
  const P = useMemo(() => buildPlacement(mode), [mode]);
  
  // Update CSS custom property for responsive mid layout gaps
  React.useEffect(() => {
    if (mode === 'mid') {
      const gap = getMidBankGapColumns();
      document.documentElement.style.setProperty('--mid-bank-gap', gap);
    } else {
      // Clear the --mid-bank-gap property when not in mid mode
      document.documentElement.style.removeProperty('--mid-bank-gap');
    }
  }, [mode]);


  const renderDesk = (id) => {
    const pos = P[id];
    // In mobile modes, CSS handles layout entirely
    if (mode === 'mobile' || mode === 'mobile-double') {
      return (
        <Desk
          key={id}
          id={id}
          label={`Desk ${pad2(id)}`}
          state={getState(id)}
          style={undefined}
          onBook={onBook}
          onCancel={onCancel}
          user={user}
          isHistorical={isHistorical}
          greyedOut={shouldGreyOutDesk(id)}
        />
      );
    }
    
    // Default mode needs JS positioning
    if (!pos) {
      if (typeof console !== 'undefined' && console.warn) {
        console.warn('[PeterboroughLayout] Missing placement for desk', id, 'in mode', mode);
      }
      return null;
    }
    
    const style = {
      gridColumn: `${pos.c} / span ${pos.cw}`,
      gridRow: `${pos.r} / span ${pos.rh}`,
    };
    return (
      <Desk
        key={id}
        id={id}
        label={`Desk ${pad2(id)}`}
        state={getState(id)}
        style={style}
        onBook={onBook}
        onCancel={onCancel}
        user={user}
        isHistorical={isHistorical}
        greyedOut={shouldGreyOutDesk(id)}
      />
    );
  };

  // Standing desk card - memoize expensive computations
  const standingDeskData = useMemo(() => {
    const state = deskState?.standing || null;
    const hasData = !!state;
    const booked = !!state?.booked;
    // For capacity-based resources, always use bookingNames array if available
    // Don't fall back to bookingName as it might be the resource name
    const bookingNames = state?.bookingNames || [];
    const bookingName = bookingNames.length > 0 ? bookingNames[0] : (state?.bookingName || null);
    const capacity = state?.capacity || 8;
    const isFull = state?.isFull || false;
    
    // Always prefer bookingNames array for display
    // Display names as a list (one per line) for better readability
    const meta = hasData
      ? booked
        ? bookingNames.length > 0
          ? bookingNames.length > 1
            ? bookingNames.slice(0, 3).map(name => name).join('\n') + (bookingNames.length > 3 ? `\n+${bookingNames.length - 3} more` : '')
            : bookingNames[0]  // Single booking - show the person's name
          : (bookingName && bookingName !== "Peterborough Large Standing Desk" && !bookingName.includes("Desk") ? bookingName : "Booked")
        : "Available"
      : "Awaiting data";
    
    const title = state?.label || "Large Standing Desk";

    // Check if this is the user's own booking - check all booking names
    // Normalize names for comparison (case-insensitive, trimmed)
    const normalizeForComparison = (str) => str ? String(str).trim().toLowerCase() : '';
    
    // Get all possible user name variations
    const userDisplayName = normalizeForComparison(user?.displayName);
    const userName = normalizeForComparison(user?.name);
    const userEmailPrefix = normalizeForComparison(user?.email?.split('@')[0]);
    const userPrincipalName = normalizeForComparison(user?.userPrincipalName?.split('@')[0]);
    const userPreferredUsername = normalizeForComparison(user?.preferred_username?.split('@')[0]);
    
    // Collect all user name variations to check
    const userNames = [
      userDisplayName,
      userName,
      userEmailPrefix,
      userPrincipalName,
      userPreferredUsername
    ].filter(Boolean); // Remove empty strings
    
    const isOwnBooking = booked && user && bookingNames.length > 0 && bookingNames.some(name => {
      const normalizedName = normalizeForComparison(name);
      // Check exact matches
      if (userNames.some(un => un === normalizedName)) {
        return true;
      }
      // Check partial matches (e.g., "Chris Admin" matches "chris admin" or contains "chris")
      return userNames.some(un => {
        if (!un) return false;
        return normalizedName.includes(un) || un.includes(normalizedName);
      });
    });
    
    return { state, hasData, booked, bookingNames, bookingName, capacity, isFull, meta, title, isOwnBooking };
  }, [deskState?.standing, user]);

  const renderStanding = () => {
    const pos = P["StandingDesk"];
    const { state, hasData, booked, bookingNames, bookingName, isFull, meta, title, isOwnBooking } = standingDeskData;

    const classes = ['standing-circle'];
    if (!hasData) classes.push('standing-circle--placeholder');
    if (booked) classes.push('standing-circle--booked');
    if (isOwnBooking) classes.push('standing-circle--own-booking');

    // Determine if we need font size reduction for long names
    // For list format, use white-space: pre-line to preserve line breaks
    const metaClasses = ["standing-circle__meta"];
    if (booked && bookingNames.length > 1) {
      metaClasses.push("standing-circle__meta--list");
    }
    // Check the actual displayed meta string length, or if any individual name is long
    if (booked && meta && meta !== "Booked" && meta !== "Available" && meta !== "Awaiting data") {
      const metaLength = meta.length;
      const hasLongName = bookingNames.some(name => name && name.length > 20);
      if (metaLength > 30 || hasLongName) {
        metaClasses.push("very-long-name");
      } else if (metaLength > 20) {
        metaClasses.push("long-name");
      }
    }

    const renderButton = () => {
      if (!hasData) {
        return (
          <button className="standing-circle__btn" disabled>
            Book
          </button>
        );
      }
      
      // Show Cancel button if user has a booking (priority - user can cancel their own booking)
      const showCancel = booked && isOwnBooking && !isHistorical && onCancel;
      // Show Book button if user doesn't have a booking AND it's not full
      const showBook = !isOwnBooking && !isFull && onBook && !isHistorical;
      
      // Only one button should ever be visible - Cancel takes priority
      if (showCancel) {
        return (
          <button
            type="button"
            className="standing-circle__btn standing-circle__btn--cancel"
            onClick={() => onCancel({ id: 'StandingDesk', ...(state || {}) })}
          >
            Cancel
          </button>
        );
      }
      if (showBook) {
        return (
          <button
            type="button"
            className="standing-circle__btn"
            data-allow-multiple="true"
            onClick={() => onBook({ id: 'StandingDesk', ...(state || {}) })}
          >
            Book
          </button>
        );
      }
      return null;
    };

    // In mobile modes, CSS handles positioning
    if (mode === 'mobile' || mode === 'mobile-double') {
      return (
        <div className={classes.join(' ')} style={undefined} data-id="StandingDesk">
          <div className="standing-circle__title">{title}</div>
          <div className={metaClasses.join(' ')}>{meta}</div>
          {renderButton()}
        </div>
      );
    }
    
    // Default mode needs JS positioning
    const style = {
      gridColumn: `${pos.c} / span ${pos.cw}`,
      gridRow: `${pos.r} / span ${pos.rh}`,
    };

    return (
      <div className={classes.join(' ')} style={style} data-id="StandingDesk">
        <div className="standing-circle__title">{title}</div>
        <div className={metaClasses.join(' ')}>{meta}</div>
        {renderButton()}
      </div>
    );
  };

  return (
    <div className="pboro-wrap">
      {/* Render all desks */}
      {DESK_IDS.map(renderDesk)}
      {renderStanding()}
    </div>
  );
}

