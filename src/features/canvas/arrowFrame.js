// A frame hides what sticks out of it. An arrow that leads out of its frame, to a box outside or in another frame,
// is therefore not part of it, like one drawn the other way round. Back inside, with both boxes there, it is again.
const live = (element) => (element && !element.isDeleted ? element : null);

function holds(frame, points) {
  return points.every(({ x, y }) => x >= frame.x && x <= frame.x + frame.width && y >= frame.y && y <= frame.y + frame.height);
}

/** The frame an arrow belongs to (an id or null), or undefined when it stays as it is. `shapes`: what its two ends hold on to. */
export function frameOfArrow(arrow, points, shapes, byId) {
  if (arrow.frameId) {
    const frame = live(byId.get(arrow.frameId));
    return frame && !holds(frame, points) ? null : undefined;
  }
  const [start, end] = shapes;
  const shared = start?.frameId && start.frameId === end?.frameId ? live(byId.get(start.frameId)) : null;
  return shared && holds(shared, points) ? shared.id : undefined;
}
