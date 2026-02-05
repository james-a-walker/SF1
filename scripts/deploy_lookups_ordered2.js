const fs = require('fs');

const group2 = JSON.parse(fs.readFileSync('output/lookup_group2.json', 'utf-8'));

// Remove Mogli references
const filtered = group2.filter(f => !f.referenceTo[0].includes('Mogli'));

// Now organize by dependency levels
// Level 1: Lookups to objects that don't have lookup dependencies themselves
// These are "leaf" custom objects like rtblCustTypes__c, Wine__c, Location__c, etc.

const leafObjects = new Set([
    'rtblCustTypes__c', 'Wine__c', 'Location__c', 'OrderSourceCode__c', 
    'NormalPriceTable__c', 'Customer_Allocation_Purchase__c'
]);

// Level 2: Lookups to Smart_Product__c (depends on Product__c lookup being deployed first)
// Level 3: Lookups to DTC_Allocation_Transaction__c, DTC_Allocation__c, Individual_Allocations__c

const level1 = [];
const level2 = [];
const level3 = [];

for (const f of filtered) {
    const target = f.referenceTo[0];
    if (leafObjects.has(target)) {
        level1.push(f);
    } else if (target === 'Smart_Product__c') {
        level2.push(f);
    } else {
        level3.push(f);
    }
}

console.log('=== DEPLOYMENT ORDER ===\n');

console.log('Level 1 (lookups to leaf objects):');
for (const f of level1) {
    console.log(`  ${f.objectName}.${f.name} -> ${f.referenceTo[0]}`);
}

console.log('\nLevel 2 (lookups to Smart_Product__c):');
for (const f of level2) {
    console.log(`  ${f.objectName}.${f.name} -> ${f.referenceTo[0]}`);
}

console.log('\nLevel 3 (lookups to other custom objects):');
for (const f of level3) {
    console.log(`  ${f.objectName}.${f.name} -> ${f.referenceTo[0]}`);
}

// Save for deployment
fs.writeFileSync('output/lookup_level1.json', JSON.stringify(level1, null, 2));
fs.writeFileSync('output/lookup_level2.json', JSON.stringify(level2, null, 2));
fs.writeFileSync('output/lookup_level3.json', JSON.stringify(level3, null, 2));

console.log(`\nTotal: Level1=${level1.length}, Level2=${level2.length}, Level3=${level3.length}`);
