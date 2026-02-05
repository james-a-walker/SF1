const { execSync } = require('child_process');
const fs = require('fs');

// Get all objects
console.log('Getting list of all objects...');
const objectsResult = execSync('sf sobject list --target-org sfadmin@spottswoode.com', { encoding: 'utf-8', maxBuffer: 50 * 1024 * 1024 });
const allObjects = objectsResult.trim().split('\n').filter(obj => obj.trim());
console.log(`Found ${allObjects.length} objects`);

const allLookupFields = [];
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
        
        // Filter for lookup fields only (type = 'reference', custom field, nillable = true)
        // Lookup fields are nillable (not required), unlike master-detail
        const lookupFields = fields.filter(f => {
            if (!f.name.endsWith('__c')) return false;
            if (f.type !== 'reference') return false;
            // Lookup fields ARE nillable (optional), master-detail are NOT
            if (f.nillable !== true) return false;
            return f.referenceTo && f.referenceTo.length > 0;
        });
        
        if (lookupFields.length > 0) {
            objectSummary[objectName] = lookupFields.length;
            for (const field of lookupFields) {
                allLookupFields.push({
                    objectName,
                    ...field
                });
            }
        }
    } catch (err) {
        // Skip objects that can't be described
    }
}

console.log(`\nTotal lookup fields found: ${allLookupFields.length}`);
console.log(`Objects with lookup fields: ${Object.keys(objectSummary).length}`);

// Save results
fs.writeFileSync('output/lookup_fields.json', JSON.stringify(allLookupFields, null, 2));
fs.writeFileSync('output/lookup_summary.json', JSON.stringify(objectSummary, null, 2));

// Create CSV
const csvHeaders = ['objectName', 'name', 'label', 'type', 'referenceTo', 'relationshipName', 'nillable', 'inlineHelpText'];
const csvRows = [csvHeaders.join(',')];

for (const field of allLookupFields) {
    const row = [
        field.objectName,
        field.name,
        `"${(field.label || '').replace(/"/g, '""')}"`,
        field.type,
        (field.referenceTo || []).join(';'),
        field.relationshipName || '',
        field.nillable,
        `"${(field.inlineHelpText || '').replace(/"/g, '""')}"`
    ];
    csvRows.push(row.join(','));
}

fs.writeFileSync('output/lookup_fields.csv', csvRows.join('\n'));
console.log('\nFiles saved:');
console.log('  - output/lookup_fields.json');
console.log('  - output/lookup_fields.csv');
console.log('  - output/lookup_summary.json');

// Show top objects by lookup field count
console.log('\nTop 20 Objects by Lookup Field Count:');
const sorted = Object.entries(objectSummary).sort((a, b) => b[1] - a[1]).slice(0, 20);
for (const [obj, count] of sorted) {
    console.log(`  ${obj}: ${count}`);
}
