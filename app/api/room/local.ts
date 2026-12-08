import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Next's standalone Node runtime uses SQLite. Workers resolve their native DB binding.
let connection: DatabaseSync;
function database() {
  if (connection) return connection;
  const db = new DatabaseSync(process.env.SKY_DATABASE || "sky.sqlite");
  db.exec("PRAGMA busy_timeout=5000; BEGIN IMMEDIATE");
  try {
    if (
      !db
        .prepare(
          "SELECT 1 FROM sqlite_master WHERE type='table' AND name='rooms'",
        )
        .get()
    )
      db.exec(
        readFileSync(
          join(process.cwd(), "drizzle", "0000_initial.sql"),
          "utf8",
        ),
      );
    if (
      !db
        .prepare(
          "SELECT 1 FROM pragma_table_info('rooms') WHERE name='host_id'",
        )
        .get()
    )
      db.exec(
        readFileSync(
          join(process.cwd(), "drizzle", "0001_room_access.sql"),
          "utf8",
        ),
      );
    db.exec("COMMIT");
    connection = db;
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}
export const env = {
  DB: {
    prepare(sql: string) {
      return {
        bind(...args: (string | number)[]) {
          const stmt = database().prepare(sql);
          return {
            async all() {
              return { results: stmt.all(...args) };
            },
            async run() {
              return { meta: stmt.run(...args) };
            },
          };
        },
      };
    },
  },
};
