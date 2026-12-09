import { Server } from "socket.io";
import { config } from "../config.js";
import { userIdFromCookieHeader } from "../middleware/auth.js";

let io = null;

export function attachRealtime(httpServer) {
  io = new Server(httpServer, {
    cors: config.isProd ? undefined : { origin: config.clientOrigin, credentials: true },
    serveClient: false,
  });
  // Same httpOnly cookie as the REST API: no token in JS, no token in the URL.
  io.use((socket, next) => {
    const userId = userIdFromCookieHeader(socket.handshake.headers.cookie);
    if (!userId) return next(new Error("unauthorized"));
    socket.data.userId = userId;
    return next();
  });
  io.on("connection", (socket) => socket.join(`user:${socket.data.userId}`));
  return io;
}

export function emitToUser(userId, event, payload) {
  if (io) io.to(`user:${userId}`).emit(event, payload);
}

export function closeRealtime() {
  if (io) io.close();
  io = null;
}
