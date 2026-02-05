const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const outputDir = '/Users/jamesawalker/.claude-worktrees/SF1/sf-field-extraction/output';
const targetOrg = 'sfadmin@spottswoode.com';

// Get all objects
const allObjectsJson = JSON.parse(fs.readFileSync(path.join(outputDir, 'all_objects.json'), 'utf8'));
const allObjects = allObjectsJson.result;

// Filter objects - exclude system objects, change events, shares, feeds, histories
const excludePatterns = [
    /__ChangeEvent$/,
    /__Share$/,
    /__Feed$/,
    /__History$/,
    /^AI[A-Z]/,
    /ChangeEvent$/,
    /Share$/,
    /Feed$/,
    /History$/,
    /^ContentDocument/,
    /^ContentVersion/,
    /^FeedItem/,
    /^FeedComment/,
    /^EntitySubscription/,
    /^UserRecordAccess/,
    /^RecordAction/,
    /^FlowRecord/,
    /^SetupAudit/,
    /^LoginHistory/,
    /^AuthSession/,
    /^UserLogin/
];

const includeObjects = allObjects.filter(obj => {
    // Exclude based on patterns
    for (const pattern of excludePatterns) {
        if (pattern.test(obj)) return false;
    }
    return true;
});

console.log(`Total objects: ${allObjects.length}`);
console.log(`Objects to process: ${includeObjects.length}`);

// Store all field data
let allFieldData = [];
let processedCount = 0;
let errorCount = 0;

// Process each object
for (const objectName of includeObjects) {
    try {
        process.stdout.write(`\rProcessing ${++processedCount}/${includeObjects.length}: ${objectName.padEnd(50)}`);

        const result = execSync(
            `sf sobject describe --sobject "${objectName}" --target-org ${targetOrg} --json`,
            { encoding: 'utf8', maxBuffer: 50 * 1024 * 1024, timeout: 60000 }
        );

        const describeResult = JSON.parse(result);

        if (describeResult.status === 0 && describeResult.result && describeResult.result.fields) {
            // Filter custom fields, excluding formula, lookup, picklist, roll-up summary, master-detail
            const customFields = describeResult.result.fields.filter(field => {
                if (!field.custom) return false;
                if (field.calculated) return false; // Excludes formulas and roll-up summaries
                if (field.type === 'reference') return false; // Excludes lookups and master-detail
                if (field.type === 'picklist' || field.type === 'multipicklist') return false;
                return true;
            });

            // Add object name to each field record
            customFields.forEach(field => {
                allFieldData.push({
                    objectName: objectName,
                    ...field
                });
            });
        }
    } catch (error) {
        errorCount++;
        // Continue to next object
    }
}

console.log(`\n\nProcessed: ${processedCount}, Errors: ${errorCount}`);
console.log(`Total custom fields extracted: ${allFieldData.length}`);

// Save full JSON
fs.writeFileSync(
    path.join(outputDir, 'all_custom_fields.json'),
    JSON.stringify(allFieldData, null, 2)
);

// Create CSV with all field definition details
const csvHeaders = [
    'Object Name',
    'Field API Name',
    'Label',
    'Type',
    'SOAP Type',
    'Length',
    'Byte Length',
    'Precision',
    'Scale',
    'Digits',
    'Nillable',
    'Required',
    'Unique',
    'External ID',
    'ID Lookup',
    'Case Sensitive',
    'Default Value',
    'Default Value Formula',
    'Defaulted On Create',
    'Inline Help Text',
    'Createable',
    'Updateable',
    'Filterable',
    'Sortable',
    'Groupable',
    'Aggregatable',
    'Permissionable',
    'Name Field',
    'Auto Number',
    'Encrypted',
    'HTML Formatted',
    'Mask',
    'Mask Type',
    'Search Prefilterable',
    'Deprecated And Hidden',
    'High Scale Number',
    'Display Location In Decimal',
    'Compound Field Name',
    'Extra Type Info'
];

function escapeCSV(val) {
    if (val === null || val === undefined) return '';
    const str = String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
}

const csvRows = [csvHeaders.join(',')];

allFieldData.forEach(field => {
    const row = [
        field.objectName,
        field.name,
        field.label,
        field.type,
        field.soapType,
        field.length,
        field.byteLength,
        field.precision,
        field.scale,
        field.digits,
        field.nillable,
        !field.nillable,
        field.unique,
        field.externalId,
        field.idLookup,
        field.caseSensitive,
        field.defaultValue,
        field.defaultValueFormula || '',
        field.defaultedOnCreate,
        field.inlineHelpText || '',
        field.createable,
        field.updateable,
        field.filterable,
        field.sortable,
        field.groupable,
        field.aggregatable,
        field.permissionable,
        field.nameField,
        field.autoNumber,
        field.encrypted,
        field.htmlFormatted,
        field.mask || '',
        field.maskType || '',
        field.searchPrefilterable,
        field.deprecatedAndHidden,
        field.highScaleNumber,
        field.displayLocationInDecimal,
        field.compoundFieldName || '',
        field.extraTypeInfo || ''
    ].map(escapeCSV);

    csvRows.push(row.join(','));
});

fs.writeFileSync(
    path.join(outputDir, 'all_custom_fields.csv'),
    csvRows.join('\n')
);

// Create summary by object
const objectSummary = {};
allFieldData.forEach(field => {
    if (!objectSummary[field.objectName]) {
        objectSummary[field.objectName] = { count: 0, types: {} };
    }
    objectSummary[field.objectName].count++;
    objectSummary[field.objectName].types[field.type] =
        (objectSummary[field.objectName].types[field.type] || 0) + 1;
});

fs.writeFileSync(
    path.join(outputDir, 'object_summary.json'),
    JSON.stringify(objectSummary, null, 2)
);

console.log(`\nOutput files created in: ${outputDir}`);
console.log('- all_custom_fields.json');
console.log('- all_custom_fields.csv');
console.log('- object_summary.json');
