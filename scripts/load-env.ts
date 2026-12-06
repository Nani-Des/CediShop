// Imported first by every script so env vars exist before the DB module loads.
import { config } from "dotenv";

config({ path: [".env.local", ".env"], quiet: true });
