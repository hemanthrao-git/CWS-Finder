/**
 * CWS FINDER — STAGE 2A: GOOGLE APPS SCRIPT WATCHER (Code.gs)
 * ============================================================================
 * Instructions:
 * 1. Open https://script.google.com -> Click "New Project"
 * 2. In the left panel, click "+" next to Services -> Select "Drive API" (v3) -> Click "Add"
 * 3. Replace Code.gs with this file.
 * 4. In Project Settings (gear icon) -> "Script Properties", add:
 *      UPLOAD_FOLDER_ID   = <ID of your 01_Upload_Dropzone folder>
 *      APPROVED_FOLDER_ID = <ID of your 03_Approved_Docs folder>
 *      FORM_SHEET_ID      = <ID of your Google Form responses Sheet>
 *      SUPABASE_URL       = https://your-project.supabase.co
 *      SUPABASE_KEY       = <your-supabase-service-role-key>
 *      GEMINI_API_KEY     = <your-gemini-api-key>
 * 5. Add a 5-minute time trigger for watchUploadFolder
 * ============================================================================
 */

function indexerVersion_() {
  return '2026-12-19-sheet-warning';
}

function watchUploadFolder() {
  Logger.log('CWS indexer version: ' + indexerVersion_());
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
  validateIndexerConfig_();
  const props = PropertiesService.getScriptProperties();
  const uploadFolderId = props.getProperty('UPLOAD_FOLDER_ID');
  const approvedFolderId = props.getProperty('APPROVED_FOLDER_ID');

  if (!uploadFolderId) {
    Logger.log('Error: UPLOAD_FOLDER_ID script property is missing.');
    return;
  }

  const startTime = Date.now();
  let processed = 0;

  processed += scanFolder_(uploadFolderId, false, startTime, 15 - processed);

  if (approvedFolderId && approvedFolderId !== uploadFolderId && processed < 15) {
    processed += scanFolder_(approvedFolderId, true, startTime, 15 - processed);
  }

  Logger.log('watchUploadFolder finished. Newly indexed files: ' + processed);
  } finally {
    lock.releaseLock();
  }
}

function scanFolder_(folderId, isApprovedDoc, startTime, maxCount) {
  const folder = DriveApp.getFolderById(folderId);
  const files = folder.getFiles();
  let count = 0;

  while (files.hasNext() && count < maxCount) {
    // Safety exit at 4.5 minutes to stay well within Apps Script 6-minute quota limit
    if (Date.now() - startTime > 270000) break;

    const file = files.next();
    try {
    if (isAlreadyIndexed_(file.getId())) {
      continue;
    }

    processSingleFile_(file, isApprovedDoc);
    count++;
    } catch (err) {
      Logger.log('Indexing failed for file ID ' + file.getId() + ': ' + err.message);
    }
  }
  return count;
}

function processSingleFile_(file, isApprovedDoc) {
  const props = PropertiesService.getScriptProperties();
  const originalName = file.getName();
  const mime = file.getMimeType();
  const assetType = detectAssetType_(mime);

  // 1. Lookup Upload Form Sheet metadata by matching original filename
  const matchedRow = safeLookupFormMetadata_(props.getProperty('FORM_SHEET_ID'), originalName);
  const formRow = matchedRow || {};
  const photographer = String(formRow.photographer || 'UNKNOWN').toUpperCase().replace(/[^A-Z0-9]/g, '');

  // 2. Read EXIF / Video Metadata via Drive Advanced Service (Drive API v3)
  const meta = Drive.Files.get(file.getId(), {
    fields: 'id,name,webViewLink,md5Checksum,createdTime,imageMediaMetadata,videoMediaMetadata,thumbnailLink'
  });

  let dateSource = 'upload_date';
  let dateTaken = meta.createdTime || new Date().toISOString();
  let gps = '';

  if (meta.imageMediaMetadata && meta.imageMediaMetadata.time) {
    // Drive returns EXIF time as "YYYY:MM:DD HH:MM:SS"
    const rawTime = String(meta.imageMediaMetadata.time).trim();
    const isoCandidate = rawTime.replace(/^(\d{4}):(\d{2}):(\d{2})\s+/, '$1-$2-$3T') + 'Z';
    if (!isNaN(Date.parse(isoCandidate))) {
      dateTaken = new Date(isoCandidate).toISOString();
      dateSource = 'exif';
    }
  }
  if (meta.imageMediaMetadata && meta.imageMediaMetadata.location) {
    const loc = meta.imageMediaMetadata.location;
    if (loc.latitude !== undefined && loc.longitude !== undefined) {
      gps = loc.latitude.toFixed(4) + ', ' + loc.longitude.toFixed(4);
    }
  }

  // Prepare an index display name without modifying the Drive file.
  const shortId = Utilities.getUuid().replace(/-/g, '').substring(0, 5).toUpperCase();
  const ext = originalName.includes('.') ? '.' + originalName.split('.').pop().toLowerCase() : '';
  const stamp = Utilities.formatDate(new Date(dateTaken), 'UTC', 'yyyy-MM-dd_HHmmss');
  const cleanPhotoName = photographer || 'UNKNOWN';
  const newName = matchedRow ? stamp + '_' + cleanPhotoName + '_' + shortId + ext : originalName;


  // 4. Reverse-geocode GPS via Nominatim OpenStreetMap (free, 1 req/sec limit)
  const place = gps ? reverseGeocodeNominatim_(gps) : (formRow.location || '');

  // 5. Gemini Vision (photos & video keyframes) OR Document text extraction
  let aiTags = { species_tags: [], other_tags: [], description: '' };
  let extractedText = '';

  if (assetType === 'photo' || assetType === 'video') {
    aiTags = tagMediaWithGemini_(file, assetType, props.getProperty('GEMINI_API_KEY'));
  } else {
    if (mime !== 'application/pdf' || isApprovedDoc) {
      extractedText = extractDocText_(file, mime);
    }
  }

  // 6. Safety flags: unknown photographer, unknown rights, or low-confidence (<0.75) tags
  const rightsStatus = normalizeRights_(formRow.usageRights);
  const lowConf = (aiTags.species_tags || []).some(t => t.confidence < 0.75);

  const reviewReasons = [];
  if (!matchedRow && !isApprovedDoc) reviewReasons.push('Form metadata pending');
  if (cleanPhotoName === 'UNKNOWN') reviewReasons.push('Missing photographer in Upload Form Sheet');
  if (rightsStatus === 'unknown') reviewReasons.push('Unknown usage rights');
  if (dateSource === 'upload_date' && assetType !== 'document') reviewReasons.push('No EXIF date found — used upload date');
  if (lowConf) reviewReasons.push('One or more AI tags below 0.75 confidence');
  if (assetType === 'document' && !extractedText) reviewReasons.push('Document text extraction required');
  const confirmedApproval = isApprovedDoc && assetType === 'document' &&
    Boolean(String(formRow.approvedBy || '').trim()) && Boolean(formRow.documentDate);
  if (isApprovedDoc && assetType === 'document' && !confirmedApproval) {
    reviewReasons.push('Confirm document approval and date with CWS contact');
  }
  const needsReview = reviewReasons.length > 0;

  const thumbnailUrl = assetType !== 'document'
    ? ('https://drive.google.com/thumbnail?id=' + encodeURIComponent(file.getId()) + '&sz=w800')
    : '';

  // 7. Upsert into Supabase Postgres assets table
  const saved = upsertSupabaseAsset_(props, {
    drive_file_id: file.getId(),
    drive_link: meta.webViewLink || ('https://drive.google.com/file/d/' + file.getId() + '/view'),
    original_name: originalName,
    new_name: newName,
    type: assetType,
    thumbnail_url: thumbnailUrl,
    date_taken: dateTaken,
    date_source: dateSource,
    photographer: formRow.photographer || 'UNKNOWN',
    place: place,
    gps: gps,
    programme: formRow.programme || '',
    species_tags: aiTags.species_tags,
    other_tags: aiTags.other_tags,
    event: formRow.event || '',
    usage_rights: formRow.usageRights || 'Unknown',
    rights_status: rightsStatus,
    description: aiTags.description,
    extracted_text: extractedText,
    doc_approved: confirmedApproval,
    approved_by: isApprovedDoc ? (formRow.approvedBy || '') : '',
    approved_date: null,
    ...(formRow.documentDate ? { doc_date: formRow.documentDate } : {}),
    needs_review: needsReview,
    review_reasons: reviewReasons,
    file_hash: meta.md5Checksum || file.getId()
  });

  if (!saved) throw new Error('Supabase write failed; original file was unchanged.');
  // Keep the original Drive name, location and permissions unchanged.
  Logger.log('Indexed file ID ' + file.getId() + ': ' + originalName);
}

function detectAssetType_(mime) {
  if (mime.startsWith('image/')) return 'photo';
  if (mime.startsWith('video/')) return 'video';
  return 'document';
}

function normalizeRights_(raw) {
  if (!raw) return 'unknown';
  const lower = String(raw).trim().toLowerCase();
  if (lower === 'cleared') return 'cleared';
  if (lower === 'restricted') return 'restricted';
  return 'unknown';
}

function lookupFormMetadata_(sheetId, originalFilename) {
  if (!sheetId) throw new Error('Set FORM_SHEET_ID to the linked response spreadsheet ID.');
    const ss = SpreadsheetApp.openById(extractSheetId_(sheetId));
    const sheet = ss.getSheets().find(s => s.getLastColumn() > 0 &&
      s.getRange(1, 1, 1, s.getLastColumn()).getDisplayValues()[0]
        .some(h => /file\s*name/i.test(h)));
    if (!sheet) throw new Error('Response sheet needs an Original filename column.');
    const data = sheet.getDataRange().getValues();
    if (data.length < 2) return null;

    const headers = data[0].map(h => String(h).toLowerCase());
    const fileCol = headers.findIndex(h => /file\s*name/.test(h));
    const photoCol = headers.findIndex(h => h.includes('photographer') || h.includes('author'));
    const progCol = headers.findIndex(h => h.includes('programme') || h.includes('program'));
    const locCol = headers.findIndex(h => h.includes('location') || h.includes('reserve'));
    const rightsCol = headers.findIndex(h => h.includes('rights') || h.includes('usage'));
    const appCol = headers.findIndex(h => h.includes('approved by'));
    const dateCol = headers.findIndex(h => h.includes('document date'));

    for (let i = data.length - 1; i >= 1; i--) {
      const row = data[i];
      if (fileCol >= 0 && String(row[fileCol]).trim().toLowerCase() === originalFilename.trim().toLowerCase()) {
        return {
          photographer: photoCol >= 0 ? row[photoCol] : '',
          programme: progCol >= 0 ? row[progCol] : '',
          location: locCol >= 0 ? row[locCol] : '',
          usageRights: rightsCol >= 0 ? row[rightsCol] : '',
          approvedBy: appCol >= 0 ? row[appCol] : '',
          documentDate: dateCol >= 0 ? sheetDocumentDate_(row[dateCol], ss.getSpreadsheetTimeZone()) : ''
        };
      }
    }
  return null;
}

let formLookupWarningLogged_ = false;

function safeLookupFormMetadata_(sheetId, originalFilename) {
  if (formLookupWarningLogged_) return null;
  try {
    return lookupFormMetadata_(sheetId, originalFilename);
  } catch (err) {
    if (!formLookupWarningLogged_) {
      Logger.log('Form metadata unavailable. Files will be indexed with a review flag. Google error: ' + err.message);
      formLookupWarningLogged_ = true;
    }
    return null;
  }
}

function extractSheetId_(value) {
  const text = String(value || '').trim();
  const match = text.match(/^https:\/\/docs\.google\.com\/spreadsheets\/d\/([\w-]+)/);
  const id = match ? match[1] : text;
  if (!/^[\w-]+$/.test(id)) throw new Error('FORM_SHEET_ID must be the linked Google Sheets URL or spreadsheet ID.');
  return id;
}

function sheetDocumentDate_(value, timezone) {
  if (value instanceof Date && !isNaN(value.getTime())) return Utilities.formatDate(value, timezone, 'yyyy-MM-dd');
  const text = String(value || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return '';
  const date = new Date(text + 'T00:00:00Z');
  return !isNaN(date.getTime()) && date.toISOString().slice(0, 10) === text ? text : '';
}

function reverseGeocodeNominatim_(gps) {
  try {
    const parts = gps.split(',');
    if (parts.length < 2) return '';
    const lat = parts[0].trim();
    const lon = parts[1].trim();

    Utilities.sleep(1100); // Respect Nominatim 1 req/sec rate limit
    const url = 'https://nominatim.openstreetmap.org/reverse?format=json&lat=' + encodeURIComponent(lat) + '&lon=' + encodeURIComponent(lon);
    const res = UrlFetchApp.fetch(url, {
      headers: { 'User-Agent': 'CWS-Finder/1.0 (conservation@cwsindia.org)' },
      muteHttpExceptions: true
    });
    if (res.getResponseCode() === 200) {
      const data = JSON.parse(res.getContentText());
      return data.display_name || '';
    }
  } catch (e) {
    Logger.log('Nominatim error: ' + e);
  }
  return '';
}

function tagMediaWithGemini_(file, assetType, apiKey) {
  if (!apiKey) throw new Error('Set GEMINI_API_KEY for media tagging.');
  try {
    Utilities.sleep(4200); // Respect 15 RPM free tier limit
    const model = (PropertiesService.getScriptProperties().getProperty('GEMINI_MODEL') || 'gemini-3.5-flash-lite').trim().replace(/^models\//, '');
    if (!/^[a-zA-Z0-9._-]+$/.test(model)) throw new Error('Invalid GEMINI_MODEL.');
    const endpoint = 'https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent';
    const blob = assetType === 'photo' ? file.getBlob() : DriveApp.getFileById(file.getId()).getThumbnail();
    if (!blob) throw new Error('No media thumbnail available for tagging.');

    const payload = {
      contents: [{
        parts: [
          { text: 'Identify wildlife species (with scientific name if known), scene, and objects for Centre for Wildlife Studies. Return JSON: {"species_tags":[{"tag":"string","confidence":0.95}], "other_tags":["tag1"], "description":"string"}' },
          { inline_data: { mime_type: blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()) } }
        ]
      }],
      generationConfig: { responseMimeType: 'application/json' }
    };

    const res = UrlFetchApp.fetch(endpoint, {
      method: 'post',
      contentType: 'application/json',
      headers: { 'x-goog-api-key': apiKey },
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    });

    if (res.getResponseCode() === 200) {
      const rawText = JSON.parse(res.getContentText()).candidates[0].content.parts[0].text;
      const parsed = JSON.parse(rawText);
      const tags = (parsed.species_tags || []).map(t => ({
        tag: t.tag,
        confidence: Number(t.confidence || 0),
        verified: Number(t.confidence || 0) >= 0.75
      }));
      return {
        species_tags: tags,
        other_tags: parsed.other_tags || [],
        description: parsed.description || ''
      };
    } else {
      throw new Error('Gemini HTTP ' + res.getResponseCode() + '. Check GEMINI_MODEL, API access and quota.');
    }
  } catch (e) {
    throw new Error('Media tagging failed: ' + e.message);
  }
}

function extractDocText_(file, mime) {
  try {
    if (mime === 'text/plain' || mime === 'text/csv') {
      return file.getBlob().getDataAsString().substring(0, 1000000);
    }
    if (mime === 'application/vnd.google-apps.document') {
      return DocumentApp.openById(file.getId()).getBody().getText().substring(0, 1000000);
    }
    if (mime === 'application/pdf' &&
        PropertiesService.getScriptProperties().getProperty('ENABLE_PDF_CONVERSION') === 'true') {
      return extractPdfText_(file);
    }
  } catch (e) {
    Logger.log('Doc text extract note: ' + e);
  }
  return '';
}

// Drive converts the authorized PDF to a temporary Google Doc for text extraction.
// Only the temporary copy is trashed. The original is never modified.
function extractPdfText_(file) {
  let temporaryId = '';
  try {
    const temporary = Drive.Files.create({
      name: 'CWS temporary text extraction',
      mimeType: 'application/vnd.google-apps.document'
    }, file.getBlob(), { fields: 'id' });
    temporaryId = temporary.id;
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        const text = DocumentApp.openById(temporaryId).getBody().getText().trim();
        if (text) return text.substring(0, 1000000);
      } catch (_) { /* Conversion may still be processing. */ }
      Utilities.sleep(1000 * (attempt + 1));
    }
    throw new Error('PDF conversion returned no text.');
  } finally {
    if (temporaryId) {
      try { DriveApp.getFileById(temporaryId).setTrashed(true); }
      catch (_) { Logger.log('Temporary conversion needs cleanup. File ID: ' + temporaryId); }
    }
  }
}

function isAlreadyIndexed_(fileId) {
  const props = PropertiesService.getScriptProperties();
  const config = supabaseConfig_(props);
  const res = UrlFetchApp.fetch(config.url + '/rest/v1/assets?drive_file_id=eq.' + encodeURIComponent(fileId) + '&select=id,original_name,review_reasons', {
    headers: supabaseHeaders_(config.key), muteHttpExceptions: true
  });
  if (res.getResponseCode() !== 200) throw new Error('Supabase lookup HTTP ' + res.getResponseCode() + ': ' + res.getContentText());
  const rows = JSON.parse(res.getContentText());
  if (!rows.length) return false;
  if ((rows[0].review_reasons || []).includes('Form metadata pending')) {
    const props = PropertiesService.getScriptProperties();
    // Retry enrichment when the matching response becomes available.
    if (safeLookupFormMetadata_(props.getProperty('FORM_SHEET_ID'), rows[0].original_name)) return false;
  }
  return true;
}

function upsertSupabaseAsset_(props, assetData) {
  const config = supabaseConfig_(props);
    const res = UrlFetchApp.fetch(config.url + '/rest/v1/assets?on_conflict=drive_file_id', {
      method: 'post',
      contentType: 'application/json',
      headers: {
        ...supabaseHeaders_(config.key),
        'Prefer': 'resolution=merge-duplicates'
      },
      payload: JSON.stringify(assetData),
      muteHttpExceptions: true
    });
    const code = res.getResponseCode();
    if (code >= 200 && code < 300) {
      return true;
    }
    throw new Error('Supabase upsert HTTP ' + code + ': ' + res.getContentText());
}

function supabaseConfig_(props) {
  const raw = String(props.getProperty('SUPABASE_URL') || '').trim().replace(/\/+$/, '');
  const url = raw.replace(/\/rest\/v1$/i, '');
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url)) {
    throw new Error('SUPABASE_URL must be the project URL, e.g. https://PROJECT_REF.supabase.co. Remove dashboard paths and table names.');
  }
  const key = String(props.getProperty('SUPABASE_KEY') || '').trim();
  if (!key || key.startsWith('sb_publishable_')) throw new Error('SUPABASE_KEY must be the server secret or legacy service_role key.');
  return { url: url, key: key };
}

function supabaseHeaders_(key) {
  const headers = { apikey: key };
  if (key.startsWith('eyJ')) headers.Authorization = 'Bearer ' + key;
  return headers;
}

function validateIndexerConfig_() {
  const props = PropertiesService.getScriptProperties();
  const config = supabaseConfig_(props);
  const res = UrlFetchApp.fetch(config.url + '/rest/v1/assets?select=id&limit=1', {
    headers: supabaseHeaders_(config.key), muteHttpExceptions: true
  });
  if (res.getResponseCode() !== 200) throw new Error('Supabase preflight HTTP ' + res.getResponseCode() + ': ' + res.getContentText());
}

// Run manually from the editor to check configuration without indexing files or calling Gemini.
function checkIndexerSetup() {
  Logger.log('CWS indexer version: ' + indexerVersion_());
  validateIndexerConfig_();
  Logger.log('Supabase assets read access confirmed.');
  const props = PropertiesService.getScriptProperties();
  try {
    const sheet = SpreadsheetApp.openById(extractSheetId_(props.getProperty('FORM_SHEET_ID')));
    Logger.log('Response spreadsheet accessible: ' + sheet.getName());
  } catch (err) {
    Logger.log('Response spreadsheet unavailable. Indexing will continue with review flags. Google error: ' + err.message);
  }
}
