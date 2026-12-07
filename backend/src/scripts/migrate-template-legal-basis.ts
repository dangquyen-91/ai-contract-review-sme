import { connectDB, disconnectDB } from '../config/db';
import { migrateTemplateLegalBasis } from '../migrations/templateLegalBasis.migration';

// Dry-run by default: prints which built-in templates would change. Pass --apply to write.
async function main() {
  const apply = process.argv.includes('--apply');
  try {
    await connectDB();
    const report = await migrateTemplateLegalBasis({ apply });
    process.stdout.write(JSON.stringify(report, null, 2) + '\n');
    if (!apply) process.stdout.write('\nDry run only. Re-run with --apply to write these changes.\n');
    if (report.templates.some((item) => item.outcome === 'edited_by_manager')) process.exitCode = 2;
  } finally {
    await disconnectDB();
  }
}

main().catch((error) => {
  process.stderr.write(`${error instanceof Error ? error.stack : String(error)}\n`);
  process.exit(1);
});
