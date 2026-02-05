const { execSync } = require('child_process');
const fs = require('fs');

// Read the lookup fields JSON
const lookupFields = JSON.parse(fs.readFileSync('output/lookup_fields.json', 'utf-8'));

// Filter out managed packages and ChangeEvent objects
const filteredFields = lookupFields.filter(f => {
    if (f.objectName.includes('ChangeEvent')) return false;
    if (f.objectName.includes('Mogli_SMS__')) return false;
    if (f.objectName.includes('bofc__')) return false;
    if (f.objectName.includes('pi__')) return false;
    if (f.objectName.includes('AVSFQB__')) return false;
    if (f.objectName.includes('CloudingoAgent__')) return false;
    if (f.objectName.includes('diplopia__')) return false;
    if (f.name.includes('Mogli_SMS__')) return false;
    if (f.name.includes('bofc__')) return false;
    if (f.name.includes('pi__')) return false;
    return true;
});

console.log(`Total lookup fields to deploy: ${filteredFields.length}`);

// Standard objects that always exist (no need to check dependencies)
const standardObjects = new Set([
    'Account', 'Contact', 'Opportunity', 'Campaign', 'Lead', 'Case',
    'Product2', 'OpportunityLineItem', 'Order', 'OrderItem', 'User'
]);

// Build dependency graph
// A field can be deployed if its target object exists
// Custom objects exist if they were created in basic field deployment

// Group 1: Lookups to standard objects (can always be deployed)
// Group 2: Lookups to custom objects that exist (custom objects created earlier)
// Group 3: Lookups that create circular dependencies (need special handling)

const group1 = []; // Lookups to standard objects
const group2 = []; // Lookups to custom objects

for (const field of filteredFields) {
    const targetObject = field.referenceTo[0];
    if (standardObjects.has(targetObject)) {
        group1.push(field);
    } else {
        group2.push(field);
    }
}

console.log(`\nGroup 1 (lookups to standard objects): ${group1.length}`);
for (const f of group1) {
    console.log(`  ${f.objectName}.${f.name} -> ${f.referenceTo[0]}`);
}

console.log(`\nGroup 2 (lookups to custom objects): ${group2.length}`);
for (const f of group2) {
    console.log(`  ${f.objectName}.${f.name} -> ${f.referenceTo[0]}`);
}

// Save the groups for deployment
fs.writeFileSync('output/lookup_group1.json', JSON.stringify(group1, null, 2));
fs.writeFileSync('output/lookup_group2.json', JSON.stringify(group2, null, 2));
