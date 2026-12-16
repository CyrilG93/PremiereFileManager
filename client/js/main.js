// Main JavaScript for File Manager Extension

const csInterface = new CSInterface();
let currentFiles = [];
let currentMode = 'export'; // Track current mode: 'export' or 'import'

const GITHUB_REPO = 'CyrilG93/PremiereFileManager';
const PRODUCT_PAGE_URL = 'https://www.cyrilplugin.com/file-manager';
let CURRENT_VERSION = '1.6.0';
const FM_THEME_COLOR_CHANGED_EVENT = 'com.adobe.csxs.events.ThemeColorChanged';

function fm_clampThemeChannel(value) {
    // Keep CEP RGB channels inside the valid CSS color range.
    const numericValue = Number(value);
    if (!Number.isFinite(numericValue)) {
        return null;
    }

    return Math.max(0, Math.min(255, Math.round(numericValue)));
}

function fm_readThemeRgbTriplet(value) {
    // Read direct CEP RGB payloads shaped as { red, green, blue }.
    if (!value || typeof value !== 'object') {
        return null;
    }

    const red = fm_clampThemeChannel(value.red);
    const green = fm_clampThemeChannel(value.green);
    const blue = fm_clampThemeChannel(value.blue);
    if (red === null || green === null || blue === null) {
        return null;
    }

    return { red, green, blue };
}

function fm_readThemeColor(value) {
    // Support both CEP RGBColor and UIColor.color shapes from appSkinInfo.
    return fm_readThemeRgbTriplet(value) || (value && fm_readThemeRgbTriplet(value.color));
}

function fm_mixThemeColor(left, right, rightWeight) {
    // Blend two RGB colors so derived surfaces stay near Premiere's host color.
    const clampedWeight = Math.max(0, Math.min(1, rightWeight));
    const leftWeight = 1 - clampedWeight;
    return {
        red: Math.round(left.red * leftWeight + right.red * clampedWeight),
        green: Math.round(left.green * leftWeight + right.green * clampedWeight),
        blue: Math.round(left.blue * leftWeight + right.blue * clampedWeight)
    };
}

function fm_offsetThemeColor(color, delta) {
    // Nudge a neutral color brighter or darker without leaving RGB bounds.
    return {
        red: Math.max(0, Math.min(255, Math.round(color.red + delta))),
        green: Math.max(0, Math.min(255, Math.round(color.green + delta))),
        blue: Math.max(0, Math.min(255, Math.round(color.blue + delta)))
    };
}

function fm_themeLuminance(color) {
    // Estimate perceived brightness to separate Light, Dark, and Darkest Premiere skins.
    return (0.2126 * color.red + 0.7152 * color.green + 0.0722 * color.blue) / 255;
}

function fm_normalizePanelBackground(color) {
    // Keep the main panel close to Premiere's host background, including Darkest mode.
    const luminance = fm_themeLuminance(color);
    if (luminance <= 0.16) {
        return fm_mixThemeColor(color, { red: 24, green: 24, blue: 24 }, luminance <= 0.04 ? 0.65 : 0.12);
    }
    if (luminance <= 0.32) {
        return fm_mixThemeColor(color, { red: 58, green: 58, blue: 58 }, 0.42);
    }
    if (luminance >= 0.7) {
        return fm_mixThemeColor(color, { red: 246, green: 246, blue: 246 }, 0.72);
    }
    if (luminance >= 0.55) {
        return fm_mixThemeColor(color, { red: 242, green: 242, blue: 242 }, 0.5);
    }

    return color;
}

function fm_setThemeColorVariable(name, color) {
    // Publish each token as a normal CSS color and as an RGB triplet for rgba().
    document.documentElement.style.setProperty(name, `rgb(${color.red}, ${color.green}, ${color.blue})`);
    document.documentElement.style.setProperty(`${name}-rgb`, `${color.red}, ${color.green}, ${color.blue}`);
}

function fm_readHostSkinInfo() {
    // Read the current CEP host theme; return null during local browser testing.
    try {
        if (!window.__adobe_cep__ || typeof window.__adobe_cep__.getHostEnvironment !== 'function') {
            return null;
        }

        const hostEnvironment = JSON.parse(window.__adobe_cep__.getHostEnvironment());
        return hostEnvironment && hostEnvironment.appSkinInfo ? hostEnvironment.appSkinInfo : null;
    } catch (e) {
        console.warn('[Theme] Unable to read Premiere theme:', e);
        return null;
    }
}

function fm_applyPremierePanelTheme() {
    // Convert Premiere appSkinInfo into stable panel tokens used by the CSS.
    const skinInfo = fm_readHostSkinInfo();
    if (!skinInfo) {
        return;
    }

    const panelBackground = fm_readThemeColor(skinInfo.panelBackgroundColorSRGB) ||
        fm_readThemeColor(skinInfo.panelBackgroundColor) ||
        { red: 48, green: 48, blue: 48 };
    const highlightColor = fm_readThemeColor(skinInfo.systemHighlightColor) || { red: 70, green: 137, blue: 255 };
    const hostLuminance = fm_themeLuminance(panelBackground);
    const base = fm_normalizePanelBackground(panelBackground);
    const isLightTheme = hostLuminance >= 0.55;
    const isDarkestTheme = hostLuminance <= 0.18;
    const textPrimary = isLightTheme ? { red: 36, green: 36, blue: 36 } : { red: 236, green: 236, blue: 236 };
    const textSecondary = fm_mixThemeColor(textPrimary, base, isLightTheme ? 0.48 : 0.38);
    const textTertiary = fm_mixThemeColor(textPrimary, base, isLightTheme ? 0.68 : 0.56);
    const accentSeed = fm_mixThemeColor(highlightColor, { red: 0, green: 100, blue: 203 }, 0.72);
    const accent = isLightTheme ? fm_offsetThemeColor(accentSeed, -8) : fm_offsetThemeColor(accentSeed, 10);

    document.documentElement.dataset.themeVariant = isLightTheme ? 'light' : isDarkestTheme ? 'darkest' : 'dark';
    fm_setThemeColorVariable('--bg-primary', base);
    fm_setThemeColorVariable('--bg-secondary', fm_offsetThemeColor(base, isLightTheme ? -7 : isDarkestTheme ? 8 : 6));
    fm_setThemeColorVariable('--bg-tertiary', fm_offsetThemeColor(base, isLightTheme ? -13 : isDarkestTheme ? 14 : 12));
    fm_setThemeColorVariable('--bg-hover', fm_offsetThemeColor(base, isLightTheme ? -19 : 20));
    fm_setThemeColorVariable('--text-primary', textPrimary);
    fm_setThemeColorVariable('--text-secondary', textSecondary);
    fm_setThemeColorVariable('--text-tertiary', textTertiary);
    fm_setThemeColorVariable('--accent-primary', accent);
    fm_setThemeColorVariable('--accent-hover', fm_offsetThemeColor(accent, isLightTheme ? -10 : 18));
    fm_setThemeColorVariable('--accent-active', fm_offsetThemeColor(accent, isLightTheme ? -22 : -18));
    fm_setThemeColorVariable('--border', fm_offsetThemeColor(base, isLightTheme ? -28 : 16));
    document.documentElement.style.setProperty('--shadow', isLightTheme ? 'rgba(0, 0, 0, 0.12)' : 'rgba(0, 0, 0, 0.3)');

    const baseFontFamily = String(skinInfo.baseFontFamily || '').trim();
    if (baseFontFamily) {
        document.documentElement.style.setProperty('--ui-font-family', `"${baseFontFamily}", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`);
    }
}

function fm_bindPremiereThemeListener() {
    // Subscribe once so the panel follows Premiere light/dark changes without a reload.
    if (!window.__adobe_cep__ || typeof window.__adobe_cep__.addEventListener !== 'function') {
        return;
    }

    window.__adobe_cep__.addEventListener(FM_THEME_COLOR_CHANGED_EVENT, fm_applyPremierePanelTheme);
}

// SpellBook identifies this CEP panel with the extension id from manifest.xml
const FM_SPELLBOOK_PLUGIN_NAME = 'File Manager';
const FM_SPELLBOOK_PLUGIN_ID = 'com.filemanager.premiere.panel';

// Deep-merge helper to build locale packs from a shared base dictionary
function fm_mergeTranslations(base, overrides) {
    const result = Array.isArray(base) ? base.slice() : { ...base };
    if (!overrides || typeof overrides !== 'object') {
        return result;
    }

    Object.keys(overrides).forEach((key) => {
        const overrideValue = overrides[key];
        if (overrideValue && typeof overrideValue === 'object' && !Array.isArray(overrideValue)) {
            const baseValue = base && typeof base[key] === 'object' ? base[key] : {};
            result[key] = fm_mergeTranslations(baseValue, overrideValue);
        } else {
            result[key] = overrideValue;
        }
    });

    return result;
}

// Embedded translations (no async loading to avoid initialization issues)
const baseTranslations = {
    release: { title: "Release notes", close: "Close" },
    settings: {
        title: "Settings",
        language: "Language",
        hostLogLevel: "Host log level",
        rootFolder: "Project Root Folder",
        rootFolderPlaceholder: "Auto-detect",
        rootFolderLevels: "Parent levels from project file",
        rootFolderLevelsHelp: "How many levels up from the project file folder (0 = same folder, 1 = parent, 2 = grandparent)",
        autoRelink: "Auto-relink media after consolidation",
        autoImport: "Auto-import",
        autoImportInterval: "Auto-import interval (seconds)",
        excludedFolders: "Folders excluded from consolidation",
        excludedFoldersPlaceholder: "Ex: TEMP, CACHE, BACKUP\nOne folder per line",
        excludedFolderNames: "Folder names to ignore on import",
        excludedFolderNamesPlaceholder: "Ex: node_modules, .git, Thumbs.db",
        bannedExtensions: "File extensions banned from import",
        bannedExtensionsPlaceholder: "Ex: .zip, .pptx, .exe\nOne extension per line",
        folderLabelRules: "Premiere labels by source folder",
        folderLabelRulesHelp: "Apply a label to media from a folder with this name. When several folders match, the closest folder to the file wins.",
        folderLabelNamePlaceholder: "Folder name (e.g. MUSIC)",
        folderBinRules: "Premiere bins by source folder",
        folderBinRulesHelp: "Import files from a source folder into the specified bin. The closest source folder wins; use / for a nested bin.",
        folderBinSourcePlaceholder: "Source folder (e.g. Media and audio)",
        folderBinTargetPlaceholder: "Premiere bin (e.g. Media/Audio)"
    },
    buttons: {
        analyze: "Analyze",
        import: "Import",
        export: "Consolidate",
        selectAll: "All",
        deselectAll: "None",
        save: "Save",
        selectAllImport: "All",
        deselectAllImport: "None",
        selectAllExport: "All",
        deselectAllExport: "None",
        addFolderLabelRule: "Add label rules",
        removeFolderLabelRule: "Remove rule",
        addFolderBinRule: "Add bin rule",
        removeFolderBinRule: "Remove bin rule"
    },
    compact: {
        import: "Import",
        export: "Consolidate"
    },
    labels: {
        project: "Project:",
        rootFolder: "Root folder:",
        current: "Current:",
        target: "Target:",
        bin: "Bin:",
        binDefault: "Root",
        offline: "offline"
    },
    results: {
        importTitle: "Files to Import",
        exportTitle: "Files to Consolidate",
        emptyImport: "No new files to import",
        emptyExport: "All files are consolidated",
        importSubtitle: "From folder → Premiere Pro",
        exportSubtitle: "From Premiere Pro → folder",
        importButton: "Import",
        exportButton: "Consolidate"
    },
    structure: {
        tab: "Structure",
        title: "Structure synchronization",
        intro: "Compares Premiere bins with folders in the project. External media is ignored.",
        analyze: "Analyze structure",
        analyzing: "Analyzing structure…",
        mode: "Mode",
        file: "File",
        premiere: "Premiere",
        disk: "Disk",
        premiereToDisk: "Premiere → disk",
        diskToPremiere: "Disk → Premiere",
        toDisk: "To disk",
        toPremiere: "To Premiere",
        empty: "No structure difference detected.",
        destinationConflict: "destination conflict"
    },
    report: {
        title: "Consolidation Report",
        success: "Success",
        skipped: "Skipped (already exists)",
        failed: "Failed"
    },
    status: {
        analyzing: "Analyzing project...",
        searching: "Searching for new files...",
        importing: "Importing files...",
        exporting: "Consolidating files...",
        relinking: "Relinking media...",
        completed: "Operation completed",
        saved: "Settings saved",
        noNewFiles: "No new files to import",
        allSynced: "All files are consolidated",
        filesDetected: "file(s) detected",
        newFilesDetected: "new file(s) detected",
        filesImported: "file(s) imported successfully",
        filesExported: "file(s) consolidated successfully",
        autoImportStarted: "Auto-import started with interval",
        autoImportStopped: "Auto-import stopped",
        selectFolder: "Please select a root folder first",
        toImport: "to import",
        toExport: "to consolidate",
        noFilesToSync: "No files to synchronize",
        updateAvailable: "🚀 New version available! Click to update."
    }
};

const translations = {
    en: baseTranslations,
    de: fm_mergeTranslations(baseTranslations, {
        release: { title: "Versionshinweise", close: "Schließen" },
        settings: {
            title: "Einstellungen",
            language: "Sprache",
            rootFolder: "Projekt-Stammordner",
            rootFolderPlaceholder: "Automatisch erkennen",
            rootFolderLevels: "Übergeordnete Ebenen ab Projektdatei",
            rootFolderLevelsHelp: "Wie viele Ebenen oberhalb des Projektdatei-Ordners verwendet werden (0 = gleicher Ordner, 1 = Elternordner, 2 = Großelternordner)",
            autoRelink: "Medien nach Konsolidierung automatisch neu verknüpfen",
            autoImport: "Automatischer Import",
            autoImportInterval: "Intervall für automatischen Import (Sekunden)",
            excludedFolders: "Von der Konsolidierung ausgeschlossene Ordner",
            excludedFoldersPlaceholder: "Bsp: TEMP, CACHE, BACKUP\nEin Ordner pro Zeile",
            excludedFolderNames: "Beim Import zu ignorierende Ordnernamen",
            excludedFolderNamesPlaceholder: "Bsp: node_modules, .git, Thumbs.db",
            bannedExtensions: "Vom Import ausgeschlossene Dateiendungen",
            bannedExtensionsPlaceholder: "Bsp: .zip, .pptx, .exe\nEine Endung pro Zeile",
            folderLabelRules: "Premiere-Labels nach Quellordner",
            folderLabelRulesHelp: "Wendet ein Label auf Medien aus einem Ordner mit diesem Namen an. Bei mehreren Treffern hat der nächste Ordner zur Datei Vorrang.",
            folderLabelNamePlaceholder: "Ordnername (z. B. MUSIK)",
            folderBinRules: "Premiere-Ablagen nach Quellordner",
            folderBinRulesHelp: "Importiert Dateien aus einem Quellordner in die angegebene Ablage. Der nächste Quellordner hat Vorrang; / für eine Unterablage verwenden.",
            folderBinSourcePlaceholder: "Quellordner (z. B. Medien und Audio)",
            folderBinTargetPlaceholder: "Premiere-Ablage (z. B. Medien/Audio)"
        },
        buttons: {
            analyze: "Analysieren",
            import: "Importieren",
            export: "Konsolidieren",
            selectAll: "Alle",
            deselectAll: "Keine",
            save: "Speichern",
            selectAllImport: "Alle",
            deselectAllImport: "Keine",
            selectAllExport: "Alle",
            deselectAllExport: "Keine",
            addFolderLabelRule: "Label-Regel hinzufügen",
            removeFolderLabelRule: "Label-Regel entfernen",
            addFolderBinRule: "Ablage-Regel hinzufügen",
            removeFolderBinRule: "Ablage-Regel entfernen"
        },
        compact: {
            import: "Importieren",
            export: "Konsolidieren"
        },
        labels: {
            project: "Projekt:",
            rootFolder: "Stammordner:",
            current: "Aktuell:",
            target: "Ziel:",
            bin: "Bin:",
            binDefault: "Stamm",
            offline: "offline"
        },
        results: {
            importTitle: "Dateien zum Import",
            exportTitle: "Dateien zur Konsolidierung",
            emptyImport: "Keine neuen Dateien zum Import",
            emptyExport: "Alle Dateien sind konsolidiert",
            importSubtitle: "Aus Ordner → Premiere Pro",
            exportSubtitle: "Von Premiere Pro → Ordner",
            importButton: "Importieren",
            exportButton: "Konsolidieren"
        },
        structure: {
            tab: "Struktur",
            title: "Struktursynchronisierung",
            intro: "Vergleicht Premiere-Bins mit Ordnern im Projekt. Externe Medien werden ignoriert.",
            analyze: "Struktur analysieren",
            analyzing: "Struktur wird analysiert…",
            mode: "Modus",
            file: "Datei",
            premiere: "Premiere",
            disk: "Datenträger",
            premiereToDisk: "Premiere → Datenträger",
            diskToPremiere: "Datenträger → Premiere",
            toDisk: "Zum Datenträger",
            toPremiere: "Zu Premiere",
        empty: "Keine Strukturabweichung erkannt.",
        destinationConflict: "Zielkonflikt"
        },
        report: {
            title: "Konsolidierungsbericht",
            success: "Erfolg",
            skipped: "Übersprungen (bereits vorhanden)",
            failed: "Fehlgeschlagen"
        },
        status: {
            analyzing: "Projekt wird analysiert...",
            searching: "Suche nach neuen Dateien...",
            importing: "Dateien werden importiert...",
            exporting: "Dateien werden konsolidiert...",
            relinking: "Medien werden neu verknüpft...",
            completed: "Vorgang abgeschlossen",
            saved: "Einstellungen gespeichert",
            noNewFiles: "Keine neuen Dateien zum Import",
            allSynced: "Alle Dateien sind konsolidiert",
            filesDetected: "Datei(en) erkannt",
            newFilesDetected: "neue Datei(en) erkannt",
            filesImported: "Datei(en) erfolgreich importiert",
            filesExported: "Datei(en) erfolgreich konsolidiert",
            autoImportStarted: "Automatischer Import gestartet mit Intervall",
            autoImportStopped: "Automatischer Import gestoppt",
            selectFolder: "Bitte zuerst einen Stammordner auswählen",
            toImport: "zum Import",
            toExport: "zur Konsolidierung",
            noFilesToSync: "Keine Dateien zum Synchronisieren",
            updateAvailable: "🚀 Neue Version verfügbar! Zum Aktualisieren klicken."
        }
    }),
    es: fm_mergeTranslations(baseTranslations, {
        release: { title: "Notas de la versión", close: "Cerrar" },
        settings: {
            title: "Configuración",
            language: "Idioma",
            rootFolder: "Carpeta raíz del proyecto",
            rootFolderPlaceholder: "Detección automática",
            rootFolderLevels: "Niveles superiores desde el archivo de proyecto",
            rootFolderLevelsHelp: "Cuántos niveles subir desde la carpeta del archivo del proyecto (0 = misma carpeta, 1 = carpeta padre, 2 = carpeta abuelo)",
            autoRelink: "Volver a enlazar medios automáticamente tras la consolidación",
            autoImport: "Importación automática",
            autoImportInterval: "Intervalo de importación automática (segundos)",
            excludedFolders: "Carpetas excluidas de la consolidación",
            excludedFoldersPlaceholder: "Ej: TEMP, CACHE, BACKUP\nUna carpeta por línea",
            excludedFolderNames: "Nombres de carpetas a ignorar en importación",
            excludedFolderNamesPlaceholder: "Ej: node_modules, .git, Thumbs.db",
            bannedExtensions: "Extensiones de archivo prohibidas para importar",
            bannedExtensionsPlaceholder: "Ej: .zip, .pptx, .exe\nUna extensión por línea",
            folderLabelRules: "Etiquetas de Premiere por carpeta de origen",
            folderLabelRulesHelp: "Aplica una etiqueta a los medios de una carpeta con este nombre. Si coinciden varias carpetas, tiene prioridad la más cercana al archivo.",
            folderLabelNamePlaceholder: "Nombre de carpeta (p. ej., MÚSICA)",
            folderBinRules: "Contenedores de Premiere por carpeta de origen",
            folderBinRulesHelp: "Importa archivos de una carpeta de origen al contenedor indicado. Gana la carpeta de origen más cercana; usa / para un subcontenedor.",
            folderBinSourcePlaceholder: "Carpeta de origen (p. ej., Medios y audio)",
            folderBinTargetPlaceholder: "Contenedor de Premiere (p. ej., Medios/Audio)"
        },
        buttons: {
            analyze: "Analizar",
            import: "Importar",
            export: "Consolidar",
            selectAll: "Todo",
            deselectAll: "Ninguno",
            save: "Guardar",
            selectAllImport: "Todo",
            deselectAllImport: "Ninguno",
            selectAllExport: "Todo",
            deselectAllExport: "Ninguno",
            addFolderLabelRule: "Añadir regla de etiqueta",
            removeFolderLabelRule: "Eliminar regla de etiqueta",
            addFolderBinRule: "Añadir regla de contenedor",
            removeFolderBinRule: "Eliminar regla de contenedor"
        },
        compact: {
            import: "Importar",
            export: "Consolidar"
        },
        labels: {
            project: "Proyecto:",
            rootFolder: "Carpeta raíz:",
            current: "Actual:",
            target: "Destino:",
            bin: "Bin:",
            binDefault: "Raíz",
            offline: "sin conexión"
        },
        results: {
            importTitle: "Archivos para importar",
            exportTitle: "Archivos para consolidar",
            emptyImport: "No hay archivos nuevos para importar",
            emptyExport: "Todos los archivos están consolidados",
            importSubtitle: "De carpeta → Premiere Pro",
            exportSubtitle: "De Premiere Pro → carpeta",
            importButton: "Importar",
            exportButton: "Consolidar"
        },
        structure: {
            tab: "Estructura",
            title: "Sincronización de estructura",
            intro: "Compara los contenedores de Premiere con las carpetas del proyecto. Los medios externos se ignoran.",
            analyze: "Analizar estructura",
            analyzing: "Analizando estructura…",
            mode: "Modo",
            file: "Archivo",
            premiere: "Premiere",
            disk: "Disco",
            premiereToDisk: "Premiere → disco",
            diskToPremiere: "Disco → Premiere",
            toDisk: "Al disco",
            toPremiere: "A Premiere",
        empty: "No se detectó ninguna diferencia de estructura.",
        destinationConflict: "conflicto de destino"
        },
        report: {
            title: "Informe de consolidación",
            success: "Éxito",
            skipped: "Omitido (ya existe)",
            failed: "Error"
        },
        status: {
            analyzing: "Analizando proyecto...",
            searching: "Buscando archivos nuevos...",
            importing: "Importando archivos...",
            exporting: "Consolidando archivos...",
            relinking: "Volviendo a enlazar medios...",
            completed: "Operación completada",
            saved: "Configuración guardada",
            noNewFiles: "No hay archivos nuevos para importar",
            allSynced: "Todos los archivos están consolidados",
            filesDetected: "archivo(s) detectado(s)",
            newFilesDetected: "archivo(s) nuevo(s) detectado(s)",
            filesImported: "archivo(s) importado(s) correctamente",
            filesExported: "archivo(s) consolidado(s) correctamente",
            autoImportStarted: "Importación automática iniciada con intervalo",
            autoImportStopped: "Importación automática detenida",
            selectFolder: "Primero selecciona una carpeta raíz",
            toImport: "para importar",
            toExport: "para consolidar",
            noFilesToSync: "No hay archivos para sincronizar",
            updateAvailable: "🚀 ¡Nueva versión disponible! Haz clic para actualizar."
        }
    }),
    fr: fm_mergeTranslations(baseTranslations, {
        release: { title: "Notes de version", close: "Fermer" },
        settings: {
            title: "Paramètres",
            language: "Langue",
            rootFolder: "Dossier racine du projet",
            rootFolderPlaceholder: "Détection automatique",
            rootFolderLevels: "Niveaux parents depuis le fichier projet",
            rootFolderLevelsHelp: "Combien de niveaux remonter depuis le dossier du fichier projet (0 = même dossier, 1 = parent, 2 = grand-parent)",
            autoRelink: "Relier automatiquement les médias après la consolidation",
            autoImport: "Import automatique",
            autoImportInterval: "Intervalle d'import auto (secondes)",
            excludedFolders: "Dossiers exclus de la consolidation",
            excludedFoldersPlaceholder: "Ex: TEMP, CACHE, BACKUP\nUn dossier par ligne",
            excludedFolderNames: "Noms de dossiers à ignorer à l'import",
            excludedFolderNamesPlaceholder: "Ex: node_modules, .git, Thumbs.db",
            bannedExtensions: "Extensions de fichiers bannies à l'import",
            bannedExtensionsPlaceholder: "Ex: .zip, .pptx, .exe\nUne extension par ligne",
            folderLabelRules: "Labels Premiere par dossier source",
            folderLabelRulesHelp: "Applique un label aux médias venant d'un dossier portant ce nom. Si plusieurs dossiers correspondent, le plus proche du fichier est utilisé.",
            folderLabelNamePlaceholder: "Nom du dossier (ex. MUSIQUE)",
            folderBinRules: "Chutiers Premiere par dossier source",
            folderBinRulesHelp: "Importe les fichiers d’un dossier dans le chutier indiqué. Le dossier source le plus proche est prioritaire ; utilisez / pour un sous-chutier.",
            folderBinSourcePlaceholder: "Dossier source (ex. Medias et audio)",
            folderBinTargetPlaceholder: "Chutier Premiere (ex. Medias/Audio)"
        },
        buttons: {
            analyze: "Analyser",
            import: "Importer",
            export: "Consolider",
            selectAll: "Tout",
            deselectAll: "Aucun",
            save: "Enregistrer",
            selectAllImport: "Tout",
            deselectAllImport: "Aucun",
            selectAllExport: "Tout",
            deselectAllExport: "Aucun",
            addFolderLabelRule: "Ajouter une règle de label",
            removeFolderLabelRule: "Supprimer la règle",
            addFolderBinRule: "Ajouter une règle de chutier",
            removeFolderBinRule: "Supprimer la règle de chutier"
        },
        compact: {
            import: "Importer",
            export: "Consolider"
        },
        labels: {
            project: "Projet:",
            rootFolder: "Dossier racine:",
            current: "Actuel:",
            target: "Cible:",
            bin: "Chutier:",
            binDefault: "Racine",
            offline: "hors ligne"
        },
        results: {
            importTitle: "Fichiers à Importer",
            exportTitle: "Fichiers à Consolider",
            emptyImport: "Aucun nouveau fichier à importer",
            emptyExport: "Tous les fichiers sont consolidés",
            importSubtitle: "Du dossier → Premiere Pro",
            exportSubtitle: "De Premiere Pro → dossier",
            importButton: "Importer",
            exportButton: "Consolider"
        },
        structure: {
            tab: "Structure",
            title: "Synchronisation de structure",
            intro: "Compare les chutiers Premiere avec les dossiers présents dans le projet. Les médias externes sont ignorés.",
            analyze: "Analyser la structure",
            analyzing: "Analyse de la structure…",
            mode: "Mode",
            file: "Fichier",
            premiere: "Premiere",
            disk: "Disque",
            premiereToDisk: "Premiere → disque",
            diskToPremiere: "Disque → Premiere",
            toDisk: "Vers le disque",
            toPremiere: "Vers Premiere",
        empty: "Aucune différence de structure détectée.",
        destinationConflict: "conflit de destination"
        },
        report: {
            title: "Rapport de Consolidation",
            success: "Succès",
            skipped: "Ignoré (existe déjà)",
            failed: "Échec"
        },
        status: {
            analyzing: "Analyse du projet...",
            searching: "Recherche de nouveaux fichiers...",
            importing: "Import des fichiers...",
            exporting: "Consolidation des fichiers...",
            relinking: "Liaison des médias...",
            completed: "Opération terminée",
            saved: "Paramètres enregistrés",
            noNewFiles: "Aucun nouveau fichier à importer",
            allSynced: "Tous les fichiers sont consolidés",
            filesDetected: "fichier(s) détecté(s)",
            newFilesDetected: "nouveau(x) fichier(s) détecté(s)",
            filesImported: "fichier(s) importé(s) avec succès",
            filesExported: "fichier(s) consolidé(s) avec succès",
            autoImportStarted: "Import automatique démarré avec intervalle",
            autoImportStopped: "Import automatique arrêté",
            selectFolder: "Veuillez d'abord sélectionner un dossier racine",
            toImport: "à importer",
            toExport: "à consolider",
            noFilesToSync: "Aucun fichier à synchroniser",
            updateAvailable: "🚀 Nouvelle version disponible ! Cliquez pour mettre à jour."
        }
    }),
    it: fm_mergeTranslations(baseTranslations, {
        release: { title: "Note di rilascio", close: "Chiudi" },
        settings: {
            title: "Impostazioni",
            language: "Lingua",
            rootFolder: "Cartella radice del progetto",
            rootFolderPlaceholder: "Rilevamento automatico",
            rootFolderLevels: "Livelli superiori dal file di progetto",
            rootFolderLevelsHelp: "Di quanti livelli risalire dalla cartella del file progetto (0 = stessa cartella, 1 = cartella padre, 2 = cartella nonno)",
            autoRelink: "Ricollega automaticamente i media dopo la consolidazione",
            autoImport: "Importazione automatica",
            autoImportInterval: "Intervallo importazione automatica (secondi)",
            excludedFolders: "Cartelle escluse dalla consolidazione",
            excludedFoldersPlaceholder: "Es: TEMP, CACHE, BACKUP\nUna cartella per riga",
            excludedFolderNames: "Nomi cartelle da ignorare in importazione",
            excludedFolderNamesPlaceholder: "Es: node_modules, .git, Thumbs.db",
            bannedExtensions: "Estensioni file vietate in importazione",
            bannedExtensionsPlaceholder: "Es: .zip, .pptx, .exe\nUna estensione per riga",
            folderLabelRules: "Etichette Premiere per cartella sorgente",
            folderLabelRulesHelp: "Applica un'etichetta ai media da una cartella con questo nome. Quando più cartelle corrispondono, prevale quella più vicina al file.",
            folderLabelNamePlaceholder: "Nome cartella (es. MUSICA)",
            folderBinRules: "Bin Premiere per cartella sorgente",
            folderBinRulesHelp: "Importa i file da una cartella sorgente nel bin indicato. Prevale la cartella sorgente più vicina; usa / per un sotto-bin.",
            folderBinSourcePlaceholder: "Cartella sorgente (es. Media e audio)",
            folderBinTargetPlaceholder: "Bin Premiere (es. Media/Audio)"
        },
        buttons: {
            analyze: "Analizza",
            import: "Importa",
            export: "Consolida",
            selectAll: "Tutto",
            deselectAll: "Nessuno",
            save: "Salva",
            selectAllImport: "Tutto",
            deselectAllImport: "Nessuno",
            selectAllExport: "Tutto",
            deselectAllExport: "Nessuno",
            addFolderLabelRule: "Aggiungi regola etichetta",
            removeFolderLabelRule: "Rimuovi regola etichetta",
            addFolderBinRule: "Aggiungi regola bin",
            removeFolderBinRule: "Rimuovi regola bin"
        },
        compact: {
            import: "Importa",
            export: "Consolida"
        },
        labels: {
            project: "Progetto:",
            rootFolder: "Cartella radice:",
            current: "Attuale:",
            target: "Destinazione:",
            bin: "Bin:",
            binDefault: "Radice",
            offline: "offline"
        },
        results: {
            importTitle: "File da importare",
            exportTitle: "File da consolidare",
            emptyImport: "Nessun nuovo file da importare",
            emptyExport: "Tutti i file sono consolidati",
            importSubtitle: "Da cartella → Premiere Pro",
            exportSubtitle: "Da Premiere Pro → cartella",
            importButton: "Importa",
            exportButton: "Consolida"
        },
        structure: {
            tab: "Struttura",
            title: "Sincronizzazione struttura",
            intro: "Confronta i bin di Premiere con le cartelle del progetto. I media esterni vengono ignorati.",
            analyze: "Analizza struttura",
            analyzing: "Analisi della struttura…",
            mode: "Modalità",
            file: "File",
            premiere: "Premiere",
            disk: "Disco",
            premiereToDisk: "Premiere → disco",
            diskToPremiere: "Disco → Premiere",
            toDisk: "Verso il disco",
            toPremiere: "Verso Premiere",
        empty: "Nessuna differenza di struttura rilevata.",
        destinationConflict: "conflitto di destinazione"
        },
        report: {
            title: "Report di consolidazione",
            success: "Successo",
            skipped: "Saltato (già esiste)",
            failed: "Errore"
        },
        status: {
            analyzing: "Analisi del progetto...",
            searching: "Ricerca di nuovi file...",
            importing: "Importazione file...",
            exporting: "Consolidamento file...",
            relinking: "Ricollegamento media...",
            completed: "Operazione completata",
            saved: "Impostazioni salvate",
            noNewFiles: "Nessun nuovo file da importare",
            allSynced: "Tutti i file sono consolidati",
            filesDetected: "file rilevato/i",
            newFilesDetected: "nuovo/i file rilevato/i",
            filesImported: "file importato/i con successo",
            filesExported: "file consolidato/i con successo",
            autoImportStarted: "Importazione automatica avviata con intervallo",
            autoImportStopped: "Importazione automatica arrestata",
            selectFolder: "Seleziona prima una cartella radice",
            toImport: "da importare",
            toExport: "da consolidare",
            noFilesToSync: "Nessun file da sincronizzare",
            updateAvailable: "🚀 Nuova versione disponibile! Clicca per aggiornare."
        }
    }),
    'pt-BR': fm_mergeTranslations(baseTranslations, {
        release: { title: "Notas da versão", close: "Fechar" },
        settings: {
            title: "Configurações",
            language: "Idioma",
            rootFolder: "Pasta raiz do projeto",
            rootFolderPlaceholder: "Detecção automática",
            rootFolderLevels: "Níveis acima do arquivo de projeto",
            rootFolderLevelsHelp: "Quantos níveis subir a partir da pasta do arquivo de projeto (0 = mesma pasta, 1 = pasta pai, 2 = pasta avô)",
            autoRelink: "Religar mídia automaticamente após consolidação",
            autoImport: "Importação automática",
            autoImportInterval: "Intervalo da importação automática (segundos)",
            excludedFolders: "Pastas excluídas da consolidação",
            excludedFoldersPlaceholder: "Ex: TEMP, CACHE, BACKUP\nUma pasta por linha",
            excludedFolderNames: "Nomes de pastas para ignorar na importação",
            excludedFolderNamesPlaceholder: "Ex: node_modules, .git, Thumbs.db",
            bannedExtensions: "Extensões de arquivo proibidas na importação",
            bannedExtensionsPlaceholder: "Ex: .zip, .pptx, .exe\nUma extensão por linha",
            folderLabelRules: "Rótulos do Premiere por pasta de origem",
            folderLabelRulesHelp: "Aplica um rótulo à mídia de uma pasta com este nome. Quando várias pastas correspondem, a mais próxima do arquivo prevalece.",
            folderLabelNamePlaceholder: "Nome da pasta (ex.: MÚSICA)",
            folderBinRules: "Bins do Premiere por pasta de origem",
            folderBinRulesHelp: "Importa arquivos de uma pasta de origem para o bin indicado. A pasta de origem mais próxima prevalece; use / para um sub-bin.",
            folderBinSourcePlaceholder: "Pasta de origem (ex.: Mídia e áudio)",
            folderBinTargetPlaceholder: "Bin do Premiere (ex.: Mídia/Áudio)"
        },
        buttons: {
            analyze: "Analisar",
            import: "Importar",
            export: "Consolidar",
            selectAll: "Tudo",
            deselectAll: "Nenhum",
            save: "Salvar",
            selectAllImport: "Tudo",
            deselectAllImport: "Nenhum",
            selectAllExport: "Tudo",
            deselectAllExport: "Nenhum",
            addFolderLabelRule: "Adicionar regra de rótulo",
            removeFolderLabelRule: "Remover regra de rótulo",
            addFolderBinRule: "Adicionar regra de bin",
            removeFolderBinRule: "Remover regra de bin"
        },
        compact: {
            import: "Importar",
            export: "Consolidar"
        },
        labels: {
            project: "Projeto:",
            rootFolder: "Pasta raiz:",
            current: "Atual:",
            target: "Destino:",
            bin: "Bin:",
            binDefault: "Raiz",
            offline: "offline"
        },
        results: {
            importTitle: "Arquivos para importar",
            exportTitle: "Arquivos para consolidar",
            emptyImport: "Nenhum arquivo novo para importar",
            emptyExport: "Todos os arquivos estão consolidados",
            importSubtitle: "Da pasta → Premiere Pro",
            exportSubtitle: "Do Premiere Pro → pasta",
            importButton: "Importar",
            exportButton: "Consolidar"
        },
        structure: {
            tab: "Estrutura",
            title: "Sincronização de estrutura",
            intro: "Compara as bins do Premiere com as pastas do projeto. Mídias externas são ignoradas.",
            analyze: "Analisar estrutura",
            analyzing: "Analisando estrutura…",
            mode: "Modo",
            file: "Arquivo",
            premiere: "Premiere",
            disk: "Disco",
            premiereToDisk: "Premiere → disco",
            diskToPremiere: "Disco → Premiere",
            toDisk: "Para o disco",
            toPremiere: "Para o Premiere",
        empty: "Nenhuma diferença de estrutura detectada.",
        destinationConflict: "conflito de destino"
        },
        report: {
            title: "Relatório de consolidação",
            success: "Sucesso",
            skipped: "Ignorado (já existe)",
            failed: "Falha"
        },
        status: {
            analyzing: "Analisando projeto...",
            searching: "Procurando novos arquivos...",
            importing: "Importando arquivos...",
            exporting: "Consolidando arquivos...",
            relinking: "Religando mídia...",
            completed: "Operação concluída",
            saved: "Configurações salvas",
            noNewFiles: "Nenhum arquivo novo para importar",
            allSynced: "Todos os arquivos estão consolidados",
            filesDetected: "arquivo(s) detectado(s)",
            newFilesDetected: "novo(s) arquivo(s) detectado(s)",
            filesImported: "arquivo(s) importado(s) com sucesso",
            filesExported: "arquivo(s) consolidado(s) com sucesso",
            autoImportStarted: "Importação automática iniciada com intervalo",
            autoImportStopped: "Importação automática parada",
            selectFolder: "Selecione uma pasta raiz primeiro",
            toImport: "para importar",
            toExport: "para consolidar",
            noFilesToSync: "Nenhum arquivo para sincronizar",
            updateAvailable: "🚀 Nova versão disponível! Clique para atualizar."
        }
    }),
    ru: fm_mergeTranslations(baseTranslations, {
        release: { title: "Что нового", close: "Закрыть" },
        settings: {
            title: "Настройки",
            language: "Язык",
            rootFolder: "Корневая папка проекта",
            rootFolderPlaceholder: "Автоопределение",
            rootFolderLevels: "Уровни выше файла проекта",
            rootFolderLevelsHelp: "На сколько уровней подняться от папки файла проекта (0 = та же папка, 1 = родительская, 2 = на уровень выше)",
            autoRelink: "Автоперепривязка медиа после консолидации",
            autoImport: "Автоимпорт",
            autoImportInterval: "Интервал автоимпорта (секунды)",
            excludedFolders: "Папки, исключённые из консолидации",
            excludedFoldersPlaceholder: "Пример: TEMP, CACHE, BACKUP\nОдна папка на строку",
            excludedFolderNames: "Имена папок, игнорируемые при импорте",
            excludedFolderNamesPlaceholder: "Пример: node_modules, .git, Thumbs.db",
            bannedExtensions: "Расширения файлов, запрещённые для импорта",
            bannedExtensionsPlaceholder: "Пример: .zip, .pptx, .exe\nОдно расширение на строку",
            folderLabelRules: "Метки Premiere по исходной папке",
            folderLabelRulesHelp: "Применяет метку к медиа из папки с этим именем. Если совпадает несколько папок, приоритет у ближайшей к файлу.",
            folderLabelNamePlaceholder: "Имя папки (например, МУЗЫКА)",
            folderBinRules: "Бины Premiere по исходной папке",
            folderBinRulesHelp: "Импортирует файлы из исходной папки в указанный бин. Приоритет у ближайшей исходной папки; используйте / для вложенного бина.",
            folderBinSourcePlaceholder: "Исходная папка (например, Медиа и аудио)",
            folderBinTargetPlaceholder: "Бин Premiere (например, Медиа/Аудио)"
        },
        buttons: {
            analyze: "Анализ",
            import: "Импорт",
            export: "Консолидация",
            selectAll: "Все",
            deselectAll: "Ничего",
            save: "Сохранить",
            selectAllImport: "Все",
            deselectAllImport: "Ничего",
            selectAllExport: "Все",
            deselectAllExport: "Ничего",
            addFolderLabelRule: "Добавить правило метки",
            removeFolderLabelRule: "Удалить правило метки",
            addFolderBinRule: "Добавить правило бина",
            removeFolderBinRule: "Удалить правило бина"
        },
        compact: {
            import: "Импорт",
            export: "Консолидация"
        },
        labels: {
            project: "Проект:",
            rootFolder: "Корневая папка:",
            current: "Текущий:",
            target: "Цель:",
            bin: "Бин:",
            binDefault: "Корень",
            offline: "не в сети"
        },
        results: {
            importTitle: "Файлы для импорта",
            exportTitle: "Файлы для консолидации",
            emptyImport: "Нет новых файлов для импорта",
            emptyExport: "Все файлы консолидированы",
            importSubtitle: "Из папки → Premiere Pro",
            exportSubtitle: "Из Premiere Pro → в папку",
            importButton: "Импорт",
            exportButton: "Консолидация"
        },
        structure: {
            tab: "Структура",
            title: "Синхронизация структуры",
            intro: "Сравнивает бины Premiere с папками проекта. Внешние медиафайлы игнорируются.",
            analyze: "Анализировать структуру",
            analyzing: "Анализ структуры…",
            mode: "Режим",
            file: "Файл",
            premiere: "Premiere",
            disk: "Диск",
            premiereToDisk: "Premiere → диск",
            diskToPremiere: "Диск → Premiere",
            toDisk: "На диск",
            toPremiere: "В Premiere",
        empty: "Различий в структуре не обнаружено.",
        destinationConflict: "конфликт назначения"
        },
        report: {
            title: "Отчёт о консолидации",
            success: "Успех",
            skipped: "Пропущено (уже существует)",
            failed: "Ошибка"
        },
        status: {
            analyzing: "Анализ проекта...",
            searching: "Поиск новых файлов...",
            importing: "Импорт файлов...",
            exporting: "Консолидация файлов...",
            relinking: "Перепривязка медиа...",
            completed: "Операция завершена",
            saved: "Настройки сохранены",
            noNewFiles: "Нет новых файлов для импорта",
            allSynced: "Все файлы консолидированы",
            filesDetected: "файл(ов) обнаружено",
            newFilesDetected: "новых файл(ов) обнаружено",
            filesImported: "файл(ов) успешно импортировано",
            filesExported: "файл(ов) успешно консолидировано",
            autoImportStarted: "Автоимпорт запущен с интервалом",
            autoImportStopped: "Автоимпорт остановлен",
            selectFolder: "Сначала выберите корневую папку",
            toImport: "к импорту",
            toExport: "к консолидации",
            noFilesToSync: "Нет файлов для синхронизации",
            updateAvailable: "🚀 Доступна новая версия! Нажмите для обновления."
        }
    }),
    ja: fm_mergeTranslations(baseTranslations, {
        release: { title: "リリースノート", close: "閉じる" },
        settings: {
            title: "設定",
            language: "言語",
            rootFolder: "プロジェクトのルートフォルダー",
            rootFolderPlaceholder: "自動検出",
            rootFolderLevels: "プロジェクトファイルからの親階層数",
            rootFolderLevelsHelp: "プロジェクトファイルのフォルダーから何階層上を使うか (0 = 同じフォルダー, 1 = 親, 2 = 祖父母)",
            autoRelink: "統合後にメディアを自動再リンク",
            autoImport: "自動インポート",
            autoImportInterval: "自動インポート間隔 (秒)",
            excludedFolders: "統合から除外するフォルダー",
            excludedFoldersPlaceholder: "例: TEMP, CACHE, BACKUP\n1行に1フォルダー",
            excludedFolderNames: "インポート時に無視するフォルダー名",
            excludedFolderNamesPlaceholder: "例: node_modules, .git, Thumbs.db",
            bannedExtensions: "インポート禁止の拡張子",
            bannedExtensionsPlaceholder: "例: .zip, .pptx, .exe\n1行に1拡張子",
            folderLabelRules: "ソースフォルダー別 Premiere ラベル",
            folderLabelRulesHelp: "この名前のフォルダーからのメディアにラベルを適用します。複数一致した場合は、ファイルに最も近いフォルダーが優先されます。",
            folderLabelNamePlaceholder: "フォルダー名 (例: MUSIC)",
            folderBinRules: "ソースフォルダー別 Premiere ビン",
            folderBinRulesHelp: "ソースフォルダーのファイルを指定のビンに読み込みます。最も近いソースフォルダーが優先されます。サブビンには / を使用します。",
            folderBinSourcePlaceholder: "ソースフォルダー (例: メディアとオーディオ)",
            folderBinTargetPlaceholder: "Premiere ビン (例: メディア/オーディオ)"
        },
        buttons: {
            analyze: "解析",
            import: "インポート",
            export: "統合",
            selectAll: "全て",
            deselectAll: "なし",
            save: "保存",
            selectAllImport: "全て",
            deselectAllImport: "なし",
            selectAllExport: "全て",
            deselectAllExport: "なし",
            addFolderLabelRule: "ラベルルールを追加",
            removeFolderLabelRule: "ラベルルールを削除",
            addFolderBinRule: "ビンルールを追加",
            removeFolderBinRule: "ビンルールを削除"
        },
        compact: {
            import: "インポート",
            export: "統合"
        },
        labels: {
            project: "プロジェクト:",
            rootFolder: "ルートフォルダー:",
            current: "現在:",
            target: "保存先:",
            bin: "ビン:",
            binDefault: "ルート",
            offline: "オフライン"
        },
        results: {
            importTitle: "インポートするファイル",
            exportTitle: "統合するファイル",
            emptyImport: "インポートする新しいファイルはありません",
            emptyExport: "すべてのファイルが統合済みです",
            importSubtitle: "フォルダー → Premiere Pro",
            exportSubtitle: "Premiere Pro → フォルダー",
            importButton: "インポート",
            exportButton: "統合"
        },
        structure: {
            tab: "構造",
            title: "構造の同期",
            intro: "Premiereのビンとプロジェクト内のフォルダーを比較します。外部メディアは無視されます。",
            analyze: "構造を解析",
            analyzing: "構造を解析中…",
            mode: "モード",
            file: "ファイル",
            premiere: "Premiere",
            disk: "ディスク",
            premiereToDisk: "Premiere → ディスク",
            diskToPremiere: "ディスク → Premiere",
            toDisk: "ディスクへ",
            toPremiere: "Premiereへ",
        empty: "構造の違いは検出されませんでした。",
        destinationConflict: "保存先の競合"
        },
        report: {
            title: "統合レポート",
            success: "成功",
            skipped: "スキップ (既に存在)",
            failed: "失敗"
        },
        status: {
            analyzing: "プロジェクトを解析中...",
            searching: "新しいファイルを検索中...",
            importing: "ファイルをインポート中...",
            exporting: "ファイルを統合中...",
            relinking: "メディアを再リンク中...",
            completed: "操作が完了しました",
            saved: "設定を保存しました",
            noNewFiles: "インポートする新しいファイルはありません",
            allSynced: "すべてのファイルが統合済みです",
            filesDetected: "件のファイルを検出",
            newFilesDetected: "件の新規ファイルを検出",
            filesImported: "件のファイルを正常にインポート",
            filesExported: "件のファイルを正常に統合",
            autoImportStarted: "自動インポートを次の間隔で開始",
            autoImportStopped: "自動インポートを停止",
            selectFolder: "先にルートフォルダーを選択してください",
            toImport: "インポート対象",
            toExport: "統合対象",
            noFilesToSync: "同期するファイルはありません",
            updateAvailable: "🚀 新しいバージョンがあります。クリックして更新してください。"
        }
    }),
    'zh-CN': fm_mergeTranslations(baseTranslations, {
        release: { title: "更新说明", close: "关闭" },
        settings: {
            title: "设置",
            language: "语言",
            rootFolder: "项目根文件夹",
            rootFolderPlaceholder: "自动检测",
            rootFolderLevels: "从项目文件向上的层级",
            rootFolderLevelsHelp: "从项目文件所在文件夹向上几级 (0 = 同级文件夹, 1 = 上一级, 2 = 上两级)",
            autoRelink: "整合后自动重新链接媒体",
            autoImport: "自动导入",
            autoImportInterval: "自动导入间隔 (秒)",
            excludedFolders: "从整合中排除的文件夹",
            excludedFoldersPlaceholder: "例如: TEMP, CACHE, BACKUP\n每行一个文件夹",
            excludedFolderNames: "导入时忽略的文件夹名称",
            excludedFolderNamesPlaceholder: "例如: node_modules, .git, Thumbs.db",
            bannedExtensions: "禁止导入的文件扩展名",
            bannedExtensionsPlaceholder: "例如: .zip, .pptx, .exe\n每行一个扩展名",
            folderLabelRules: "按源文件夹设置 Premiere 标签",
            folderLabelRulesHelp: "为来自此名称文件夹的媒体应用标签。若匹配多个文件夹，最接近文件的文件夹优先。",
            folderLabelNamePlaceholder: "文件夹名称（例如：音乐）",
            folderBinRules: "按源文件夹设置 Premiere 素材箱",
            folderBinRulesHelp: "将源文件夹中的文件导入指定素材箱。最接近的源文件夹优先；使用 / 指定子素材箱。",
            folderBinSourcePlaceholder: "源文件夹（例如：媒体和音频）",
            folderBinTargetPlaceholder: "Premiere 素材箱（例如：媒体/音频）"
        },
        buttons: {
            analyze: "分析",
            import: "导入",
            export: "整合",
            selectAll: "全部",
            deselectAll: "无",
            save: "保存",
            selectAllImport: "全部",
            deselectAllImport: "无",
            selectAllExport: "全部",
            deselectAllExport: "无",
            addFolderLabelRule: "添加标签规则",
            removeFolderLabelRule: "删除标签规则",
            addFolderBinRule: "添加素材箱规则",
            removeFolderBinRule: "删除素材箱规则"
        },
        compact: {
            import: "导入",
            export: "整合"
        },
        labels: {
            project: "项目:",
            rootFolder: "根文件夹:",
            current: "当前:",
            target: "目标:",
            bin: "素材箱:",
            binDefault: "根目录",
            offline: "离线"
        },
        results: {
            importTitle: "待导入文件",
            exportTitle: "待整合文件",
            emptyImport: "没有可导入的新文件",
            emptyExport: "所有文件都已整合",
            importSubtitle: "文件夹 → Premiere Pro",
            exportSubtitle: "Premiere Pro → 文件夹",
            importButton: "导入",
            exportButton: "整合"
        },
        structure: {
            tab: "结构",
            title: "结构同步",
            intro: "比较 Premiere 素材箱与项目中的文件夹。外部媒体将被忽略。",
            analyze: "分析结构",
            analyzing: "正在分析结构…",
            mode: "模式",
            file: "文件",
            premiere: "Premiere",
            disk: "磁盘",
            premiereToDisk: "Premiere → 磁盘",
            diskToPremiere: "磁盘 → Premiere",
            toDisk: "到磁盘",
            toPremiere: "到 Premiere",
        empty: "未检测到结构差异。",
        destinationConflict: "目标冲突"
        },
        report: {
            title: "整合报告",
            success: "成功",
            skipped: "已跳过 (已存在)",
            failed: "失败"
        },
        status: {
            analyzing: "正在分析项目...",
            searching: "正在查找新文件...",
            importing: "正在导入文件...",
            exporting: "正在整合文件...",
            relinking: "正在重新链接媒体...",
            completed: "操作已完成",
            saved: "设置已保存",
            noNewFiles: "没有可导入的新文件",
            allSynced: "所有文件都已整合",
            filesDetected: "个文件已检测",
            newFilesDetected: "个新文件已检测",
            filesImported: "个文件导入成功",
            filesExported: "个文件整合成功",
            autoImportStarted: "已按间隔启动自动导入",
            autoImportStopped: "已停止自动导入",
            selectFolder: "请先选择根文件夹",
            toImport: "待导入",
            toExport: "待整合",
            noFilesToSync: "没有可同步的文件",
            updateAvailable: "🚀 有新版本可用！点击更新。"
        }
    })
};

let currentLang = 'en'; // Default language

// Resolve a dotted translation key for a specific language
function resolveTranslation(lang, key) {
    const keys = key.split('.');
    let value = translations[lang];

    for (const k of keys) {
        if (value && typeof value === 'object' && k in value) {
            value = value[k];
        } else {
            return null;
        }
    }

    return value;
}

// Translation function
function t(key) {
    const langValue = resolveTranslation(currentLang, key);
    if (langValue !== null && langValue !== undefined) {
        return langValue;
    }

    // Fallback to English when a key is missing in the selected language
    const fallbackValue = resolveTranslation('en', key);
    return fallbackValue !== null && fallbackValue !== undefined ? fallbackValue : key;
}

// Update UI with current language
function updateUILanguage() {
    document.getElementById('versionInfo').title = t('release.title');
    // Update text content and button values
    document.querySelectorAll('[data-i18n]').forEach(el => {
        const key = el.getAttribute('data-i18n');
        const text = t(key);

        if (el.tagName === 'INPUT' && el.type === 'button') {
            el.value = text;
        } else {
            el.textContent = text;
        }
    });

    // Update placeholders separately
    document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
        const key = el.getAttribute('data-i18n-placeholder');
        const text = t(key);
        el.placeholder = text;
    });
}

// Change language
function changeLanguage(lang) {
    if (translations[lang]) {
        // Keep editable label rows before re-rendering their translated placeholders and button labels.
        if (document.getElementById('folderLabelRules')) {
            settings.folderLabelRules = fm_readFolderLabelRulesFromUI();
        }
        if (document.getElementById('folderBinRules')) {
            settings.folderBinRules = fm_readFolderBinRulesFromUI();
        }
        currentLang = lang;
        updateUILanguage();
        fm_renderFolderLabelRules();
        fm_renderFolderBinRules();
        // Rebuild current structure rows so their direction labels follow the selected language too.
        if (!document.getElementById('structureResults').hidden) {
            fm_renderStructureResults();
        }

        // Save to settings
        settings.language = lang;
        fm_writeSettingsToFileDebounced(settings);
        localStorage.setItem('fileManagerSettings', JSON.stringify(settings));

        // Keep both selectors aligned when language changes from either location
        const langSelect = document.getElementById('languageSelect');
        const headerLangSelect = document.getElementById('headerLanguageSelect');
        if (langSelect) langSelect.value = lang;
        if (headerLangSelect) headerLangSelect.value = lang;
    }
}

// Normalize extension list for reliable merge between defaults and user custom values
function fm_normalizeExtensionList(extensions) {
    if (!Array.isArray(extensions)) {
        return [];
    }

    const normalizedSet = new Set();

    extensions.forEach((ext) => {
        if (typeof ext !== 'string') {
            return;
        }

        const trimmed = ext.trim().toLowerCase();
        if (trimmed === '') {
            return;
        }

        const withDot = trimmed.startsWith('.') ? trimmed : ('.' + trimmed);
        normalizedSet.add(withDot);
    });

    return Array.from(normalizedSet).sort();
}

// Default banned extensions merged with user settings on update
const FM_DEFAULT_BANNED_EXTENSIONS = fm_normalizeExtensionList([
    // Archives
    '.zip', '.rar', '.7z', '.tar', '.gz', '.bz2', '.xz',
    // Documents/Data
    '.pptx', '.ppt', '.docx', '.doc', '.xlsx', '.xls', '.csv', '.pdf', '.txt', '.rtf', '.odt',
    // Executables
    '.exe', '.app', '.dmg', '.msi', '.bat', '.sh', '.cmd',
    // Temporary/System
    '.tmp', '.temp', '.part', '.download', '.crdownload', '.ini', '.log', '.db', '.cache', '.lnk', '.url',
    // Premiere/Adobe files
    '.prproj', '.prlock', '.aep', '.aet', '.mogrt', '.pek', '.cfa', '.xmp', '.edl',
    // Camera sidecar / metadata files
    '.cpi', '.bim', '.smi', '.modd', '.moff', '.thm', '.idx',
    // RAW photo formats (not supported by Premiere video workflows)
    '.arw', '.cr2', '.cr3', '.nef', '.nrw', '.orf', '.rw2', '.pef', '.raf', '.dng', '.raw',
    // Other image/design formats usually not wanted for auto-import
    '.indd', '.eps', '.bmp', '.ico', '.avif', '.heic', '.heif', '.webp',
    // Audio formats not commonly used in video editing workflows
    '.flac', '.ape', '.alac', '.wma', '.ogg', '.opus',
    // Other non-media
    '.html', '.css', '.js', '.json', '.xml', '.svg', '.md', '.clipchamp', '.ytdl'
]);

let settings = {
    rootFolder: '',
    rootFolderLevels: 0, // How many parent levels to go up from project file (0 = same folder, 1 = parent, 2 = grandparent)
    autoRelink: true,
    excludedFolders: [],
    excludedFolderNames: ['Premiere Pro Auto-Save', 'Adobe Premiere Pro Auto-Save'],
    folderLabelRules: [], // Map source folder names to Premiere's fixed label indexes
    folderBinRules: [], // Map source folder names to their preferred Premiere bin paths
    bannedExtensions: FM_DEFAULT_BANNED_EXTENSIONS.slice(),
    autoImport: false,
    autoImportInterval: 30,
    language: 'en', // Default language
    hostLogLevel: 'info' // Host-side log verbosity sent to ExtendScript
};

// Accepted host log levels mirrored from ExtendScript host script
const FM_ALLOWED_HOST_LOG_LEVELS = ['debug', 'info', 'warn', 'error'];

// Keep a safe fallback palette until Premiere returns the user's configured label names and colors.
const FM_DEFAULT_PREMIERE_LABELS = [
    { id: 0, name: 'Violet', color: '#a78bfa' },
    { id: 1, name: 'Iris', color: '#6b9bd2' },
    { id: 2, name: 'Caribbean', color: '#37d5ae' },
    { id: 3, name: 'Lavender', color: '#d57ce4' },
    { id: 4, name: 'Cerulean', color: '#32b8d7' },
    { id: 5, name: 'Forest', color: '#51b85a' },
    { id: 6, name: 'Rose', color: '#ed6397' },
    { id: 7, name: 'Mango', color: '#f6ad3d' },
    { id: 8, name: 'Purple', color: '#ad00a8' },
    { id: 9, name: 'Blue', color: '#4245ff' },
    { id: 10, name: 'Teal', color: '#008e97' },
    { id: 11, name: 'Magenta', color: '#db32d5' },
    { id: 12, name: 'Tan', color: '#c9bd89' },
    { id: 13, name: 'Green', color: '#247d2b' },
    { id: 14, name: 'Brown', color: '#995018' },
    { id: 15, name: 'Yellow', color: '#e6e65c' }
];
let FM_PREMIERE_LABELS = FM_DEFAULT_PREMIERE_LABELS.slice();
let fm_activeFolderLabelPopover = null;

// Accept only Premiere's fixed label indexes before values reach the host script.
function fm_normalizeLabelColor(rawLabelColor) {
    const labelColor = Number(rawLabelColor);
    return Number.isInteger(labelColor) && labelColor >= 0 && labelColor < FM_PREMIERE_LABELS.length
        ? labelColor
        : null;
}

// Normalize persisted rules and keep the most recently saved rule for each source folder name.
function fm_normalizeFolderLabelRules(rawRules) {
    const rulesByFolderName = Object.create(null);
    if (!Array.isArray(rawRules)) {
        return [];
    }

    rawRules.forEach((rule) => {
        const folderName = String((rule && rule.folderName) || '').trim();
        const labelColor = fm_normalizeLabelColor(rule && rule.labelColor);
        const folderKey = folderName.toLowerCase();

        if (!folderName || /[\\/]/.test(folderName) || labelColor === null) {
            return;
        }

        rulesByFolderName[folderKey] = { folderName: folderName, labelColor: labelColor };
    });

    return Object.keys(rulesByFolderName).map((folderKey) => rulesByFolderName[folderKey]);
}

// Read the configured source-folder rules and return the label of the deepest matching parent folder.
function fm_getFolderLabelColorForFile(file) {
    const rules = fm_normalizeFolderLabelRules(settings.folderLabelRules);
    const rulesByFolderName = Object.create(null);
    const folderPath = String((file && (file.sourceFolderPath || file.binPath)) || '').replace(/\\/g, '/');
    const folderSegments = folderPath.split('/').filter(Boolean);

    rules.forEach((rule) => {
        rulesByFolderName[rule.folderName.toLowerCase()] = rule.labelColor;
    });

    for (let segmentIndex = folderSegments.length - 1; segmentIndex >= 0; segmentIndex--) {
        const matchingLabel = rulesByFolderName[folderSegments[segmentIndex].toLowerCase()];
        if (matchingLabel !== undefined) {
            return matchingLabel;
        }
    }

    return null;
}

// Add the resolved label to an import payload without modifying the scan result retained by the UI.
function fm_prepareFilesForImport(files) {
    return (files || []).map((file) => {
        const preparedFile = Object.assign({}, file);
        const labelColor = fm_getFolderLabelColorForFile(file);
        const targetBinPath = fm_getFolderBinPathForFile(file);

        if (labelColor === null) {
            delete preparedFile.labelColor;
        } else {
            preparedFile.labelColor = labelColor;
        }

        if (targetBinPath !== null) {
            preparedFile.binPath = targetBinPath;
        }

        return preparedFile;
    });
}

// Normalize persisted mappings and retain the last rule for each source folder name.
function fm_normalizeFolderBinRules(rawRules) {
    const rulesByFolderName = Object.create(null);
    if (!Array.isArray(rawRules)) {
        return [];
    }

    rawRules.forEach((rule) => {
        const folderName = String((rule && rule.folderName) || '').trim();
        const binPath = String((rule && rule.binPath) || '').trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
        const folderKey = folderName.toLowerCase();

        if (!folderName || /[\\/]/.test(folderName) || !binPath || binPath.split('/').some((segment) => !segment.trim())) {
            return;
        }

        rulesByFolderName[folderKey] = { folderName: folderName, binPath: binPath };
    });

    return Object.keys(rulesByFolderName).map((folderKey) => rulesByFolderName[folderKey]);
}

// Return the preferred Premiere bin for the deepest matching source folder, if one is configured.
function fm_getFolderBinPathForFile(file) {
    const rules = fm_normalizeFolderBinRules(settings.folderBinRules);
    const rulesByFolderName = Object.create(null);
    const folderPath = String((file && file.sourceFolderPath) || '').replace(/\\/g, '/');
    const folderSegments = folderPath.split('/').filter(Boolean);

    rules.forEach((rule) => {
        rulesByFolderName[rule.folderName.toLowerCase()] = rule.binPath;
    });

    for (let segmentIndex = folderSegments.length - 1; segmentIndex >= 0; segmentIndex--) {
        const matchingBinPath = rulesByFolderName[folderSegments[segmentIndex].toLowerCase()];
        if (matchingBinPath !== undefined) {
            return matchingBinPath;
        }
    }

    return null;
}

// Render editable source-folder-to-Premiere-bin mappings in the settings panel.
function fm_renderFolderBinRules() {
    const rulesContainer = document.getElementById('folderBinRules');
    if (!rulesContainer) {
        return;
    }

    rulesContainer.innerHTML = '';
    settings.folderBinRules.forEach((rule, ruleIndex) => {
        const row = document.createElement('div');
        const folderInput = document.createElement('input');
        const binInput = document.createElement('input');
        const removeButton = document.createElement('button');

        row.className = 'folder-bin-rule';
        folderInput.type = 'text';
        folderInput.className = 'folder-bin-source';
        folderInput.value = rule.folderName;
        folderInput.placeholder = t('settings.folderBinSourcePlaceholder');
        folderInput.setAttribute('aria-label', t('settings.folderBinSourcePlaceholder'));
        binInput.type = 'text';
        binInput.className = 'folder-bin-target';
        binInput.value = rule.binPath;
        binInput.placeholder = t('settings.folderBinTargetPlaceholder');
        binInput.setAttribute('aria-label', t('settings.folderBinTargetPlaceholder'));
        removeButton.type = 'button';
        removeButton.className = 'remove-folder-label-rule-btn';
        removeButton.textContent = '×';
        removeButton.title = t('buttons.removeFolderBinRule');
        removeButton.setAttribute('aria-label', t('buttons.removeFolderBinRule'));
        removeButton.addEventListener('click', () => {
            const currentRules = fm_readFolderBinRulesFromUI();
            currentRules.splice(ruleIndex, 1);
            settings.folderBinRules = currentRules;
            fm_renderFolderBinRules();
        });
        row.appendChild(folderInput);
        row.appendChild(binInput);
        row.appendChild(removeButton);
        rulesContainer.appendChild(row);
    });
}

// Read mappings from the settings panel and reject incomplete or unsafe values before persisting them.
function fm_readFolderBinRulesFromUI() {
    const ruleRows = document.querySelectorAll('#folderBinRules .folder-bin-rule');
    const rawRules = Array.from(ruleRows).map((row) => ({
        folderName: row.querySelector('.folder-bin-source').value,
        binPath: row.querySelector('.folder-bin-target').value
    }));
    return fm_normalizeFolderBinRules(rawRules);
}

// Replace fallback definitions with Premiere's active label preferences when they are available.
function fm_applyPremiereLabelDefinitions(rawLabels) {
    if (!Array.isArray(rawLabels) || rawLabels.length !== FM_DEFAULT_PREMIERE_LABELS.length) {
        return false;
    }

    const labelsById = {};
    rawLabels.forEach((label) => {
        const labelId = fm_normalizeLabelColor(label && label.id);
        if (labelId !== null) {
            labelsById[labelId] = label;
        }
    });

    FM_PREMIERE_LABELS = FM_DEFAULT_PREMIERE_LABELS.map((fallback, labelId) => {
        const candidate = labelsById[labelId] || {};
        const name = String(candidate.name || '').trim() || fallback.name;
        const color = /^#[0-9a-f]{6}$/i.test(String(candidate.color || '')) ? candidate.color : fallback.color;
        return { id: labelId, name: name, color: color };
    });
    return true;
}

// Ask the host for the current Premiere preference palette and redraw the editable rules afterwards.
async function fm_refreshPremiereLabelDefinitions() {
    const rawResult = await fm_evalScriptPromise(
        `typeof FileManager_getPremiereLabelDefinitions === 'function' ? FileManager_getPremiereLabelDefinitions() : ''`
    );

    try {
        const payload = JSON.parse(rawResult);
        const didApply = !payload.error && fm_applyPremiereLabelDefinitions(payload.labels);
        if (didApply) {
            fm_renderFolderLabelRules();
        }
        return didApply;
    } catch (error) {
        console.warn('Unable to read Premiere label preferences:', error.message);
        return false;
    }
}

// Draw a compact picker button with the selected Premiere label name and its color swatch.
function fm_renderFolderLabelPickerButton(pickerButton, rawLabelColor) {
    const labelColor = fm_normalizeLabelColor(rawLabelColor);
    const label = FM_PREMIERE_LABELS[labelColor === null ? 0 : labelColor];
    const swatch = document.createElement('span');
    const labelName = document.createElement('span');
    const caret = document.createElement('span');

    pickerButton.innerHTML = '';
    pickerButton.setAttribute('data-label-color', String(label.id));
    swatch.className = 'folder-label-swatch';
    swatch.style.backgroundColor = label.color;
    labelName.className = 'folder-label-picker-name';
    labelName.textContent = label.name;
    caret.className = 'folder-label-picker-caret';
    caret.textContent = '⌄';
    pickerButton.appendChild(swatch);
    pickerButton.appendChild(labelName);
    pickerButton.appendChild(caret);
}

// Remove the active label palette and its outside-click handlers before opening another one.
function fm_closeFolderLabelPopover() {
    if (!fm_activeFolderLabelPopover) {
        return;
    }

    document.removeEventListener('mousedown', fm_activeFolderLabelPopover.onDocumentMouseDown);
    document.removeEventListener('keydown', fm_activeFolderLabelPopover.onDocumentKeyDown);
    if (fm_activeFolderLabelPopover.element.parentNode) {
        fm_activeFolderLabelPopover.element.parentNode.removeChild(fm_activeFolderLabelPopover.element);
    }
    fm_activeFolderLabelPopover = null;
}

// Open an opaque HTML palette that stays visible above the settings panel instead of using CEP's native menu.
function fm_openFolderLabelPopover(anchorButton, selectedLabelColor, onSelect) {
    fm_closeFolderLabelPopover();

    const popover = document.createElement('div');
    const normalizedLabelColor = fm_normalizeLabelColor(selectedLabelColor);
    popover.className = 'folder-label-popover';
    popover.setAttribute('role', 'listbox');

    FM_PREMIERE_LABELS.forEach((label) => {
        const optionButton = document.createElement('button');
        const swatch = document.createElement('span');
        const labelName = document.createElement('span');

        optionButton.type = 'button';
        optionButton.className = 'folder-label-popover-option' + (label.id === normalizedLabelColor ? ' selected' : '');
        optionButton.setAttribute('role', 'option');
        optionButton.setAttribute('aria-selected', label.id === normalizedLabelColor ? 'true' : 'false');
        swatch.className = 'folder-label-swatch';
        swatch.style.backgroundColor = label.color;
        labelName.textContent = label.name;
        optionButton.appendChild(swatch);
        optionButton.appendChild(labelName);
        optionButton.addEventListener('click', () => {
            onSelect(label.id);
            fm_closeFolderLabelPopover();
        });
        popover.appendChild(optionButton);
    });

    document.body.appendChild(popover);
    const anchorRect = anchorButton.getBoundingClientRect();
    const margin = 8;
    const preferredWidth = 220;
    const popoverWidth = Math.min(preferredWidth, Math.max(160, window.innerWidth - (margin * 2)));
    popover.style.width = popoverWidth + 'px';
    const popoverHeight = popover.offsetHeight;
    const left = Math.max(margin, Math.min(anchorRect.left, window.innerWidth - popoverWidth - margin));
    let top = anchorRect.bottom + 4;

    // Flip above the picker when the remaining space below cannot show the palette.
    if (top + popoverHeight > window.innerHeight - margin) {
        top = Math.max(margin, anchorRect.top - popoverHeight - 4);
    }

    popover.style.left = left + 'px';
    popover.style.top = top + 'px';

    const onDocumentMouseDown = (event) => {
        if (!popover.contains(event.target) && !anchorButton.contains(event.target)) {
            fm_closeFolderLabelPopover();
        }
    };
    const onDocumentKeyDown = (event) => {
        if (event.key === 'Escape') {
            fm_closeFolderLabelPopover();
            anchorButton.focus();
        }
    };

    fm_activeFolderLabelPopover = {
        element: popover,
        onDocumentMouseDown: onDocumentMouseDown,
        onDocumentKeyDown: onDocumentKeyDown
    };
    // Register after the trigger click completes so it cannot immediately close the new palette.
    setTimeout(() => document.addEventListener('mousedown', onDocumentMouseDown), 0);
    document.addEventListener('keydown', onDocumentKeyDown);
}

// Render the source-folder-to-label rules with a custom palette that avoids invisible CEP native menus.
function fm_renderFolderLabelRules() {
    const rulesContainer = document.getElementById('folderLabelRules');
    if (!rulesContainer) {
        return;
    }

    rulesContainer.innerHTML = '';

    settings.folderLabelRules.forEach((rule, ruleIndex) => {
        const row = document.createElement('div');
        const folderInput = document.createElement('input');
        const labelPickerWrap = document.createElement('div');
        const labelPickerButton = document.createElement('button');
        const removeButton = document.createElement('button');

        row.className = 'folder-label-rule';
        folderInput.type = 'text';
        folderInput.className = 'folder-label-name';
        folderInput.value = rule.folderName;
        folderInput.placeholder = t('settings.folderLabelNamePlaceholder');
        folderInput.setAttribute('aria-label', t('settings.folderLabelNamePlaceholder'));

        labelPickerWrap.className = 'folder-label-picker-wrap';
        labelPickerButton.type = 'button';
        labelPickerButton.className = 'folder-label-color folder-label-picker-button';
        labelPickerButton.setAttribute('aria-label', t('settings.folderLabelRules'));
        labelPickerButton.setAttribute('aria-haspopup', 'listbox');
        fm_renderFolderLabelPickerButton(labelPickerButton, rule.labelColor);
        labelPickerButton.addEventListener('click', () => {
            fm_openFolderLabelPopover(labelPickerButton, labelPickerButton.getAttribute('data-label-color'), (labelColor) => {
                fm_renderFolderLabelPickerButton(labelPickerButton, labelColor);
            });
        });

        removeButton.type = 'button';
        removeButton.className = 'remove-folder-label-rule-btn';
        removeButton.textContent = '×';
        removeButton.title = t('buttons.removeFolderLabelRule');
        removeButton.setAttribute('aria-label', t('buttons.removeFolderLabelRule'));
        removeButton.addEventListener('click', () => {
            const currentRules = fm_readFolderLabelRulesFromUI();
            currentRules.splice(ruleIndex, 1);
            settings.folderLabelRules = currentRules;
            fm_renderFolderLabelRules();
        });

        labelPickerWrap.appendChild(labelPickerButton);
        row.appendChild(folderInput);
        row.appendChild(labelPickerWrap);
        row.appendChild(removeButton);
        rulesContainer.appendChild(row);
    });
}

// Read the editable rule controls and discard empty, duplicate, or invalid values before saving.
function fm_readFolderLabelRulesFromUI() {
    const ruleRows = document.querySelectorAll('#folderLabelRules .folder-label-rule');
    const rawRules = Array.from(ruleRows).map((row) => ({
        folderName: row.querySelector('.folder-label-name').value,
        labelColor: row.querySelector('.folder-label-color').getAttribute('data-label-color')
    }));
    return fm_normalizeFolderLabelRules(rawRules);
}

function fm_normalizeHostLogLevel(level) {
    const normalized = (level || '').toString().toLowerCase();
    return FM_ALLOWED_HOST_LOG_LEVELS.indexOf(normalized) >= 0 ? normalized : 'info';
}

// Push selected host log level to ExtendScript runtime
function fm_applyHostLogLevel(level) {
    const normalized = fm_normalizeHostLogLevel(level);
    settings.hostLogLevel = normalized;

    csInterface.evalScript(fm_buildHostCall('FileManager_setLogLevel', [normalized]), (result) => {
        if (!result || result === 'EvalScript error.') {
            console.warn('Host log level update failed:', normalized);
            return;
        }

        try {
            const parsed = JSON.parse(result);
            if (parsed && parsed.success === true) {
                debugLog(`Host log level: ${parsed.logLevel || normalized}`, 'info');
            } else if (parsed && parsed.error) {
                console.warn('Host log level error:', parsed.error);
            }
        } catch (e) {
            console.warn('Host log level parse error:', e);
        }
    });

    return normalized;
}

// ============================================================================
// FILE-BASED SETTINGS STORAGE (persists across Premiere versions)
// ============================================================================
const fm_fs = require('fs');
const fm_path = require('path');
const fm_os = require('os');

/**
 * Get the path to the settings file (cross-platform)
 * macOS: ~/Library/Application Support/PremiereFileManager/settings.json
 * Windows: %APPDATA%/PremiereFileManager/settings.json
 */
function fm_getSettingsDir() {
    const platform = fm_os.platform();
    if (platform === 'darwin') {
        return fm_path.join(fm_os.homedir(), 'Library', 'Application Support', 'PremiereFileManager');
    } else {
        // Windows
        return fm_path.join(process.env.APPDATA || fm_os.homedir(), 'PremiereFileManager');
    }
}

function fm_getSettingsFilePath() {
    return fm_path.join(fm_getSettingsDir(), 'settings.json');
}

/**
 * Read settings from JSON file
 * Returns null if file doesn't exist or is invalid
 */
function fm_readSettingsFromFile() {
    try {
        const filePath = fm_getSettingsFilePath();
        if (fm_fs.existsSync(filePath)) {
            const data = fm_fs.readFileSync(filePath, 'utf8');
            return JSON.parse(data);
        }
    } catch (e) {
        console.error('Error reading settings file:', e);
    }
    return null;
}

/**
 * Write settings to JSON file
 */
function fm_writeSettingsToFile(settingsData) {
    try {
        const dir = fm_getSettingsDir();
        if (!fm_fs.existsSync(dir)) {
            fm_fs.mkdirSync(dir, { recursive: true });
        }
        const filePath = fm_getSettingsFilePath();
        fm_fs.writeFileSync(filePath, JSON.stringify(settingsData, null, 2), 'utf8');
        console.log('Settings saved to file:', filePath);
        return true;
    } catch (e) {
        console.error('Error writing settings file:', e);
        return false;
    }
}

// Debounced settings writer to reduce frequent disk writes during auto-import
let fm_settingsWriteDebounceTimer = null;
let fm_pendingSettingsWriteData = null;
const FM_SETTINGS_WRITE_DEBOUNCE_MS = 1500;

function fm_writeSettingsToFileDebounced(settingsData, delayMs = FM_SETTINGS_WRITE_DEBOUNCE_MS) {
    try {
        // Keep an immutable snapshot of the latest settings state
        fm_pendingSettingsWriteData = JSON.parse(JSON.stringify(settingsData));
    } catch (e) {
        fm_pendingSettingsWriteData = settingsData;
    }

    if (fm_settingsWriteDebounceTimer) {
        clearTimeout(fm_settingsWriteDebounceTimer);
    }

    fm_settingsWriteDebounceTimer = setTimeout(() => {
        fm_settingsWriteDebounceTimer = null;
        if (fm_pendingSettingsWriteData) {
            fm_writeSettingsToFile(fm_pendingSettingsWriteData);
            fm_pendingSettingsWriteData = null;
        }
    }, delayMs);

    return true;
}

// Flush debounced write before explicit save actions
function fm_flushDebouncedSettingsWrite() {
    if (fm_settingsWriteDebounceTimer) {
        clearTimeout(fm_settingsWriteDebounceTimer);
        fm_settingsWriteDebounceTimer = null;
    }

    if (fm_pendingSettingsWriteData) {
        fm_writeSettingsToFile(fm_pendingSettingsWriteData);
        fm_pendingSettingsWriteData = null;
    }
}

// Load settings from localStorage or persistent file
function loadSettings() {
    let migratedFromLocalStorage = false;
    let loadedSettings = null;
    let shouldPersistMergedDefaults = false;

    // First, try to load from JSON file (persistent across Premiere versions)
    const fileSettings = fm_readSettingsFromFile();

    if (fileSettings) {
        loadedSettings = fileSettings;
        console.log('Settings loaded from file:', fm_getSettingsFilePath());
    } else {
        // Fallback: migrate from localStorage
        const saved = localStorage.getItem('fileManagerSettings');
        if (saved) {
            try {
                loadedSettings = JSON.parse(saved);
                migratedFromLocalStorage = true;
                console.log('Settings migrated from localStorage');
            } catch (e) {
                console.error('Error loading settings from localStorage:', e);
            }
        }
    }

    if (loadedSettings) {
        // Merge new defaults with existing user values without removing manual additions
        const userBannedExtensions = Array.isArray(loadedSettings.bannedExtensions) ? loadedSettings.bannedExtensions : [];
        const normalizedUserBannedExtensions = fm_normalizeExtensionList(userBannedExtensions);
        const mergedBannedExtensions = fm_normalizeExtensionList([
            ...FM_DEFAULT_BANNED_EXTENSIONS,
            ...normalizedUserBannedExtensions
        ]);

        // Persist automatically when an update introduced missing default extensions
        if (mergedBannedExtensions.join('\n') !== normalizedUserBannedExtensions.join('\n')) {
            shouldPersistMergedDefaults = true;
        }

        // Merge saved settings with defaults
        settings = {
            ...settings, // Start with defaults
            ...loadedSettings, // Override with saved values
            bannedExtensions: mergedBannedExtensions,
            excludedFolderNames: loadedSettings.excludedFolderNames || settings.excludedFolderNames,
            excludedFolders: loadedSettings.excludedFolders || settings.excludedFolders,
            folderLabelRules: fm_normalizeFolderLabelRules(loadedSettings.folderLabelRules),
            folderBinRules: fm_normalizeFolderBinRules(loadedSettings.folderBinRules)
        };

        // Load language if saved
        if (settings.language && translations[settings.language]) {
            currentLang = settings.language;
            updateUILanguage();
        }
    } else {
        // First time use - ensure defaults
        settings.bannedExtensions = FM_DEFAULT_BANNED_EXTENSIONS.slice();
        console.log('First use: Applied default settings');

        // Save defaults to file immediately
        fm_writeSettingsToFile(settings);
    }

    // If migrated from localStorage, save to file
    if (migratedFromLocalStorage) {
        fm_writeSettingsToFile(settings);
        console.log('Migration complete: settings saved to persistent file storage');
    }

    // Save when new defaults were auto-added to existing settings
    if (shouldPersistMergedDefaults && !migratedFromLocalStorage) {
        fm_writeSettingsToFile(settings);
        console.log('Settings updated with new default banned extensions');
    }

    // Always sync back to localStorage as backup/legacy support
    localStorage.setItem('fileManagerSettings', JSON.stringify(settings));

    // Update UI fields with current settings (whether loaded or defaults)
    document.getElementById('rootFolder').value = settings.rootFolder || '';
    document.getElementById('rootFolderLevels').value = (typeof settings.rootFolderLevels === 'number') ? settings.rootFolderLevels : 0;
    document.getElementById('autoRelink').checked = settings.autoRelink !== false;
    document.getElementById('excludedFolders').value = (settings.excludedFolders || []).join('\n');
    document.getElementById('excludedFolderNames').value = (settings.excludedFolderNames || []).join('\n');
    document.getElementById('bannedExtensions').value = (settings.bannedExtensions || []).sort().join('\n');
    // Render saved label rules immediately, then refresh names and colors from Premiere asynchronously.
    fm_renderFolderLabelRules();
    fm_renderFolderBinRules();
    fm_refreshPremiereLabelDefinitions();
    document.getElementById('autoImport').checked = settings.autoImport || false;
    document.getElementById('autoImportInterval').value = settings.autoImportInterval || 30;
    document.getElementById('hostLogLevel').value = fm_normalizeHostLogLevel(settings.hostLogLevel);

    // Set language selectors (both header and settings)
    const langSelect = document.getElementById('languageSelect');
    const headerLangSelect = document.getElementById('headerLanguageSelect');
    const currentLangValue = settings.language || 'en';

    if (langSelect) {
        langSelect.value = currentLangValue;
    }
    if (headerLangSelect) {
        headerLangSelect.value = currentLangValue;
    }

    // Apply host logging level at startup from persisted settings
    fm_applyHostLogLevel(settings.hostLogLevel);
}

// Save settings to persistent storage
function saveSettings() {
    settings.rootFolder = document.getElementById('rootFolder').value;
    settings.rootFolderLevels = parseInt(document.getElementById('rootFolderLevels').value) || 0;
    settings.autoRelink = document.getElementById('autoRelink').checked;

    // Parse excluded folders
    const excludedFoldersText = document.getElementById('excludedFolders').value;
    settings.excludedFolders = excludedFoldersText
        .split('\n')
        .map(f => f.trim())
        .filter(f => f !== '');

    // Parse excluded folder names
    const excludedFolderNamesText = document.getElementById('excludedFolderNames').value;
    settings.excludedFolderNames = excludedFolderNamesText
        .split('\n')
        .map(f => f.trim())
        .filter(f => f !== '');

    // Persist only valid folder-name-to-label mappings from the settings editor.
    settings.folderLabelRules = fm_readFolderLabelRulesFromUI();
    settings.folderBinRules = fm_readFolderBinRulesFromUI();

    // Parse banned extensions
    const bannedExtensionsText = document.getElementById('bannedExtensions').value;
    settings.bannedExtensions = fm_normalizeExtensionList(bannedExtensionsText
        .split('\n')
        .map(ext => ext.trim())
        .filter(ext => ext !== ''));

    settings.autoImport = document.getElementById('autoImport').checked;
    settings.autoImportInterval = parseInt(document.getElementById('autoImportInterval').value) || 30;
    settings.hostLogLevel = fm_normalizeHostLogLevel(document.getElementById('hostLogLevel').value);

    // Apply host log level immediately so diagnostics follow current configuration
    fm_applyHostLogLevel(settings.hostLogLevel);

    // Handle language change
    const newLang = document.getElementById('languageSelect').value;
    if (newLang !== settings.language) {
        changeLanguage(newLang);
    }

    // Ensure no delayed write remains before explicit save
    fm_flushDebouncedSettingsWrite();

    // Save to persistent file storage
    fm_writeSettingsToFile(settings);
    // Also save to localStorage as backup
    localStorage.setItem('fileManagerSettings', JSON.stringify(settings));

    showStatus(t('status.saved'), 'success');

    // Refresh project info to update displayed root folder
    getProjectInfo();

    // Restart auto-import if enabled
    if (settings.autoImport) {
        startAutoImport();
    } else {
        stopAutoImport();
    }

    closeSettings();
}

// Auto-add extensions flagged as truly incompatible by host import diagnostics
function fm_applySuggestedBannedExtensions(importResults, contextLabel) {
    if (!Array.isArray(importResults) || importResults.length === 0) {
        return [];
    }

    const currentBanned = fm_normalizeExtensionList(settings.bannedExtensions || []);
    const suggested = [];

    importResults.forEach((result) => {
        if (!result || result.success !== false) {
            return;
        }

        // Only add when host explicitly classified as incompatible format
        if (result.incompatibleFormat !== true) {
            return;
        }

        const normalizedSuggestion = fm_normalizeExtensionList([result.suggestedBanExtension || '']);
        if (normalizedSuggestion.length === 0) {
            return;
        }

        suggested.push(normalizedSuggestion[0]);
    });

    if (suggested.length === 0) {
        return [];
    }

    const merged = fm_normalizeExtensionList([
        ...currentBanned,
        ...suggested
    ]);

    const added = merged.filter((ext) => currentBanned.indexOf(ext) === -1);
    if (added.length === 0) {
        return [];
    }

    settings.bannedExtensions = merged;
    fm_writeSettingsToFileDebounced(settings);
    localStorage.setItem('fileManagerSettings', JSON.stringify(settings));

    // Keep settings UI in sync when panel is open
    const bannedExtensionsField = document.getElementById('bannedExtensions');
    if (bannedExtensionsField) {
        bannedExtensionsField.value = merged.join('\n');
    }

    debugLog(`Banlist auto-mise à jour (${contextLabel || 'import'}): ${added.join(', ')}`, 'warning');
    return added;
}

// Show status message
function showStatus(message, type = 'success') {
    const statusEl = document.getElementById('statusMessage');
    statusEl.textContent = message;
    statusEl.className = 'status-message visible ' + type;

    setTimeout(() => {
        statusEl.classList.remove('visible');
    }, 5000);
}

// Show/hide progress
function showProgress() {
    const progressSection = document.getElementById('progressSection');
    if (progressSection) {
        progressSection.classList.add('visible');
    } else {
        console.warn('progressSection not found');
    }
}

function hideProgress() {
    const progressSection = document.getElementById('progressSection');
    if (progressSection) {
        progressSection.classList.remove('visible');
    }
}

function updateProgress(percent, message) {
    const progressBar = document.getElementById('progressBar');
    const progressText = document.getElementById('progressText');

    if (progressBar) {
        progressBar.style.width = percent + '%';
    }
    if (progressText && message) {
        progressText.textContent = message;
    }
}

// Get project info
function getProjectInfo() {
    const levels = (typeof settings.rootFolderLevels === 'number') ? settings.rootFolderLevels : 0;
    console.log('getProjectInfo called with levels:', levels);
    csInterface.evalScript(fm_buildHostCall('FileManager_getProjectInfo', [levels]), (result) => {
        try {
            const info = JSON.parse(result);

            if (info.error) {
                showStatus('Erreur: ' + info.error, 'error');
                return;
            }

            console.log('Project root:', info.projectRoot);
            // Accept the host's canonical field names as well as legacy names used by older builds.
            document.getElementById('projectName').textContent = info.projectName || info.name || '-';
            document.getElementById('projectRoot').textContent = info.projectRoot || info.rootPath || '-';
        } catch (e) {
            console.error('getProjectInfo parse error:', e);
            showStatus('Erreur lors de la récupération des informations du projet', 'error');
        }
    });
}

// Unified analysis - scans for both import and export
let importFiles = [];
let exportFiles = [];

function analyzeAll() {
    try {
        console.log('analyzeAll called');

        const analyzeBtn = document.getElementById('analyzeBtn');
        if (!analyzeBtn) {
            console.error('Bouton Analyser introuvable!');
            return;
        }

        analyzeBtn.disabled = true;
        // Keep the temporary label in the currently selected interface language.
        analyzeBtn.innerHTML = `<span>${t('status.analyzing')}</span>`;

        console.log('Calling showProgress...');
        showProgress();
        console.log('Calling updateProgress...');
        updateProgress(0, t('status.analyzing'));

        // Use the EXACT same approach as auto-import which works
        const rootPath = settings.rootFolder || ''; // The shared host-call builder escapes paths safely for ExtendScript.
        const levels = settings.rootFolderLevels || 0;
        const excludedFolders = JSON.stringify(settings.excludedFolders || []);
        const bannedExtensions = JSON.stringify(settings.bannedExtensions || []);
        const excludedFolderNames = JSON.stringify(settings.excludedFolderNames || []);

        console.log('Preparing import script...');
        // First, scan for import files (same as auto-import)
        const importScript = fm_buildHostCall('FileManager_scanForNewFiles', [rootPath, excludedFolders, bannedExtensions, excludedFolderNames, levels]);

        console.log('PROJECT ROOT FOR IMPORT:', rootPath);
        console.log('Calling evalScript for import...');
        csInterface.evalScript(importScript, (importResult) => {
            console.log('Import scan result:', importResult);

            try {
                const importData = JSON.parse(importResult);

                // Display debug information in UI
                if (importData.debug) {
                    let debugHTML = '<strong>=== DEBUG INFO - IMPORT ===</strong>\n\n';
                    debugHTML += `Project Root: ${importData.debug.projectRoot}\n`;
                    debugHTML += `Files in project (total): ${importData.debug.totalInProject}\n`;
                    debugHTML += `Files scanned (total): ${importData.debug.totalScanned}\n`;
                    debugHTML += `Files detected as NEW: ${importData.newFiles ? importData.newFiles.length : 0}\n\n`;

                    debugHTML += '--- Sample PROJECT files (relative paths) ---\n';
                    if (importData.debug.sampleProjectFiles && importData.debug.sampleProjectFiles.length > 0) {
                        importData.debug.sampleProjectFiles.forEach((file, i) => {
                            debugHTML += `  ${i + 1}. ${file}\n`;
                        });
                    } else {
                        debugHTML += '  (no files in project)\n';
                    }

                    debugHTML += '\n--- Sample SCANNED files ---\n';
                    if (importData.debug.sampleScannedFiles && importData.debug.sampleScannedFiles.length > 0) {
                        importData.debug.sampleScannedFiles.forEach((file, i) => {
                            debugHTML += `  ${i + 1}. Absolute: ${file.absolute}\n`;
                            debugHTML += `     Relative: ${file.relative}\n`;
                        });
                    } else {
                        debugHTML += '  (no files scanned)\n';
                    }

                    // Display in UI
                    const debugSection = document.getElementById('debugSection');
                    const debugContent = document.getElementById('debugContent');
                    if (debugSection && debugContent) {
                        // Find the inner div for content
                        const debugInnerDiv = debugContent.querySelector('div') || debugContent;
                        debugInnerDiv.textContent = debugHTML;
                        debugSection.classList.remove('hidden');
                        debugSection.classList.add('visible');
                        // Keep it collapsed by default
                        debugContent.style.display = 'none';
                    }

                    // Also log to console if available
                    console.log('========================================');
                    console.log('=== DEBUG INFO - IMPORT ===');
                    console.log('========================================');
                    console.log('Project Root:', importData.debug.projectRoot);
                    console.log('Files in project (total):', importData.debug.totalInProject);
                    console.log('Files scanned (total):', importData.debug.totalScanned);
                    console.log('Files detected as NEW:', importData.newFiles ? importData.newFiles.length : 0);
                    console.log('---');
                    console.log('Sample PROJECT files (relative paths):');
                    if (importData.debug.sampleProjectFiles) {
                        importData.debug.sampleProjectFiles.forEach((file, i) => {
                            console.log(`  ${i + 1}. ${file}`);
                        });
                    }
                    console.log('---');
                    console.log('Sample SCANNED files:');
                    if (importData.debug.sampleScannedFiles) {
                        importData.debug.sampleScannedFiles.forEach((file, i) => {
                            console.log(`  ${i + 1}. Absolute: ${file.absolute}`);
                            console.log(`     Relative: ${file.relative}`);
                        });
                    }
                    console.log('========================================');
                }

                // Check if the result indicates an error from the ExtendScript side
                if (importData && importData.error) {
                    showStatus('Erreur lors de l\'analyse des fichiers à importer: ' + importData.error, 'error');
                    importFiles = []; // Ensure importFiles is empty on error
                } else if (importData && Array.isArray(importData.newFiles)) {
                    importFiles = importData.newFiles;
                    console.log(`${importFiles.length} fichiers trouvés pour l'importation.`);
                } else {
                    // This case handles unexpected formats, but doesn't necessarily mean an error
                    // if newFiles is just an empty array or missing.
                    console.warn('Scan for new files returned unexpected format or no files:', importData);
                    importFiles = [];
                }
            } catch (e) {
                console.error('Import scan parse error:', e);
                showStatus('Erreur lors de l\'analyse des fichiers à importer (parsing): ' + e.message, 'error');
                importFiles = [];
            }

            updateProgress(50, 'Scan export...');

            // Then scan for export files
            const exportScript = fm_buildHostCall('FileManager_getFilesToSync', [rootPath, excludedFolders, levels]);

            console.log('Calling evalScript for export...');
            csInterface.evalScript(exportScript, (exportResult) => {
                console.log('Export scan result:', exportResult);

                try {
                    const exportData = JSON.parse(exportResult);
                    exportFiles = exportData.filesToSync || [];
                    console.log('Export files:', exportFiles.length);
                } catch (e) {
                    console.error('Export parse error:', e);
                    exportFiles = [];
                }

                // Done - display results
                updateProgress(100, t('status.completed'));
                hideProgress();

                analyzeBtn.disabled = false;
                analyzeBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="12" cy="12" r="3" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg><span>${t('buttons.analyze')}</span>`;

                console.log('Displaying results...');
                displayDualResults();

                // Show appropriate status message
                if (importFiles.length === 0 && exportFiles.length === 0) {
                    showStatus(t('status.noFilesToSync'), 'success');
                } else {
                    showStatus(`${importFiles.length} ${t('status.toImport')}, ${exportFiles.length} ${t('status.toExport')}`, 'success');
                }
            });
        });
    } catch (error) {
        console.error('analyzeAll error:', error);
        showStatus('Erreur: ' + error.message, 'error');
    }
}

// Display results in dual columns
function displayDualResults() {
    const resultsSection = document.getElementById('resultsSection');
    if (!resultsSection) {
        console.error('resultsSection introuvable dans le HTML!');
        return;
    }

    const importFilesList = document.getElementById('importFilesList');
    const exportFilesList = document.getElementById('exportFilesList');

    if (!importFilesList || !exportFilesList) {
        console.error('importFilesList ou exportFilesList introuvable!');
        return;
    }

    // Show results section
    resultsSection.classList.add('visible');

    // Display import files
    importFilesList.innerHTML = '';
    if (importFiles.length === 0) {
        importFilesList.innerHTML = `<div class="empty-state"><p>${t('results.emptyImport')}</p></div>`;
    } else {
        importFiles.forEach((file, index) => {
            const fileItem = document.createElement('div');
            fileItem.className = 'file-item';

            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.id = `import-file-${index}`;
            checkbox.checked = true;
            checkbox.setAttribute('data-index', index);
            checkbox.addEventListener('change', updateImportCount);

            const fileDetails = document.createElement('div');
            fileDetails.className = 'file-details';
            fileDetails.innerHTML = `
                <div class="file-name">${escapeHtml(file.name)}</div>
                <div class="file-bin">📁 ${escapeHtml(file.binPath || t('labels.binDefault'))}</div>
                <div class="file-path">${escapeHtml(file.path || '')}</div>
            `;

            fileItem.appendChild(checkbox);
            fileItem.appendChild(fileDetails);
            importFilesList.appendChild(fileItem);
        });
    }

    // Display export files
    exportFilesList.innerHTML = '';
    if (exportFiles.length === 0) {
        exportFilesList.innerHTML = `<div class="empty-state"><p>${t('results.emptyExport')}</p></div>`;
    } else {
        // Display export files (right column)
        exportFiles.forEach((file, index) => {
            const fileItem = document.createElement('div');
            fileItem.className = 'file-item';

            const checkbox = document.createElement('input');
            checkbox.type = 'checkbox';
            checkbox.id = `export-file-${index}`;
            checkbox.checked = true; // Keep checked by default as per original behavior
            checkbox.setAttribute('data-index', index); // Keep data-index as per original behavior
            checkbox.addEventListener('change', updateExportCount);

            const label = document.createElement('label');
            label.htmlFor = `export-file-${index}`;

            const fileName = document.createElement('div');
            fileName.className = 'file-name';

            // Check if file exists (offline indicator)
            const fileExists = window.cep && window.cep.fs ?
                window.cep.fs.stat(file.currentPath).err === 0 : true;

            if (!fileExists) {
                fileName.innerHTML = `${escapeHtml(file.name)} <span class="offline-badge">(${t('labels.offline')})</span>`;
            } else {
                fileName.textContent = escapeHtml(file.name); // Escape HTML for file name
            }

            const fileBin = document.createElement('div'); // Add file-bin as per original
            fileBin.className = 'file-bin';
            fileBin.innerHTML = `📁 ${escapeHtml(file.binPath || t('labels.binDefault'))}`;

            const filePath = document.createElement('div');
            filePath.className = 'file-path';
            filePath.textContent = `${t('labels.current')}: ${escapeHtml(file.currentPath || '')}`; // Escape HTML for file path

            label.appendChild(fileName);
            label.appendChild(fileBin); // Append file-bin
            label.appendChild(filePath);

            fileItem.appendChild(checkbox);
            fileItem.appendChild(label);
            exportFilesList.appendChild(fileItem);
        });
    }

    updateImportCount();
    updateExportCount();
}

// Update file counts
function updateImportCount() {
    const checked = document.querySelectorAll('#importFilesList input[type="checkbox"]:checked').length;
    document.getElementById('importCount').textContent = checked;
    document.getElementById('importBtn').disabled = checked === 0;
}

function updateExportCount() {
    const checked = document.querySelectorAll('#exportFilesList input[type="checkbox"]:checked').length;
    document.getElementById('exportCount').textContent = checked;
    document.getElementById('exportBtn').disabled = checked === 0;
}

// Build relink requests for newly copied files and for verified copies already present at their destination.
function fm_buildConsolidationRelinkList(sourceFiles, copyResults) {
    return (copyResults || []).map((result, index) => {
        const sourceFile = (sourceFiles || [])[index];
        if (!sourceFile || !result || !result.success) {
            return null;
        }

        if (result.skipped) {
            try {
                const sourceStats = fm_fs.statSync(sourceFile.currentPath);
                const targetStats = fm_fs.statSync(sourceFile.targetPath);
                if (!sourceStats.isFile() || !targetStats.isFile() || sourceStats.size !== targetStats.size) {
                    debugLog(`[Consolidation] Relink skipped for ${sourceFile.name}: destination verification failed`, 'warning');
                    return null;
                }
                debugLog(`[Consolidation] Existing destination verified for relink: ${sourceFile.name}`, 'info');
            } catch (error) {
                debugLog(`[Consolidation] Relink skipped for ${sourceFile.name}: ${error.message}`, 'warning');
                return null;
            }
        }

        return {
            name: sourceFile.name,
            oldPath: sourceFile.currentPath,
            newPath: sourceFile.targetPath
        };
    }).filter(Boolean);
}

// Relink every copied or verified existing destination through the established Premiere batch operation.
async function fm_relinkConsolidatedFiles(sourceFiles, copyResults) {
    const relinkList = fm_buildConsolidationRelinkList(sourceFiles, copyResults);
    if (relinkList.length === 0) {
        return [];
    }

    const rawResult = await fm_evalScriptPromise(fm_buildHostCall('FileManager_batchRelinkMedia', [JSON.stringify(relinkList)]));
    try {
        const result = JSON.parse(rawResult);
        const relinkResults = Array.isArray(result.results) ? result.results : [];
        debugLog(`[Consolidation] ${relinkResults.filter((entry) => entry.success).length}/${relinkList.length} média(s) relié(s)`, 'info');
        return relinkResults;
    } catch (error) {
        debugLog(`[Consolidation] Relink result could not be read: ${rawResult}`, 'warning');
        return [];
    }
}

// Export selected files
async function exportSelected() {
    const selectedFiles = exportFiles.filter((_, index) => {
        const checkbox = document.getElementById(`export-file-${index}`);
        return checkbox && checkbox.checked;
    });

    if (selectedFiles.length === 0) {
        showStatus('Aucun fichier sélectionné', 'warning');
        return;
    }

    const exportBtn = document.getElementById('exportBtn');
    exportBtn.disabled = true;

    // Keep auto-import idle until every copied file has been relinked in Premiere.
    fm_beginConsolidation();

    // Show consolidation progress section
    showConsolidationProgress(selectedFiles.length);

    try {
        // Prepare file list for copying (same format as old synchronizeFiles)
        const filesToCopy = selectedFiles.map(file => ({
            name: file.name,
            source: file.currentPath,
            destination: file.targetPath
        }));

        const startTime = Date.now();

        // Use the Node.js copyFiles function from fileOperations.js
        const results = await copyFiles(filesToCopy, (progress) => {
            updateConsolidationProgress(progress.current, progress.total, filesToCopy[progress.current - 1]?.name || '', startTime);
        });

        // Ensure results is an array
        if (!Array.isArray(results)) {
            console.error('copyFiles did not return an array:', results);
            throw new Error('Export failed: invalid results format');
        }

        // Relink media in Premiere Pro to point to new location
        if (settings.autoRelink) {
            updateConsolidationProgressText('Liaison des médias...');
            await fm_relinkConsolidatedFiles(selectedFiles, results);
        }

        // Hide progress after short delay
        setTimeout(() => {
            hideConsolidationProgress();
        }, 1000);

        const successCount = results.filter(r => r.success).length;
        const skippedCount = results.filter(r => r.skipped).length;
        const errorCount = results.filter(r => !r.success).length;

        if (errorCount === 0) {
            showStatus(`Export terminé: ${successCount} fichier(s) copié(s), ${skippedCount} ignoré(s)`, 'success');
        } else {
            showStatus(`Export terminé avec ${errorCount} erreur(s)`, 'warning');
        }

        exportBtn.disabled = false;

        // Refresh analysis
        analyzeAll();

    } catch (e) {
        console.error('Export error:', e);
        showStatus('Erreur lors de l\'export: ' + e.message, 'error');
        exportBtn.disabled = false;
        hideConsolidationProgress();
    } finally {
        // Resume normal auto-import checks only after this consolidation is fully complete.
        fm_endConsolidation();
    }
}

// Consolidation Progress Functions
function showConsolidationProgress(totalFiles) {
    const section = document.getElementById('consolidationProgress');
    if (section) {
        section.classList.remove('hidden');
        updateConsolidationProgress(0, totalFiles, 'Préparation...', Date.now());
    }
}

function hideConsolidationProgress() {
    const section = document.getElementById('consolidationProgress');
    if (section) {
        section.classList.add('hidden');
    }
}

function updateConsolidationProgress(current, total, currentFileName, startTime) {
    const barFill = document.getElementById('consolidationBarFill');
    const percent = document.getElementById('consolidationPercent');
    const stats = document.getElementById('consolidationStats');
    const currentFile = document.getElementById('consolidationCurrentFile');
    const speed = document.getElementById('consolidationSpeed');

    const percentValue = total > 0 ? Math.round((current / total) * 100) : 0;

    if (barFill) barFill.style.width = percentValue + '%';
    if (percent) percent.textContent = percentValue + '%';
    if (stats) stats.textContent = `${current} / ${total} fichiers`;
    if (currentFile) currentFile.textContent = currentFileName || 'En attente...';

    // Calculate speed
    if (speed && startTime && current > 0) {
        const elapsed = (Date.now() - startTime) / 1000;
        const filesPerSecond = current / elapsed;
        const remaining = total - current;
        const eta = remaining > 0 ? Math.round(remaining / filesPerSecond) : 0;

        if (eta > 60) {
            speed.textContent = `~${Math.round(eta / 60)} min restantes`;
        } else if (eta > 0) {
            speed.textContent = `~${eta}s restantes`;
        } else {
            speed.textContent = 'Finalisation...';
        }
    }
}

function updateConsolidationProgressText(message) {
    const currentFile = document.getElementById('consolidationCurrentFile');
    if (currentFile) currentFile.textContent = message;
}

// Escape HTML
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// Keep the latest read-only structure analysis so both directions act on the exact reviewed items.
let fm_structureItems = [];

// Switch between the existing media workflow and the independent structure workflow.
function fm_setActivePanelTab(tabName) {
    const isStructure = tabName === 'structure';
    const mediaTab = document.getElementById('mediaTabBtn');
    const structureTab = document.getElementById('structureTabBtn');
    const structureSection = document.getElementById('structureSection');

    document.body.setAttribute('data-active-tab', isStructure ? 'structure' : 'media');
    mediaTab.classList.toggle('active', !isStructure);
    mediaTab.setAttribute('aria-selected', String(!isStructure));
    structureTab.classList.toggle('active', isStructure);
    structureTab.setAttribute('aria-selected', String(isStructure));
    structureSection.hidden = !isStructure;
}

// Render one safe, selectable discrepancy row with both Premiere and disk locations side by side.
function fm_createStructureRow(item, index) {
    const row = document.createElement('div');
    const checkbox = document.createElement('input');
    const mode = document.createElement('span');
    const name = document.createElement('span');
    const premiere = document.createElement('span');
    const disk = document.createElement('span');
    const canSyncToDisk = item.diskSyncNeeded && item.sourceExists && !item.targetExists;
    const canSyncToPremiere = item.premiereSyncNeeded;

    row.className = 'structure-row' + (item.targetExists ? ' conflict' : '');
    checkbox.type = 'checkbox';
    checkbox.id = `structure-${index}`;
    checkbox.checked = canSyncToDisk || canSyncToPremiere;
    checkbox.disabled = !(canSyncToDisk || canSyncToPremiere);
    checkbox.dataset.index = String(index);
    checkbox.addEventListener('change', fm_updateStructureCounts);

    mode.className = 'structure-cell structure-mode';
    name.className = 'structure-cell file-name';
    premiere.className = 'structure-cell structure-location';
    disk.className = 'structure-cell structure-location';
    mode.textContent = [item.diskSyncNeeded ? t('structure.premiereToDisk') : '', item.premiereSyncNeeded ? t('structure.diskToPremiere') : ''].filter(Boolean).join(' · ');
    name.textContent = item.name;
    premiere.textContent = item.binPath || t('labels.binDefault');
    disk.textContent = item.external
        ? `Externe : ${item.currentPath}`
        : (item.diskFolderPath || t('labels.binDefault'));
    if (item.targetExists) {
        disk.textContent += ` · ${t('structure.destinationConflict')}`;
    }
    row.appendChild(checkbox);
    row.appendChild(mode);
    row.appendChild(name);
    row.appendChild(premiere);
    row.appendChild(disk);
    return row;
}

// Rebuild one concise discrepancy list after an analysis or after the external-media option changes.
function fm_renderStructureResults() {
    const structureList = document.getElementById('structureList');
    const visibleItems = fm_structureItems.filter((item) => item.premiereSyncNeeded || item.diskSyncNeeded);

    structureList.innerHTML = '';
    if (visibleItems.length === 0) {
        structureList.innerHTML = `<div class="empty-state"><p>${escapeHtml(t('structure.empty'))}</p></div>`;
    } else {
        visibleItems.forEach((item) => structureList.appendChild(fm_createStructureRow(item, fm_structureItems.indexOf(item))));
    }

    document.getElementById('structureResults').hidden = false;
    fm_updateStructureCounts();
}

// Update both action labels from the same selected rows and their valid direction.
function fm_updateStructureCounts() {
    const selectedItems = Array.from(document.querySelectorAll('#structureList input:checked'))
        .map((checkbox) => fm_structureItems[Number(checkbox.dataset.index)])
        .filter(Boolean);
    const diskCount = selectedItems.filter((item) => item.diskSyncNeeded && item.sourceExists && !item.targetExists).length;
    const premiereCount = selectedItems.filter((item) => item.premiereSyncNeeded).length;
    document.getElementById('structureDiskCount').textContent = String(diskCount);
    document.getElementById('structurePremiereCount').textContent = String(premiereCount);
    document.getElementById('syncToDiskBtn').disabled = diskCount === 0;
    document.getElementById('syncToPremiereBtn').disabled = premiereCount === 0;
}

// Get selected reviewed rows, avoiding a fresh scan between review and action.
function fm_getSelectedStructureItems(direction) {
    return Array.from(document.querySelectorAll('#structureList input:checked'))
        .map((checkbox) => fm_structureItems[Number(checkbox.dataset.index)])
        .filter((item) => item && (direction === 'disk'
            ? item.diskSyncNeeded && item.sourceExists && !item.targetExists
            : item.premiereSyncNeeded));
}

// Fall back to the long-standing project scanner if Premiere has not yet reloaded the updated host script.
async function fm_analyzeStructureWithClientFallback() {
    const rawInfo = await fm_evalScriptPromise(fm_buildHostCall('FileManager_getProjectInfo', [settings.rootFolderLevels || 0]));
    const projectInfo = JSON.parse(rawInfo);
    if (projectInfo.error) {
        throw new Error(projectInfo.error);
    }
    const projectRoot = settings.rootFolder || projectInfo.rootPath || projectInfo.projectRoot;
    if (!projectRoot) {
        throw new Error('Impossible de déterminer le dossier racine du projet.');
    }

    const rawProject = await fm_evalScriptPromise('analyzeProject()');
    const project = JSON.parse(rawProject);
    if (project.error) {
        throw new Error(project.error);
    }

    // Resolve aliases and macOS volume casing before comparing relative locations.
    const fm_decodeFilePath = (value) => {
        const rawValue = String(value || '');
        const withoutFileUri = rawValue.replace(/^file:\/\/(localhost)?\/?/i, '/');
        try {
            return decodeURI(withoutFileUri);
        } catch (error) {
            return withoutFileUri;
        }
    };
    const fm_resolveExistingPath = (value) => {
        const resolvedPath = fm_path.resolve(fm_decodeFilePath(value));
        try {
            return fm_fs.realpathSync(resolvedPath);
        } catch (error) {
            return resolvedPath;
        }
    };
    const resolvedRoot = fm_resolveExistingPath(projectRoot);
    const isWindows = fm_os.platform() === 'win32';
    const comparable = (value) => {
        const normalized = fm_path.resolve(String(value || '')).replace(/\\/g, '/');
        return isWindows ? normalized.toLowerCase() : normalized;
    };
    const items = (project.files || []).map((media) => {
        const sourcePath = fm_resolveExistingPath(media.path);
        const sourceName = fm_path.basename(sourcePath);
        const diskFolder = fm_path.relative(resolvedRoot, fm_path.dirname(sourcePath)).replace(/\\/g, '/');
        const isExternal = diskFolder === '..' || diskFolder.indexOf('../') === 0 || fm_path.isAbsolute(diskFolder);
        if (isExternal) {
            return null;
        }
        const binPath = String(media.binPath || '').replace(/\\/g, '/');
        const targetPath = fm_path.join(resolvedRoot, ...binPath.split('/').filter(Boolean), sourceName);
        const sameDiskPath = comparable(sourcePath) === comparable(targetPath);
        const structureItem = {
            name: sourceName,
            nodeId: media.nodeId || '',
            currentPath: sourcePath,
            binPath: binPath,
            diskFolderPath: diskFolder,
            external: false,
            targetPath: targetPath,
            targetBinPath: diskFolder,
            diskSyncNeeded: !sameDiskPath,
            premiereSyncNeeded: binPath.toLowerCase() !== diskFolder.toLowerCase(),
            targetExists: !sameDiskPath && fm_fs.existsSync(targetPath),
            sourceExists: fm_fs.existsSync(sourcePath)
        };
        // Keep per-file facts in the built-in debug console for real-project diagnosis.
        debugLog(`[Structure] ${sourceName} | Premiere=${binPath || 'Racine'} | Disque=${diskFolder || 'Racine'} | P→D=${structureItem.diskSyncNeeded} | D→P=${structureItem.premiereSyncNeeded}`, 'info');
        return structureItem;
    }).filter(Boolean);

    return { projectRoot: resolvedRoot, items: items, ignoredBannedCount: 0 };
}

// Ask Premiere for its bin/media topology and calculate discrepancies in the host script.
async function fm_analyzeStructure() {
    const analyzeButton = document.getElementById('analyzeStructureBtn');
    analyzeButton.disabled = true;
    analyzeButton.textContent = t('structure.analyzing');
    try {
        // Keep structure comparison in the panel: it avoids loading new logic into Premiere's fragile ExtendScript engine.
        const result = await fm_analyzeStructureWithClientFallback();
        if (result.error) {
            throw new Error(result.error);
        }
        const analyzedItems = Array.isArray(result.items) ? result.items : [];
        fm_structureItems = analyzedItems.filter((item) => !fm_isStructureExtensionBanned(item));
        fm_renderStructureResults();
        const ignoredBannedCount = analyzedItems.length - fm_structureItems.length;
        showStatus(`${fm_structureItems.length} média(s) vérifié(s)${ignoredBannedCount ? ` · ${ignoredBannedCount} extension(s) bannie(s) ignorée(s)` : ''}`, 'success');
    } catch (error) {
        console.error('Structure analysis error:', error);
        showStatus(`Erreur d'analyse de structure : ${error.message}`, 'error');
    } finally {
        analyzeButton.disabled = false;
        analyzeButton.textContent = t('structure.analyze');
    }
}

// Reuse the configured extension ban list before structure results reach the UI.
function fm_isStructureExtensionBanned(item) {
    const filePath = String((item && (item.currentPath || item.name)) || '').toLowerCase();
    const extensionMatch = filePath.match(/(\.[^./\\]+)$/);
    const extension = extensionMatch ? extensionMatch[1] : '';
    return (settings.bannedExtensions || []).some((value) => {
        const normalized = String(value || '').trim().toLowerCase();
        return normalized && (normalized.charAt(0) === '.' ? normalized : `.${normalized}`) === extension;
    });
}

// Remove an original only after its destination has been copied and relinked successfully.
function fm_removeMovedStructureSources(items) {
    return (items || []).map((item) => {
        try {
            const sourcePath = fm_path.resolve(item.currentPath);
            const destinationPath = fm_path.resolve(item.targetPath);
            if (sourcePath === destinationPath) {
                throw new Error('Source and destination are identical');
            }
            const sourceStats = fm_fs.statSync(sourcePath);
            const destinationStats = fm_fs.statSync(destinationPath);
            if (!sourceStats.isFile() || !destinationStats.isFile() || sourceStats.size !== destinationStats.size) {
                throw new Error('Destination verification failed');
            }
            fm_fs.unlinkSync(sourcePath);
            debugLog(`[Structure] Source removed after relink: ${sourcePath}`, 'info');
            return { name: item.name, success: true };
        } catch (error) {
            debugLog(`[Structure] Source retained: ${item.currentPath} (${error.message})`, 'warning');
            return { name: item.name, success: false, error: error.message };
        }
    });
}

// Only a move across volumes needs to copy data; locked files must first release Premiere's references.
function fm_canCopyAfterNativeStructureMoveFailure(error) {
    if (!error) {
        return false;
    }
    return error.code === 'EXDEV';
}

// Retry Win32 without Node's replace-existing flag; never copy or overwrite here.
function fm_windowsStructureRename(sourcePath, destinationPath) {
    // Base64 keeps quotes, shell characters and Unicode filenames out of executable code.
    const payload = Buffer.from(JSON.stringify([sourcePath, destinationPath]), 'utf8').toString('base64');
    const script = `
$ErrorActionPreference = 'Stop'
try {
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class FMStructureMove {
    // Flags zero forbids replacement and cross-volume copying.
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    public static extern bool MoveFileExW(string source, string destination, uint flags);
}
'@
    $paths = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${payload}')) | ConvertFrom-Json
    $ok = [FMStructureMove]::MoveFileExW($paths[0], $paths[1], 0)
    $win32 = [Runtime.InteropServices.Marshal]::GetLastWin32Error()
    @{ success = $ok; win32 = $win32 } | ConvertTo-Json -Compress
} catch { @{ success = $false; error = $_.Exception.Message } | ConvertTo-Json -Compress }
`;
    return new Promise((resolve, reject) => {
        const executable = fm_path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
        require('child_process').execFile(executable, ['-NoLogo', '-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { windowsHide: true }, (error, stdout) => {
            try {
                if (error) { throw error; }
                const result = JSON.parse(stdout.trim());
                if (!result.success) {
                    const failure = new Error(result.error || `Windows move failed (Win32 ${result.win32})`);
                    failure.code = ({ 17: 'EXDEV', 32: 'EBUSY', 33: 'EBUSY', 5: 'EACCES', 80: 'EEXIST', 183: 'EEXIST' })[result.win32] || 'EIO';
                    throw failure;
                }
                resolve();
            } catch (failure) { reject(failure); }
        });
    });
}

// Use the same Windows fallback when restoring a move after a failed relink.
async function fm_renameStructureFile(sourcePath, destinationPath) {
    try {
        fm_fs.renameSync(sourcePath, destinationPath);
    } catch (error) {
        if (process.platform !== 'win32' || !['EBUSY', 'EPERM', 'EACCES'].includes(error.code)) { throw error; }
        debugLog(`[Structure] Node rename blocked (${error.code}); trying Windows move without copy`, 'info');
        await fm_windowsStructureRename(sourcePath, destinationPath);
        debugLog('[Structure] Windows move succeeded without copying media data', 'info');
    }
}

// Move one file with a filesystem rename when source and destination share a volume.
async function fm_tryNativeStructureMove(item, deferWindowsRetry = false) {
    try {
        const sourcePath = fm_path.resolve(item.currentPath);
        const destinationPath = fm_path.resolve(item.targetPath);
        if (sourcePath === destinationPath) {
            throw new Error('Source and destination are identical');
        }
        if (!fm_fs.existsSync(sourcePath) || !fm_fs.statSync(sourcePath).isFile()) {
            throw new Error('Source file is unavailable');
        }
        if (fm_fs.existsSync(destinationPath)) {
            throw new Error('Destination already exists');
        }
        fm_fs.mkdirSync(fm_path.dirname(destinationPath), { recursive: true });
        if (deferWindowsRetry) { fm_fs.renameSync(sourcePath, destinationPath); }
        else { await fm_renameStructureFile(sourcePath, destinationPath); }
        debugLog(`[Structure] Native move: ${sourcePath} -> ${destinationPath}`, 'info');
        return { item, success: true, mode: 'native' };
    } catch (error) {
        if (process.platform === 'win32' && ['EBUSY', 'EPERM', 'EACCES'].includes(error.code)) {
            debugLog(`[Structure] File locked; temporary Premiere release required: ${item.currentPath}`, 'info');
            return { item, success: false, requiresRelease: true };
        }
        // A copied file is relinked and size-verified before the source is removed.
        if (fm_canCopyAfterNativeStructureMoveFailure(error)) {
            debugLog(`[Structure] Cross-volume move, copy fallback required: ${item.currentPath}`, 'info');
            return { item, success: false, fallbackCopy: true };
        }
        debugLog(`[Structure] Native move failed: ${item.currentPath} (${error.message})`, 'warning');
        return { item, success: false, error: error.message };
    }
}

// Verify host replies so a silent relink failure cannot be reported as a completed move.
async function fm_structureHostRequest(name, items, allowPartial = false) {
    const result = JSON.parse(await fm_evalScriptPromise(fm_buildHostCall(name, [JSON.stringify(items)])));
    if (result.error) { throw new Error(result.error); }
    if (name === 'FileManager_relinkStructureItems' && (!Array.isArray(result.results) || result.results.length !== items.length)) {
        throw new Error('Incomplete media relink response');
    }
    if (name === 'FileManager_setStructureReferencesOffline' && result.success !== true) { throw new Error('Media release not confirmed'); }
    if (!allowPartial && result.results && result.results.some((entry) => !entry.success)) {
        throw new Error(result.results.filter((entry) => !entry.success).map((entry) => entry.error).join('; '));
    }
    return result;
}

// Release the whole locked batch before moving anything, and reconnect it after all move attempts.
async function fm_moveReleasedStructureItems(items) {
    const states = items.map((item) => ({ item, references: [], moved: false, linked: false, error: null }));
    // Multiple destinations for one physical source cannot form a safe move batch.
    const sources = new Map();
    for (const state of states) {
        const resolved = fm_path.resolve(state.item.currentPath);
        const key = process.platform === 'win32' ? resolved.toLowerCase() : resolved;
        if (sources.has(key)) {
            const error = new Error('Same source selected more than once; select a single destination');
            sources.get(key).error = error;
            state.error = error;
        } else { sources.set(key, state); }
    }
    // Collect snapshots before mutation, so even a partial release can be recovered.
    for (const state of states) {
        if (state.error) { continue; }
        try {
            const snapshot = await fm_structureHostRequest('FileManager_getStructureReferences', state.item);
            state.references = Array.isArray(snapshot.references) ? snapshot.references : [];
            if (!state.references.length) { throw new Error('Missing media references'); }
        } catch (error) { state.error = error; }
    }
    const prepared = states.filter((state) => !state.error);
    const allReferences = prepared.reduce((refs, state) => refs.concat(state.references), []);
    if (prepared.length) {
        try {
            debugLog(`[Structure] Batch release: ${prepared.length} file(s), ${allReferences.length} Premiere reference(s)`, 'info');
            await fm_structureHostRequest('FileManager_setStructureReferencesOffline', allReferences);
            // Each delay is shared by the whole batch; successful files are skipped in later rounds.
            for (const delay of [100, 200, 400, 800]) {
                if (!prepared.some((state) => !state.moved && !state.error)) { break; }
                await new Promise((resolve) => setTimeout(resolve, delay));
                for (const state of prepared.filter((entry) => !entry.moved && !entry.error)) {
                    try {
                        if (fm_fs.existsSync(state.item.targetPath)) { throw new Error('Destination already exists'); }
                        fm_fs.renameSync(state.item.currentPath, state.item.targetPath);
                        state.moved = true;
                    } catch (error) {
                        if (!['EBUSY', 'EPERM', 'EACCES'].includes(error.code)) { state.error = error; }
                    }
                }
            }
            // Keep the proven Windows retry available while every batch reference is still offline.
            for (const state of prepared.filter((entry) => !entry.moved && !entry.error)) {
                try {
                    debugLog(`[Structure] Trying Windows move while batch is offline: ${state.item.currentPath}`, 'info');
                    await fm_windowsStructureRename(state.item.currentPath, state.item.targetPath);
                    state.moved = true;
                } catch (error) { state.error = error; }
            }
            const moved = prepared.filter((state) => state.moved);
            const relinks = moved.reduce((refs, state) => refs.concat(state.references.map((ref) => ({ ...ref, targetPath: state.item.targetPath }))), []);
            if (relinks.length) {
                debugLog(`[Structure] Batch relink: ${moved.length} moved file(s)`, 'info');
                const result = await fm_structureHostRequest('FileManager_relinkStructureItems', relinks, true);
                let offset = 0;
                for (const state of moved) {
                    const replies = result.results.slice(offset, offset + state.references.length);
                    offset += state.references.length;
                    state.linked = replies.every((reply) => reply.success === true);
                    if (!state.linked) { state.error = new Error(replies.filter((reply) => !reply.success).map((reply) => reply.error).join('; ')); }
                }
            }
        } catch (error) {
            for (const state of prepared.filter((entry) => !entry.linked)) { state.error = error; }
        } finally {
            const failedMoves = prepared.filter((state) => state.moved && !state.linked);
            // Release only failed relinks for rollback; successful batch files remain linked.
            if (failedMoves.length) {
                try {
                    await fm_structureHostRequest('FileManager_setStructureReferencesOffline', failedMoves.reduce((refs, state) => refs.concat(state.references), []));
                    const rollback = await fm_rollbackNativeStructureMoves(failedMoves);
                    failedMoves.forEach((state, index) => {
                        if (rollback[index].success) { state.moved = false; }
                        else { debugLog(`[Structure] File remains at ${state.item.targetPath}: ${rollback[index].error}`, 'error'); }
                    });
                } catch (error) { debugLog(`[Structure] Batch rollback incomplete: ${error.message}`, 'error'); }
            }
            // Reconnect both unmoved sources and any destinations whose rollback could not complete.
            const recovery = prepared.filter((state) => !state.linked).reduce((refs, state) => refs.concat(state.references.map((ref) => ({ ...ref, targetPath: state.moved ? state.item.targetPath : state.item.currentPath }))), []);
            if (recovery.length) {
                try {
                    const restored = await fm_structureHostRequest('FileManager_relinkStructureItems', recovery, true);
                    restored.results.forEach((reply, index) => {
                        debugLog(`[Structure] ${reply.success ? 'Media reference restored' : 'Manual relink required'}: ${recovery[index].targetPath}${reply.error ? ` (${reply.error})` : ''}`, reply.success ? 'info' : 'error');
                    });
                } catch (error) {
                    for (const ref of recovery) { debugLog(`[Structure] Manual relink required at ${ref.targetPath}: ${error.message}`, 'error'); }
                }
            }
        }
    }
    return states.map((state) => {
        if (state.linked) {
            debugLog(`[Structure] Released, moved without copy, and relinked: ${state.item.targetPath}`, 'info');
            return { item: state.item, success: true, mode: 'released' };
        }
        const message = state.error ? state.error.message : 'Move not completed';
        debugLog(`[Structure] Move cancelled without copying: ${state.item.currentPath} (${message})`, 'warning');
        return { item: state.item, success: false, error: message };
    });
}

// Restore files moved natively when Premiere cannot relink them to their new location.
async function fm_rollbackNativeStructureMoves(entries) {
    const results = [];
    for (const entry of entries || []) {
        try {
            const sourcePath = fm_path.resolve(entry.item.currentPath);
            const destinationPath = fm_path.resolve(entry.item.targetPath);
            if (!fm_fs.existsSync(destinationPath) || fm_fs.existsSync(sourcePath)) {
                throw new Error('Rollback paths are not safe');
            }
            await fm_renameStructureFile(destinationPath, sourcePath);
            debugLog(`[Structure] Native move restored: ${destinationPath} -> ${sourcePath}`, 'warning');
            results.push({ name: entry.item.name, success: true });
        } catch (error) {
            debugLog(`[Structure] Could not restore native move: ${entry.item.currentPath} (${error.message})`, 'error');
            results.push({ name: entry.item.name, success: false, error: error.message });
        }
    }
    return results;
}

// Move selected files into their Premiere-bin paths, then relink the exact Premiere items.
async function fm_syncStructureToDisk() {
    const selectedItems = fm_getSelectedStructureItems('disk');
    const actionButton = document.getElementById('syncToDiskBtn');
    if (selectedItems.length === 0) {
        showStatus('Aucun média sélectionné et disponible pour une synchronisation vers le disque.', 'warning');
        return;
    }
    // A real import batch may create project items, while an idle background scan can safely be pre-empted.
    if (importActivity === 'batch') {
        showStatus('Import en cours : attendez sa fin avant de synchroniser la structure.', 'warning');
        return;
    }
    debugLog(`[Structure] Synchronisation vers le disque démarrée (${selectedItems.length} média(s))`, 'info');
    actionButton.disabled = true;
    fm_beginConsolidation();
    showConsolidationProgress(selectedItems.length);
    let movedCount = 0;
    let retainedCount = 0;
    let nativeEntriesToRestore = [];
    try {
        const startedAt = Date.now();
        // Complete moves sequentially before relinking Premiere.
        const moveAttempts = [];
        for (const item of selectedItems) {
            moveAttempts.push(await fm_tryNativeStructureMove(item, true));
        }
        // Defer expensive Windows retries until all locked media can be released together.
        const lockedItems = moveAttempts.filter((entry) => entry.requiresRelease).map((entry) => entry.item);
        const releasedResults = lockedItems.length ? await fm_moveReleasedStructureItems(lockedItems) : [];
        let releasedIndex = 0;
        for (let index = 0; index < moveAttempts.length; index++) {
            if (moveAttempts[index].requiresRelease) { moveAttempts[index] = releasedResults[releasedIndex++]; }
        }
        const releasedCount = moveAttempts.filter((entry) => entry.success && entry.mode === 'released').length;
        movedCount = releasedCount;
        const nativeEntries = moveAttempts.filter((entry) => entry.success && entry.mode === 'native');
        nativeEntriesToRestore = nativeEntries;
        const fallbackItems = moveAttempts.filter((entry) => entry.fallbackCopy).map((entry) => entry.item);
        const directFailures = moveAttempts.filter((entry) => !entry.success && !entry.fallbackCopy);
        let copyResults = [];
        let copiedEntries = [];

        // Copy only cross-volume media; locked files never enter the copy fallback.
        if (fallbackItems.length > 0) {
            // A cross-volume move necessarily copies data to the other volume.
            updateConsolidationProgressText('Copie sécurisée…');
            copyResults = await copyFiles(fallbackItems.map((item) => ({
                name: item.name,
                source: item.currentPath,
                destination: item.targetPath
            })), (progress) => {
                updateConsolidationProgress(progress.current, fallbackItems.length, fallbackItems[progress.current - 1].name, startedAt);
            });
            copiedEntries = copyResults
                .map((result, index) => result.success && !result.skipped ? { item: fallbackItems[index], success: true, mode: 'copy' } : null)
                .filter(Boolean);
        }

        const readyEntries = nativeEntries.concat(copiedEntries);
        if (readyEntries.length > 0) {
            updateConsolidationProgressText('Liaison des médias…');
            const readyItems = readyEntries.map((entry) => entry.item);
            const rawRelink = await fm_evalScriptPromise(fm_buildHostCall('FileManager_relinkStructureItems', [JSON.stringify(readyItems)]));
            const relinkResult = JSON.parse(rawRelink);
            if (relinkResult.error) {
                throw new Error(relinkResult.error);
            }
            const relinkEntries = Array.isArray(relinkResult.results) ? relinkResult.results : [];
            const relinkedEntries = readyEntries.filter((entry, index) => relinkEntries[index] && relinkEntries[index].success === true);
            const unrelinkedNativeEntries = readyEntries.filter((entry, index) => entry.mode === 'native' && !(relinkEntries[index] && relinkEntries[index].success === true));
            nativeEntriesToRestore = unrelinkedNativeEntries;
            const relinkedCopiedItems = relinkedEntries.filter((entry) => entry.mode === 'copy').map((entry) => entry.item);
            const unrelinkedCopiedCount = copiedEntries.length - relinkedCopiedItems.length;

            // A copied fallback keeps its original until relinking and size verification both succeed.
            const removalResults = fm_removeMovedStructureSources(relinkedCopiedItems);
            const removedCopiedCount = removalResults.filter((entry) => entry.success).length;
            const relinkedNativeCount = relinkedEntries.filter((entry) => entry.mode === 'native').length;
            await fm_rollbackNativeStructureMoves(unrelinkedNativeEntries);
            nativeEntriesToRestore = [];
            movedCount = releasedCount + relinkedNativeCount + removedCopiedCount;
            retainedCount = relinkedCopiedItems.length - removedCopiedCount + unrelinkedCopiedCount;
            // A failed relink after a native move is restored, so it is a failure but not a retained duplicate.
            directFailures.push.apply(directFailures, unrelinkedNativeEntries);
        }
        const failedCount = directFailures.length + copyResults.filter((result) => !result.success).length;
        const warningCount = failedCount + retainedCount;
        const message = `${movedCount} fichier(s) déplacé(s) vers le disque${retainedCount ? ` · ${retainedCount} original(aux) conservé(s)` : ''}`;
        showStatus(warningCount ? `${message} · ${warningCount} problème(s)` : message, warningCount ? 'warning' : 'success');
        await fm_analyzeStructure();
    } catch (error) {
        // If the relink request itself fails, put native moves back before reporting the error.
        if (nativeEntriesToRestore.length > 0) {
            await fm_rollbackNativeStructureMoves(nativeEntriesToRestore);
        }
        console.error('Structure disk sync error:', error);
        showStatus(`Erreur de synchronisation vers le disque : ${error.message}`, 'error');
    } finally {
        hideConsolidationProgress();
        fm_endConsolidation();
        fm_updateStructureCounts();
    }
}

// Move selected Premiere project items into bins that mirror their disk parent folders.
async function fm_syncStructureToPremiere() {
    const selectedItems = fm_getSelectedStructureItems('premiere');
    const actionButton = document.getElementById('syncToPremiereBtn');
    if (selectedItems.length === 0) {
        return;
    }
    actionButton.disabled = true;
    try {
        const rawResult = await fm_evalScriptPromise(fm_buildHostCall('FileManager_moveItemsToDiskFolders', [JSON.stringify(selectedItems)]));
        const result = JSON.parse(rawResult);
        if (result.error) {
            throw new Error(result.error);
        }
        const failedCount = (result.results || []).filter((entry) => !entry.success).length;
        showStatus(failedCount ? `Synchronisation terminée avec ${failedCount} erreur(s)` : 'Structure synchronisée vers Premiere', failedCount ? 'warning' : 'success');
        await fm_analyzeStructure();
    } catch (error) {
        console.error('Structure Premiere sync error:', error);
        showStatus(`Erreur de synchronisation vers Premiere : ${error.message}`, 'error');
    } finally {
        fm_updateStructureCounts();
    }
}

// Debug logging
const FM_MAX_DEBUG_LOG_ENTRIES = 1000;

function debugLog(message, level = 'info') {
    // Always log to console
    console.log(`[${level}] ${message}`);

    // Try to log to UI if elements exist
    try {
        const debugLogs = document.getElementById('debugLogs');
        const debugLogsSection = document.getElementById('debugLogsSection');
        const debugLogsContent = document.getElementById('debugLogsContent');

        if (!debugLogs || !debugLogsSection) return; // Elements don't exist yet

        const time = new Date().toLocaleTimeString();
        const logEntry = document.createElement('div');
        logEntry.className = 'debug-log-entry';
        logEntry.innerHTML = `
            <span class="debug-log-time">${time}</span>
            <span class="debug-log-level ${level}">[${level.toUpperCase()}]</span>
            <span class="debug-log-message">${escapeHtml(message)}</span>
        `;

        debugLogs.appendChild(logEntry);

        // Keep debug panel memory usage bounded over long sessions
        while (debugLogs.children.length > FM_MAX_DEBUG_LOG_ENTRIES) {
            debugLogs.removeChild(debugLogs.firstChild);
        }

        debugLogs.scrollTop = debugLogs.scrollHeight;

        // Don't auto-open the debug panel - let the user control it
    } catch (e) {
        // Silently fail if UI logging doesn't work
        console.error('Debug log UI error:', e);
    }
}

// Build the three compact-mode commands exposed to SpellBook
function fm_getSpellbookCommands() {
    return [
        {
            commandID: 'premiereFileManager.compact.toggleAutoSync',
            name: 'Toggle Auto Sync',
            group: 'File Manager Compact',
            action: () => fm_runSpellbookCommand('toggleAutoSync')
        },
        {
            commandID: 'premiereFileManager.compact.import',
            name: 'Import',
            group: 'File Manager Compact',
            action: () => fm_runSpellbookCommand('import')
        },
        {
            commandID: 'premiereFileManager.compact.consolidate',
            name: 'Consolidate',
            group: 'File Manager Compact',
            action: () => fm_runSpellbookCommand('consolidate')
        }
    ];
}

// Run SpellBook commands through the same functions used by compact mode buttons
function fm_runSpellbookCommand(commandName) {
    debugLog(`SpellBook command: ${commandName}`, 'info');

    if (commandName === 'toggleAutoSync') {
        toggleAutoImport();
        return;
    }

    if (commandName === 'import') {
        compactImport();
        return;
    }

    if (commandName === 'consolidate') {
        compactExport();
    }
}

// Try the official npm package first when it is available in the CEP runtime
function fm_loadOfficialSpellbookConstructor() {
    if (typeof require !== 'function') {
        return null;
    }

    try {
        const spellbookModule = require('@knights-of-the-editing-table/spell-book');
        const Spellbook = spellbookModule && (spellbookModule.default || spellbookModule);
        return typeof Spellbook === 'function' ? Spellbook : null;
    } catch (e) {
        debugLog(`SpellBook npm module unavailable, using CEP fallback: ${e.message}`, 'info');
        return null;
    }
}

// Dispatch a CEP event using the same payload shape as the official SpellBook package
function fm_dispatchSpellbookCepEvent(type, data) {
    if (!window.__adobe_cep__ || typeof window.__adobe_cep__.dispatchEvent !== 'function') {
        return false;
    }

    let appId = 'PPRO';
    try {
        const hostEnvironment = JSON.parse(window.__adobe_cep__.getHostEnvironment());
        appId = hostEnvironment.appId || appId;
    } catch (e) {
        debugLog(`SpellBook host environment parse failed: ${e.message}`, 'warning');
    }

    window.__adobe_cep__.dispatchEvent({
        type,
        scope: 'APPLICATION',
        appId,
        extensionId: window.__adobe_cep__.getExtensionId(),
        data: JSON.stringify(data)
    });

    return true;
}

// Fallback bridge mirrors the public npm package behavior for CEP command events
function fm_createSpellbookCepFallback(pluginName, pluginID, commands) {
    return {
        pluginName,
        pluginID,
        commands: commands || [],
        commandListener: null,
        appOpenedListener: null,
        register(commandList) {
            this.commands = commandList || [];
            return fm_dispatchSpellbookCepEvent('knights_of_the_editing_table.spellbook.api.commands.add', {
                pluginID: this.pluginID,
                name: this.pluginName,
                commands: this.commands
            });
        },
        start() {
            if (!window.__adobe_cep__ || typeof window.__adobe_cep__.addEventListener !== 'function') {
                return false;
            }

            this.stop();

            const eventType = `knights_of_the_editing_table.spellbook.api.${this.pluginID}.command.registered`;
            this.commandListener = (event) => {
                const commandID = event && event.data;
                const command = this.commands.find((item) => item.commandID === commandID);
                if (command && typeof command.action === 'function') {
                    command.action();
                }
            };
            this.appOpenedListener = () => this.register(this.commands);

            window.__adobe_cep__.addEventListener(eventType, this.commandListener);
            window.__adobe_cep__.addEventListener('knights_of_the_editing_table.spellbook.app.opened', this.appOpenedListener);
            return true;
        },
        stop() {
            if (!window.__adobe_cep__ || typeof window.__adobe_cep__.removeEventListener !== 'function') {
                return;
            }

            const eventType = `knights_of_the_editing_table.spellbook.api.${this.pluginID}.command.registered`;
            if (this.commandListener) {
                window.__adobe_cep__.removeEventListener(eventType, this.commandListener);
            }
            if (this.appOpenedListener) {
                window.__adobe_cep__.removeEventListener('knights_of_the_editing_table.spellbook.app.opened', this.appOpenedListener);
            }
            this.commandListener = null;
            this.appOpenedListener = null;
        }
    };
}

let fm_spellbookInstance = null;

// Register compact-mode controls with SpellBook when CEP APIs are available
function fm_initializeSpellbook() {
    if (fm_spellbookInstance) {
        return;
    }

    if (!window.__adobe_cep__) {
        debugLog('SpellBook skipped: CEP bridge unavailable', 'warning');
        return;
    }

    const commands = fm_getSpellbookCommands();
    const Spellbook = fm_loadOfficialSpellbookConstructor();

    try {
        if (Spellbook) {
            fm_spellbookInstance = new Spellbook(FM_SPELLBOOK_PLUGIN_NAME, FM_SPELLBOOK_PLUGIN_ID, commands);
            fm_spellbookInstance.register(commands);
        } else {
            fm_spellbookInstance = fm_createSpellbookCepFallback(FM_SPELLBOOK_PLUGIN_NAME, FM_SPELLBOOK_PLUGIN_ID, commands);
            fm_spellbookInstance.start();
            fm_spellbookInstance.register(commands);
        }

        debugLog('SpellBook commands registered: Toggle Auto Sync, Import, Consolidate', 'info');
    } catch (e) {
        fm_spellbookInstance = null;
        debugLog(`SpellBook initialization failed: ${e.message}`, 'warning');
    }
}

function clearDebugLogs() {
    const debugLogs = document.getElementById('debugLogs');
    const debugLogsContent = document.getElementById('debugLogsContent');
    const toggleIcon = document.getElementById('debugLogsToggleIcon');

    if (debugLogs) debugLogs.innerHTML = '';
    if (debugLogsContent) debugLogsContent.style.display = 'none';
    if (toggleIcon) toggleIcon.classList.remove('open');
}

function toggleDebugLogsSection() {
    const debugLogsContent = document.getElementById('debugLogsContent');
    const toggleIcon = document.getElementById('debugLogsToggleIcon');

    if (debugLogsContent) {
        const isOpen = debugLogsContent.style.display !== 'none';
        debugLogsContent.style.display = isOpen ? 'none' : 'block';
        if (toggleIcon) {
            toggleIcon.classList.toggle('open', !isOpen);
        }
    }
}

// Selection controls for import
function selectAllImport() {
    document.querySelectorAll('#importFilesList input[type="checkbox"]').forEach(cb => cb.checked = true);
    updateImportCount();
}

function deselectAllImport() {
    document.querySelectorAll('#importFilesList input[type="checkbox"]').forEach(cb => cb.checked = false);
    updateImportCount();
}

// Selection controls for export
function selectAllExport() {
    document.querySelectorAll('#exportFilesList input[type="checkbox"]').forEach(cb => cb.checked = true);
    updateExportCount();
}

function deselectAllExport() {
    document.querySelectorAll('#exportFilesList input[type="checkbox"]').forEach(cb => cb.checked = false);
    updateExportCount();
}

// Synchronize files
async function synchronizeFiles() {
    const selectedFiles = [];

    document.querySelectorAll('.file-item input[type="checkbox"]:checked').forEach(cb => {
        const index = parseInt(cb.dataset.index);
        selectedFiles.push(currentFiles[index]);
    });

    if (selectedFiles.length === 0) {
        showStatus('Aucun fichier sélectionné', 'warning');
        return;
    }

    const syncBtn = document.getElementById('syncBtn');
    syncBtn.disabled = true;

    // This legacy synchronization path is also a consolidation and must pause auto-import.
    fm_beginConsolidation();

    updateProgress(0, 'Préparation de la synchronisation...');

    // Prepare file list for copying
    const filesToCopy = selectedFiles.map(file => ({
        name: file.name,
        source: file.currentPath,
        destination: file.targetPath
    }));

    try {
        // Copy files using Node.js
        const results = await copyFiles(filesToCopy, (progress) => {
            updateProgress(progress.percent, `Copie en cours... ${progress.current}/${progress.total}`);
        });

        // Relink media if enabled
        if (settings.autoRelink) {
            updateProgress(100, 'Liaison des médias...');
            await fm_relinkConsolidatedFiles(selectedFiles, results);
        }

        hideProgress();
        syncBtn.disabled = false;

        const successCount = results.filter(r => r.success).length;
        const skippedCount = results.filter(r => r.skipped).length;
        const errorCount = results.filter(r => !r.success).length;

        if (errorCount === 0) {
            showStatus(`Synchronisation terminée: ${successCount} fichier(s) copié(s), ${skippedCount} ignoré(s)`, 'success');
        } else {
            showStatus(`Synchronisation terminée avec ${errorCount} erreur(s)`, 'warning');
        }

    } catch (e) {
        hideProgress();
        syncBtn.disabled = false;
        showStatus('Erreur lors de la synchronisation: ' + e.message, 'error');
    } finally {
        // Release the shared consolidation lock on both success and failure.
        fm_endConsolidation();
    }
}

// Display sync report
function displayReport(results) {
    const reportList = document.getElementById('reportList');
    if (!reportList) {
        console.warn('reportList element not found in HTML');
        return;
    }

    reportList.innerHTML = '';

    // If results is empty or not provided, show success message
    if (!results || results.length === 0) {
        reportList.innerHTML = '<div class="report-item success"><span class="report-icon">✓</span><span class="report-message">Opération terminée avec succès</span></div>';
        return;
    }

    results.forEach(result => {
        const item = document.createElement('div');
        item.className = `report-item ${result.success ? 'success' : 'error'}`;

        const icon = result.success ? '✓' : '✗';
        const message = result.message || result.error || 'Opération effectuée';

        item.innerHTML = `
            <span class="report-icon">${icon}</span>
            <span class="report-message">${escapeHtml(message)}</span>
        `;

        reportList.appendChild(item);
    });
}

// Open settings
function openSettings() {
    document.getElementById('settingsPanel').classList.add('open');
    // Refresh label names and swatches whenever settings are opened after Premiere preference edits.
    fm_refreshPremiereLabelDefinitions();
}

// Close settings
function closeSettings() {
    // Close any detached palette when the settings panel is dismissed.
    fm_closeFolderLabelPopover();
    document.getElementById('settingsPanel').classList.remove('open');
}

// Browse for root folder
function browseRootFolder() {
    csInterface.evalScript('FileManager_selectFolder()', (result) => {
        if (result && result !== 'null') {
            document.getElementById('rootFolder').value = result;
        }
    });
}

// Compact mode: Quick synchronize (analyze + sync all)
async function compactSync() {
    const compactBtn = document.getElementById('compactSyncBtn');
    const compactStatus = document.getElementById('compactStatus');
    let consolidationStarted = false;

    compactBtn.disabled = true;
    compactStatus.textContent = 'Analyse...';

    const rootPath = settings.rootFolder || '';
    const levels = settings.rootFolderLevels || 0;
    const excludedFolders = JSON.stringify(settings.excludedFolders || []);
    const scriptCall = fm_buildHostCall('FileManager_getFilesToSync', [rootPath, excludedFolders, levels]);

    csInterface.evalScript(scriptCall, async (result) => {
        try {
            const data = JSON.parse(result);

            if (data.error) {
                compactStatus.textContent = 'Erreur: ' + data.error;
                compactBtn.disabled = false;
                return;
            }

            const filesToSync = data.filesToSync || [];

            if (filesToSync.length === 0) {
                compactStatus.textContent = 'Aucun fichier à synchroniser';
                compactBtn.disabled = false;
                return;
            }

            compactStatus.textContent = `Copie de ${filesToSync.length} fichier(s)...`;

            // Prepare file list for copying
            const filesToCopy = filesToSync.map(file => ({
                name: file.name,
                source: file.currentPath,
                destination: file.targetPath
            }));

            // Compact synchronization writes the same destination files as the full consolidation flow.
            fm_beginConsolidation();
            consolidationStarted = true;

            // Copy files
            const results = await copyFiles(filesToCopy, (progress) => {
                compactStatus.textContent = `${progress.current}/${progress.total}`;
            });

            // Relink media if enabled
            if (settings.autoRelink) {
                compactStatus.textContent = 'Liaison...';
                await fm_relinkConsolidatedFiles(filesToSync, results);
            }

            const successCount = results.filter(r => r.success).length;
            compactStatus.textContent = `✓ ${successCount} fichier(s) synchronisé(s)`;
            compactBtn.disabled = false;

        } catch (e) {
            compactStatus.textContent = 'Erreur: ' + e.message;
            compactBtn.disabled = false;
        } finally {
            // Do not leave auto-import paused if compact synchronization fails partway through.
            if (consolidationStarted) {
                fm_endConsolidation();
            }
        }
    });
}

// Smart sync function that routes to the correct function based on mode
function smartSync() {
    if (currentMode === 'import') {
        importFiles();
    } else {
        synchronizeFiles();
    }
}

// Import files in batches to avoid oversized payloads and improve stability
const FM_IMPORT_BATCH_SIZE = 100;

function fm_chunkArray(items, chunkSize) {
    const chunks = [];
    for (let i = 0; i < items.length; i += chunkSize) {
        chunks.push(items.slice(i, i + chunkSize));
    }
    return chunks;
}

function fm_evalScriptPromise(script) {
    return new Promise((resolve) => {
        csInterface.evalScript(script, (result) => resolve(result));
    });
}

// Serialize every host argument as a JavaScript literal so apostrophes, quotes, and backslashes cannot break evalScript.
function fm_buildHostCall(functionName, args) {
    const serializedArgs = (args || []).map((arg) => {
        const serializedValue = JSON.stringify(arg);
        return serializedValue === undefined ? 'null' : serializedValue;
    });
    return `${functionName}(${serializedArgs.join(', ')})`;
}

async function fm_importFilesInBatches(filesToImport, options = {}) {
    const batchSize = options.batchSize || FM_IMPORT_BATCH_SIZE;
    const contextLabel = options.contextLabel || 'import';
    const enableSuggestedAutoBan = options.enableSuggestedAutoBan === true;
    // Resolve source-folder labels once per import so manual, compact, and auto-import share the same behavior.
    const batches = fm_chunkArray(fm_prepareFilesForImport(filesToImport), batchSize);
    const allResults = [];
    const autoAddedExtensions = new Set();

    for (let batchIndex = 0; batchIndex < batches.length; batchIndex++) {
        const batch = batches[batchIndex];
        const base64Data = btoa(unescape(encodeURIComponent(JSON.stringify(batch))));
        const rawResult = await fm_evalScriptPromise(fm_buildHostCall('FileManager_importFilesToProjectBase64', [base64Data]));

        let parsed;
        try {
            parsed = JSON.parse(rawResult);
        } catch (e) {
            throw new Error(`Batch ${batchIndex + 1} parse error: ${e.message}`);
        }

        if (parsed.error) {
            throw new Error(parsed.error);
        }

        const batchResults = Array.isArray(parsed.results) ? parsed.results : [];
        if (enableSuggestedAutoBan) {
            const autoAdded = fm_applySuggestedBannedExtensions(batchResults, contextLabel);
            autoAdded.forEach((ext) => autoAddedExtensions.add(ext));
        }

        for (let i = 0; i < batchResults.length; i++) {
            allResults.push(batchResults[i]);
        }

        if (typeof options.onBatchComplete === 'function') {
            options.onBatchComplete({
                batchIndex: batchIndex + 1,
                totalBatches: batches.length,
                batchSize: batch.length,
                results: batchResults
            });
        }
    }

    return {
        results: allResults,
        autoAddedExtensions: Array.from(autoAddedExtensions)
    };
}

// Compact mode: One-click import (analyze + import all)
async function compactImport() {
    const compactImportBtn = document.getElementById('compactImportBtn');

    compactImportBtn.disabled = true;

    const rootPath = settings.rootFolder || '';
    const levels = settings.rootFolderLevels || 0;
    const excludedFolders = JSON.stringify(settings.excludedFolders || []);
    const bannedExtensions = JSON.stringify(settings.bannedExtensions || []);
    const excludedFolderNames = JSON.stringify(settings.excludedFolderNames || []);
    const importScript = fm_buildHostCall('FileManager_scanForNewFiles', [rootPath, excludedFolders, bannedExtensions, excludedFolderNames, levels]);

    csInterface.evalScript(importScript, async (importResult) => {
        try {
            const importData = JSON.parse(importResult);
            const filesToImport = importData.newFiles || [];

            if (filesToImport.length === 0) {
                compactImportBtn.disabled = false;
                return;
            }

            // Import in batches for better stability on large payloads
            const importOutcome = await fm_importFilesInBatches(filesToImport, {
                contextLabel: 'compact import',
                enableSuggestedAutoBan: false
            });

            if (importOutcome.autoAddedExtensions.length > 0) {
                showStatus(`Banlist mise à jour automatiquement: ${importOutcome.autoAddedExtensions.join(', ')}`, 'warning');
            }

            compactImportBtn.disabled = false;
        } catch (e) {
            console.error('Compact import error:', e);
            compactImportBtn.disabled = false;
        }
    });
}

// Compact mode: One-click export (analyze + export all)
async function compactExport() {
    const compactExportBtn = document.getElementById('compactExportBtn');
    let consolidationStarted = false;

    compactExportBtn.disabled = true;

    const rootPath = settings.rootFolder || '';
    const levels = settings.rootFolderLevels || 0;
    const excludedFolders = JSON.stringify(settings.excludedFolders || []);
    const exportScript = fm_buildHostCall('FileManager_getFilesToSync', [rootPath, excludedFolders, levels]);

    csInterface.evalScript(exportScript, async (exportResult) => {
        try {
            const exportData = JSON.parse(exportResult);
            const filesToExport = exportData.filesToSync || [];

            if (filesToExport.length === 0) {
                compactExportBtn.disabled = false;
                return;
            }

            // Export all files
            const filesToCopy = filesToExport.map(file => ({
                name: file.name,
                source: file.currentPath,
                destination: file.targetPath
            }));

            // Pause auto-import before destination files start appearing on disk.
            fm_beginConsolidation();
            consolidationStarted = true;

            const results = await copyFiles(filesToCopy);

            // Ensure results is an array
            if (!Array.isArray(results)) {
                console.error('copyFiles did not return an array:', results);
                compactExportBtn.disabled = false;
                return;
            }

            // Relink if enabled
            if (settings.autoRelink) {
                await fm_relinkConsolidatedFiles(filesToExport, results);
            }

            compactExportBtn.disabled = false;
        } catch (e) {
            compactExportBtn.disabled = false;
        } finally {
            // Restore normal auto-import behavior after the compact consolidation ends.
            if (consolidationStarted) {
                fm_endConsolidation();
            }
        }
    });
}

// Auto-import functionality
let autoImportTimer = null;
let isImporting = false; // Lock to prevent multiple simultaneous imports
let importActivity = 'idle'; // Distinguish a lightweight scan from an actual media-import batch.
let activeConsolidations = 0;

// Track overlapping consolidation commands so auto-import resumes only after the final one completes.
function fm_beginConsolidation() {
    activeConsolidations += 1;
    console.log(`Consolidation started (${activeConsolidations} active); auto-import is temporarily paused.`);
}

function fm_endConsolidation() {
    activeConsolidations = Math.max(0, activeConsolidations - 1);
    console.log(`Consolidation ended (${activeConsolidations} active); auto-import may resume when clear.`);
}

function fm_isConsolidating() {
    return activeConsolidations > 0;
}

function analyzeForImport() {
    const importBtn = document.getElementById('importBtn');
    importBtn.disabled = true;
    // Use the active locale while the legacy import-only scan is running too.
    importBtn.innerHTML = `<span>${t('status.analyzing')}</span>`;

    updateProgress(0, t('status.searching'));

    const rootPath = settings.rootFolder || '';
    const levels = settings.rootFolderLevels || 0;
    const excludedFolders = JSON.stringify(settings.excludedFolders || []);
    const bannedExtensions = JSON.stringify(settings.bannedExtensions || []);
    const excludedFolderNames = JSON.stringify(settings.excludedFolderNames || []);
    const scriptCall = fm_buildHostCall('FileManager_scanForNewFiles', [rootPath, excludedFolders, bannedExtensions, excludedFolderNames, levels]);

    csInterface.evalScript(scriptCall, (result) => {
        try {
            const data = JSON.parse(result);

            if (data.error) {
                showStatus(data.error, 'error');
                importBtn.disabled = false;
                importBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg><span>Import</span>';
                return;
            }

            currentFiles = data.newFiles || [];
            currentMode = 'import'; // Set mode to import

            if (currentFiles.length === 0) {
                showStatus('Aucun nouveau fichier à importer', 'warning');
                hideProgress();
            } else {
                displayFiles(currentFiles);
                document.getElementById('filesSection').classList.add('visible');
                document.getElementById('syncControls').classList.add('visible');
                showStatus(`${currentFiles.length} nouveau(x) fichier(s) détecté(s)`, 'success');
            }

            importBtn.disabled = false;
            importBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg><span>Import</span>';
            hideProgress();

        } catch (e) {
            showStatus('Erreur lors de l\'analyse: ' + e.message, 'error');
            importBtn.disabled = false;
            importBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg><span>Import</span>';
            hideProgress();
        }
    });
}

// Import selected files
function importSelected() {
    debugLog('Import manuel démarré', 'info');

    const selectedFiles = importFiles.filter((_, index) => {
        const checkbox = document.getElementById(`import-file-${index}`);
        return checkbox && checkbox.checked;
    });

    debugLog(`Fichiers sélectionnés: ${selectedFiles.length}`, 'info');

    if (selectedFiles.length === 0) {
        showStatus('Aucun fichier sélectionné', 'warning');
        debugLog('Aucun fichier sélectionné', 'warning');
        return;
    }

    // Check if auto-import is running
    debugLog(`Vérification verrou isImporting: ${isImporting}`, 'info');
    if (isImporting) {
        showStatus('Import automatique en cours, veuillez patienter...', 'warning');
        debugLog('Import bloqué - auto-import en cours', 'warning');
        return;
    }

    const importBtn = document.getElementById('importBtn');
    importBtn.disabled = true;

    // Set lock for manual import
    isImporting = true;
    importActivity = 'batch';
    debugLog('Verrou activé, isImporting = true', 'info');

    showProgress();
    updateProgress(0, 'Import en cours...');

    debugLog(`Import batché de ${selectedFiles.length} fichier(s)`, 'info');

    (async () => {
        try {
            const importOutcome = await fm_importFilesInBatches(selectedFiles, {
                contextLabel: 'manual import',
                enableSuggestedAutoBan: false,
                onBatchComplete: ({ batchIndex, totalBatches }) => {
                    debugLog(`Batch import ${batchIndex}/${totalBatches} terminé`, 'info');
                }
            });

            const results = importOutcome.results || [];
            const successCount = results.filter(r => r.success).length;

            if (importOutcome.autoAddedExtensions.length > 0) {
                showStatus(`${successCount} fichier(s) importé(s). Banlist auto-maj: ${importOutcome.autoAddedExtensions.join(', ')}`, 'warning');
            } else {
                showStatus(`${successCount} fichier(s) importé(s) avec succès`, 'success');
            }

            importBtn.disabled = false;
            hideProgress();

            // Refresh analysis to update the list
            analyzeAll();
        } catch (e) {
            console.error('Import error:', e);
            showStatus('Erreur lors de l\'import: ' + e.message, 'error');
            importBtn.disabled = false;
            hideProgress();
        } finally {
            debugLog('Libération du verrou', 'info');
            isImporting = false;
            importActivity = 'idle';
        }
    })();

    debugLog('Import par lots initié, en attente des réponses ExtendScript...', 'info');
}

// Auto-import functionality
function startAutoImport() {
    stopAutoImport(); // Clear any existing timer

    if (!settings.autoImport) return;

    const interval = (settings.autoImportInterval || 30) * 1000; // Convert to milliseconds

    autoImportTimer = setInterval(() => {
        // Prevent multiple simultaneous imports
        if (isImporting || fm_isConsolidating()) {
            console.log(fm_isConsolidating()
                ? 'Auto-import: Consolidation in progress, skipping this check.'
                : 'Auto-import: Previous import still in progress, skipping...');
            return;
        }

        // Set lock
        isImporting = true;
        importActivity = 'scan';

        try {
            const rootPath = settings.rootFolder || '';
            const levels = settings.rootFolderLevels || 0;
            const excludedFolders = JSON.stringify(settings.excludedFolders || []);
            const bannedExtensions = JSON.stringify(settings.bannedExtensions || []);
            const excludedFolderNames = JSON.stringify(settings.excludedFolderNames || []);

            const scanScript = fm_buildHostCall('FileManager_scanForNewFiles', [rootPath, excludedFolders, bannedExtensions, excludedFolderNames, levels]);

            csInterface.evalScript(scanScript, async (result) => {
                try {
                    // A consolidation may have started while ExtendScript was scanning the folder.
                    if (fm_isConsolidating()) {
                        console.log('Auto-import: Consolidation started during scan, skipping import.');
                        isImporting = false;
                        importActivity = 'idle';
                        return;
                    }

                    const data = JSON.parse(result);

                    if (data.error) {
                        console.error('Auto-import scan error:', data.error);
                        isImporting = false;
                        importActivity = 'idle';
                        return;
                    }

                    const newFiles = data.newFiles || [];

                    if (newFiles.length > 0) {
                        // Do not import files discovered just before a consolidation started.
                        if (fm_isConsolidating()) {
                            console.log('Auto-import: Consolidation in progress, skipping detected files.');
                            isImporting = false;
                            importActivity = 'idle';
                            return;
                        }

                        try {
                            importActivity = 'batch';
                            const importOutcome = await fm_importFilesInBatches(newFiles, {
                                contextLabel: 'auto import',
                                enableSuggestedAutoBan: true
                            });
                            const successCount = (importOutcome.results || []).filter(r => r.success).length;
                            console.log(`Auto-import: ${successCount} fichier(s) importé(s)`);

                            if (importOutcome.autoAddedExtensions.length > 0) {
                                console.log(`Auto-import: banlist auto-mise à jour (${importOutcome.autoAddedExtensions.join(', ')})`);
                            }
                        } catch (importError) {
                            console.error('Auto-import import error:', importError);
                        } finally {
                            isImporting = false;
                            importActivity = 'idle';
                        }
                    } else {
                        // No files to import, release lock immediately
                        isImporting = false;
                        importActivity = 'idle';
                    }
                } catch (e) { // Catch for parsing scan result
                    console.error('Auto-import scan error (parsing result):', e);
                    isImporting = false;
                    importActivity = 'idle';
                }
            });
        } catch (e) { // Catch for errors within the setInterval callback before evalScript returns
            console.error('Auto-import error:', e);
            isImporting = false;
            importActivity = 'idle';
        }
    }, interval);

    console.log(`Auto-import started with interval: ${settings.autoImportInterval}s`);
}

function stopAutoImport() {
    if (autoImportTimer) {
        clearInterval(autoImportTimer);
        autoImportTimer = null;
        console.log('Auto-import stopped');
    }
}

// Toggle auto-import from main UI
function toggleAutoImport() {
    settings.autoImport = !settings.autoImport;

    // Update the toggle buttons
    updateAutoImportButtons();

    // Start or stop auto-import immediately
    if (settings.autoImport) {
        startAutoImport();
        showStatus('Auto-import activé', 'success');
    } else {
        stopAutoImport();
        showStatus('Auto-import désactivé', 'info');
    }

    // Update the checkbox in settings
    const autoImportCheckbox = document.getElementById('autoImport');
    if (autoImportCheckbox) {
        autoImportCheckbox.checked = settings.autoImport;
    }

    // Persist immediately so auto-import state survives Premiere restart
    if (fm_settingsWriteDebounceTimer) {
        clearTimeout(fm_settingsWriteDebounceTimer);
        fm_settingsWriteDebounceTimer = null;
    }
    fm_pendingSettingsWriteData = null;
    fm_writeSettingsToFile(settings);

    // Keep localStorage as legacy/backup storage
    localStorage.setItem('fileManagerSettings', JSON.stringify(settings));
}

// Update auto-import toggle button states
function updateAutoImportButtons() {
    const mainToggle = document.getElementById('autoImportToggle');
    const compactToggle = document.getElementById('compactAutoToggle');

    // Update header button
    if (mainToggle) {
        const spanElement = mainToggle.querySelector('span');
        if (settings.autoImport) {
            mainToggle.classList.add('active');
            if (spanElement) spanElement.textContent = 'Auto: ON';
        } else {
            mainToggle.classList.remove('active');
            if (spanElement) spanElement.textContent = 'Auto: OFF';
        }
    }

    // Update compact button
    if (compactToggle) {
        const spanElement = compactToggle.querySelector('span');
        if (settings.autoImport) {
            compactToggle.classList.add('active');
            if (spanElement) spanElement.textContent = 'Auto: ON';
        } else {
            compactToggle.classList.remove('active');
            if (spanElement) spanElement.textContent = 'Auto: OFF';
        }
    }
}

// Toggle debug section visibility
function toggleDebugSection() {
    const debugContent = document.getElementById('debugContent');
    const debugToggleIcon = document.getElementById('debugToggleIcon');

    if (debugContent.style.display === 'none') {
        debugContent.style.display = 'block';
        debugToggleIcon.textContent = '▲';
        debugToggleIcon.style.transform = 'rotate(180deg)';
    } else {
        debugContent.style.display = 'none';
        debugToggleIcon.textContent = '▼';
        debugToggleIcon.style.transform = 'rotate(0deg)';
    }
}

// Event listeners
document.addEventListener('DOMContentLoaded', () => {
    fm_applyPremierePanelTheme();
    fm_bindPremiereThemeListener();
    loadSettings();
    getProjectInfo();
    initVersionLink();

    // Connect fileOperations.js logging to the UI debug panel
    if (typeof fm_setLogCallback === 'function') {
        fm_setLogCallback((message, level) => {
            debugLog(message, level);
        });
        debugLog('File operations logging connected', 'info');
    }

    document.getElementById('settingsBtn').addEventListener('click', openSettings);
    document.getElementById('closeSettingsBtn').addEventListener('click', closeSettings);
    document.getElementById('saveSettingsBtn').addEventListener('click', saveSettings);
    document.getElementById('browseRootBtn').addEventListener('click', browseRootFolder);
    document.getElementById('addFolderLabelRuleBtn').addEventListener('click', () => {
        // Preserve in-progress row edits before adding and focusing a fresh rule.
        settings.folderLabelRules = fm_readFolderLabelRulesFromUI();
        settings.folderLabelRules.push({ folderName: '', labelColor: 0 });
        fm_renderFolderLabelRules();
        const inputs = document.querySelectorAll('#folderLabelRules .folder-label-name');
        if (inputs.length) {
            inputs[inputs.length - 1].focus();
        }
    });
    document.getElementById('addFolderBinRuleBtn').addEventListener('click', () => {
        // Preserve in-progress edits before adding a new source-folder-to-bin mapping.
        settings.folderBinRules = fm_readFolderBinRulesFromUI();
        settings.folderBinRules.push({ folderName: '', binPath: '' });
        fm_renderFolderBinRules();
        const inputs = document.querySelectorAll('#folderBinRules .folder-bin-source');
        if (inputs.length) {
            inputs[inputs.length - 1].focus();
        }
    });

    document.getElementById('analyzeBtn').addEventListener('click', analyzeAll);

    // Structure controls use a separate tab so import/consolidation remains uncluttered.
    document.getElementById('mediaTabBtn').addEventListener('click', () => fm_setActivePanelTab('media'));
    document.getElementById('structureTabBtn').addEventListener('click', () => fm_setActivePanelTab('structure'));
    document.getElementById('analyzeStructureBtn').addEventListener('click', fm_analyzeStructure);
    document.getElementById('syncToDiskBtn').addEventListener('click', fm_syncStructureToDisk);
    document.getElementById('syncToPremiereBtn').addEventListener('click', fm_syncStructureToPremiere);

    // Import column controls
    document.getElementById('selectAllImportBtn').addEventListener('click', selectAllImport);
    document.getElementById('deselectAllImportBtn').addEventListener('click', deselectAllImport);
    document.getElementById('importBtn').addEventListener('click', importSelected);

    // Export column controls
    document.getElementById('selectAllExportBtn').addEventListener('click', selectAllExport);
    document.getElementById('deselectAllExportBtn').addEventListener('click', deselectAllExport);
    document.getElementById('exportBtn').addEventListener('click', exportSelected);

    // Compact mode
    document.getElementById('compactImportBtn').addEventListener('click', compactImport);
    document.getElementById('compactExportBtn').addEventListener('click', compactExport);
    fm_initializeSpellbook();

    // Debug
    document.getElementById('clearLogsBtn').addEventListener('click', clearDebugLogs);

    // Instant language change from settings
    document.getElementById('languageSelect').addEventListener('change', function () {
        changeLanguage(this.value);
    });

    // Instant language change from header
    document.getElementById('headerLanguageSelect').addEventListener('change', function () {
        changeLanguage(this.value);
    });

    // Initialize auto-import toggle buttons state
    updateAutoImportButtons();

    // Initialize auto-import if enabled
    if (settings.autoImport) {
        startAutoImport();
    }

    // Check for updates
    checkForUpdates();
});

// ============================================================================
// UPDATE SYSTEM
// ============================================================================

function openExternalUrl(url) {
    // Open external links through CEP in Premiere, with a browser fallback for local tests.
    try {
        const hasCepBrowser = typeof cep !== 'undefined' || (typeof window !== 'undefined' && window.cep);
        if (hasCepBrowser && csInterface && typeof csInterface.openURLInDefaultBrowser === 'function') {
            csInterface.openURLInDefaultBrowser(url);
            return;
        }
    } catch (e) {
        console.error('[Link] Error opening URL through CEP:', e);
    }

    try {
        const popup = window.open(url, '_blank');
        if (!popup) {
            window.location.href = url;
        }
    } catch (e) {
        console.error('[Link] Browser fallback failed:', e);
    }
}

// Keep the public notes available when Premiere is offline.
let publicRelease = {
    tag_name: 'v1.6.0',
    body: `New features

• Open the product page and release notes from the new File Manager header.
• Synchronize Premiere bins and folders on disk in either direction.
• Import media into a bin or sub-bin based on its source folder.

Fixes

• Consolidate relinks existing destination files of the same size.
• Analysis progress and label settings follow the selected language.
• Fixed the /bin/bash^M error in the macOS installer.`
};

function renderReleaseNotes() {
    document.getElementById('releaseVersion').textContent = publicRelease.tag_name;
    // Strip GitHub formatting and display remote text without interpreting HTML.
    document.getElementById('releaseBody').textContent = publicRelease.body
        .replace(/^## Premiere File Manager v[^\n]*\n/, '')
        .replace(/^#+ +/gm, '').replace(/^(?:- |\* )/gm, '• ').replace(/\*\*|`/g, '').trim();
}

function initVersionLink() {
    const badge = document.getElementById('versionInfo');
    const dialog = document.getElementById('releaseDialog');
    const version = getAppVersion();
    const key = 'fileManagerDismissedVersion';
    let pending = localStorage.getItem(key) !== version;
    badge.textContent = 'v' + version;
    document.getElementById('productLink').addEventListener('click', () => openExternalUrl(PRODUCT_PAGE_URL));

    function showNotes() {
        if (dialog.open || !badge.offsetWidth) return;
        renderReleaseNotes();
        dialog.showModal();
    }

    function dismissNotes() {
        pending = false;
        dialog.close();
        localStorage.setItem(key, version);
    }

    // Follow the header's actual visibility. Shrinking the panel must not dismiss unread notes.
    function syncPanel() {
        if (!badge.offsetWidth) {
            if (dialog.open) dialog.close();
        } else if (pending) {
            showNotes();
        }
    }

    badge.addEventListener('click', showNotes);
    document.getElementById('releaseClose').addEventListener('click', dismissNotes);
    dialog.addEventListener('cancel', (event) => {
        event.preventDefault();
        dismissNotes();
    });
    window.addEventListener('resize', syncPanel);
    syncPanel();
}

/**
 * Compare two version strings (e.g. "1.0.0" vs "1.0.1")
 */
function compareVersions(v1, v2) {
    const p1 = v1.replace(/^v/, '').split('.').map(Number);
    const p2 = v2.replace(/^v/, '').split('.').map(Number);
    const len = Math.max(p1.length, p2.length);

    for (let i = 0; i < len; i++) {
        const num1 = p1[i] || 0;
        const num2 = p2[i] || 0;
        if (num1 > num2) return 1;
        if (num1 < num2) return -1;
    }
    return 0;
}

/**
 * Get current version from manifest
 */
function getAppVersion() {
    try {
        if (window.cep && window.cep.fs) {
            const path = window.cep.fs.readFile(csInterface.getSystemPath(SystemPath.EXTENSION) + "/CSXS/manifest.xml");
            if (path.data) {
                const match = path.data.match(/ExtensionBundleVersion="([^"]+)"/);
                if (match && match[1]) {
                    return match[1];
                }
            }
        }
    } catch (e) {
        console.error('[Update] Error reading manifest:', e);
    }
    return CURRENT_VERSION;
}

/**
 * Check for updates on GitHub
 */
async function checkForUpdates() {
    console.log('[Update] Checking for updates...');
    const localVersion = getAppVersion();
    console.log('[Update] Local version:', localVersion);

    try {
        if (window.require) {
            const https = require('https');
            const options = {
                hostname: 'api.github.com',
                path: `/repos/${GITHUB_REPO}/releases/latest`,
                method: 'GET',
                headers: {
                    'User-Agent': 'PremiereCommon-UpdateCheck'
                }
            };

            const req = https.request(options, (res) => {
                let data = '';
                res.on('data', (chunk) => data += chunk);
                res.on('end', () => {
                    handleUpdateResponse(data, localVersion);
                });
            });

            req.on('error', (e) => {
                console.error('[Update] Network error:', e);
            });

            req.end();
        } else {
            // Fallback to fetch
            const response = await fetch(`https://api.github.com/repos/${GITHUB_REPO}/releases/latest`);
            if (response.ok) {
                const data = await response.text();
                handleUpdateResponse(data, localVersion);
            }
        }

    } catch (e) {
        console.error('[Update] Unexpected error:', e);
    }
}

function handleUpdateResponse(data, localVersion) {
    try {
        const release = JSON.parse(data);
        if (!release.tag_name || release.draft || release.prerelease) return;
        if (release.body) {
            publicRelease = release;
            if (document.getElementById('releaseDialog').open) renderReleaseNotes();
        }
        const latestVersion = release.tag_name.replace(/^v/, '');

        console.log('[Update] Latest version:', latestVersion);

        if (compareVersions(latestVersion, localVersion) > 0) {
            console.log('[Update] New version available!');

            // Find zip asset
            const zipAsset = release.assets.find(asset => asset.name.endsWith('.zip'));
            const downloadUrl = zipAsset ? zipAsset.browser_download_url : release.html_url;

            showUpdateBanner(downloadUrl);
        } else {
            console.log('[Update] App is up to date.');
        }
    } catch (e) {
        console.error('[Update] Error parsing response:', e);
    }
}

/**
 * Show update banner
 */
function showUpdateBanner(downloadUrl) {
    const banner = document.getElementById('updateBanner');
    if (banner) {
        banner.style.display = 'block';

        // Use translation function
        banner.textContent = t('status.updateAvailable');

        banner.onclick = function () {
            if (downloadUrl) {
                openExternalUrl(downloadUrl);
            }
        };
    }
}
