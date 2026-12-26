// Sets StreamSwap's version everywhere it appears in the script.
// Run: node tools/set-version.js 1.2.3
const fs = require('node:fs');
const path = require('node:path');

const SCRIPT = path.join(__dirname, '..', 'vaft', 'vaft.user.js');

// The number other copies of the script compare: 1000000 keeps it above anything upstream uses.
function conflictNumber(version) {
    const parts = /^(\d+)\.(\d{1,2})\.(\d{1,2})$/.exec(version);
    if (!parts) { throw new Error('expected MAJOR.MINOR.PATCH with minor and patch below 100, got "' + version + '"'); }
    return 1000000 + Number(parts[1]) * 10000 + Number(parts[2]) * 100 + Number(parts[3]);
}

function setVersion(source, version) {
    const number = conflictNumber(version);
    const replaceOnce = (pattern, value) => {
        if (source.split(pattern).length !== 3) { throw new Error('expected one match for ' + pattern); }
        source = source.replace(pattern, () => value);
    };
    replaceOnce(/^(\/\/ @version +.*)$/m, '// @version      ' + version);
    replaceOnce(/^( {4}const streamSwapVersion = '[^']*';)/m, "    const streamSwapVersion = '" + version + "';");
    replaceOnce(/^( {4}const ourTwitchAdSolutionsVersion = \d+;)/m, '    const ourTwitchAdSolutionsVersion = ' + number + ';');
    return source;
}

module.exports = { SCRIPT, conflictNumber, setVersion };

if (require.main === module) {
    fs.writeFileSync(SCRIPT, setVersion(fs.readFileSync(SCRIPT, 'utf8'), process.argv[2]));
    console.log('StreamSwap ' + process.argv[2]);
}
