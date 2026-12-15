import { integer, sqliteTable, text, index } from "drizzle-orm/sqlite-core";
export const projects = sqliteTable("projects", {
  id: text().primaryKey(), owner: text().notNull(), status: text().notNull(),
  details: text().notNull(), feedback: text().notNull().default(""),
  created: integer().notNull(), bytes: integer().notNull()
}, t=>[index("published").on(t.status), index("student").on(t.owner)]);
export const settings = sqliteTable("settings",{ name:text().primaryKey(), value:text().notNull() });
