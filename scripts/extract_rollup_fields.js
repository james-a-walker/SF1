const { execSync } = require('child_process');
const fs = require('fs');

console.log('Getting list of all objects...');
const objectsResult = execSync('sf sobject list --target-org sfadmin@spottswoode.com', { encoding: 'utf-8', maxBuffer: 50 * 1024 * 1024 });
const allObjects = objectsResult.trim().split('\n').filter(obj => obj.trim());
console.log(`Found ${allObjects.length} objects`);

const allRollupFields = [];
const objectSummary = {};
let processedCount = 0;

for (const objectName of allObjects) {
    processedCount++;
    if (processedCount % 50 === 0) {
        console.log(`Processing object ${processedCount}/${allObjects.length}: ${objectName}`);
    }
    
    try {
        const describeResult = execSync(`sf sobject describe --sobject ${objectName} --target-org sfadmin@spottswoode.com --json`, { 
            encoding: 'utf-8', 
            maxBuffer: 50 * 1024 * 1024,
            stdio: ['pipe', 'pipe', 'pipe']
        });
        
        const describeData = JSON.parse(describeResult);
        const fields = describeData.result?.fields || [];
        
        // Roll-up summary fields: calculated=true, type is currency/number/percent, and has aggregation
        // They typically reference child relationships
        const rollupFields = fields.filter(f => {
            if (!f.name.endsWith('__c')) return false;
            // Roll-up summaries are calculated but NOT formulas in the traditional sense
            // They have calculated=true but calculatedFormula is usually empty or describes the rollup
            if (f.calculated !== true) return false;
            // Check if it looks like a rollup (no formula text typically, or ROLLUP in formula)
            const formula = f.calculatedFormula || '';
            // Rollups often have no formula text shown, or it references child objects
            if (formula === '' || formula.includes('ROLLUP') || formula.includes('SUM(') || formula.includes('COUNT(') || formula.includes('MAX(') || formula.includes('MIN(')) {
                return true;
            }
            return false;
        });
        
        if (rollupFields.length > 0) {
            objectSummary[objectName] = rollupFields.length;
            for (const field of rollupFields) {
                allRollupFields.push({
                    objectName,
                    ...field
                });
            }
        }
    } catch (err) {
        // Skip objects that can't be described
    }
}

console.log(`\nTotal potential rollup fields found: ${allRollupFields.length}`);
console.log(`Objects with potential rollup fields: ${Object.keys(objectSummary).length}`);

fs.writeFileSync('output/rollup_fields.json', JSON.stringify(allRollupFields, null, 2));
fs.writeFileSync('output/rollup_summary.json', JSON.stringify(objectSummary, null, 2));

// Create CSV
const csvHeaders = ['objectName', 'name', 'label', 'type', 'calculatedFormula'];
const csvRows = [csvHeaders.join(',')];

for (const field of allRollupFields) {
    const row = [
        field.objectName,
        field.name,
        `"${(field.label || '').replace(/"/g, '""')}"`,
        field.type,
        `"${(field.calculatedFormula || '').replace(/"/g, '""').replace(/\n/g, ' ')}"`
    ];
    csvRows.push(row.join(','));
}

fs.writeFileSync('output/rollup_fields.csv', csvRows.join('\n'));
console.log('\nFiles saved to output/rollup_fields.*');

console.log('\nObjects with Potential Rollup Fields:');
const sorted = Object.entries(objectSummary).sort((a, b) => b[1] - a[1]);
for (const [obj, count] of sorted) {
    console.log(`  ${obj}: ${count}`);
}
