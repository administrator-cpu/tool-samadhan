import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { describe, it, expect } from 'vitest';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const migrationsDir = path.resolve(__dirname, '../../src/database/drizzle/migrations');
const metaDir = path.join(migrationsDir, 'meta');

interface JournalEntry {
  idx: number;
  version: string;
  when: number;
  tag: string;
  breakpoints: boolean;
}

describe('Drizzle migrations integrity', () => {
  const journalPath = path.join(metaDir, '_journal.json');
  const journal = JSON.parse(fs.readFileSync(journalPath, 'utf-8')) as {
    entries: JournalEntry[];
  };

  it('has strictly sequential idx values and increasing timestamps in _journal.json', () => {
    expect(journal.entries.length).toBeGreaterThan(0);
    journal.entries.forEach((entry, i) => {
      expect(entry.idx).toBe(i);
      if (i > 0) {
        expect(entry.when).toBeGreaterThan(journal.entries[i - 1].when);
      }
    });
  });

  it('has a matching .sql file and meta snapshot for every journal entry, with no orphans', () => {
    const expectedSqlFiles = new Set<string>();
    const expectedSnapshots = new Set<string>();

    for (const entry of journal.entries) {
      const sqlFile = `${entry.tag}.sql`;
      const snapshotFile = `${String(entry.idx).padStart(4, '0')}_snapshot.json`;

      expectedSqlFiles.add(sqlFile);
      expectedSnapshots.add(snapshotFile);

      expect(fs.existsSync(path.join(migrationsDir, sqlFile)), `Missing ${sqlFile}`).toBe(true);
      expect(fs.existsSync(path.join(metaDir, snapshotFile)), `Missing meta/${snapshotFile}`).toBe(true);
    }

    const actualSqlFiles = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql'));
    const actualSnapshots = fs.readdirSync(metaDir).filter((f) => f.endsWith('_snapshot.json'));

    expect(new Set(actualSqlFiles)).toEqual(expectedSqlFiles);
    expect(new Set(actualSnapshots)).toEqual(expectedSnapshots);
  });

  it('maintains a continuous prevId chain across all snapshots', () => {
    let previousId: string | null = null;

    for (const entry of journal.entries) {
      const snapshotFile = `${String(entry.idx).padStart(4, '0')}_snapshot.json`;
      const snapshot = JSON.parse(fs.readFileSync(path.join(metaDir, snapshotFile), 'utf-8')) as {
        id: string;
        prevId: string;
      };

      expect(snapshot.id).toBeTruthy();
      if (previousId !== null) {
        expect(snapshot.prevId, `${snapshotFile} prevId mismatch`).toBe(previousId);
      }
      previousId = snapshot.id;
    }
  });
});
