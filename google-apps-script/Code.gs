/**
 * VastraSync - 15 GB Google Drive Photo Vault & Google Sheets Mirror
 * Deploy as Web App: Execute as "Me", Who has access "Anyone"
 */
const SECRET_TOKEN = "CHANGE_ME_TO_A_RANDOM_SECRET_32_CHARS";
const ROOT_FOLDER_NAME = "VastraSync_Shop_Vault";
const SHEET_NAME = "VastraSync_Master_Ledger";

function doPost(e) {
  try {
    const payload = JSON.parse(e.postData.contents);
    if (payload.token !== SECRET_TOKEN) {
      return jsonOut({ ok: false, error: "Unauthorized" });
    }

    if (payload.action === "upload_photo") {
      const folder = getOrCreateSubfolder(payload.folder || "Manual_Bills");
      const bytes = Utilities.base64Decode(payload.base64);
      const blob = Utilities.newBlob(bytes, payload.mimeType || "image/webp", payload.filename || ("bill_" + Date.now() + ".webp"));
      const file = folder.createFile(blob);
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      return jsonOut({
        ok: true,
        fileId: file.getId(),
        viewUrl: "https://drive.google.com/uc?export=view&id=" + file.getId(),
        driveUrl: file.getUrl()
      });
    }

    if (payload.action === "sync_sheet") {
      const ss = getOrCreateSpreadsheet();
      const tab = getOrCreateTab(ss, payload.tab, payload.headers);
      tab.appendRow(payload.row);
      return jsonOut({ ok: true, sheetUrl: ss.getUrl() });
    }

    return jsonOut({ ok: false, error: "Unknown action" });
  } catch (err) {
    return jsonOut({ ok: false, error: err.toString() });
  }
}

function getOrCreateSubfolder(subName) {
  const roots = DriveApp.getFoldersByName(ROOT_FOLDER_NAME);
  const root = roots.hasNext() ? roots.next() : DriveApp.createFolder(ROOT_FOLDER_NAME);
  const subs = root.getFoldersByName(subName);
  return subs.hasNext() ? subs.next() : root.createFolder(subName);
}

function getOrCreateSpreadsheet() {
  const files = DriveApp.getFilesByName(SHEET_NAME);
  if (files.hasNext()) return SpreadsheetApp.open(files.next());
  const ss = SpreadsheetApp.create(SHEET_NAME);
  const root = getOrCreateSubfolder("Ledgers");
  DriveApp.getFileById(ss.getId()).moveTo(root);
  return ss;
}

function getOrCreateTab(ss, tabName, headers) {
  let sheet = ss.getSheetByName(tabName);
  if (!sheet) {
    sheet = ss.insertSheet(tabName);
    if (headers && headers.length) sheet.appendRow(headers);
  }
  return sheet;
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
