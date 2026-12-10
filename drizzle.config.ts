import { defineConfig } from 'drizzle-kit';
export default defineConfig({
  schema: './server/database/schema.ts',
  out: './drizzle-out',
  dialect: 'postgresql',
  dbCredentials: { url: 'postgres://x:x@localhost:5432/x' },
});
