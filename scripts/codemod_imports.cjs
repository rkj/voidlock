const fs = require('fs');
const path = require('path');

function getAllFiles(dir, extList) {
  let results = [];
  const list = fs.readdirSync(dir);
  list.forEach(file => {
    file = path.join(dir, file);
    const stat = fs.statSync(file);
    if (stat && stat.isDirectory()) {
      results = results.concat(getAllFiles(file, extList));
    } else {
      if (extList.includes(path.extname(file))) {
        results.push(file);
      }
    }
  });
  return results;
}

const srcDir = path.resolve(__dirname, '../src');
const files = getAllFiles(srcDir, ['.ts', '.tsx']);

console.log(`Found ${files.length} files in ${srcDir}`);

let totalUpdated = 0;

files.forEach(filePath => {
  let content = fs.readFileSync(filePath, 'utf8');
  const fileDir = path.dirname(filePath);
  let changed = false;

  // Pattern 1: (import|export) ... from '...'
  content = content.replace(/((?:import|export)\s+(?:type\s+)?[\s\S]*?from\s+['"])(\.\.[^'"]*)(['"])/g, (match, prefix, importPath, suffix) => {
    const absPath = path.resolve(fileDir, importPath);
    if (absPath.startsWith(srcDir)) {
      const relativeToSrc = path.relative(srcDir, absPath).replace(/\\/g, '/');
      changed = true;
      return `${prefix}@src/${relativeToSrc}${suffix}`;
    }
    return match;
  });

  // Pattern 2: import('...')
  content = content.replace(/(import\s*\(\s*['"])(\.\.[^'"]*)(['"]\s*\))/g, (match, prefix, importPath, suffix) => {
    const absPath = path.resolve(fileDir, importPath);
    if (absPath.startsWith(srcDir)) {
      const relativeToSrc = path.relative(srcDir, absPath).replace(/\\/g, '/');
      changed = true;
      return `${prefix}@src/${relativeToSrc}${suffix}`;
    }
    return match;
  });

  // Pattern 3: import '...' (side-effect import)
  content = content.replace(/(import\s+['"])(\.\.[^'"]*)(['"])/g, (match, prefix, importPath, suffix) => {
    const absPath = path.resolve(fileDir, importPath);
    if (absPath.startsWith(srcDir)) {
      const relativeToSrc = path.relative(srcDir, absPath).replace(/\\/g, '/');
      changed = true;
      return `${prefix}@src/${relativeToSrc}${suffix}`;
    }
    return match;
  });

  if (changed) {
    fs.writeFileSync(filePath, content, 'utf8');
    console.log(`Updated imports in: ${path.relative(srcDir, filePath)}`);
    totalUpdated++;
  }
});

console.log(`Finished. Updated ${totalUpdated} files.`);
