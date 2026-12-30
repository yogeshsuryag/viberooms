import { getDb } from "./client.js";
import { runMigrations } from "./migrations.js";

const db = getDb();
runMigrations(db);
console.log("Migrations applied successfully.");
