import type { Server as HttpServer } from "node:http";
import { Server as SocketIOServer } from "socket.io";

let socketServer: SocketIOServer | undefined;

export function initializeWebSocket(server: HttpServer): SocketIOServer {
  const io = new SocketIOServer(server, { path: "/ws" });
  socketServer = io;

  io.on("connection", (socket) => {
    socket.on("echo", (data: unknown) => {
      socket.emit("echo", data);
    });
  });

  return io;
}

export function getWebSocketServer(): SocketIOServer {
  if (!socketServer) {
    throw new Error("WebSocket server is not initialized");
  }

  return socketServer;
}
