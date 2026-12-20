import SQLite from 'react-native-sqlite-storage';

export type SqlValue = string | number | null | Uint8Array;

export interface SqlDatabase {
  execAsync(sql: string): Promise<void>;
  transactionAsync(sql: string): Promise<void>;
  runAsync(sql: string, ...params: (SqlValue | SqlValue[])[]): Promise<void>;
  getAllAsync<T>(sql: string, ...params: (SqlValue | SqlValue[])[]): Promise<T[]>;
  getFirstAsync<T>(sql: string, ...params: (SqlValue | SqlValue[])[]): Promise<T | null>;
}

SQLite.enablePromise(true);

function rowsFromResult<T>(value: unknown): T[] {
  const result = (Array.isArray(value) ? value[0] : value) as {
    rows?: { length: number; item(index: number): T };
  } | undefined;
  if (!result?.rows) return [];
  return Array.from({ length: result.rows.length }, (_, index) => result.rows!.item(index));
}

function parameters(values: (SqlValue | SqlValue[])[]): SqlValue[] {
  return values.flatMap((value) => Array.isArray(value) ? value : [value]);
}

class NativeSqlDatabase implements SqlDatabase {
  private native: ReturnType<typeof SQLite.openDatabase>;

  constructor() {
    // Keep the same filename so Android can reuse the app's existing database.
    this.native = SQLite.openDatabase({ name: 'asta-mobile.db', location: 'default' });
  }

  async execAsync(sql: string): Promise<void> {
    // This project uses execAsync for simple schema statements and pragmas.
    const database = await this.native;
    for (const statement of sql.split(';').map((part) => part.trim()).filter(Boolean)) {
      await database.executeSql(statement, []);
    }
  }

  async transactionAsync(sql: string): Promise<void> {
    const statements = sql.split(';').map((part) => part.trim()).filter(Boolean);
    await (await this.native).sqlBatch(statements);
  }

  async runAsync(sql: string, ...params: (SqlValue | SqlValue[])[]): Promise<void> {
    await (await this.native).executeSql(sql, parameters(params));
  }

  async getAllAsync<T>(sql: string, ...params: (SqlValue | SqlValue[])[]): Promise<T[]> {
    return rowsFromResult<T>(await (await this.native).executeSql(sql, parameters(params)));
  }

  async getFirstAsync<T>(sql: string, ...params: (SqlValue | SqlValue[])[]): Promise<T | null> {
    return (await this.getAllAsync<T>(sql, ...params))[0] ?? null;
  }
}

export function openNativeDatabase(): SqlDatabase {
  return new NativeSqlDatabase();
}
