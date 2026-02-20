// /api/workspaces/index.js
// Returns BOTH workspaces and desks, neatly separated.
// Optional scoping via ?ancestorId=<placeId> (building or workspace).
// Type filter: ?type=workspaces|desks|all (default: all)
// On errors, returns JSON with a helpful message instead of a blank 500 page.

const { listWorkspaces, listDesks } = require("./getLocationsFromGraph");

module.exports = async function (context, req) {
  try {
    const type = (req.query.type || "all").toLowerCase(); // all|workspaces|desks
    const ancestorId =
      req.query.ancestorId || req.query.buildingId || req.query.workspaceId || null;

    const wantWorkspaces = type === "all" || type === "workspaces";
    const wantDesks = type === "all" || type === "desks";

    const [workspaces, desks] = await Promise.all([
      wantWorkspaces ? listWorkspaces({ ancestorId }) : Promise.resolve([]),
      wantDesks ? listDesks({ ancestorId }) : Promise.resolve([])
    ]);

    context.res = {
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store"
      },
      body: {
        status: "ok",
        summary: {
          scope: ancestorId ? { ancestorId } : { tenantWide: true },
          counts: {
            workspaces: workspaces.length,
            desks: desks.length
          }
        },
        workspaces,
        desks
      }
    };
  } catch (error) {
    // Normalize error codes for easier debugging from the browser
    const code = error.code || "UNKNOWN";
    const status =
      code === "CONFIG_MISSING" ? 500 :
      code === "PAGINATION_LIMIT" ? 400 :
      error.status || 500;

    context.log.error("Error in /api/workspaces:", error.message);

    context.res = {
      status,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
      body: {
        status: "error",
        reason: code,
        message: error.message
      }
    };
  }
};