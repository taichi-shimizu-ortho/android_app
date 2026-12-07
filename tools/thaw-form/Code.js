/**
 * 細胞解凍アプリ（frontend/src/pages/CellThaw.tsx）の記録用 Google フォームを作成する。
 *
 * - フォーム「細胞解凍 記録」と回答先スプレッドシート「細胞解凍 記録（回答）」を作り、連携する。
 * - アプリが POST する formResponse URL と各質問の entry ID を、ログと
 *   スプレッドシートの「entry_ids」シートに出力する。
 *
 * 一度だけ実行すること（再実行すると別のフォームがもう一つできる）。
 */
function createThawForm() {
  const form = FormApp.create('細胞解凍 記録');
  form.setDescription('細胞解凍アプリ（Lab Protocol App）からの自動送信用。凍結細胞数と播種枚数を記録する。');
  form.setCollectEmail(false);
  form.setAcceptingResponses(true);
  if (typeof form.setPublished === 'function') {
    form.setPublished(true);
  }

  const frozen = form.addTextItem()
    .setTitle('凍結細胞数（×10^4 cells / 1 mL バイアル）')
    .setRequired(true)
    .setValidation(FormApp.createTextValidation().requireNumber().build());
  const dishes = form.addTextItem()
    .setTitle('播種枚数（φ60mm）')
    .setRequired(true)
    .setValidation(FormApp.createTextValidation().requireWholeNumber().build());
  const perDish = form.addTextItem()
    .setTitle('1枚あたり細胞数（×10^4 cells）')
    .setRequired(true)
    .setValidation(FormApp.createTextValidation().requireNumber().build());
  const notes = form.addParagraphTextItem()
    .setTitle('メモ');

  const ss = SpreadsheetApp.create('細胞解凍 記録（回答）');
  form.setDestination(FormApp.DestinationType.SPREADSHEET, ss.getId());

  // 事前入力 URL から entry ID を取り出す（質問の追加順と同じ順で並ぶ）
  const prefilled = form.createResponse()
    .withItemResponse(frozen.createResponse('1'))
    .withItemResponse(dishes.createResponse('1'))
    .withItemResponse(perDish.createResponse('1'))
    .withItemResponse(notes.createResponse('x'))
    .toPrefilledUrl();
  const ids = (prefilled.match(/entry\.\d+/g) || []);
  if (ids.length !== 4) {
    throw new Error('entry ID を 4 つ取得できませんでした: ' + prefilled);
  }

  const publishedUrl = form.getPublishedUrl();
  const result = {
    form_response_url: publishedUrl.replace(/\/viewform.*$/, '/formResponse'),
    form_view_url: publishedUrl,
    form_edit_url: form.getEditUrl(),
    spreadsheet_url: ss.getUrl(),
    entries: {
      frozen_cells_1e4: ids[0],
      dish_count: ids[1],
      cells_per_dish_1e4: ids[2],
      notes: ids[3]
    }
  };

  const sheet = ss.insertSheet('entry_ids');
  const rows = [
    ['key', 'value'],
    ['form_response_url', result.form_response_url],
    ['form_view_url', result.form_view_url],
    ['form_edit_url', result.form_edit_url],
    ['frozen_cells_1e4', result.entries.frozen_cells_1e4],
    ['dish_count', result.entries.dish_count],
    ['cells_per_dish_1e4', result.entries.cells_per_dish_1e4],
    ['notes', result.entries.notes]
  ];
  sheet.getRange(1, 1, rows.length, 2).setValues(rows);

  Logger.log(JSON.stringify(result, null, 2));
  return result;
}
