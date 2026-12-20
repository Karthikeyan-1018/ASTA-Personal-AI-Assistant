declare module 'react-native-sqlite-storage' {
  export interface SQLiteResultSet {
    rows: {
      length: number;
      item(index: number): unknown;
    };
    rowsAffected: number;
    insertId?: number;
  }

  export interface SQLiteDatabaseHandle {
    executeSql(sql: string, params?: unknown[]): Promise<unknown>;
    sqlBatch(statements: string[]): Promise<unknown>;
    transaction(callback: (transaction: SQLiteDatabaseHandle) => void): Promise<unknown>;
  }

  const SQLite: {
    enablePromise(enabled: boolean): void;
    openDatabase(options: { name: string; location?: string }): Promise<SQLiteDatabaseHandle>;
  };

  export default SQLite;
}
