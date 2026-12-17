import { visibleEvents } from "./domain.js";

export function pendingInvitations(
  state,
  actor,
  now = new Date().toISOString(),
) {
  return visibleEvents(state, actor).filter(
    (e) =>
      e.type === "action" &&
      e.review === "approved" &&
      e.status !== "cancelled" &&
      e.creator !== actor &&
      e.people.includes(actor) &&
      !e.replies[actor]?.answer &&
      e.end >= now,
  );
}
