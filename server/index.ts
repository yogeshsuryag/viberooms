import http from "node:http";
import { createApp } from "./app.js";
import { hub } from "./ws/hub.js";

const PORT = Number(process.env.PORT || 3000);
const app = createApp();
const server = http.createServer(app);
hub.attach(server);

server.listen(PORT, "0.0.0.0", () => {
  console.log(`viberooms server running at http://localhost:${PORT}`);
});
