const { execSync } = require('child_process');
const fs = require('fs');

// Get all objects (use the correct flag)
console.log('Getting list of all objects...');
const objectsResult = execSync('sf sobject list --target-org sfadmin@spottswoode.com', { encoding: 'utf-8', maxBuffer: 50 * 1024 * 1024 });
const allObjects = objectsResult.trim().split('\n').filter(obj => obj.trim());
console.log(`Found ${allObjects.length} objects`);

const allMasterDetailFields = [];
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
        
        // Filter for master-detail fields only
        // Master-detail fields: type = 'reference', custom field (__c), NOT nillable (required)
        const masterDetailFields = fields.filter(f => {
            if (!f.name.endsWith('__c')) return false;
            if (f.type !== 'reference') return false;
            // Master-detail fields are NOT nillable (always required)
            if (f.nillable === true) return false;
            return f.referenceTo && f.referenceTo.length > 0;
        });
        
        if (masterDetailFields.length > 0) {
            objectSummary[objectName] = masterDetailFields.length;
            for (const field of masterDetailFields) {
                allMasterDetailFields.push({
                    objectName,
                    ...field
                });
            }
        }
    } catch (err) {
        // Skip objects that can't be described
    }
}

console.log(`\nTotal master-detail fields found: ${allMasterDetailFields.length}`);
console.log(`Objects with master-detail fields: ${Object.keys(objectSummary).length}`);

// Save results
fs.writeFileSync('output/master_detail_fields.json', JSON.stringify(allMasterDetailFields, null, 2));
fs.writeFileSync('output/master_detail_summary.json', JSON.stringify(objectSummary, null, 2));

// Create CSV
const csvHeaders = ['objectName', 'name', 'label', 'type', 'referenceTo', 'relationshipName', 'nillable', 'writeRequiresMasterRead'];
const csvRows = [csvHeaders.join(',')];

for (const field of allMasterDetailFields) {
    const row = [
        field.objectName,
        field.name,
        `"${(field.label || '').replace(/"/g, '""')}"`,
        field.type,
        (field.referenceTo || []).join(';'),
        field.relationshipName || '',
        field.nillable,
        field.writeRequiresMasterRead || false
    ];
    csvRows.push(row.join(','));
}

fs.writeFileSync('output/master_detail_fields.csv', csvRows.join('\n'));
console.log('\nFiles saved:');
console.log('  - output/master_detail_fields.json');
console.log('  - output/master_detail_fields.csv');
console.log('  - output/master_detail_summary.json');

// Show summary
console.log('\nMaster-Detail Fields by Object:');
for (const [obj, count] of Object.entries(objectSummary).sort((a, b) => b[1] - a[1])) {
    console.log(`  ${obj}: ${count}`);
}
