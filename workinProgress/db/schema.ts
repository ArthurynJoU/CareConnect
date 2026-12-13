import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

// A private Site owner can manage several CareConnect accounts in one workspace.
// Compare the revision on each write so two people cannot take the same visit.
export const workspaces = sqliteTable("workspaces", {
  owner: text("owner").primaryKey(),
  revision: integer("revision").notNull().default(0),
  records: text("records").notNull(),
});
