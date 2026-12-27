'use strict';

const fsSync = require('node:fs');
const fs = require('node:fs/promises');
const path = require('node:path');
const { Injectable, Logger } = require('@nestjs/common');
const { PrismaClient } = require('@prisma/client');
const { PrismaPg } = require('@prisma/adapter-pg');
const { ConfigService } = require('@nestjs/config');

class PrismaService extends PrismaClient {
  constructor(config) {
    const connectionString = config.get('database.url');
    if (!connectionString) throw new Error('DATABASE_URL must be configured.');
    const parsed = new URL(connectionString);
    const schema = parsed.searchParams.get('schema') || 'public';
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(schema)) throw new Error('Invalid database schema');

    const useSsl = config.get('database.ssl');
    let pgConnectionString = connectionString;
    let ssl;
    if (useSsl) {
      const rejectUnauthorized = config.get('database.sslRejectUnauthorized') !== false;
      const ca = config.get('database.sslCa');
      ssl = ca
        ? { rejectUnauthorized, ca: String(ca).replace(/\\n/g, '\n') }
        : { rejectUnauthorized };
      if (parsed.searchParams.has('sslmode')) {
        const clean = new URL(connectionString);
        clean.searchParams.delete('sslmode');
        pgConnectionString = clean.toString();
      }
    } else if (!parsed.searchParams.has('sslmode')) {
      ssl = false;
    }

    const poolConfig = {
      connectionString: pgConnectionString,
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 15000,
    };
    if (schema !== 'public') poolConfig.options = '-c search_path=' + schema;
    if (ssl !== undefined) poolConfig.ssl = ssl;

    const adapter = new PrismaPg(poolConfig, { schema });
    super({ adapter, transactionOptions: { timeout: 30000 } });
    this.schemaName = schema;
  }
  async onModuleInit() {
    await this.$connect();
    await this.migrate();
    new Logger(PrismaService.name).log('Prisma connected and migrations applied.');
  }
  async migrate(env) {
    await this.$transaction(
      async (client) => {
        const [current] = await client.$queryRaw`SELECT current_schema() AS name`;
        if (current.name !== this.schemaName) throw new Error('Unexpected PostgreSQL schema');
        await client.$executeRaw`SELECT pg_advisory_xact_lock(72419023)`;
        await client.$executeRaw`CREATE TABLE IF NOT EXISTS schema_migrations (
        version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`;
        const cwdMigrations = path.join(process.cwd(), 'database/migrations');
        const migrationDirectory = fsSync.existsSync(cwdMigrations)
          ? cwdMigrations
          : path.resolve(__dirname, '../../database/migrations');
        const migrations = (await fs.readdir(migrationDirectory))
          .filter((filename) => /^\d+_[a-z0-9_]+\.sql$/i.test(filename))
          .sort();

        for (const filename of migrations) {
          const version = filename.replace(/\.sql$/i, '');
          if (await client.schema_migrations.findUnique({ where: { version } })) continue;
          const sql = await fs.readFile(path.join(migrationDirectory, filename), 'utf8');
          // Prisma sends one statement per call. Only trusted, versioned SQL files enter this block.
          await client.$executeRawUnsafe('DO $migration$ BEGIN\n' + sql + '\nEND $migration$;');
          await client.schema_migrations.create({ data: { version } });
        }
        await require('./bootstrap-data')(client, env);
      },
      { timeout: 60000 },
    );
  }
  async onModuleDestroy() {
    await this.$disconnect();
  }
}

Injectable()(PrismaService);
Reflect.defineMetadata('design:paramtypes', [ConfigService], PrismaService);

module.exports = { PrismaService };
