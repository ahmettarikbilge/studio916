import { integer, sqliteTable, text, index } from "drizzle-orm/sqlite-core";
export const projects = sqliteTable("projects", {
  id: text().primaryKey(), owner: text().notNull(), status: text().notNull(),
  details: text().notNull(), feedback: text().notNull().default(""),
  created: integer().notNull(), bytes: integer().notNull()
}, t=>[index("published").on(t.status), index("student").on(t.owner)]);
export const settings = sqliteTable("settings",{ name:text().primaryKey(), value:text().notNull() });

export const submissions = sqliteTable("student_spaces", {
  number: text().primaryKey(),
  owner: text().notNull().unique(),
  digest: text().notNull(),
  name: text().notNull().default(""),
  enabled: integer().notNull().default(1),
});

export const guestbook = sqliteTable("guestbook_notes", {
  id: text().primaryKey(),
  author: text().notNull(),
  message: text().notNull(),
  created: integer().notNull(),
  likes: integer().notNull().default(0),
  parentId: text("parent_id").notNull().default(""),
}, t => [index("guestbook_created").on(t.created)]);

export const projectViews = sqliteTable("project_views", {
  id: text().primaryKey(),
  count: integer().notNull().default(0),
});
