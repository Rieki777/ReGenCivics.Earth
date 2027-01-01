/**
 * The walk's own file storage: keeps what people upload in memory, and forgets
 * it when the run ends. serve.mjs points the site's storage settings here, so
 * the site's own code stores files as it always does and the real storage
 * never hears of it. It knows the three things the site asks for one file:
 * put, get, delete.
 */
import http from "node:http";

export function fileStorage() {
  const files = new Map();
  return http.createServer((req, res) => {
    const { pathname } = new URL(req.url ?? "/", "http://storage");
    const file = files.get(pathname);
    if (req.method === "PUT") {
      const parts = [];
      req.on("data", (d) => parts.push(d));
      req.on("end", () => {
        files.set(pathname, { body: Buffer.concat(parts), type: req.headers["content-type"] ?? "application/octet-stream" });
        res.writeHead(200).end();
      });
    } else if (req.method === "DELETE") {
      files.delete(pathname);
      res.writeHead(204).end();
    } else if (req.method === "GET" && file) {
      res.writeHead(200, { "Content-Type": file.type, "Content-Length": file.body.length }).end(file.body);
    } else {
      res.writeHead(404, { "Content-Type": "application/xml" }).end("<Error><Code>NoSuchKey</Code></Error>");
    }
  });
}

/** The settings that send server/storage.ts to a storage at `address`. */
export const storageSettings = (address) => ({
  AWS_ENDPOINT_URL: address,
  AWS_REGION: "auto",
  AWS_BUCKET_NAME: "member-walk",
  AWS_ACCESS_KEY_ID: "member-walk",
  AWS_SECRET_ACCESS_KEY: "member-walk",
  STORAGE_PUBLIC_URL: `${address}/member-walk`,
});
