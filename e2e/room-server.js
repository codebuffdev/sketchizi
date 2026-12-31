/**
 * One pretend collaboration server in memory, shared by several browsers: the same rules as CollaborationWebSocketHandler and
 * CollaborationSceneMerger. Synthetic data only; nothing reaches a real server.
 */
export function createRooms() {
  const rooms = new Map();
  const send = (client, message) => client.ws.send(JSON.stringify(message));
  const merge = (room, elements = [], files = {}) => {
    const accepted = elements.filter((element) => {
      const known = room.elements.get(element.id);
      if (known && (known.version > element.version || (known.version === element.version && known.versionNonce <= element.versionNonce))) return false;
      room.elements.set(element.id, element);
      return true;
    });
    const newFiles = Object.fromEntries(Object.entries(files).filter(([id, file]) => room.files.get(id)?.dataURL !== file.dataURL));
    for (const [id, file] of Object.entries(newFiles)) room.files.set(id, file);
    return { elements: accepted, files: newFiles };
  };
  const others = (room, client) => [...room.clients].filter((other) => other !== client);
  const permissionOf = (room, id) => room.permissions.get(id) || "viewer";
  const presenceOf = (room, client) => ({ ...client.presence, participantId: client.id, joinedAt: client.joinedAt, permission: permissionOf(room, client.id), status: "connected" });

  function join(client, message) {
    let room = rooms.get(message.roomId);
    const isHost = Boolean(message.hostAuthorizationToken);
    if (!room && !isHost) { send(client, { type: "error", code: "HOST_AUTHORIZATION_REJECTED", phase: "join", roomId: message.roomId, message: "No such room." }); return; }
    if (room?.removed.has(message.clientId) && !isHost) { send(client, { type: "session-ended", roomId: room.id, message: "The host removed you from this session." }); return; }
    if (!room) rooms.set(message.roomId, room = { id: message.roomId, name: message.sessionName, elements: new Map(), files: new Map(), clients: new Set(), permissions: new Map(), removed: new Set(), updates: 0 });
    if (!room.clients.size) merge(room, message.snapshot.elements, message.snapshot.files);
    Object.assign(client, { id: message.clientId, room, isHost, presence: message.presence, joinedAt: Date.now() });
    room.clients.add(client);
    if (isHost) room.permissions.set(client.id, "host");
    send(client, {
      type: "joined", roomId: room.id, clientId: client.id, name: room.name, role: isHost ? "host" : "joinee", permission: permissionOf(room, client.id), requestState: "none",
      elements: [...room.elements.values()], files: Object.fromEntries(room.files), authorship: {}, participants: [...room.clients].map((each) => presenceOf(room, each)), chatHistory: [],
    });
    for (const other of others(room, client)) send(other, { type: "presence", roomId: room.id, count: room.clients.size, participants: [...room.clients].map((each) => presenceOf(room, each)) });
  }

  function receive(client, message) {
    if (message.type === "join") { join(client, message); return; }
    const { room } = client;
    if (!room) return;
    const permit = (id, permission, requestState) => {
      const target = [...room.clients].find((each) => each.id === id);
      room.permissions.set(id, permission);
      send(target, { type: "permission:result", roomId: room.id, participantId: id, permission, requestState });
      for (const each of room.clients) send(each, { type: "permission:update", roomId: room.id, clientId: id, permission, requestState, presence: presenceOf(room, target) });
    };
    if (message.type === "update") {
      if (permissionOf(room, client.id) === "viewer") { room.refused = (room.refused || 0) + 1; return; }
      room.updates += 1;
      const accepted = merge(room, message.elements, message.files);
      if (accepted.elements.length || Object.keys(accepted.files).length) for (const other of others(room, client)) send(other, { type: "update", roomId: room.id, clientId: client.id, ...accepted, authorship: {} });
    } else if (message.type === "permission:request") {
      for (const each of room.clients) if (each.isHost) send(each, { type: "permission:request", roomId: room.id, requester: presenceOf(room, client) });
    } else if (message.type === "permission:decision") permit(message.participantId, message.decision === "approve" ? "editor" : "viewer", message.decision === "approve" ? "approved" : "denied");
    else if (message.type === "permission:revoke") permit(message.participantId, "viewer", "none");
    else if (message.type === "participant:remove") {
      const target = [...room.clients].find((each) => each.id === message.participantId);
      room.removed.add(message.participantId);
      room.clients.delete(target);
      if (target) { target.room = null; send(target, { type: "session-ended", roomId: room.id, message: "The host removed you from this session." }); }
      for (const each of room.clients) send(each, { type: "presence:remove", roomId: room.id, clientId: message.participantId });
    } else if (message.type === "terminate") { for (const other of others(room, client)) send(other, { type: "session-ended", roomId: room.id, message: "The host ended the collaboration session." }); rooms.delete(room.id); }
    else if (message.type === "leave") {
      room.clients.delete(client);
      client.room = null;
      for (const each of room.clients) send(each, { type: "presence:remove", roomId: room.id, clientId: client.id });
    }
  }

  return {
    rooms,
    only: () => [...rooms.values()][0],
    async connect(context, name = "") {
      await context.addInitScript(() => { document.cookie = "XSRF-TOKEN=t; path=/"; });
      await context.route("**/api/**", (route) => {
        const path = new URL(route.request().url()).pathname;
        const json = (status, body) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
        if (path === "/api/auth/me") return name ? json(200, { authenticated: true, user: { id: name, name, email: `${name.toLowerCase()}@example.test` } }) : json(401, { authenticated: false });
        if (path === "/api/auth/csrf") return json(200, { headerName: "X-XSRF-TOKEN", parameterName: "_csrf", token: "t" });
        if (path === "/api/auth/collaboration-host-token") return json(200, { token: "synthetic-host-token", name });
        return json(200, path.startsWith("/api/workspace") ? { projects: [], diagrams: [], tasks: [], edges: [], revision: 0, account: name } : {});
      });
      await context.routeWebSocket(/\/collaboration$/, (ws) => {
        const client = { ws };
        ws.onMessage((text) => receive(client, JSON.parse(text)));
        ws.onClose(() => {
          const { room } = client;
          if (!room?.clients.delete(client)) return;
          for (const each of room.clients) send(each, { type: "presence:update", roomId: room.id, clientId: client.id, presence: { status: "disconnected" } });
        });
      });
    },
  };
}
