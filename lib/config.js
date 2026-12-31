"use strict";

const path=require("node:path");
const {validateConfig}=require("./feeds.js");

const MODULE_NAME="MMM-MyBirthdays";

// Resolve the same config.js used by a standard MagicMirror installation.
// Do not accept a filesystem path or calendar URL from a browser notification.
function configPath(moduleDirectory, options={}) {
    const root=options.rootPath || path.resolve(moduleDirectory,"../..");
    const override=options.configFile;
    return path.resolve(root, typeof override==="string" && override.trim() ? override : "config/config.js");
}

function selectModuleConfig(mirrorConfig) {
    if (!mirrorConfig || typeof mirrorConfig!=="object" || !Array.isArray(mirrorConfig.modules))
        throw new Error("INVALID_MIRROR_CONFIG");
    const entry=mirrorConfig.modules.find(item=>item && item.module===MODULE_NAME && item.disabled!==true);
    if (!entry) return validateConfig({calendars:[]});
    const settings=entry.config===undefined ? {} : entry.config;
    if (!settings || typeof settings!=="object" || Array.isArray(settings)) throw new Error("INVALID_CONFIG");
    return validateConfig({
        calendars:settings.calendars===undefined ? [] : settings.calendars,
        icloudContacts:settings.icloudContacts,
        refreshInterval:settings.refreshInterval,
        daysAhead:settings.daysAhead
    });
}

function readMirrorConfig(moduleDirectory, options={}) {
    // Config is a trusted locally installed MagicMirror JavaScript file.
    // In a running MagicMirror process CommonJS require reuses the loaded export.
    // This also supports an ESM default export on Node versions which support require(esm).
    const filename=configPath(moduleDirectory,options);
    let config;
    try {
        const exported=require(filename);
        config=exported && Array.isArray(exported.modules) ? exported : exported?.default;
    } catch (_) {
        // Never log a thrown config error: it may contain a private URL or token.
        throw new Error("MIRROR_CONFIG_READ_FAILED");
    }
    return selectModuleConfig(config);
}
module.exports={configPath,selectModuleConfig,readMirrorConfig};
