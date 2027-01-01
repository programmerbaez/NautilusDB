import { format } from 'sql-formatter';

export function sqlFormatterDialect(engine: string): 'postgresql' | 'mysql' | 'sqlite' | null {
  if (engine === 'postgresql') return 'postgresql';
  if (engine === 'mariadb') return 'mysql';
  if (engine === 'sqlite') return 'sqlite';
  return null;
}

export function supportsSqlFormatting(engine: string): boolean {
  return sqlFormatterDialect(engine) !== null;
}

export function formatSql(sql: string, engine: string, tabWidth = 2): string {
  const language = sqlFormatterDialect(engine);
  if (!language || !sql.trim()) return sql;
  try {
    return format(sql, {
      language,
      keywordCase: 'upper',
      tabWidth,
      linesBetweenQueries: 1
    });
  } catch {
    return sql;
  }
}
