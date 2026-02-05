const { execSync } = require('child_process');
const fs = require('fs');

console.log('Getting list of all objects...');
const objectsResult = execSync('sf sobject list --target-org sfadmin@spottswoode.com', { encoding: 'utf-8', maxBuffer: 50 * 1024 * 1024 });
const allObjects = objectsResult.trim().split('\n').filter(obj => obj.trim());
console.log(`Found ${allObjects.length} objects`);

const allFormulaFields = [];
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
        
        // Filter for formula fields (calculated = true and custom field)
        const formulaFields = fields.filter(f => {
            if (!f.name.endsWith('__c')) return false;
            return f.calculated === true;
        });
        
        if (formulaFields.length > 0) {
            objectSummary[objectName] = formulaFields.length;
            for (const field of formulaFields) {
                allFormulaFields.push({
                    objectName,
                    ...field
                });
            }
        }
    } catch (err) {
        // Skip objects that can't be described
    }
}

console.log(`\nTotal formula fields found: ${allFormulaFields.length}`);
console.log(`Objects with formula fields: ${Object.keys(objectSummary).length}`);

fs.writeFileSync('output/formula_fields.json', JSON.stringify(allFormulaFields, null, 2));
fs.writeFileSync('output/formula_summary.json', JSON.stringify(objectSummary, null, 2));

// Create CSV
const csvHeaders = ['objectName', 'name', 'label', 'type', 'calculatedFormula'];
const csvRows = [csvHeaders.join(',')];

for (const field of allFormulaFields) {
    const row = [
        field.objectName,
        field.name,
        `"${(field.label || '').replace(/"/g, '""')}"`,
        field.type,
        `"${(field.calculatedFormula || '').replace(/"/g, '""').replace(/\n/g, ' ')}"`
    ];
    csvRows.push(row.join(','));
}

fs.writeFileSync('output/formula_fields.csv', csvRows.join('\n'));
console.log('\nFiles saved to output/formula_fields.*');

console.log('\nTop 20 Objects by Formula Field Count:');
const sorted = Object.entries(objectSummary).sort((a, b) => b[1] - a[1]).slice(0, 20);
for (const [obj, count] of sorted) {
    console.log(`  ${obj}: ${count}`);
}
