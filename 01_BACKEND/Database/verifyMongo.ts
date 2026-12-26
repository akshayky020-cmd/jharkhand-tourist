import {
  closeMongo,
  initMongoIndexes,
  listMongoIndexes,
  loadBackendEnv,
  MONGO_INDEX_SPECS,
  pingMongo,
  sanitizeMongoError,
} from './mongo.ts';

async function main(): Promise<void> {
  loadBackendEnv();
  const hasUri = Boolean(String(process.env.MONGODB_URI || '').trim());

  console.log('=== MongoDB Phase 1 Verification ===');
  console.log(`Backend env loaded (01_BACKEND/.env): MONGODB_URI present = ${hasUri}`);

  if (!hasUri) {
    console.log(
      'SKIPPED connection & index verification: MONGODB_URI is empty in 01_BACKEND/.env. Set your MongoDB Atlas URI in 01_BACKEND/.env and re-run: npx tsx 01_BACKEND/Database/verifyMongo.ts'
    );
    process.exitCode = 2;
    return;
  }

  try {
    const ping = await pingMongo();
    console.log(`Connection & ping: OK (database="${ping.dbName}", latency=${ping.latencyMs}ms)`);

    const initResult = await initMongoIndexes();
    console.log(
      `Index creation: OK (${initResult.totalSpecs} index specs applied across ${initResult.collectionsEnsured} collections)`
    );

    const verified = await listMongoIndexes();
    let missingCount = 0;
    for (const spec of MONGO_INDEX_SPECS) {
      const expectedName = spec.options.name;
      const found = (verified[spec.collection] || []).some((idx) => idx.name === expectedName);
      if (!found) {
        missingCount += 1;
        console.error(`MISSING index: ${spec.collection}.${expectedName}`);
      }
    }

    if (missingCount === 0) {
      console.log(`Index verification: OK (all ${MONGO_INDEX_SPECS.length} schema indexes verified on MongoDB Atlas)`);
    } else {
      console.error(`Index verification FAILED: ${missingCount} expected indexes missing.`);
      process.exitCode = 1;
    }
  } catch (err) {
    console.error(`Verification failed: ${sanitizeMongoError(err)}`);
    process.exitCode = 1;
  } finally {
    await closeMongo().catch(() => undefined);
  }
}

main();
