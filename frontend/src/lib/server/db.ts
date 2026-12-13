// The one connection to the PostgreSQL database, shared by all server code.
// Files in src/lib/server/ never reach the browser, so DATABASE_URL (with its password) stays here.
import postgres from 'postgres';
import { DATABASE_URL } from '$app/env/private';

/**
 * Something that can run SQL: the shared connection, or a transaction inside it.
 * The functions in volunteer.ts take this as their first input, so the tests can pass a
 * transaction that is undone at the end and leaves the test data as it was.
 */
export type Db = postgres.ISql;

// Kept on globalThis, not in a module variable: in `npm run dev`, Vite loads this file again
// after an edit, and a module variable would then open a second pool without closing the first.
const shared = globalThis as typeof globalThis & { careconnectDb?: postgres.Sql };

/**
 * The shared connection pool. It is created on first use (not when the app starts) and then
 * reused by every request; postgres keeps up to 10 connections open and hands them out.
 */
export function db(): postgres.Sql {
	if (!DATABASE_URL) {
		throw new Error('DATABASE_URL is not set. Copy frontend/.env.example to frontend/.env.');
	}
	shared.careconnectDb ??= postgres(DATABASE_URL);
	return shared.careconnectDb;
}
