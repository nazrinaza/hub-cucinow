// Custom server: Next.js + socket.io on the same port.
// socket.io uses the Redis adapter so the worker can push events (see src/server/realtime.ts).
import { createServer } from "node:http";
import next from "next";
import { Server } from "socket.io";
import { createAdapter } from "@socket.io/redis-adapter";
import Redis from "ioredis";
import { unsealData } from "iron-session";
import { SESSION_COOKIE, ROOM_STAFF } from "./src/server/constants";
import { prisma } from "./src/server/db";

const dev = process.env.NODE_ENV !== "production";
const port = Number(process.env.PORT ?? 3000);
const redisUrl = process.env.REDIS_URL ?? "redis://localhost:6379";

function readCookie(header: string | undefined, name: string): string | undefined {
  for (const part of (header ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
}

async function main() {
  const app = next({ dev, port });
  const handle = app.getRequestHandler();
  await app.prepare();

  const httpServer = createServer((req, res) => handle(req, res));
  const io = new Server(httpServer, { path: "/socket.io", serveClient: false });

  const pub = new Redis(redisUrl);
  io.adapter(createAdapter(pub, pub.duplicate()));

  // Only logged-in, active staff may connect.
  io.use(async (socket, nextFn) => {
    try {
      const sealed = readCookie(socket.request.headers.cookie, SESSION_COOKIE);
      if (!sealed) return nextFn(new Error("unauthorized"));
      const data = await unsealData<{ userId?: string }>(sealed, { password: process.env.SESSION_PASSWORD! });
      const user = data.userId
        ? await prisma.user.findUnique({ where: { id: data.userId }, select: { isActive: true } })
        : null;
      if (!user?.isActive) return nextFn(new Error("unauthorized"));
      socket.data.userId = data.userId;
      nextFn();
    } catch {
      nextFn(new Error("unauthorized"));
    }
  });

  io.on("connection", (socket) => {
    socket.join(ROOM_STAFF);
    socket.join(`user:${socket.data.userId}`);
  });

  httpServer.listen(port, () => {
    console.log(`> CuciNow CRM ready on http://localhost:${port} (${dev ? "dev" : "production"})`);
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
