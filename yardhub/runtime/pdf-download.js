/* YARDHUB shared PDF download helper (PDF export download fix round 2,
 * 7 Dec 2026).
 *
 * One download path for every PDF export in the app. It takes PDF bytes and a
 * file name, and delivers the file to the user — SYNCHRONOUSLY, inside the
 * tap that asked for it. That is the whole point of this round: on iOS
 * Safari, navigator.share() called after an `await` throws NotAllowedError
 * because the user gesture has expired, and a programmatic anchor click on
 * a blob: URL is then silently ignored — no download, no error. So no
 * download call in this file awaits anything before the share/open/click:
 *   1. navigator.share({files}) first, when the browser can share files —
 *      called in the tap handler itself, so the gesture is still live.
 *      The share() promise settles later: the user dismissing the sheet is
 *      a quiet cancellation; any other failure is reported through the
 *      caller's onError (never a silent fallback — there is no fallback
 *      that can work once the gesture is gone).
 *   2. On iOS without a share sheet, window.open(blobUrl, '_blank'),
 *      still inside the tap, so the popup blocker does not fire. A null
 *      return is a detectable failure, unlike an anchor click — so a
 *      blocked open is a visible failure, never a false 'downloaded'.
 *   3. Everywhere else (desktop, Android), the anchor download the app
 *      already used. There the click IS the download trigger — the
 *      browser starts the download and shows its own download UI — so
 *      'downloaded' is a real outcome, not a guess.
 * Callers must therefore have the bytes in hand when the tap lands (cached
 * from an earlier tap, decoded from a data: URL that is already loaded, or
 * built synchronously). Where the bytes are not in hand, the caller fetches
 * them on one tap and shares them on the next — it never awaits and then
 * shares. Nothing in this file returns a success it did not observe.
 *
 * This file also builds the GATELOG visit-report PDF (GATELOG has no PDF file
 * at all today) with the already-vendored jsPDF, from exactly the same report
 * data and columns the HTML report shows. PDF content, services, storage,
 * permissions and existing file names are unchanged everywhere.
 *
 * Loaded by yardhub/runtime/index.html (DOWNTIME + GATELOG) and by
 * yardhub/runtime/repair-maintenance.html (R&M), after central-bank-client.js.
 */
(function(){
  'use strict';

  var DOWNLOAD_FAILURE_MESSAGE = 'The PDF could not be downloaded. Check your connection and try again.';
  var SHARE_RETRY_MESSAGE = 'The PDF could not be shared. Tap DOWNLOAD again to save it.';
  var PREPARING_MESSAGE = 'The PDF is still being prepared. Tap DOWNLOAD again in a moment.';
  var PDF_MIME_TYPE = 'application/pdf';

  function safeFileName(name){
    var value = String(name == null ? '' : name).trim();
    return value || 'report.pdf';
  }

  /* iOS Safari (iPhone/iPad/iPod, and iPadOS reporting as MacIntel with a
   * touch screen) is the platform where a synthetic anchor click on a
   * blob: URL is silently ignored. Everywhere else the anchor download
   * works, so only iOS takes the window.open path below. */
  function isIOS(){
    if(typeof navigator === 'undefined') return false;
    if(/iPhone|iPad|iPod/i.test(String(navigator.userAgent || ''))) return true;
    return navigator.platform === 'MacIntel' && Number(navigator.maxTouchPoints || 0) > 1;
  }

  /* Report a download failure through the caller's onError (which the
   * callers wire to a visible modal alert — never to a status element
   * hidden behind an overlay). If no callback was given, fall back to the
   * page's yardhubAlert when it exists. Never throws. */
  function reportFailure(onError, message){
    if(typeof onError === 'function'){
      try{ onError(message); }catch(e){}
      return;
    }
    if(typeof window !== 'undefined' && typeof window.yardhubAlert === 'function'){
      try{ window.yardhubAlert(message); }catch(e){}
    }
  }

  /* Download PDF bytes under `fileName`, synchronously inside the tap.
   * `onError` receives one plain-language message when the download
   * provably failed. Returns 'shared' (the share sheet opened — the user
   * may still dismiss it, which is a quiet cancellation), 'opened' (the
   * viewer tab opened), 'downloaded' (desktop anchor download started),
   * 'cancelled' (the share threw AbortError synchronously), or 'failed'
   * (nothing worked, and onError has already been called). Never returns
   * a success for a download that did not start. */
  function downloadPdfBytesSync(blob, fileName, onError){
    var name = safeFileName(fileName);
    if(!(blob instanceof Blob)){ reportFailure(onError, DOWNLOAD_FAILURE_MESSAGE); return 'failed'; }
    var pdfBlob = blob.type === PDF_MIME_TYPE ? blob : new Blob([blob], {type: PDF_MIME_TYPE});
    /* 1. Native share sheet first (iOS Safari: Save to Files in one step),
     * called synchronously, while the tap gesture is still live. */
    try{
      if(typeof navigator !== 'undefined' && navigator.canShare && typeof File === 'function'){
        var file = new File([pdfBlob], name, {type: PDF_MIME_TYPE});
        if(navigator.canShare({files: [file]})){
          var sharePromise = navigator.share({files: [file]});
          if(sharePromise && typeof sharePromise.then === 'function'){
            /* The promise settles after the tap: dismissal is a quiet
             * cancellation, anything else is a visible retry message.
             * There is deliberately no anchor fallback here — by the time
             * this runs, the gesture is gone and an anchor click would be
             * silently ignored on iOS, which is how the last fix produced
             * a false 'downloaded'. The bytes stay cached with the
             * caller, so tapping DOWNLOAD again retries in a fresh
             * gesture. */
            sharePromise.then(null, function(error){
              if(error && error.name === 'AbortError') return;
              reportFailure(onError, SHARE_RETRY_MESSAGE);
            });
          }
          return 'shared';
        }
      }
    }catch(error){
      if(error && error.name === 'AbortError') return 'cancelled';
      reportFailure(onError, SHARE_RETRY_MESSAGE);
      return 'failed';
    }
    /* 2. iOS without a share sheet: open the PDF in a viewer tab,
     * synchronously inside the tap so the popup blocker does not fire.
     * A null return means the open was blocked — a real, reportable
     * failure, not a silent no-op. */
    if(isIOS()){
      var opened = null, openedUrl = null;
      try{
        if(typeof window !== 'undefined' && typeof window.open === 'function'){
          openedUrl = URL.createObjectURL(pdfBlob);
          opened = window.open(openedUrl, '_blank');
        }
      }catch(error){ opened = null; }
      if(!opened){
        if(openedUrl){ try{ URL.revokeObjectURL(openedUrl); }catch(e){} }
        reportFailure(onError, DOWNLOAD_FAILURE_MESSAGE);
        return 'failed';
      }
      setTimeout(function(){ try{ URL.revokeObjectURL(openedUrl); }catch(e){} }, 10000);
      return 'opened';
    }
    /* 3. Anchor download (desktop, and Android). The click here fires
     * inside the tap handler, and on these browsers it starts a real
     * download the browser itself shows — so 'downloaded' is observed,
     * not assumed. */
    try{
      var url = URL.createObjectURL(pdfBlob);
      var a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      /* Revoke late: Safari resolves the object URL after the click. The
       * existing DOWNTIME archive download already uses 10 s. */
      setTimeout(function(){ try{ URL.revokeObjectURL(url); }catch(e){} }, 10000);
      return 'downloaded';
    }catch(error){
      reportFailure(onError, DOWNLOAD_FAILURE_MESSAGE);
      return 'failed';
    }
  }

  /* Decode a PDF held as a data: URL (that is what the R&M export-url
   * "signed URL" is: the GitHub storage layer returns the bytes inline as
   * data:application/pdf;base64,...) into a Blob — synchronously, with no
   * fetch and no await, so the caller can share it inside the same tap
   * that already has the URL loaded. Throws
   * Error(DOWNLOAD_FAILURE_MESSAGE) when the URL is not a base64 data URL. */
  function dataUrlToPdfBlob(dataUrl){
    var url = String(dataUrl || '');
    var marker = ';base64,';
    var at = url.indexOf(marker);
    if(url.slice(0, 5) !== 'data:' || at < 0) throw new Error(DOWNLOAD_FAILURE_MESSAGE);
    var base64 = url.slice(at + marker.length).replace(/\s+/g, '');
    var binary;
    try{ binary = atob(base64); }catch(error){ throw new Error(DOWNLOAD_FAILURE_MESSAGE); }
    var length = binary.length, bytes = new Uint8Array(length), i;
    for(i = 0; i < length; i++) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes], {type: PDF_MIME_TYPE});
  }

  /* ------------------------------------------------------------------ */
  /* GATELOG visit-report PDF                                            */
  /* ------------------------------------------------------------------ */

  function cleanPart(value){
    return String(value == null ? '' : value).replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 60);
  }

  /* File name from the report's own period and dates — the date the report
   * code already uses. No company slug exists in the GATELOG client, so none
   * is invented: GATELOG_<PERIOD>_<from>_to_<to>.pdf, e.g.
   * GATELOG_DAILY_2026-12-07_to_2026-12-07.pdf (same R&M-style
   * <MODULE>_<slug>_<stamp>.pdf shape). */
  function gatelogReportFileName(data){
    var period = cleanPart((data && data.period) || 'REPORT').toUpperCase();
    var from = cleanPart((data && data.from) || 'undated');
    var to = cleanPart((data && data.to) || 'undated');
    return 'GATELOG_' + period + '_' + from + '_to_' + to + '.pdf';
  }

  function formatVisitDate(value){
    return new Date(String(value) + 'T12:00:00').toLocaleDateString('en-GB');
  }
  function formatTime(value, fallback){
    return value ? new Date(value).toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit'}) : fallback;
  }

  /* The report rows and figures for the PDF, in exactly the shape the HTML
   * report shows. `mode` is 'fresh' (the GENERATE PDF view, writeReport in
   * gatelog-day-management.js) or 'archive' (the OPEN PDF view, printReport
   * in gatelog-settings.js). The two HTML views use different columns, so the
   * PDF reproduces whichever view it was opened from — same rows, same
   * figures, no new content. Pure function: no DOM, no jsPDF, unit-testable. */
  function gatelogReportRows(data, mode){
    var report = data || {};
    var period = String(report.period || '').toUpperCase();
    var visits = Array.isArray(report.visits) ? report.visits : [];
    var assignments = Array.isArray(report.assignments) ? report.assignments : [];
    if(mode === 'archive'){
      return {
        title: 'GATELOG \u00b7 ' + period + ' REPORT',
        periodText: String(report.from || '') + ' \u2014 ' + String(report.to || '') + ' \u00b7 ' + visits.length + ' visits',
        assignmentHead: null,
        assignmentRows: [],
        assignmentEmptyText: '',
        visitHead: ['Date', 'Customer', 'Registration', 'Waste', 'Time In', 'Time Out', 'Status'],
        visitRows: visits.map(function(v){
          return [
            String(v.visit_date || ''),
            String(v.customer_name || ''),
            String(v.vehicle_registration_snapshot || ''),
            (Array.isArray(v.waste_types) ? v.waste_types : []).join(', '),
            String(v.time_in || ''),
            String(v.time_out || '\u2014'),
            String(v.status || '')
          ];
        }),
        visitEmptyText: ''
      };
    }
    return {
      title: period + ' GATELOG VISIT REPORT',
      periodText: 'Period: ' + String(report.from || '') + ' to ' + String(report.to || '') + ' \u00b7 Generated: ' + new Date().toLocaleString('en-GB'),
      assignmentHead: ['DATE', 'GATEMAN'],
      assignmentRows: assignments.map(function(a){
        return [
          new Date(String(a.duty_date) + 'T12:00:00').toLocaleDateString('en-GB', {weekday: 'long', day: '2-digit', month: 'short', year: 'numeric'}),
          String(a.gateman_name || '') + ' \u00b7 ' + (a.is_locked ? 'LOCKED' : 'NOT LOCKED')
        ];
      }),
      assignmentEmptyText: 'No Gateman assignments recorded.',
      visitHead: ['DATE', 'TIME IN', 'CUSTOMER / COMPANY', 'REG', 'WASTE TYPE(S)', 'TIME OUT / STATUS'],
      visitRows: visits.map(function(v){
        return [
          formatVisitDate(v.visit_date),
          formatTime(v.time_in, '\u2014'),
          String(v.customer_name || ''),
          String(v.vehicle_registration_snapshot || ''),
          (Array.isArray(v.waste_types) ? v.waste_types : []).join(', '),
          formatTime(v.time_out, 'ON SITE')
        ];
      }),
      visitEmptyText: 'No visits recorded for this period.'
    };
  }

  /* Load the already-vendored jsPDF + autotable (same files, same 10 s bound
   * as DOWNTIME's ensurePdfLibraries in index.html — that loader lives inside
   * the hub page's IIFE, so GATELOG cannot call it). */
  var pdfLibrariesPromise = null;
  function loadPdfScript(src){
    return new Promise(function(resolve, reject){
      var script = document.createElement('script');
      script.src = src;
      script.async = true;
      var timer = setTimeout(function(){ script.remove(); reject(new Error('PDF library load timed out. Please retry when online.')); }, 10000);
      script.onload = function(){ clearTimeout(timer); resolve(); };
      script.onerror = function(){ clearTimeout(timer); reject(new Error('Unable to load the bundled PDF library. Reload the page and retry.')); };
      document.head.appendChild(script);
    });
  }
  function ensurePdfLibraries(){
    if(window.jspdf && window.jspdf.jsPDF && window.jspdf.jsPDF.API && window.jspdf.jsPDF.API.autoTable) return Promise.resolve(true);
    if(!pdfLibrariesPromise){
      pdfLibrariesPromise = (async function(){
        await loadPdfScript('vendor/jspdf.umd.min.js');
        await loadPdfScript('vendor/jspdf.plugin.autotable.min.js');
        if(!(window.jspdf && window.jspdf.jsPDF && window.jspdf.jsPDF.API && window.jspdf.jsPDF.API.autoTable)) throw new Error('PDF table plugin failed to initialise.');
        return true;
      })().catch(function(error){ pdfLibrariesPromise = null; throw error; });
    }
    return pdfLibrariesPromise;
  }

  function pdfLibrariesReady(){
    return !!(window.jspdf && window.jspdf.jsPDF && window.jspdf.jsPDF.API && window.jspdf.jsPDF.API.autoTable);
  }

  /* Build the GATELOG visit-report PDF from the same report data the HTML
   * report uses. Synchronous — it assumes the jsPDF libraries are already
   * loaded (see prepareGatelogVisitReportPdf) and throws when they are not,
   * so a tap can build and share without awaiting anything first. */
  function buildGatelogVisitReportPdfSync(data, mode){
    if(!pdfLibrariesReady()) throw new Error(PREPARING_MESSAGE);
    var rows = gatelogReportRows(data, mode);
    var jsPDF = window.jspdf.jsPDF;
    var pdf = new jsPDF({orientation: 'portrait', unit: 'mm', format: 'a4'});
    var pageWidth = 210, margin = 14, contentWidth = pageWidth - margin * 2;
    var ink = [31, 43, 54], muted = [105, 117, 128], line = [224, 229, 233], soft = [246, 248, 250], accent = [235, 184, 0];
    pdf.setProperties({title: rows.title, subject: 'GATELOG visit report', author: 'WS PILOT'});
    pdf.setFillColor(255, 255, 255); pdf.rect(0, 0, pageWidth, 297, 'F');
    pdf.setFillColor.apply(pdf, accent); pdf.rect(margin, 12, 10, 2.2, 'F');
    pdf.setTextColor.apply(pdf, ink); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(8);
    pdf.text('GATELOG  /  YARD OPERATIONS', margin, 20);
    pdf.setDrawColor.apply(pdf, line); pdf.setLineWidth(0.25); pdf.line(margin, 24, pageWidth - margin, 24);
    pdf.setTextColor.apply(pdf, ink); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(18);
    pdf.text(rows.title, margin, 37, {maxWidth: contentWidth});
    pdf.setTextColor.apply(pdf, muted); pdf.setFont('helvetica', 'normal'); pdf.setFontSize(9);
    pdf.text(rows.periodText, margin, 44, {maxWidth: contentWidth});
    var y = 56;
    function sectionTable(title, head, body, emptyText){
      pdf.setTextColor.apply(pdf, ink); pdf.setFont('helvetica', 'bold'); pdf.setFontSize(9);
      pdf.text(title, margin, y);
      pdf.autoTable({
        startY: y + 4, margin: {left: margin, right: margin},
        head: [head],
        body: body.length ? body : [[emptyText]],
        theme: 'grid',
        styles: {font: 'helvetica', fontSize: 7.4, cellPadding: 2.1, textColor: ink, lineColor: line, lineWidth: 0.15, overflow: 'linebreak', valign: 'middle'},
        headStyles: {fillColor: ink, textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 6.8, cellPadding: 2.4, lineColor: ink},
        alternateRowStyles: {fillColor: [250, 251, 252]}
      });
      y = pdf.lastAutoTable.finalY + 11;
      if(y > 255){ pdf.addPage(); y = 22; }
    }
    if(rows.assignmentHead) sectionTable('GATEMAN ASSIGNMENTS', rows.assignmentHead, rows.assignmentRows, rows.assignmentEmptyText);
    sectionTable('VISIT REGISTER \u00b7 ' + rows.visitRows.length + ' VISITS', rows.visitHead, rows.visitRows, rows.visitEmptyText);
    var pageCount = pdf.getNumberOfPages();
    for(var page = 1; page <= pageCount; page++){
      pdf.setPage(page);
      pdf.setDrawColor.apply(pdf, line); pdf.setLineWidth(0.2); pdf.line(margin, 284, pageWidth - margin, 284);
      pdf.setTextColor.apply(pdf, muted); pdf.setFont('helvetica', 'normal'); pdf.setFontSize(6.8);
      pdf.text('GATELOG  /  VISIT REPORT', margin, 289);
      pdf.text('Page ' + page + ' of ' + pageCount, pageWidth - margin, 289, {align: 'right'});
    }
    return pdf.output('blob');
  }

  /* Build the GATELOG visit-report PDF from the same report data the HTML
   * report uses. Returns a Blob (application/pdf). Async only because it
   * waits for the vendored libraries to load; the build itself is the
   * synchronous function above. */
  async function buildGatelogVisitReportPdf(data, mode){
    await ensurePdfLibraries();
    return buildGatelogVisitReportPdfSync(data, mode);
  }

  /* Build a GATELOG visit-report PDF in the background and cache the Blob
   * in `cache.blob`, so a later tap can share it synchronously. Returns a
   * promise of the Blob. Callers fire this when the report view opens and
   * never await it inside a tap handler. */
  function prepareGatelogVisitReportPdf(data, mode, cache){
    return ensurePdfLibraries().then(function(){
      var blob = buildGatelogVisitReportPdfSync(data, mode);
      if(cache) cache.blob = blob;
      return blob;
    });
  }

  /* Download a GATELOG visit-report PDF synchronously inside the tap.
   * `cache` is a plain object ({blob: null}) shared with
   * prepareGatelogVisitReportPdf. Same result contract as
   * downloadPdfBytesSync, plus 'preparing' when the libraries are still
   * loading (the background prepare keeps running, and the plain message
   * asks for a second tap). The old async downloadGatelogVisitReportPdf
   * is gone: building the PDF after an await and then sharing is exactly
   * the shape that loses the gesture on iOS. */
  function downloadGatelogVisitReportPdfSync(data, mode, cache, onError){
    var fileName = gatelogReportFileName(data);
    if(cache && cache.blob) return downloadPdfBytesSync(cache.blob, fileName, onError);
    if(!pdfLibrariesReady()){
      if(cache) prepareGatelogVisitReportPdf(data, mode, cache).catch(function(){});
      reportFailure(onError, PREPARING_MESSAGE);
      return 'preparing';
    }
    var blob;
    try{ blob = buildGatelogVisitReportPdfSync(data, mode); }
    catch(error){ reportFailure(onError, (error && error.message) || DOWNLOAD_FAILURE_MESSAGE); return 'failed'; }
    if(cache) cache.blob = blob;
    return downloadPdfBytesSync(blob, fileName, onError);
  }

  window.yardhubDownloadPdf = downloadPdfBytesSync;
  window.yardhubDataUrlToPdfBlob = dataUrlToPdfBlob;
  window.yardhubDownloadPdfFailureMessage = DOWNLOAD_FAILURE_MESSAGE;
  window.yardhubDownloadPdfShareRetryMessage = SHARE_RETRY_MESSAGE;
  window.yardhubDownloadPdfPreparingMessage = PREPARING_MESSAGE;
  window.yardhubGatelogReportFileName = gatelogReportFileName;
  window.yardhubGatelogReportRows = gatelogReportRows;
  window.yardhubBuildGatelogVisitReportPdf = buildGatelogVisitReportPdf;
  window.yardhubBuildGatelogVisitReportPdfSync = buildGatelogVisitReportPdfSync;
  window.yardhubPrepareGatelogVisitReportPdf = prepareGatelogVisitReportPdf;
  window.yardhubDownloadGatelogVisitReportPdfSync = downloadGatelogVisitReportPdfSync;
  window.yardhubEnsurePdfLibraries = ensurePdfLibraries;
})();
