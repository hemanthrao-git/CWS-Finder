// Run runBackfillBatch manually to index existing files in the configured folders.
function runBackfillBatch() {
  Logger.log('CWS indexer version: ' + indexerVersion_());
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) {
    scheduleBackfill_();
    return;
  }
  try {
    validateIndexerConfig_();
    const props = PropertiesService.getScriptProperties();
    const approvedId = (props.getProperty('APPROVED_FOLDER_ID') || '').trim();
    const configured = props.getProperty('BACKFILL_FOLDER_IDS') ||
      [props.getProperty('UPLOAD_FOLDER_ID'), approvedId].filter(Boolean).join(',');
    const folders = configured.split(',').map(s => s.trim()).filter(Boolean);
    if (!folders.length) throw new Error('Set BACKFILL_FOLDER_IDS or UPLOAD_FOLDER_ID.');
    let folderIndex = Number(props.getProperty('BF_FOLDER_IDX') || 0);
    let pageToken = props.getProperty('BF_PAGE_TOKEN') || '';
    if (!Number.isInteger(folderIndex) || folderIndex < 0 || folderIndex > folders.length) {
      throw new Error('Invalid backfill cursor. Run resetBackfillCursor to start again.');
    }
    const started = Date.now();
    let indexed = 0;
    let failed = 0;
    while (folderIndex < folders.length) {
      if (Date.now() - started > 240000) {
        props.setProperty('BF_FOLDER_IDX', String(folderIndex));
        if (pageToken) props.setProperty('BF_PAGE_TOKEN', pageToken);
        else props.deleteProperty('BF_PAGE_TOKEN');
        scheduleBackfill_();
        Logger.log('Backfill paused. Indexed this run: ' + indexed + ', failed: ' + failed);
        return;
      }
      const folderId = folders[folderIndex];
      // Save the current page before processing; already indexed files are skipped on resume.
      props.setProperty('BF_FOLDER_IDX', String(folderIndex));
      if (pageToken) props.setProperty('BF_PAGE_TOKEN', pageToken);
      else props.deleteProperty('BF_PAGE_TOKEN');
      const options = {
        q: "'" + folderId.replace(/'/g, "\\'") + "' in parents and trashed = false and mimeType != 'application/vnd.google-apps.folder'",
        pageSize: 5,
        fields: 'nextPageToken,files(id,name)'
      };
      if (pageToken) options.pageToken = pageToken;
      const page = Drive.Files.list(options);
      for (const file of page.files || []) {
        if (Date.now() - started > 240000) {
          scheduleBackfill_();
          Logger.log('Backfill paused within page. Indexed: ' + indexed + ', failed: ' + failed);
          return;
        }
        try {
          if (!isAlreadyIndexed_(file.id)) {
            processSingleFile_(DriveApp.getFileById(file.id), folderId === approvedId);
            indexed++;
          }
        } catch (err) {
          failed++;
          Logger.log('Backfill failed for file ID ' + file.id + ': ' + err.message);
        }
      }
      pageToken = page.nextPageToken || '';
      if (!pageToken) folderIndex++;
    }
    props.deleteProperty('BF_FOLDER_IDX');
    props.deleteProperty('BF_PAGE_TOKEN');
    Logger.log('Backfill finished. Indexed this run: ' + indexed + ', failed: ' + failed +
      '. Run again after correcting any failures.');
  } finally {
    lock.releaseLock();
  }
}

function scheduleBackfill_() {
  const exists = ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'continueBackfill');
  if (!exists) ScriptApp.newTrigger('continueBackfill').timeBased().after(60000).create();
}

function continueBackfill() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'continueBackfill')
    .forEach(t => ScriptApp.deleteTrigger(t));
  runBackfillBatch();
}

function resetBackfillCursor() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) throw new Error('Indexer is running. Try again later.');
  try {
    const props = PropertiesService.getScriptProperties();
    props.deleteProperty('BF_FOLDER_IDX');
    props.deleteProperty('BF_PAGE_TOKEN');
    ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'continueBackfill')
      .forEach(t => ScriptApp.deleteTrigger(t));
  } finally {
    lock.releaseLock();
  }
}
// Run manually after enabling PDF conversion and confirming the approved folder.
// Updates text only for existing records. Original files and approval fields are unchanged.
function backfillApprovedPdfText() {
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('ENABLE_PDF_CONVERSION') !== 'true') {
    throw new Error('Set ENABLE_PDF_CONVERSION to true after reviewing the conversion procedure.');
  }
  const folderId = props.getProperty('APPROVED_FOLDER_ID');
  if (!folderId) throw new Error('Set APPROVED_FOLDER_ID.');
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) throw new Error('Indexer is running. Try again later.');
  try {
    const config = supabaseConfig_(props);
    const files = DriveApp.getFolderById(folderId).getFilesByType(MimeType.PDF);
    const started = Date.now();
    let updated = 0;
    while (files.hasNext() && Date.now() - started < 240000) {
      const file = files.next();
      try {
        const endpoint = config.url + '/rest/v1/assets?drive_file_id=eq.' + encodeURIComponent(file.getId());
        const lookup = UrlFetchApp.fetch(endpoint + '&select=id,type,extracted_text', {
          headers: supabaseHeaders_(config.key), muteHttpExceptions: true
        });
        if (lookup.getResponseCode() !== 200) throw new Error('Lookup failed.');
        const row = JSON.parse(lookup.getContentText())[0];
        if (!row || row.type !== 'document' || (row.extracted_text || '').trim()) continue;
        const text = extractPdfText_(file);
        if (!text.trim()) throw new Error('No text extracted.');
        const response = UrlFetchApp.fetch(config.url + '/rest/v1/assets?id=eq.' + encodeURIComponent(row.id), {
          method: 'patch', contentType: 'application/json', headers: supabaseHeaders_(config.key),
          payload: JSON.stringify({ extracted_text: text }), muteHttpExceptions: true
        });
        if (response.getResponseCode() >= 300) throw new Error('Text update failed.');
        updated++;
        Logger.log('Extracted text for file ID ' + file.getId());
      } catch (err) { Logger.log('PDF text extraction failed for ' + file.getId() + ': ' + err.message); }
    }
    Logger.log('PDF records updated: ' + updated + '. Run again if needed.');
  } finally { lock.releaseLock(); }
}

