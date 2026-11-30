import { createServer } from "node:http";
import { constants } from "node:fs";
import { open, realpath } from "node:fs/promises";
import path from "node:path";
import { pipeline } from "node:stream/promises";

const root = await realpath(process.cwd());
const types = new Map([
  [".html", "text/html; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".mjs", "text/javascript; charset=utf-8"],
  [".json", "application/json"],
  [".svg", "image/svg+xml"],
  [".png", "image/png"],
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".gif", "image/gif"],
  [".webp", "image/webp"],
  [".ico", "image/x-icon"],
  [".woff", "font/woff"],
  [".woff2", "font/woff2"],
  [".wasm", "application/wasm"],
  [".txt", "text/plain; charset=utf-8"],
]);

const server = createServer(async (req, res) => {
  if (req.headers.host !== `127.0.0.1:${server.address().port}`) {
    return res.writeHead(403).end();
  }
  if (req.method !== "GET" && req.method !== "HEAD") {
    return res.writeHead(405, { Allow: "GET, HEAD" }).end();
  }

  let pathname;
  try {
    pathname = decodeURIComponent(req.url.split("?")[0]);
  } catch {
    return res.writeHead(400).end();
  }
  if (!pathname.startsWith("/") || /[\\\0]/.test(pathname)) return res.writeHead(400).end();
  // Keep project metadata and environment files private, including via symlinks.
  const hidden = (name) => name.split(path.sep).some((part) => part.startsWith("."));
  if (hidden(pathname)) return res.writeHead(403).end();

  let handle;
  try {
    const file = await realpath(path.join(root, pathname, pathname.endsWith("/") ? "index.html" : ""));
    const relative = path.relative(root, file);
    if (path.isAbsolute(relative) || hidden(relative)) return res.writeHead(403).end();
    handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const stat = await handle.stat();
    if (!stat.isFile()) return res.writeHead(404).end();
    res.writeHead(200, {
      "Content-Type": types.get(path.extname(file).toLowerCase()) ?? "application/octet-stream",
      "Content-Length": stat.size,
      "Cache-Control": "no-cache",
      "X-Content-Type-Options": "nosniff",
    });
    if (req.method === "HEAD") res.end();
    else await pipeline(handle.createReadStream(), res);
  } catch {
    if (!res.headersSent) res.writeHead(404).end();
    else res.destroy();
  } finally {
    await handle?.close().catch(() => {});
  }
});

server.listen(Number(process.env.PORT ?? 0), "127.0.0.1", () => {
  console.log(`http://127.0.0.1:${server.address().port}/`);
});
