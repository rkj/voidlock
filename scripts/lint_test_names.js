import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const TESTS_DIR = path.resolve(__dirname, '../tests');

function getFilesRecursive(dir) {
  let results = [];
  if (!fs.existsSync(dir)) return results;
  const list = fs.readdirSync(dir);
  list.forEach(file => {
    const fullPath = path.join(dir, file);
    const stat = fs.statSync(fullPath);
    if (stat && stat.isDirectory()) {
      results = results.concat(getFilesRecursive(fullPath));
    } else {
      results.push(fullPath);
    }
  });
  return results;
}

const allFiles = getFilesRecursive(TESTS_DIR);
const testFiles = allFiles.filter(file => {
  const base = path.basename(file);
  return (base.startsWith('regression_') || base.startsWith('repro_')) && 
         (base.endsWith('.test.ts') || base.endsWith('.test.tsx'));
});

let violationsCount = 0;
const REGEX_CONVENTION = /^regression_voidlock-[a-z0-9]+(?:\.[0-9]+)?(?:_.+)?\.test\.tsx?$/i;

for (const file of testFiles) {
  const relativePath = path.relative(TESTS_DIR, file);
  const base = path.basename(file);
  const dir = path.dirname(relativePath);
  
  // 1. Check filename convention
  if (!REGEX_CONVENTION.test(base)) {
    console.error(`Violation (Naming): "${relativePath}" does not follow "regression_voidlock-<ticket>_<slug>.test.ts"`);
    violationsCount++;
  }
  
  // 2. Check directory convention
  let expectedDir = '';
  if (relativePath.startsWith('e2e/')) {
    // E2E tests stay in e2e folder or its subfolders
    expectedDir = 'e2e';
  } else if (relativePath.includes('renderer/')) {
    expectedDir = 'renderer/repro';
  } else if (relativePath.includes('shared/')) {
    expectedDir = 'shared/repro';
  } else if (relativePath.includes('services/')) {
    expectedDir = 'services/repro';
  } else if (relativePath.includes('engine/')) {
    expectedDir = 'engine/repro';
  }
  
  if (expectedDir) {
    if (expectedDir === 'e2e') {
      if (!dir.startsWith('e2e')) {
        console.error(`Violation (Directory): "${relativePath}" should be under "tests/e2e/"`);
        violationsCount++;
      }
    } else if (dir !== expectedDir) {
      console.error(`Violation (Directory): "${relativePath}" should be under "tests/${expectedDir}"`);
      violationsCount++;
    }
  }
}

if (violationsCount > 0) {
  console.error(`Found ${violationsCount} test naming or directory violations.`);
  process.exit(1);
} else {
  console.log('All regression and repro test names and directories conform to convention.');
  process.exit(0);
}
