// Deploys the project to the personal org, runs all local Apex tests, and fails if Apex code coverage
// is under 95% overall or for any single class. Writes the latest result to docs/test-coverage/.
// Does nothing until the project has Apex classes.

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const FLOOR = 95;
const ORG = 'SprolesDev';
const SRC = 'force-app';

function findClasses(dir) {
    let found = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            found = found.concat(findClasses(full));
        } else if (entry.name.endsWith('.cls')) {
            found.push(full);
        }
    }
    return found;
}

const classFiles = findClasses(SRC);
if (classFiles.length === 0) {
    console.log('No Apex classes yet. Skipping the coverage check.');
    process.exit(0);
}

// Test classes are not counted toward coverage.
const productionClasses = new Set(
    classFiles
        .filter((f) => !/@isTest/i.test(fs.readFileSync(f, 'utf8')))
        .map((f) => path.basename(f, '.cls'))
);

function run(command) {
    try {
        return { ok: true, out: execSync(command, { encoding: 'utf8', maxBuffer: 100 * 1024 * 1024 }) };
    } catch (e) {
        return { ok: false, out: (e.stdout || '') + (e.stderr || '') };
    }
}

console.log(`Deploying ${SRC} to ${ORG}...`);
const deploy = run(`sf project deploy start --source-dir ${SRC} --target-org ${ORG}`);
if (!deploy.ok) {
    console.error(deploy.out);
    console.error('Deploy failed. Fix it before pushing.');
    process.exit(1);
}

console.log(`Running Apex tests in ${ORG}...`);
const test = run(`sf apex run test --test-level RunLocalTests --code-coverage --result-format json --wait 30 --json --target-org ${ORG}`);
let result;
try {
    result = JSON.parse(test.out).result;
} catch (e) {
    console.error(test.out);
    console.error('Could not read the test results.');
    process.exit(1);
}

if (result.summary.failing > 0) {
    console.error(`${result.summary.failing} Apex test(s) failed. Fix them before pushing.`);
    process.exit(1);
}

const rows = (result.coverage.coverage || [])
    .filter((c) => productionClasses.has(c.name) && c.totalLines > 0)
    .map((c) => ({ name: c.name, lines: c.totalLines, covered: c.totalCovered, percent: Math.round((c.totalCovered / c.totalLines) * 1000) / 10 }));

const totalLines = rows.reduce((n, r) => n + r.lines, 0);
const totalCovered = rows.reduce((n, r) => n + r.covered, 0);
const overall = totalLines === 0 ? 0 : Math.round((totalCovered / totalLines) * 1000) / 10;
const below = rows.filter((r) => r.percent < FLOOR);

fs.mkdirSync('docs/test-coverage', { recursive: true });
const md = [
    '# Apex test coverage',
    '',
    `Latest run: ${new Date().toISOString().slice(0, 10)}`,
    `Floor: ${FLOOR}% overall and for every class`,
    `Tests run: ${result.summary.testsRan}, passing: ${result.summary.passing}, failing: ${result.summary.failing}`,
    '',
    `**Overall: ${overall}%**`,
    '',
    '| Class | Covered lines | Total lines | Coverage |',
    '|---|---|---|---|',
    ...rows.map((r) => `| ${r.name} | ${r.covered} | ${r.lines} | ${r.percent}% |`),
    ''
].join('\n');
fs.writeFileSync('docs/test-coverage/COVERAGE.md', md);

if (overall < FLOOR || below.length > 0) {
    console.error(`Apex coverage is below ${FLOOR}%. Overall: ${overall}%.`);
    below.forEach((r) => console.error(`  ${r.name}: ${r.percent}%`));
    process.exit(1);
}

console.log(`Apex coverage OK: ${overall}% overall, every class at ${FLOOR}% or higher.`);
