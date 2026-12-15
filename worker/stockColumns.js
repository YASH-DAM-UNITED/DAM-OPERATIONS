// Shared stock-date allocation for BART, GLOR and MOOMA.
export function stockDateColumn(rows, date) {
  const headers = rows[0] || [];
  const existing = headers.findIndex((v, i) => i >= 3 && String(v).trim() === String(date).trim());
  if (existing >= 0) return existing;
  // Append after the last occupied cell, not just the last header. This
  // protects quantities in columns whose header is accidentally blank.
  let next = 3;
  for (const row of rows) {
    for (let i = row.length - 1; i >= next; i--) {
      if (row[i] !== undefined && row[i] !== null && String(row[i]) !== '') {
        next = i + 1;
        break;
      }
    }
  }
  return next;
}

export async function ensureStockColumn(request, spreadsheetId, title, index) {
  const base = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}`;
  const meta = await request(`${base}?fields=sheets(properties(sheetId,title,gridProperties(columnCount,rowCount)) )`.replace(/ /g, ''));
  const sheet = meta.sheets?.find(s => s.properties?.title === title)?.properties;
  const count = sheet?.gridProperties?.columnCount;
  if (!Number.isInteger(count) || count < 1) throw Error(`Cannot determine column capacity for ${title}.`);
  if (index < count) return;
  const end = index + 1;
  const requests = [{appendDimension:{sheetId:sheet.sheetId,dimension:'COLUMNS',length:end-count}}];
  // Copy only formatting; never copy old dates or stock quantities.
  requests.push({copyPaste:{source:{sheetId:sheet.sheetId,startColumnIndex:count-1,endColumnIndex:count,startRowIndex:0,endRowIndex:sheet.gridProperties.rowCount},destination:{sheetId:sheet.sheetId,startColumnIndex:count,endColumnIndex:end,startRowIndex:0,endRowIndex:sheet.gridProperties.rowCount},pasteType:'PASTE_FORMAT',pasteOrientation:'NORMAL'}});
  await request(`${base}:batchUpdate`, {requests});
}

// Normal submissions use the original single write. Only a grid-capacity
// rejection triggers metadata lookup, expansion and a retry.
export async function writeStockWithGrowth(write, request, id, title, index) {
  try { return await write(); }
  catch (error) {
    if (!/exceeds grid limits|outside (?:the )?grid|out of bounds|beyond (?:the )?grid/i.test(String(error?.message || error))) throw error;
    await ensureStockColumn(request, id, title, index);
    return await write();
  }
}
