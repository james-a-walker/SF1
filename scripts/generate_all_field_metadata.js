const fs = require('fs');
const path = require('path');

const inputFile = '/Users/jamesawalker/.claude-worktrees/SF1/sf-field-extraction/output/all_custom_fields.json';
const outputDir = '/Users/jamesawalker/.claude-worktrees/SF1/sf-field-extraction/deploy';

// Read field data
const fieldsData = JSON.parse(fs.readFileSync(inputFile, 'utf8'));

// Filter out managed package fields
const filteredFields = fieldsData.filter(f => {
    const name = f.name;
    // Exclude managed package fields
    if (name.includes('__')) {
        const prefix = name.split('__')[0];
        const managedPrefixes = [
            'AVSFQB', 'Mogli_SMS', 'CloudingoAgent', 'bofc', 'pi', 'diplopia'
        ];
        if (managedPrefixes.includes(prefix)) {
            return false;
        }
    }
    return true;
});

console.log(`Total fields: ${fieldsData.length}`);
console.log(`After filtering managed packages: ${filteredFields.length}`);

// Group by object
const fieldsByObject = {};
filteredFields.forEach(field => {
    if (!fieldsByObject[field.objectName]) {
        fieldsByObject[field.objectName] = [];
    }
    fieldsByObject[field.objectName].push(field);
});

console.log(`Objects with custom fields: ${Object.keys(fieldsByObject).length}`);

function escapeXml(str) {
    if (!str) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

function mapTypeToSalesforce(field) {
    const typeMap = {
        'boolean': 'Checkbox',
        'string': 'Text',
        'textarea': field.length > 255 ? 'LongTextArea' : 'TextArea',
        'date': 'Date',
        'datetime': 'DateTime',
        'currency': 'Currency',
        'double': 'Number',
        'int': 'Number',
        'percent': 'Percent',
        'email': 'Email',
        'url': 'Url',
        'phone': 'Phone',
        'encryptedstring': 'EncryptedText',
        'id': 'Text',
        'base64': 'Text',
        'address': 'Text',
        'location': 'Location',
        'time': 'Time'
    };
    return typeMap[field.type] || 'Text';
}

function generateFieldXml(field) {
    const sfType = mapTypeToSalesforce(field);

    let xml = `<?xml version="1.0" encoding="UTF-8"?>
<CustomField xmlns="http://soap.sforce.com/2006/04/metadata">
    <fullName>${field.name}</fullName>
    <label>${escapeXml(field.label)}</label>
    <type>${sfType}</type>`;

    // Case Sensitive (for Text fields)
    if (sfType === 'Text' && field.caseSensitive === true) {
        xml += `
    <caseSensitive>true</caseSensitive>`;
    }

    // Default Value
    if (sfType === 'Checkbox') {
        const defaultVal = field.defaultValue === true ? 'true' : 'false';
        xml += `
    <defaultValue>${defaultVal}</defaultValue>`;
    } else if (field.defaultValue !== null && field.defaultValue !== undefined && field.defaultValue !== '' && field.defaultValue !== 'null') {
        xml += `
    <defaultValue>${escapeXml(String(field.defaultValue))}</defaultValue>`;
    }

    // Description
    xml += `
    <description>Migrated from source org</description>`;

    // External ID
    if (field.externalId === true) {
        xml += `
    <externalId>true</externalId>`;
    } else {
        xml += `
    <externalId>false</externalId>`;
    }

    // Inline Help Text
    if (field.inlineHelpText) {
        xml += `
    <inlineHelpText>${escapeXml(field.inlineHelpText)}</inlineHelpText>`;
    }

    // Length (for Text, LongTextArea, EncryptedText)
    if (sfType === 'Text') {
        xml += `
    <length>${field.length || 255}</length>`;
    } else if (sfType === 'LongTextArea') {
        xml += `
    <length>${field.length || 32768}</length>
    <visibleLines>3</visibleLines>`;
    } else if (sfType === 'TextArea') {
        // Regular TextArea doesn't need length
    } else if (sfType === 'EncryptedText') {
        xml += `
    <length>${field.length || 175}</length>
    <maskChar>asterisk</maskChar>
    <maskType>all</maskType>`;
    }

    // Precision and Scale (for Number, Currency, Percent)
    if (sfType === 'Number' || sfType === 'Currency' || sfType === 'Percent') {
        const precision = field.precision || 18;
        const scale = field.scale || (sfType === 'Number' ? 0 : 2);
        xml += `
    <precision>${precision}</precision>
    <scale>${scale}</scale>`;
    }

    // Required (opposite of nillable, but not for Checkbox)
    if (sfType !== 'Checkbox') {
        if (!field.nillable) {
            xml += `
    <required>true</required>`;
        } else {
            xml += `
    <required>false</required>`;
        }
    }

    // Unique (for Text, Number, Email)
    if ((sfType === 'Text' || sfType === 'Number' || sfType === 'Email') && field.unique === true) {
        xml += `
    <unique>true</unique>`;
    } else if (sfType === 'Text' || sfType === 'Number' || sfType === 'Email') {
        xml += `
    <unique>false</unique>`;
    }

    // Location fields need special handling
    if (sfType === 'Location') {
        xml += `
    <displayLocationInDecimal>${field.displayLocationInDecimal || false}</displayLocationInDecimal>
    <scale>6</scale>`;
    }

    xml += `
</CustomField>`;

    return xml;
}

// Create directory structure and generate files
let totalGenerated = 0;
let packageMembers = [];

Object.keys(fieldsByObject).forEach(objectName => {
    const fields = fieldsByObject[objectName];
    const objectDir = path.join(outputDir, 'objects', objectName, 'fields');

    // Create directory
    fs.mkdirSync(objectDir, { recursive: true });

    fields.forEach(field => {
        try {
            const xml = generateFieldXml(field);
            const filename = `${field.name}.field-meta.xml`;
            fs.writeFileSync(path.join(objectDir, filename), xml);
            packageMembers.push(`${objectName}.${field.name}`);
            totalGenerated++;
        } catch (error) {
            console.error(`Error generating ${objectName}.${field.name}: ${error.message}`);
        }
    });
});

console.log(`\nGenerated ${totalGenerated} field metadata files`);

// Create package.xml
const packageXml = `<?xml version="1.0" encoding="UTF-8"?>
<Package xmlns="http://soap.sforce.com/2006/04/metadata">
    <types>
${packageMembers.map(m => `        <members>${m}</members>`).join('\n')}
        <name>CustomField</name>
    </types>
    <version>59.0</version>
</Package>`;

fs.writeFileSync(path.join(outputDir, 'package.xml'), packageXml);

// Create sfdx-project.json
const sfdxProject = {
    packageDirectories: [{ path: ".", default: true }],
    name: "all-fields-migration",
    namespace: "",
    sfdcLoginUrl: "https://login.salesforce.com",
    sourceApiVersion: "59.0"
};

fs.writeFileSync(path.join(outputDir, 'sfdx-project.json'), JSON.stringify(sfdxProject, null, 2));

console.log(`Package.xml created with ${packageMembers.length} field members`);
console.log(`Output directory: ${outputDir}`);

// Save list of objects for reference
fs.writeFileSync(
    path.join(outputDir, 'objects_list.txt'),
    Object.keys(fieldsByObject).join('\n')
);
